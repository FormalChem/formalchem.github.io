"""Git snapshots, manifest validation, library roots and migration maps."""

from __future__ import annotations

import hashlib
import json
import re
import subprocess
from pathlib import Path

try:
    import tomllib  # Python 3.11+
except ModuleNotFoundError:  # pragma: no cover - Python 3.10 fallback
    tomllib = None  # type: ignore[assignment]

from .config import DEFAULT_CHEMLIB_REPO_URL, _FULL_SHA_RE, _IMMUTABLE_RELEASE_TAG_RE


def git(src: Path, *args: str) -> str:
    try:
        return subprocess.run(
            ["git", *args], cwd=src, capture_output=True, text=True, check=True
        ).stdout.strip()
    except (subprocess.CalledProcessError, FileNotFoundError):
        return ""


def _normalize_https_repo_url(raw_url: str, label: str) -> str:
    """Validate and normalize a public HTTPS repository URL (stripping .git and /)."""
    url = raw_url.strip().rstrip("/")
    if url.endswith(".git"):
        url = url[:-4].rstrip("/")
    if not url.startswith("https://") or len(url) <= len("https://") or any(ch.isspace() for ch in url):
        raise RuntimeError(f"Invalid {label} repository URL (must be https://...): {raw_url!r}")
    return url


def _resolve_commit_sha(repo_src: Path, label: str) -> tuple[str, str]:
    """Resolve exact 40-char hex HEAD SHA and short SHA; fail closed if unavailable."""
    full_sha = git(repo_src, "rev-parse", "HEAD").strip().lower()
    if not _FULL_SHA_RE.fullmatch(full_sha):
        raise RuntimeError(
            f"Unable to resolve 40-hex git HEAD SHA for {label} checkout {repo_src} "
            f"(got {full_sha!r})"
        )
    short_sha = git(repo_src, "rev-parse", "--short", "HEAD").strip() or full_sha[:7]
    return full_sha, short_sha


def _assert_clean_tracked_worktree(repo_src: Path, label: str) -> None:
    """Fail closed if tracked files in repo_src have uncommitted edits diverging from HEAD."""
    try:
        proc = subprocess.run(
            ["git", "status", "--porcelain", "--untracked-files=no"],
            cwd=repo_src,
            capture_output=True,
            text=True,
            check=True,
        )
    except (subprocess.CalledProcessError, FileNotFoundError) as exc:
        raise RuntimeError(
            f"Unable to check git worktree cleanliness for {label} checkout {repo_src}: {exc}"
        ) from exc
    dirty_lines = [line for line in proc.stdout.splitlines() if line.strip()]
    if dirty_lines:
        sample = "; ".join(dirty_lines[:5])
        raise RuntimeError(
            f"{label} checkout {repo_src} has uncommitted tracked modifications "
            f"({len(dirty_lines)} file(s): {sample}); commit/stash changes or pass --allow-dirty"
        )


def _github_url(
    repo_url: str,
    commit_sha: str,
    kind: str,
    rel_path: str,
    *,
    line: int | None = None,
) -> str:
    """Construct an exact commit-SHA-pinned GitHub blob/tree URL (never /main/)."""
    if kind not in ("blob", "tree"):
        raise RuntimeError(f"Invalid GitHub URL kind: {kind!r}")
    if not _FULL_SHA_RE.fullmatch(commit_sha.lower()):
        raise RuntimeError(f"Commit SHA must be 40 hex chars, got {commit_sha!r}")
    clean_rel = rel_path.strip().lstrip("/").rstrip("/")
    url = f"{repo_url}/{kind}/{commit_sha.lower()}/{clean_rel}"
    if line is not None:
        url += f"#L{line}"
    return url


def parse_manifest_chemlib(
    src: Path,
    expected_repo_url: str = DEFAULT_CHEMLIB_REPO_URL,
) -> dict | None:
    """Strictly parse lake-manifest.json and validate the unique `chemlib` entry if present."""
    manifest_path = src / "lake-manifest.json"
    if not manifest_path.is_file():
        return None
    try:
        doc = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise RuntimeError(f"Invalid lake-manifest.json in {src}: {exc}") from exc
    if not isinstance(doc, dict):
        raise RuntimeError(f"Invalid lake-manifest.json in {src}: expected JSON object")
    packages = doc.get("packages")
    if packages is None:
        return None
    if not isinstance(packages, list):
        raise RuntimeError(f"Invalid lake-manifest.json in {src}: 'packages' must be a list")
    matches = [
        pkg for pkg in packages
        if isinstance(pkg, dict) and pkg.get("name") == "chemlib"
    ]
    if len(matches) > 1:
        raise RuntimeError(f"lake-manifest.json in {src} contains multiple 'chemlib' entries")
    if not matches:
        return None

    pkg = matches[0]
    pkg_type = pkg.get("type")
    if not (isinstance(pkg_type, str) and pkg_type == "git"):
        raise RuntimeError(
            f"Invalid chemlib package type in {manifest_path}: expected 'git', got {pkg_type!r}"
        )
    if pkg.get("inherited") is not False:
        raise RuntimeError(
            f"Invalid chemlib package in {manifest_path}: 'inherited' must be false, got {pkg.get('inherited')!r}"
        )
    rev = pkg.get("rev")
    if not (type(rev) is str and _FULL_SHA_RE.fullmatch(rev)):
        raise RuntimeError(
            f"Invalid chemlib rev in {manifest_path}: expected 40-char lowercase hex SHA string, got {rev!r}"
        )
    raw_url = pkg.get("url")
    if not (type(raw_url) is str and raw_url.strip()):
        raise RuntimeError(
            f"Missing or invalid chemlib url in {manifest_path}: got {raw_url!r}"
        )
    norm_expected = _normalize_https_repo_url(expected_repo_url, "expected chemlib")
    norm_actual = _normalize_https_repo_url(raw_url, "chemlib manifest")
    if norm_actual != norm_expected:
        raise RuntimeError(
            f"Unexpected chemlib url in {manifest_path}: got {norm_actual!r}, "
            f"expected {norm_expected!r}"
        )
    input_rev = pkg.get("inputRev")
    if not (
        type(input_rev) is str
        and (
            _IMMUTABLE_RELEASE_TAG_RE.fullmatch(input_rev)
            or _FULL_SHA_RE.fullmatch(input_rev)
        )
    ):
        raise RuntimeError(
            f"Invalid chemlib inputRev in {manifest_path}: must be an immutable release tag "
            f"(vX.Y[.Z]...) or 40-char lowercase hex SHA, got {input_rev!r}"
        )
    if _FULL_SHA_RE.fullmatch(input_rev) and input_rev != rev:
        raise RuntimeError(
            f"chemlib inputRev SHA ({input_rev}) disagrees with locked rev ({rev}) in {manifest_path}"
        )
    return pkg


def detect_snapshot_topology(
    src: Path,
    platform_data: dict,
    *,
    expected_chemlib_repo_url: str = DEFAULT_CHEMLIB_REPO_URL,
) -> tuple[str, dict | None]:
    """Strictly distinguish pre-split single-repo vs post-split dual-repo snapshots.

    Fails closed (RuntimeError) on any hybrid, partial, or ambiguous repository layout.
    """
    has_chempaperlib = (src / "ChemPaperLib").is_dir()
    has_formalchem = (src / "FormalChem").is_dir()
    manifest_chemlib = parse_manifest_chemlib(src, expected_repo_url=expected_chemlib_repo_url)
    has_upstream = bool(
        platform_data.get("upstream_core_library") or platform_data.get("upstream_repo")
    )
    core_lib = str(platform_data.get("core_library", "ChemPaperLib")).strip()

    if (
        has_chempaperlib
        and not has_formalchem
        and manifest_chemlib is None
        and not has_upstream
        and core_lib == "ChemPaperLib"
    ):
        return "single_repo", None

    if not has_chempaperlib and has_formalchem and manifest_chemlib is not None:
        if core_lib != "FormalChem":
            raise RuntimeError(
                f"Dual-repo platform formalization.yaml must declare core_library='FormalChem', got {core_lib!r}"
            )
        upstream_lib = str(platform_data.get("upstream_core_library") or "").strip()
        if upstream_lib != "Chemlib":
            raise RuntimeError(
                "Dual-repo platform formalization.yaml must declare "
                f"upstream_core_library='Chemlib', got {upstream_lib!r}"
            )
        return "dual_repo", manifest_chemlib

    raise RuntimeError(
        "Ambiguous or hybrid FormalChem snapshot topology in "
        f"{src}: has_chempaperlib={has_chempaperlib}, has_formalchem={has_formalchem}, "
        f"manifest_chemlib={manifest_chemlib is not None}, has_upstream={has_upstream}, "
        f"core_library={core_lib!r}"
    )

def detect_package_name(src: Path, fallback_pkg: str) -> str:
    """Extract top-level Lake package name from lakefile.toml (e.g. FormalChem or chemlib)."""
    lakefile = src / "lakefile.toml"
    if lakefile.is_file():
        text = lakefile.read_text(encoding="utf-8")
        if tomllib is not None:
            try:
                parsed = tomllib.loads(text)
            except ValueError:
                parsed = None
            if isinstance(parsed, dict) and isinstance(parsed.get("name"), str):
                name = parsed["name"].strip()
                if name:
                    return name
        else:
            for raw_line in text.splitlines():
                line = raw_line.strip()
                if not line or line.startswith("#"):
                    continue
                if line.startswith("["):
                    break
                m = re.match(r'^name\s*=\s*(?:"([^"]+)"|\'([^\']+)\')', line)
                if m:
                    name = (m.group(1) or m.group(2) or "").strip()
                    if name:
                        return name
    return fallback_pkg


def _assert_matching_map_bytes(
    p_platform: Path,
    p_chemlib: Path | None,
    label: str,
    *,
    require_both: bool = False,
) -> Path | None:
    """Return the active map file; fail closed if both repos ship divergent bytes
    or if either side is missing in dual-repo mode."""
    has_p = p_platform.is_file()
    has_c = p_chemlib is not None and p_chemlib.is_file()
    if require_both and not (has_p and has_c):
        missing = []
        if not has_p:
            missing.append(str(p_platform))
        if not has_c:
            missing.append(str(p_chemlib))
        raise RuntimeError(
            f"Dual-repo mode requires {label} in both FormalChem and chemlib; "
            f"missing: {', '.join(missing)}"
        )
    if has_p and has_c:
        assert p_chemlib is not None
        sha_p = hashlib.sha256(p_platform.read_bytes()).hexdigest()
        sha_c = hashlib.sha256(p_chemlib.read_bytes()).hexdigest()
        if sha_p != sha_c:
            raise RuntimeError(
                f"{label} SHA-256 mismatch between FormalChem ({sha_p}) and chemlib ({sha_c})"
            )
        return p_platform
    if has_p:
        return p_platform
    if has_c:
        return p_chemlib
    return None


def load_v05_module_map(
    src: Path,
    chemlib_src: Path | None = None,
    *,
    require_both: bool = False,
) -> dict | None:
    """Load and validate catalog/v05_module_map.json (schema_version == 2).

    Fails closed on missing map in dual-repo mode, SHA-256 mismatch across dual
    repos, invalid JSON, or invalid schema.
    """
    p_platform = src / "catalog" / "v05_module_map.json"
    p_chemlib = (chemlib_src / "catalog" / "v05_module_map.json") if chemlib_src else None
    path = _assert_matching_map_bytes(
        p_platform,
        p_chemlib,
        "catalog/v05_module_map.json",
        require_both=require_both,
    )
    if path is None:
        return None
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise RuntimeError(f"Invalid catalog/v05_module_map.json at {path}: {exc}") from exc
    if not isinstance(doc, dict):
        raise RuntimeError(f"Invalid catalog/v05_module_map.json at {path}: expected JSON object")
    if doc.get("schema_version") != 2:
        raise RuntimeError(
            f"Unsupported schema_version in {path}: expected 2, got {doc.get('schema_version')!r}"
        )
    for section in ("modules", "non_lean_files", "directories"):
        if not isinstance(doc.get(section), dict):
            raise RuntimeError(
                f"Invalid catalog/v05_module_map.json at {path}: missing or non-object section {section!r}"
            )
    return doc


def load_v05_fqn_map(
    src: Path,
    chemlib_src: Path | None = None,
    *,
    require_both: bool = False,
) -> tuple[dict[str, str], dict[str, str], dict[str, str]]:
    """Load catalog/v05_fqn_map.json when present (PR 4+ dual-repo transition).

    Returns (old_to_new, new_to_old, target_repos). Fails closed on missing map
    in dual-repo mode, SHA-256 mismatch across dual repos, invalid JSON,
    non-object payload, or missing/invalid target_repo.
    """
    p_platform = src / "catalog" / "v05_fqn_map.json"
    p_chemlib = (chemlib_src / "catalog" / "v05_fqn_map.json") if chemlib_src else None
    path = _assert_matching_map_bytes(
        p_platform,
        p_chemlib,
        "catalog/v05_fqn_map.json",
        require_both=require_both,
    )
    if path is None:
        return {}, {}, {}
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise RuntimeError(f"Invalid catalog/v05_fqn_map.json at {path}: {exc}") from exc
    if not isinstance(raw, dict):
        raise RuntimeError(f"Invalid catalog/v05_fqn_map.json at {path}: expected JSON object")
    old_to_new: dict[str, str] = {}
    new_to_old: dict[str, str] = {}
    target_repos: dict[str, str] = {}
    for old_fqn, val in raw.items():
        if not isinstance(old_fqn, str):
            continue
        if isinstance(val, dict):
            new_fqn = val.get("new_fqn")
            target_repo = val.get("target_repo")
            if require_both:
                if target_repo not in ("chemlib", "formalchem"):
                    raise RuntimeError(
                        f"Dual-repo {path} requires non-null target_repo in ('chemlib', 'formalchem') "
                        f"for {old_fqn!r}, got {target_repo!r}"
                    )
            elif target_repo is not None and target_repo not in ("chemlib", "formalchem"):
                raise RuntimeError(
                    f"Invalid target_repo {target_repo!r} for {old_fqn!r} in {path}"
                )
        else:
            if require_both:
                raise RuntimeError(
                    f"Dual-repo {path} requires dict entry with target_repo for {old_fqn!r}"
                )
            new_fqn = val
            target_repo = None
        if isinstance(new_fqn, str) and new_fqn:
            old_to_new[old_fqn] = new_fqn
            new_to_old.setdefault(new_fqn, old_fqn)
            if isinstance(target_repo, str):
                prev_repo = target_repos.get(new_fqn)
                if prev_repo is not None and prev_repo != target_repo:
                    raise RuntimeError(
                        f"Conflicting target_repo for {new_fqn!r} in {path}: "
                        f"{prev_repo!r} vs {target_repo!r}"
                    )
                target_repos[new_fqn] = target_repo
    return old_to_new, new_to_old, target_repos


def detect_library_roots(
    src: Path, fallback_lib: str, *, exclude_script_libs: bool = False
) -> list[str]:
    """Extract [[lean_lib]] names from lakefile.toml in file order (deduplicated)."""
    lakefile = src / "lakefile.toml"
    roots: list[str] = []
    seen: set[str] = set()
    if lakefile.is_file():
        text = lakefile.read_text(encoding="utf-8")
        if tomllib is not None:
            try:
                parsed = tomllib.loads(text)
            except ValueError:
                parsed = None
            if isinstance(parsed, dict):
                libs = parsed.get("lean_lib")
                if isinstance(libs, list):
                    for item in libs:
                        if not isinstance(item, dict) or not isinstance(item.get("name"), str):
                            continue
                        if exclude_script_libs:
                            src_dir = str(item.get("srcDir", "")).strip().strip("/")
                            if src_dir == "scripts":
                                continue
                        name = item["name"].strip()
                        if name and name not in seen:
                            seen.add(name)
                            roots.append(name)
        else:
            in_lean_lib = False
            cur_name = ""
            cur_src_dir = ""

            def flush_lib() -> None:
                if not cur_name:
                    return
                if exclude_script_libs and cur_src_dir.strip("/") == "scripts":
                    return
                if cur_name not in seen:
                    seen.add(cur_name)
                    roots.append(cur_name)

            for raw_line in text.splitlines():
                line = raw_line.strip()
                if not line or line.startswith("#"):
                    continue
                if line.startswith("["):
                    if in_lean_lib:
                        flush_lib()
                    in_lean_lib = bool(re.match(r"^\[\[\s*lean_lib\s*\]\]\s*(?:#.*)?$", line))
                    cur_name = ""
                    cur_src_dir = ""
                    continue
                if in_lean_lib:
                    m_name = re.match(r'^name\s*=\s*(?:"([^"]+)"|\'([^\']+)\')', line)
                    if m_name:
                        cur_name = (m_name.group(1) or m_name.group(2) or "").strip()
                    m_dir = re.match(r'^srcDir\s*=\s*(?:"([^"]+)"|\'([^\']+)\')', line)
                    if m_dir:
                        cur_src_dir = (m_dir.group(1) or m_dir.group(2) or "").strip()
            if in_lean_lib:
                flush_lib()
    return roots or [fallback_lib]
