"""Research archives, axioms, conjectures, open tasks and activity."""

from __future__ import annotations

import json
import re
from collections import Counter
from pathlib import Path

import yaml

from .config import (
    PAPERS_RELEASE_TAG,
    PAPER_PDF_ASSETS,
    PAPER_ZENODO_DOIS,
    PUBLISH_COMPANION_PAPERS,
    REPO_URL,
    STUDY_ZENODO_SUITES,
    _COMPANION_PAPER_ACTIVITY_RE,
    board_of,
)
from .expert_workbench import _mask_lean
from .sources import _github_url, _normalize_https_repo_url, _resolve_commit_sha, git
from .validation import _UniqueKeyLoader, _nonempty, _unique_json_object


def undisclosed_axioms(core_src: Path, core_root: str) -> int:
    """Axioms in the megatheorem registry that are still waiting to be discharged.

    chemlib v0.34.0 deleted the legacy `Chemlib/Megatheorems/` directory outright; a
    core checkout with no `Megatheorems/` directory has no pending axioms (returns 0).
    Otherwise fails closed (RuntimeError) if registry.yaml is missing, unreadable,
    invalid YAML, not a mapping, or lacks a list-typed `megatheorems` field.
    """
    legacy_dir = core_src / core_root / "Megatheorems"
    if not legacy_dir.exists():
        return 0
    registry = legacy_dir / "registry.yaml"
    if not registry.is_file():
        raise RuntimeError(f"Missing required megatheorem registry: {registry}")
    try:
        data = yaml.safe_load(registry.read_text(encoding="utf-8"))
    except (OSError, yaml.YAMLError) as exc:
        raise RuntimeError(f"Unable to read/parse megatheorem registry {registry}: {exc}") from exc
    if not isinstance(data, dict):
        raise RuntimeError(f"Invalid megatheorem registry (expected mapping): {registry}")
    items = data.get("megatheorems")
    if not isinstance(items, list):
        raise RuntimeError(
            f"Invalid megatheorem registry (missing or non-list 'megatheorems'): {registry}"
        )
    pending = 0
    for item in items:
        if not isinstance(item, dict):
            raise RuntimeError(
                f"Invalid entry in megatheorem registry {registry}: expected mapping, got {type(item).__name__}"
            )
        state = str(item.get("discharge_status", item.get("status", ""))).lower()
        if state not in {"discharged", "proved", "closed"}:
            pending += 1
    return pending


def parse_conjectures(
    src: Path,
    conj_zh: dict | None = None,
    research_src: Path | None = None,
) -> list[dict]:
    conj_zh = conj_zh or {}
    candidates: list[tuple[Path, str]] = []
    if research_src is not None:
        candidates.append(
            (research_src / "lean" / "Conjectures" / "README.md", "formalchem-research")
        )
    candidates.append((src / "Conjectures" / "README.md", "formalchem"))
    selected = next(((path, repo) for path, repo in candidates if path.is_file()), None)
    if selected is None:
        return []
    readme, source_repo = selected
    text = readme.read_text(encoding="utf-8")
    items: list[dict] = []
    domain = ""
    domains: list[str] = []
    in_backlog = False
    for line in text.splitlines():
        if line.startswith("## "):
            # The candidate backlog has been titled both "Candidate Conjecture
            # Backlog" and "Backlog (`candidate`)"; match either so a heading
            # rename in the library never silently empties this section.
            in_backlog = "Backlog" in line or "Candidate Conjecture" in line
            continue
        if not in_backlog:
            continue
        heading = re.match(r"^###\s+(.*)$", line)
        if heading:
            raw = heading.group(1)
            labels = re.findall(r"`([A-Za-z]+)`", raw)
            domains = labels or [re.sub(r"`", "", raw).split("—")[0].strip()]
            continue
        bullet = re.match(r"^-\s+\*\*(.+?)\*\*\s*(?:\(`([^`]+)`\))?\s*:?\s*(.*)$", line)
        if bullet:
            title, label, body = bullet.groups()
            clean_title = re.sub(r"[`*]", "", title).strip()
            zh = conj_zh.get(clean_title) or {}
            item = {
                "title": clean_title,
                "domain": domains[0],
                "domains": domains,
                "label": (label or "candidate").strip(),
                "body": re.sub(r"[`*]", "", body).strip(),
                "source_repo": source_repo,
            }
            if zh.get("title"):
                item["title_zh"] = zh["title"]
            if zh.get("body"):
                item["body_zh"] = zh["body"]
            items.append(item)
            continue
        # continuation lines of the previous bullet
        if items and line.startswith("  ") and line.strip():
            items[-1]["body"] = (items[-1]["body"] + " " + line.strip()).strip()
    return items


_YAML_COMMENT_ARTIFACT_RE = re.compile(r"\s+#.*$")


def _clean_scalar(value: object) -> str:
    """Normalize a task-board scalar and strip stray YAML comment artifacts.

    PyYAML already drops ` # ...` comments from plain scalars, but quoted or
    otherwise malformed unquoted values can carry a trailing comment fragment
    into the parsed string; strip it so titles, labels, and commands stay clean.
    """
    return _YAML_COMMENT_ARTIFACT_RE.sub("", str(value or "")).strip()


def load_open_tasks(src: Path, repo_url: str = REPO_URL) -> list[dict]:
    """Read FormalChem/roadmap/open_tasks.yaml; return claimable open tasks.

    Each task's `status` is preserved (defaulting to "open" when omitted), and
    tasks marked `completed` are excluded from the returned claimable list.
    Returns [] when the file is absent.
    """
    path = src / "roadmap" / "open_tasks.yaml"
    if not path.is_file():
        return []
    try:
        doc = yaml.load(path.read_text(encoding="utf-8"), Loader=_UniqueKeyLoader)
    except (OSError, yaml.YAMLError) as exc:
        raise RuntimeError(f"Unable to read/parse open tasks {path}: {exc}") from exc
    if doc is None:
        return []
    if isinstance(doc, list):
        raw_tasks = doc
    elif isinstance(doc, dict):
        raw_tasks = None
        for key in ("tasks", "open_tasks", "entries"):
            if key in doc:
                raw_tasks = doc[key]
                break
        if raw_tasks is None:
            raise RuntimeError(f"{path}: expected a tasks list or a top-level list")
    else:
        raise RuntimeError(f"{path}: expected a mapping or list")
    if not isinstance(raw_tasks, list):
        raise RuntimeError(f"{path}: 'tasks' must be a list")
    tasks: list[dict] = []
    seen_ids: set[str] = set()
    for raw in raw_tasks:
        if not isinstance(raw, dict):
            raise RuntimeError(f"{path}: task entries must be mappings")
        tid = raw.get("id")
        title = raw.get("title")
        domain = raw.get("domain")
        if not _nonempty(tid) or not _nonempty(title) or not _nonempty(domain):
            raise RuntimeError(f"{path}: task requires non-empty id, title, and domain")
        tid = _clean_scalar(tid)
        if not tid:
            raise RuntimeError(f"{path}: task requires non-empty id, title, and domain")
        if tid in seen_ids:
            raise RuntimeError(f"{path}: duplicate open task id {tid!r}")
        seen_ids.add(tid)
        status = _clean_scalar(raw.get("status")).lower() or "open"
        issue_number = raw.get("issue_number")
        if issue_number is not None:
            if type(issue_number) is not int or issue_number <= 0:
                raise RuntimeError(
                    f"{path}: issue_number must be a positive integer for task {tid!r}"
                )
        target_files = raw.get("target_files") or []
        labels = raw.get("labels") or []
        if isinstance(target_files, str):
            target_files = [target_files]
        if isinstance(labels, str):
            labels = [labels]
        if not isinstance(target_files, list) or not all(isinstance(x, str) and x.strip() for x in target_files):
            raise RuntimeError(f"{path}: invalid target_files for task {tid!r}")
        if not isinstance(labels, list) or not all(isinstance(x, str) and x.strip() for x in labels):
            raise RuntimeError(f"{path}: invalid labels for task {tid!r}")
        if status == "completed":
            continue
        for key in ("difficulty", "acceptance_command", "suggested_body"):
            if key in raw and raw[key] is not None and not isinstance(raw[key], str):
                raise RuntimeError(f"{path}: {key} must be a string for task {tid!r}")
        task = {
            "id": tid,
            "title": _clean_scalar(title),
            "domain": _clean_scalar(domain),
            "status": status,
            "difficulty": _clean_scalar(raw.get("difficulty")),
            "target_files": [_clean_scalar(x) for x in target_files if _clean_scalar(x)],
            "acceptance_command": _clean_scalar(raw.get("acceptance_command")),
            "labels": [_clean_scalar(x) for x in labels if _clean_scalar(x)],
            "suggested_body": str(raw.get("suggested_body") or "").strip(),
        }
        if issue_number is not None:
            task["issue_number"] = issue_number
            task["issue_url"] = f"{repo_url}/issues/{issue_number}"
        tasks.append(task)
    return tasks


_LEAN_PROOF = re.compile(
    r"^[ \t]*(?:@\[[^\]]*\][ \t]*)*"
    r"(?:(?:private|protected|public|noncomputable|unsafe)\s+)*"
    r"(?:theorem|lemma)\s+(«[^»]+»|[^\s:({\[]+)",
    re.MULTILINE,
)


def _inside(root: Path, value: str, *prefixes: Path) -> bool:
    if not _nonempty(value):
        return False
    path = Path(value)
    if path.is_absolute() or ".." in path.parts:
        return False
    resolved = (root / path).resolve()
    root = root.resolve()
    return any(
        path.is_relative_to(prefix) and resolved.is_relative_to(root / prefix)
        for prefix in prefixes
    )


def _study_declarations(root: Path, targets: list[str]) -> list[dict]:
    """Count overlapping targets once, using the outermost workspace as module root."""
    files = {}
    for target in sorted(map(Path, targets), key=lambda p: len(p.parts)):
        base = root / ("lean" if target.parts[0] == "lean" else target)
        for file in (root / target).rglob("*.lean"):
            if file.is_symlink() and not file.resolve().is_relative_to(root.resolve()):
                raise RuntimeError(f"Lean file outside research checkout: {file}")
            files.setdefault(file, base)
    blocks = []
    for file in sorted(files):
        names = _LEAN_PROOF.findall(_mask_lean(file.read_text(encoding="utf-8")))
        if names:
            module = ".".join(file.relative_to(files[file]).with_suffix("").parts)
            blocks.append({"module": module, "declarations": names})
    return blocks


def _study_entries(root: Path, registry: Path, doc: dict) -> list[dict]:
    """Join v2 study metadata to the audit registry before rendering the archive."""
    if doc.get("source_project") != "FormalChemResearch":
        raise RuntimeError(f"{registry}: expected source_project FormalChemResearch")
    audits = {}
    for audit in doc["entries"]:
        if not isinstance(audit, dict) or not all(
            _nonempty(audit.get(k)) for k in ("id", "path", "audit_module", "axioms")
        ):
            raise RuntimeError(f"{registry}: invalid audit entry {audit!r}")
        eid = audit["id"]
        if eid in audits:
            raise RuntimeError(f"{registry}: duplicate audit id {eid!r}")
        audit_path = "lean/" + audit["audit_module"].replace(".", "/") + ".lean"
        if audit["path"] != audit_path or not (root / audit_path).is_file():
            raise RuntimeError(f"{registry}: invalid audit path for {eid!r}")
        audits[eid] = audit

    path = registry.with_name("studies.json")
    try:
        data = json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=_unique_json_object)
    except (OSError, ValueError) as exc:
        raise RuntimeError(f"Unable to read/parse study registry {path}: {exc}") from exc
    if not isinstance(data, dict) or type(data.get("schema_version")) is not int or data["schema_version"] != 2:
        raise RuntimeError(f"{path}: expected schema_version 2")
    studies = data.get("studies")
    if not isinstance(studies, list) or not studies:
        raise RuntimeError(f"{path}: expected a non-empty studies list")

    entries = []
    seen = set()
    for study in studies:
        if not isinstance(study, dict):
            raise RuntimeError(f"{path}: study must be a mapping")
        for field in ("slug", "title", "domain", "summary", "audit_module", "lean_root",
                      "verification_level", "verify_cmd", "paper_pdf"):
            if not _nonempty(study.get(field)):
                raise RuntimeError(f"{path}: study missing non-empty {field!r}")
        slug = study["slug"]
        if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug) or slug in seen:
            raise RuntimeError(f"{path}: invalid or duplicate study slug {slug!r}")
        seen.add(slug)
        audit = audits.get(slug)
        if not audit or audit["audit_module"] != study["audit_module"]:
            raise RuntimeError(f"{path}: no matching audit for {slug!r}")
        if audit["axioms"] != "standard_only":
            raise RuntimeError(f"{registry}: expected standard_only axioms for {slug!r}")
        suite = Path("studies") / slug
        targets = study.get("lean_targets")
        if not isinstance(targets, list) or not targets:
            raise RuntimeError(f"{path}: missing lean_targets for {slug!r}")
        for target in targets:
            if not _inside(root, target, Path("lean"), suite) or not (root / target).is_dir():
                raise RuntimeError(f"{path}: invalid lean target for {slug!r}: {target!r}")
        if not any(Path(target) in Path(audit["path"]).parents for target in targets):
            raise RuntimeError(f"{path}: audit outside lean_targets for {slug!r}")
        pdf = study["paper_pdf"]
        if not _inside(root, pdf, suite) or not pdf.endswith(".pdf") or not (root / pdf).is_file():
            raise RuntimeError(f"{path}: invalid paper_pdf for {slug!r}")
        guide = study.get("zh_guide")
        if "zh_guide" in study and (not _inside(root, guide, suite) or not (root / guide).is_file()):
            raise RuntimeError(f"{path}: invalid zh_guide for {slug!r}")
        for field in ("tier", "paper_pages"):
            value = study.get(field)
            if field == "paper_pages" and value is None:
                continue
            if type(value) is not int or value <= 0:
                raise RuntimeError(f"{path}: invalid {field} for {slug!r}")
        entries.append({
            "id": slug, "path": targets[0], "title": study["title"], "domain": study["domain"],
            "kind": "paper", "status": "proved", "axioms": audit["axioms"],
            "notes": study["summary"], "paper_pdf": pdf, "paper_pages": study.get("paper_pages"),
            "zh_guide": guide,
            "verified_declarations": _study_declarations(root, targets),
        })
    missing = audits.keys() - seen - {"upstream-audit", "common"}
    if missing:
        raise RuntimeError(f"{path}: missing studies for {sorted(missing)}")
    return entries


def load_research_archive(
    research_src: Path,
    research_repo_url: str,
    entry_zh: dict | None = None,
    include_companion_papers: bool = PUBLISH_COMPANION_PAPERS,
) -> dict:
    """Read FormalChem-Research/registry/formalization.yaml into a companion archive.

    The audited core+platform catalog stays in catalog["entries"]; research entries
    are kept separately so entry ownership and main-library accounting never collide.
    """
    entry_zh = entry_zh or {}
    registry = research_src / "registry" / "formalization.yaml"
    if not registry.is_file():
        raise RuntimeError(f"Missing research registry at {registry}")
    repo_url = _normalize_https_repo_url(research_repo_url, "FormalChem-Research")
    full_sha, short_sha = _resolve_commit_sha(research_src, "FormalChem-Research")
    try:
        doc = yaml.load(registry.read_text(encoding="utf-8"), Loader=_UniqueKeyLoader)
    except (OSError, yaml.YAMLError) as exc:
        raise RuntimeError(f"Unable to read/parse research registry {registry}: {exc}") from exc
    if not isinstance(doc, dict) or not isinstance(doc.get("entries"), list):
        raise RuntimeError(f"{registry}: expected mapping with an entries list")

    version = doc.get("schema_version", 1)
    if type(version) is not int or version not in (1, 2):
        raise RuntimeError(f"{registry}: unsupported schema_version {version!r}")
    raw_entries = _study_entries(research_src, registry, doc) if version == 2 else doc["entries"]
    entries: list[dict] = []
    seen_ids: set[str] = set()
    matched_pdfs: set[str] = set()
    matched_dois: set[str] = set()
    for raw in raw_entries:
        if not isinstance(raw, dict):
            raise RuntimeError(f"{registry}: entries must be mappings")
        for field in ("id", "title", "domain", "kind", "path", "status", "axioms"):
            if not _nonempty(raw.get(field)):
                raise RuntimeError(f"{registry}: entry missing non-empty {field!r}")
        eid = raw["id"].strip()
        if eid in seen_ids:
            raise RuntimeError(f"{registry}: duplicate research entry id {eid!r}")
        seen_ids.add(eid)

        path = raw["path"].strip().rstrip("/")
        proved = raw["status"] == "proved"
        entry_fs = research_src / path
        if proved and not entry_fs.exists():
            raise RuntimeError(
                f"Proved research entry {eid!r} path does not exist in {research_src}: {path}"
            )
        url_kind: str | None = None
        if proved or entry_fs.exists():
            url_kind = "tree" if entry_fs.is_dir() else "blob"

        decls = []
        count = 0
        for block in raw.get("verified_declarations") or []:
            if not isinstance(block, dict):
                raise RuntimeError(f"{registry}: invalid verified_declarations block in {eid!r}")
            names = list(block.get("declarations") or [])
            count += len(names)
            decls.append({"module": block.get("module", ""), "declarations": names})

        zh = entry_zh.get(eid) or {}
        record = {
            "id": eid,
            "title": raw["title"],
            "domain": raw["domain"],
            "kind": raw["kind"],
            "source_repo": "formalchem-research",
            "path": path,
            "status": raw["status"],
            "axioms": raw["axioms"],
            "notes": raw.get("notes", ""),
            "proved": proved,
            "board": board_of(raw["kind"], raw["status"]),
            "theorems": count if proved else 0,
            "declarations": decls if proved else [],
        }
        if url_kind is not None:
            record["url"] = _github_url(repo_url, full_sha, url_kind, path)
        if zh.get("title"):
            record["title_zh"] = zh["title"]
        if zh.get("notes"):
            record["notes_zh"] = zh["notes"]

        suite = research_src / "studies" / eid if version == 2 else entry_fs
        if suite.is_dir():
            for field, filename in (
                ("suite_readme_url", "README.md"),
                ("suite_readme_zh_url", "README.zh-CN.md"),
                ("derivation_url", "DERIVATION.md"),
            ):
                candidate = suite / filename
                if candidate.is_file():
                    record[field] = _github_url(
                        repo_url, full_sha, "blob", candidate.relative_to(research_src).as_posix()
                    )

        if version == 2 and raw["zh_guide"]:
            record["suite_readme_zh_url"] = _github_url(repo_url, full_sha, "blob", raw["zh_guide"])

        if include_companion_papers and version == 2:
            record["paper_pdf_url"] = _github_url(repo_url, full_sha, "blob", raw["paper_pdf"])
            if (pages := raw["paper_pages"]) is not None:
                record["paper_pages"] = pages
            if eid in STUDY_ZENODO_SUITES:
                doi = PAPER_ZENODO_DOIS.get(STUDY_ZENODO_SUITES[eid])
                if not _nonempty(doi):
                    raise RuntimeError(f"Missing Zenodo DOI for {eid!r}")
                matched_dois.add(eid)
                record["paper_doi"] = doi
                record["paper_doi_url"] = f"https://doi.org/{doi}"
        elif include_companion_papers:
            # PAPER_PDF_ASSETS / PAPER_ZENODO_DOIS are keyed on repository-relative
            # suite paths (e.g. "Conjectures/Mohar"); research entries live under lean/.
            norm_path = path[len("lean/"):] if path.startswith("lean/") else path
            if proved and norm_path in PAPER_PDF_ASSETS and entry_fs.is_dir():
                filename, pages = PAPER_PDF_ASSETS[norm_path]
                record["paper_pdf_url"] = (
                    f"{REPO_URL}/releases/download/{PAPERS_RELEASE_TAG}/{filename}"
                )
                record["paper_pages"] = pages
                matched_pdfs.add(norm_path)
            if proved and norm_path in PAPER_ZENODO_DOIS:
                doi = PAPER_ZENODO_DOIS[norm_path]
                record["paper_doi"] = doi
                record["paper_doi_url"] = f"https://doi.org/{doi}"
                matched_dois.add(norm_path)

        entries.append(record)

    if include_companion_papers and version == 2:
        missing_dois = sorted(STUDY_ZENODO_SUITES.keys() - matched_dois)
        if missing_dois:
            raise RuntimeError("Unmatched STUDY_ZENODO_SUITES: " + ", ".join(missing_dois))

    if include_companion_papers and version == 1:
        missing_pdfs = sorted(set(PAPER_PDF_ASSETS) - matched_pdfs)
        if missing_pdfs:
            raise RuntimeError(
                "PAPER_PDF_ASSETS entries did not match proved research suites: "
                + ", ".join(missing_pdfs)
            )
        missing_dois = sorted(set(PAPER_ZENODO_DOIS) - matched_dois)
        if missing_dois:
            raise RuntimeError(
                "PAPER_ZENODO_DOIS entries did not match proved research suites: "
                + ", ".join(missing_dois)
            )

    kinds = Counter(e["kind"] for e in entries)
    statuses = Counter(e["status"] for e in entries)
    summary = {
        "schema_version": version,
        "repo": "FormalChem/FormalChem-Research",
        "repo_url": repo_url,
        "commit": full_sha,
        "commit_short": short_sha,
        "entries_count": len(entries),
        "papers_count": kinds.get("paper", 0),
        "conjectures_count": kinds.get("conjecture", 0),
        "comparators_count": kinds.get("comparator", 0),
        "proved_count": statuses.get("proved", 0),
        "statement_audited_count": statuses.get("statement_audited", 0),
        "declarations_count": sum(e["theorems"] for e in entries),
    }
    return {
        "entries": entries,
        "summary": summary,
        "commit": full_sha,
        "commit_short": short_sha,
        "repo_url": repo_url,
    }


def parse_activity(
    src: Path,
    limit: int = 8,
    *,
    include_companion_papers: bool = PUBLISH_COMPANION_PAPERS,
) -> list[dict]:
    # Merge commits say nothing a reader can use, and their subjects carry
    # branch names and account handles. Only real changes belong in the feed.
    fetch_limit = limit if include_companion_papers else max(limit * 5, 40)
    raw = git(src, "log", "--no-merges", f"-{fetch_limit}", "--date=short",
              "--pretty=format:%ad|%h|%s")
    out = []
    for line in raw.splitlines():
        parts = line.split("|", 2)
        if len(parts) == 3:
            subject = parts[2]
            if not include_companion_papers and _COMPANION_PAPER_ACTIVITY_RE.search(subject):
                continue
            out.append({"date": parts[0], "sha": parts[1], "subject": subject})
            if len(out) >= limit:
                break
    return out
