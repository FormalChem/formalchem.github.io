"""Community documents, featured Lean signatures, citations and growth history."""

from __future__ import annotations

import json
import re
import subprocess
import textwrap
from datetime import datetime
from pathlib import Path

import yaml

from .config import (
    FEATURED_EXAMPLE_FQNS,
    INFRASTRUCTURE,
    PUBLISH_COMPANION_PAPERS,
    REPO_URL,
    _FULL_SHA_RE,
)
from .sources import _github_url, git
from .validation import _YAML_LOADER


def detect_community_docs(
    src: Path,
    *,
    repo_url: str = REPO_URL,
    commit_sha: str,
    include_companion_papers: bool = PUBLISH_COMPANION_PAPERS,
) -> dict:
    """Detect community, papers index, and governance docs present in src.

    Checks v0.5 docs/ and roadmap/ destinations first with automatic fallback
    to v0.4 root paths so PR 4 / PR 5 migrations never break links.
    """
    docs: dict[str, str] = {}
    file_candidates: list[tuple[str, tuple[str, ...]]] = [
        ("start_url", ("start.md",)),
        ("contributing_url", ("CONTRIBUTING.md",)),
        ("citation_url", ("CITATION.cff",)),
        ("getting_started_url", ("docs/GETTING_STARTED_TASKS.md",)),
        ("getting_started_zh_url", ("docs/zh-CN/GETTING_STARTED_TASKS.md",)),
        ("ai_policy_url", ("docs/AI-POLICY.md", "AI-POLICY.md")),
        ("roadmap_url", ("roadmap/README.md", "ROADMAP.md")),
        ("governance_url", ("GOVERNANCE.md",)),
        ("decision_making_url", ("DECISION_MAKING.md",)),
    ]
    if include_companion_papers:
        file_candidates.extend(
            [
                ("papers_index_url", ("docs/PAPERS.md", "PAPERS.md")),
                ("papers_index_zh_url", ("docs/zh-CN/PAPERS.md", "PAPERS.zh-CN.md")),
            ]
        )
    for key, rels in file_candidates:
        for rel in rels:
            if (src / rel).is_file():
                docs[key] = _github_url(repo_url, commit_sha, "blob", rel)
                break
    dir_checks = (
        ("roadmap_dir_url", "roadmap"),
        ("rubrics_url", "review/rubrics"),
    )
    for key, rel in dir_checks:
        if (src / rel).is_dir():
            docs[key] = _github_url(repo_url, commit_sha, "tree", rel)
    return docs

def _extract_lean_signature(lines: list[str], start_idx: int, max_lines: int = 40) -> str:
    """Extract a verbatim Lean 4 theorem/lemma signature starting at start_idx
    up to (and excluding) the top-level proof separator `:=`."""
    out: list[str] = []
    depth = 0
    in_block_comment = 0
    openers = "({[⟨"
    closers = ")}]⟩"
    end_idx = min(len(lines), start_idx + max_lines)

    for idx in range(start_idx, end_idx):
        line = lines[idx]
        i = 0
        n = len(line)
        found_assign: int | None = None
        in_str = False
        while i < n:
            ch = line[i]
            nxt = line[i + 1] if i + 1 < n else ""
            if in_block_comment > 0:
                if ch == "/" and nxt == "-":
                    in_block_comment += 1
                    i += 2
                    continue
                if ch == "-" and nxt == "/":
                    in_block_comment -= 1
                    i += 2
                    continue
                i += 1
                continue
            if in_str:
                if ch == "\\":
                    i += 2
                    continue
                if ch == '"':
                    in_str = False
                i += 1
                continue
            if ch == "-" and nxt == "-":
                break
            if ch == "/" and nxt == "-":
                in_block_comment += 1
                i += 2
                continue
            if ch == '"':
                in_str = True
                i += 1
                continue
            if ch in openers:
                depth += 1
            elif ch in closers and depth > 0:
                depth -= 1
            elif depth == 0 and ch == ":" and nxt == "=":
                found_assign = i
                break
            i += 1

        if found_assign is not None:
            prefix = line[:found_assign].rstrip()
            if prefix:
                out.append(prefix)
            break
        out.append(line.rstrip())

    return textwrap.dedent("\n".join(out)).strip()


def extract_featured_examples(
    src: Path,
    entries: list[dict],
    decl_text_en: dict,
    decl_text_zh: dict,
    *,
    repo_url: str = REPO_URL,
    platform_full_sha: str,
    chemlib_src: Path | None = None,
    chemlib_repo_url: str | None = None,
    chemlib_full_sha: str | None = None,
    old_to_new: dict[str, str] | None = None,
) -> list[dict]:
    """Extract curated showcase theorems with verbatim Lean 4 signatures."""
    old_to_new = old_to_new or {}
    by_fqn: dict[str, tuple[dict, str]] = {}
    for entry in entries:
        if not entry.get("proved"):
            continue
        for block in entry.get("declarations") or []:
            mod = block.get("module", "")
            for fqn in block.get("declarations") or []:
                by_fqn[fqn] = (entry, mod)

    file_cache: dict[tuple[Path, str], list[str]] = {}
    examples: list[dict] = []

    for canonical_fqn in FEATURED_EXAMPLE_FQNS:
        candidates: list[str] = []
        mapped = old_to_new.get(canonical_fqn)
        if mapped:
            candidates.append(mapped)
        if canonical_fqn not in candidates:
            candidates.append(canonical_fqn)
        if canonical_fqn.startswith("ChemPaperLib."):
            suffix = canonical_fqn[len("ChemPaperLib."):]
            for alt_root in ("Chemlib.", "FormalChem.", "ChemlibAlpha."):
                alt = alt_root + suffix
                if alt not in candidates:
                    candidates.append(alt)

        fqn = ""
        hit: tuple[dict, str] | None = None
        for cand in candidates:
            hit = by_fqn.get(cand)
            if hit:
                fqn = cand
                break
        if not hit:
            raise RuntimeError(
                f"Featured example FQN did not resolve in the live catalog: {canonical_fqn}"
            )
        entry, module = hit
        if not module:
            raise RuntimeError(f"Featured example {fqn} has no owning Lean module")
        if entry.get("source_repo") == "chemlib":
            if chemlib_src is None or not chemlib_repo_url or not chemlib_full_sha:
                raise RuntimeError(
                    f"Example {fqn} belongs to chemlib but chemlib coordinates are missing"
                )
            owner_src = chemlib_src
            owner_repo_url = chemlib_repo_url
            owner_sha = chemlib_full_sha
        else:
            owner_src = src
            owner_repo_url = repo_url
            owner_sha = platform_full_sha

        rel_file = module.replace(".", "/") + ".lean"
        lean_path = owner_src / rel_file
        if not lean_path.is_file():
            raise RuntimeError(f"Featured example {fqn} Lean file is missing: {lean_path}")

        cache_key = (owner_src, rel_file)
        lines = file_cache.get(cache_key)
        if lines is None:
            lines = lean_path.read_text(encoding="utf-8").splitlines()
            file_cache[cache_key] = lines

        short = fqn.rsplit(".", 1)[-1]
        decl_re = re.compile(
            rf"^\s*(?:@\[[^\]]*\]\s+)*(?:(?:private|protected|noncomputable|unsafe)\s+)*"
            rf"(?:theorem|lemma)\s+{re.escape(short)}(?:\s|[:({{\[]|$)"
        )
        line_idx: int | None = None
        for idx, line in enumerate(lines):
            if decl_re.match(line):
                line_idx = idx
                break
        if line_idx is None:
            raise RuntimeError(f"Featured example declaration is missing from {lean_path}: {fqn}")

        signature = _extract_lean_signature(lines, line_idx)
        if not signature:
            raise RuntimeError(f"Featured example declaration has an empty signature: {fqn}")

        line_no = line_idx + 1
        item: dict = {
            "fqn": fqn,
            "entry_title": entry["title"],
            "entry_title_zh": entry.get("title_zh", ""),
            "domain": entry["domain"],
            "module": module,
            "file": rel_file,
            "line": line_no,
            "url": _github_url(owner_repo_url, owner_sha, "blob", rel_file, line=line_no),
            "signature": signature,
            "en": decl_text_en.get(fqn) or decl_text_en.get(canonical_fqn, ""),
            "zh": decl_text_zh.get(fqn) or decl_text_zh.get(canonical_fqn, ""),
        }
        for key in ("paper_pdf_url", "paper_doi_url", "derivation_url"):
            if entry.get(key):
                item[key] = entry[key]
        examples.append(item)

    return examples


def _strip_yaml_scalar(value: str) -> str:
    val = value.strip()
    if not val:
        return ""
    if val[0] in ("'", '"'):
        quote = val[0]
        end = val.find(quote, 1)
        if end != -1:
            return val[1:end]
        return val.strip(quote)
    if " #" in val:
        val = val.split(" #", 1)[0].strip()
    return val


def _count_formalization_fast_sets(text: str) -> tuple[int, int, set[str]]:
    """Fast line-based counter for formalization.yaml commits.
    Returns (proved_entries, verified_theorems, active_scientific_domain_names)."""
    entries = 0
    theorems = 0
    domains: set[str] = set()

    in_entries = False
    entry_indent: int | None = None
    field_indent: int | None = None
    cur_status: str | None = None
    cur_domain: str | None = None
    cur_decls = 0
    in_vd = False
    vd_indent: int | None = None
    in_decls = False
    decls_indent: int | None = None

    def flush() -> None:
        nonlocal entries, theorems
        if cur_status == "proved":
            entries += 1
            theorems += cur_decls
            if cur_domain and cur_domain not in INFRASTRUCTURE:
                domains.add(cur_domain)

    for raw_line in text.splitlines():
        stripped = raw_line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        indent = len(raw_line) - len(raw_line.lstrip(" "))
        if not in_entries:
            if indent == 0 and stripped.startswith("entries:"):
                in_entries = True
            continue
        if indent == 0 and not stripped.startswith("-"):
            break

        if stripped.startswith("- ") or stripped == "-":
            if entry_indent is None:
                entry_indent = indent
            if indent == entry_indent:
                flush()
                field_indent = None
                cur_status = None
                cur_domain = None
                cur_decls = 0
                in_vd = False
                vd_indent = None
                in_decls = False
                decls_indent = None
                rest = stripped[2:].strip() if len(stripped) > 2 else ""
                if rest.startswith("status:"):
                    cur_status = _strip_yaml_scalar(rest.split(":", 1)[1])
                elif rest.startswith("domain:"):
                    cur_domain = _strip_yaml_scalar(rest.split(":", 1)[1])
                continue

        if in_decls and decls_indent is not None:
            if indent >= decls_indent and stripped.startswith("- "):
                cur_decls += 1
                continue
            if indent < decls_indent or (indent == decls_indent and not stripped.startswith("-")):
                in_decls = False

        if in_vd and vd_indent is not None:
            if indent <= vd_indent and not stripped.startswith("-"):
                in_vd = False
                in_decls = False
            elif stripped.startswith("declarations:") or stripped.startswith("- declarations:"):
                key_indent = indent + (2 if stripped.startswith("- ") else 0)
                val = stripped.split(":", 1)[1].strip()
                if val == "[]":
                    in_decls = False
                elif val.startswith("[") and val.endswith("]"):
                    inner = val[1:-1].strip()
                    if inner:
                        cur_decls += len([x for x in inner.split(",") if x.strip()])
                    in_decls = False
                else:
                    in_decls = True
                    decls_indent = key_indent
                continue
            else:
                continue

        if entry_indent is not None and indent > entry_indent:
            if field_indent is None:
                field_indent = indent
            if indent != field_indent:
                continue
            if stripped.startswith("status:"):
                cur_status = _strip_yaml_scalar(stripped.split(":", 1)[1])
            elif stripped.startswith("domain:"):
                cur_domain = _strip_yaml_scalar(stripped.split(":", 1)[1])
            elif stripped.startswith("verified_declarations:"):
                val = stripped.split(":", 1)[1].strip()
                if val != "[]":
                    in_vd = True
                    vd_indent = indent

    flush()
    return entries, theorems, domains


def _count_formalization_yaml_sets(text: str) -> tuple[int, int, set[str]]:
    """Fallback YAML counter using CSafeLoader when indentation diverges."""
    try:
        data = yaml.load(text, Loader=_YAML_LOADER) or {}
    except yaml.YAMLError:
        return 0, 0, set()
    entries = 0
    theorems = 0
    domains: set[str] = set()
    for raw in data.get("entries") or []:
        if not isinstance(raw, dict) or raw.get("status") != "proved":
            continue
        entries += 1
        dom = raw.get("domain", "")
        if dom and dom not in INFRASTRUCTURE:
            domains.add(dom)
        for block in raw.get("verified_declarations") or []:
            if isinstance(block, dict):
                theorems += len(block.get("declarations") or [])
    return entries, theorems, domains


def _count_formalization_fast(text: str) -> tuple[int, int, int]:
    entries, theorems, domains = _count_formalization_fast_sets(text)
    return entries, theorems, len(domains)


def _count_formalization_yaml(text: str) -> tuple[int, int, int]:
    entries, theorems, domains = _count_formalization_yaml_sets(text)
    return entries, theorems, len(domains)


def _read_git_blobs(src: Path, shas: list[str], rel_path: str) -> list[str | None]:
    """Fetch a file at multiple commits in a single git cat-file --batch call."""
    if not shas:
        return []
    queries = "".join(f"{sha}:{rel_path}\n" for sha in shas).encode("utf-8")
    try:
        proc = subprocess.run(
            ["git", "cat-file", "--batch"],
            cwd=src,
            input=queries,
            capture_output=True,
            check=True,
        )
    except (subprocess.CalledProcessError, FileNotFoundError):
        return [None] * len(shas)

    buf = proc.stdout
    pos = 0
    total = len(buf)
    out: list[str | None] = []
    for _ in shas:
        nl = buf.find(b"\n", pos)
        if nl == -1:
            out.append(None)
            continue
        header = buf[pos:nl].decode("utf-8", errors="replace")
        pos = nl + 1
        if header.endswith(" missing"):
            out.append(None)
            continue
        parts = header.rsplit(" ", 2)
        if len(parts) != 3 or not parts[2].isdigit():
            out.append(None)
            continue
        size = int(parts[2])
        if pos + size > total:
            out.append(None)
            break
        blob = buf[pos:pos + size].decode("utf-8", errors="replace")
        pos += size + 1  # skip trailing newline after blob
        out.append(blob)
    return out


def parse_citation(src: Path, *, repo_url: str = REPO_URL) -> dict | None:
    """Parse canonical citation metadata from CITATION.cff when present."""
    cff_path = src / "CITATION.cff"
    if not cff_path.is_file():
        return None
    try:
        doc = yaml.safe_load(cff_path.read_text(encoding="utf-8"))
    except (yaml.YAMLError, OSError):
        return None
    if not isinstance(doc, dict):
        return None
    title = str(doc.get("title") or "").strip()
    version = str(doc.get("version") or "").strip()
    date_released = str(doc.get("date-released") or "").strip()
    url = str(doc.get("repository-code") or repo_url).strip()
    if not title:
        return None
    return {
        "title": title,
        "version": version,
        "date_released": date_released,
        "url": url,
    }


def _extract_manifest_chemlib_rev(
    manifest_text: str | None,
    *,
    commit_label: str = "",
) -> str | None:
    """Extract the locked 40-hex chemlib rev from a historical lake-manifest.json blob.

    Returns None when lake-manifest.json is absent or does not declare a `chemlib`
    package. Fails closed (RuntimeError) if a `chemlib` package is present with
    an invalid or duplicated entry.
    """
    if not manifest_text:
        return None
    try:
        doc = json.loads(manifest_text)
    except json.JSONDecodeError as exc:
        raise RuntimeError(
            f"parse_growth: invalid lake-manifest.json at {commit_label}: {exc}"
        ) from exc
    if not isinstance(doc, dict):
        return None
    packages = doc.get("packages")
    if not isinstance(packages, list):
        return None
    matches = [
        pkg for pkg in packages
        if isinstance(pkg, dict) and pkg.get("name") == "chemlib"
    ]
    if not matches:
        return None
    if len(matches) > 1:
        raise RuntimeError(
            f"parse_growth: multiple chemlib entries in lake-manifest.json at {commit_label}"
        )
    rev = matches[0].get("rev")
    if not (type(rev) is str and _FULL_SHA_RE.fullmatch(rev)):
        raise RuntimeError(
            f"parse_growth: invalid chemlib rev in lake-manifest.json at {commit_label}: {rev!r}"
        )
    return rev


def parse_growth(
    src: Path,
    expected_head: tuple[int, int, int] | None = None,
    *,
    chemlib_src: Path | None = None,
    chemlib_preview_rev: str | None = None,
) -> list[dict]:
    """Build a commit-by-commit growth timeline of proved entries, theorems,
    and active scientific domains from formalization.yaml & lake-manifest.json history.

    Uses the unified lake-manifest.json `chemlib` package signal to detect
    dual-repo commits (including manifest-only upstream chemlib bumps) and fails
    closed if any locked chemlib blob is missing or if HEAD counts diverge.
    """
    raw = git(
        src,
        "log",
        "--first-parent",
        "--reverse",
        "--format=%H\t%cs",
        "HEAD",
        "--",
        "formalization.yaml",
        "lake-manifest.json",
    )
    if not raw:
        if expected_head is not None:
            raise RuntimeError(
                f"parse_growth: empty git history for formalization.yaml/lake-manifest.json in {src}"
            )
        return []

    commits: list[tuple[str, str]] = []
    for line in raw.splitlines():
        parts = line.split("\t", 1)
        if len(parts) == 2:
            commits.append((parts[0], parts[1]))
    if not commits:
        if expected_head is not None:
            raise RuntimeError(f"parse_growth: no commits parsed in {src}")
        return []

    commit_shas = [sha for sha, _ in commits]
    blobs = _read_git_blobs(src, commit_shas, "formalization.yaml")
    manifest_blobs = _read_git_blobs(src, commit_shas, "lake-manifest.json")

    upstream_re = re.compile(r'^upstream_core_library\s*:\s*["\']?Chemlib["\']?\s*(?:#.*)?$', re.M)
    any_upstream_re = re.compile(r"^upstream_core_library\s*:", re.M)
    post_split_revs: dict[int, str] = {}
    unique_revs: list[str] = []
    seen_revs: set[str] = set()

    for idx, ((sha, _day), text, mtext) in enumerate(zip(commits, blobs, manifest_blobs)):
        if text is None:
            continue
        rev = _extract_manifest_chemlib_rev(mtext, commit_label=sha[:8])
        has_valid_upstream = bool(upstream_re.search(text))
        has_any_upstream = bool(any_upstream_re.search(text))
        if has_any_upstream and rev is None:
            raise RuntimeError(
                f"parse_growth: commit {sha[:8]} declares upstream_core_library in "
                "formalization.yaml but lake-manifest.json lacks a valid chemlib package"
            )
        if rev is not None and not has_valid_upstream:
            raise RuntimeError(
                f"parse_growth: commit {sha[:8]} locks chemlib rev {rev[:8]} in "
                "lake-manifest.json but formalization.yaml does not declare "
                "upstream_core_library: Chemlib"
            )
        if rev is not None:
            if chemlib_src is None:
                raise RuntimeError(
                    f"parse_growth: commit {sha[:8]} locks chemlib rev {rev[:8]} in "
                    "lake-manifest.json but chemlib checkout was not provided"
                )
            post_split_revs[idx] = rev
            if rev not in seen_revs:
                seen_revs.add(rev)
                unique_revs.append(rev)

    # Keep historical locks intact. A preview adds a separately labelled
    # snapshot of the requested pair, counted independently from git blobs.
    if chemlib_preview_rev is not None:
        if not post_split_revs or chemlib_src is None:
            raise RuntimeError("chemlib preview requires dual-repo history")
        preview_day = max(git(p, "log", "-1", "--format=%cs") for p in (src, chemlib_src))
        post_split_revs[len(commits)] = chemlib_preview_rev
        commits.append((git(src, "rev-parse", "HEAD"), preview_day))
        blobs.append(blobs[-1])
        if chemlib_preview_rev not in seen_revs:
            unique_revs.append(chemlib_preview_rev)

    chemlib_blobs_by_rev: dict[str, str] = {}
    if unique_revs:
        assert chemlib_src is not None
        c_blobs = _read_git_blobs(chemlib_src, unique_revs, "formalization.yaml")
        missing_revs: list[str] = []
        for rev, ctext in zip(unique_revs, c_blobs):
            if ctext is None:
                missing_revs.append(rev)
            else:
                chemlib_blobs_by_rev[rev] = ctext
        if missing_revs:
            raise RuntimeError(
                f"parse_growth: missing chemlib formalization.yaml blob(s) in {chemlib_src} "
                f"for locked rev(s): {', '.join(missing_revs[:10])}"
            )

    def compute_points(use_yaml_loader: bool) -> list[dict]:
        counter = _count_formalization_yaml_sets if use_yaml_loader else _count_formalization_fast_sets
        chemlib_cache: dict[str, tuple[int, int, set[str]]] = {}
        for rev, ctext in chemlib_blobs_by_rev.items():
            c_e, c_t, c_d = counter(ctext)
            if not use_yaml_loader and c_e == 0 and c_t == 0 and "proved" in ctext:
                c_e, c_t, c_d = _count_formalization_yaml_sets(ctext)
            chemlib_cache[rev] = (c_e, c_t, c_d)

        out_points: list[dict] = []
        for idx, ((sha, day), text) in enumerate(zip(commits, blobs)):
            if text is None:
                continue
            entries, theorems, dom_set = counter(text)
            if not use_yaml_loader and entries == 0 and theorems == 0 and "proved" in text:
                entries, theorems, dom_set = _count_formalization_yaml_sets(text)
            rev = post_split_revs.get(idx)
            if rev is not None:
                c_e, c_t, c_d = chemlib_cache[rev]
                entries += c_e
                theorems += c_t
                dom_set = dom_set | c_d
            out_points.append(
                {
                    "date": day,
                    "commit": sha[:7],
                    "entries": entries,
                    "theorems": theorems,
                    "domains": len(dom_set),
                }
            )
        return out_points

    points = compute_points(use_yaml_loader=False)
    if expected_head is not None:
        head_tuple = (
            (points[-1]["entries"], points[-1]["theorems"], points[-1]["domains"])
            if points
            else None
        )
        if head_tuple != expected_head:
            points = compute_points(use_yaml_loader=True)
            head_tuple = (
                (points[-1]["entries"], points[-1]["theorems"], points[-1]["domains"])
                if points
                else None
            )
            if head_tuple != expected_head:
                raise RuntimeError(
                    f"parse_growth: HEAD snapshot count mismatch "
                    f"(computed={head_tuple}, expected={expected_head})"
                )
    if not points:
        return []

    # Keep a separately identified preview out of historical day aggregation.
    preview = points.pop() if chemlib_preview_rev is not None else None

    # When calendar span exceeds 35 days, collapse to the final snapshot of each
    # active day first so daily endpoints are preserved before deduplication.
    try:
        span_days = (
            datetime.strptime(points[-1]["date"], "%Y-%m-%d")
            - datetime.strptime(points[0]["date"], "%Y-%m-%d")
        ).days
    except ValueError:
        span_days = 0

    if span_days > 35:
        by_day: dict[str, dict] = {}
        for pt in points:
            by_day[pt["date"]] = pt
        points = list(by_day.values())

    # Deduplicate consecutive identical (entries, theorems, domains), keeping
    # the first commit of each jump and retaining the latest commit only when
    # its date or counts differ from the previous retained snapshot.
    deduped: list[dict] = [points[0]]
    for pt in points[1:]:
        prev = deduped[-1]
        if (pt["entries"], pt["theorems"], pt["domains"]) != (
            prev["entries"],
            prev["theorems"],
            prev["domains"],
        ):
            deduped.append(pt)

    latest = points[-1]
    if deduped[-1]["date"] != latest["date"]:
        deduped.append(latest)

    if preview is not None:
        deduped.append({**preview, "chemlib_preview_rev": chemlib_preview_rev})
    return deduped
