"""Assemble catalog entries, indexes and statistics across library checkouts."""

from __future__ import annotations

from collections import Counter, defaultdict
from pathlib import Path

import yaml

from .config import (
    DISPLAY,
    DOMAIN_SCOPE,
    GROUPS,
    INFRASTRUCTURE,
    LABEL_ZH,
    MONOGRAM,
    PAPERS_RELEASE_TAG,
    PAPER_PDF_ASSETS,
    PAPER_ZENODO_DOIS,
    PUBLISH_COMPANION_PAPERS,
    REPO_URL,
    ROADMAP,
    SCOPE_ZH,
    _FULL_SHA_RE,
    board_of,
)
from .examples import detect_community_docs
from .research import undisclosed_axioms
from .sources import _github_url, detect_library_roots, detect_package_name, git
from .validation import _DERIVATION_DEPTHS


def load_domain_catalog(
    src: Path,
    translations: dict | None = None,
    *,
    repo_url: str = REPO_URL,
    commit_sha: str,
) -> tuple[dict, dict, dict]:
    """Read catalog/domains/<Domain>.yaml when the library ships them.

    These files describe the full-chemistry target: modules that are specified
    but not yet claimed. They are a separate data source from formalization.yaml
    on purpose, so an unclaimed module can never be mistaken for a proved one.

    Returns the summary rows the board lists, plus the statements keyed by id.
    The statements are a third of a megabyte of prose that is only worth sending
    to a reader who opened one row, so they travel as their own file.
    """
    base = src / "catalog" / "domains"
    empty = {"available": False, "entries": [], "domains": [], "layers": []}
    if not base.is_dir():
        return empty, {}, {}

    rows = []
    statements_en = {}
    statements_zh = {}
    sources = {}
    layer_names = {}
    # The layer number and its display name are declared once per file, so the
    # first file seen for a layer is the authority for both.
    domain_layer = {}
    layer_owner = {}
    for path in sorted(base.glob("*.yaml")):
        try:
            doc = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
        except yaml.YAMLError:
            continue
        if not isinstance(doc, dict):
            continue
        domain = doc.get("domain") or path.stem
        sources[domain] = _github_url(
            repo_url, commit_sha, "blob", f"catalog/domains/{path.name}"
        )
        layer = doc.get("layer")
        layer_names[domain] = doc.get("layer_name", "")
        domain_layer.setdefault(domain, layer)
        if layer is not None:
            layer_owner.setdefault(layer, domain)
        for item in doc.get("entries") or []:
            if not isinstance(item, dict):
                continue
            entry_id = item.get("id", "")
            key_theorems = list(item.get("key_theorems") or [])
            zh = (translations or {}).get(entry_id) or {}
            row = {
                "id": entry_id,
                "title": item.get("title", ""),
                "domain": domain,
                "layer": layer,
                "difficulty": item.get("difficulty", ""),
                "target_path": item.get("target_path", ""),
                "reference": item.get("primary_reference", ""),
                "statements": len(key_theorems),
                "prerequisites": len(item.get("prerequisites") or []),
            }
            if zh.get("title"):
                row["title_zh"] = zh["title"]
            if item.get("derivation_depth") in _DERIVATION_DEPTHS:
                row["derivation_depth"] = item["derivation_depth"]
            rows.append(row)

            # The statements split by language so a reader downloads one tongue,
            # not both. Prerequisites are Lean module paths, identical in either,
            # so they ride along in both files. The Chinese file holds only the
            # targets actually translated; a gap there falls back to English.
            prerequisites = list(item.get("prerequisites") or [])
            statements_en[entry_id] = {
                "key_theorems": key_theorems,
                "scope_notes": item.get("scope_notes", ""),
                "prerequisites": prerequisites,
            }
            if zh.get("key_theorems"):
                statements_zh[entry_id] = {
                    "key_theorems": list(zh["key_theorems"]),
                    "scope_notes": zh.get("scope_notes", ""),
                    "prerequisites": prerequisites,
                }

    counts = Counter(r["domain"] for r in rows)
    domains = [
        {
            "name": name,
            "label": DISPLAY.get(name, name),
            "label_zh": LABEL_ZH.get(name, name),
            "layer": domain_layer[name],
            "layer_name": layer_names.get(name, ""),
            "entries": n,
            "url": sources.get(name, ""),
        }
        for name, n in sorted(counts.items())
    ]
    layer_counts = Counter(r["layer"] for r in rows if r["layer"] is not None)
    domain_counts = defaultdict(int)
    for r in rows:
        if r["layer"] is not None:
            domain_counts[r["layer"]] += 1
    layers = [
        {
            "layer": key,
            "name": layer_names.get(layer_owner[key], ""),
            "entries": layer_counts[key],
            "domains": len({r["domain"] for r in rows if r["layer"] == key}),
        }
        for key in sorted(layer_counts)
    ]
    return {
        "available": bool(rows),
        "entries": rows,
        "domains": domains,
        "layers": layers,
    }, statements_en, statements_zh


def entry_records(
    src: Path,
    data: dict,
    entry_zh: dict | None = None,
    *,
    repo_url: str = REPO_URL,
    commit_sha: str,
    source_repo: str | None = None,
    include_companion_papers: bool = PUBLISH_COMPANION_PAPERS,
    check_companion_assets: bool = True,
) -> list[dict]:
    """One payload row per formalization.yaml entry, carrying its board."""
    entry_zh = entry_zh or {}
    entries = []
    matched_pdfs: set[str] = set()
    matched_dois: set[str] = set()
    for raw in data["entries"]:
        decls = []
        count = 0
        for block in raw.get("verified_declarations", []):
            names = list(block.get("declarations", []))
            count += len(names)
            decls.append({"module": block.get("module", ""), "declarations": names})
        path = raw["path"]
        proved = raw["status"] == "proved"
        entry_fs = src / path
        url_kind: str | None = None
        if proved:
            if not entry_fs.exists():
                raise RuntimeError(
                    f"Proved entry {raw['id']!r} path does not exist in {src}: {path}"
                )
            url_kind = "tree" if entry_fs.is_dir() else "blob"
        elif entry_fs.exists():
            url_kind = "tree" if entry_fs.is_dir() else "blob"

        zh = entry_zh.get(raw["id"]) or {}
        record = {
            "id": raw["id"],
            "title": raw["title"],
            "domain": raw["domain"],
            "kind": raw["kind"],
            "path": path,
            "status": raw["status"],
            "axioms": raw["axioms"],
            "notes": raw.get("notes", ""),
            "proved": proved,
            "board": board_of(raw["kind"], raw["status"]),
            # Only status: proved entries carry audited declarations; anything
            # planned or in progress must never inflate the counters.
            "theorems": count if proved else 0,
            "declarations": decls if proved else [],
        }
        if url_kind is not None:
            record["url"] = _github_url(repo_url, commit_sha, url_kind, path)
        if source_repo is not None:
            record["source_repo"] = source_repo
        raw_canonical_id = raw.get("canonical_id")
        if isinstance(raw_canonical_id, str) and raw_canonical_id.strip():
            record["canonical_id"] = raw_canonical_id.strip()
        if raw.get("tier"):
            record["tier"] = raw["tier"]
        if zh.get("title"):
            record["title_zh"] = zh["title"]
        if zh.get("notes"):
            record["notes_zh"] = zh["notes"]

        norm_path = path.rstrip("/")
        if entry_fs.is_dir():
            if include_companion_papers:
                tex_file = entry_fs / "paper" / "main.tex"
                if tex_file.is_file():
                    rel_tex = tex_file.relative_to(src).as_posix()
                    record["paper_tex_url"] = _github_url(repo_url, commit_sha, "blob", rel_tex)
                    if proved and norm_path in PAPER_PDF_ASSETS:
                        filename, pages = PAPER_PDF_ASSETS[norm_path]
                        record["paper_pdf_url"] = (
                            f"{repo_url}/releases/download/{PAPERS_RELEASE_TAG}/{filename}"
                        )
                        record["paper_pages"] = pages
                        matched_pdfs.add(norm_path)
                if proved and norm_path in PAPER_ZENODO_DOIS:
                    doi = PAPER_ZENODO_DOIS[norm_path]
                    record["paper_doi"] = doi
                    record["paper_doi_url"] = f"https://doi.org/{doi}"
                    matched_dois.add(norm_path)
                in_tree_pdf = entry_fs / "paper" / "main.pdf"
                if in_tree_pdf.is_file() and "paper_pdf_url" not in record:
                    rel_pdf = in_tree_pdf.relative_to(src).as_posix()
                    record["in_tree_pdf_url"] = _github_url(repo_url, commit_sha, "blob", rel_pdf)
            deriv_file = entry_fs / "DERIVATION.md"
            if deriv_file.is_file():
                rel_deriv = deriv_file.relative_to(src).as_posix()
                record["derivation_url"] = _github_url(repo_url, commit_sha, "blob", rel_deriv)
            readme_file = entry_fs / "README.md"
            if readme_file.is_file():
                rel_readme = readme_file.relative_to(src).as_posix()
                record["suite_readme_url"] = _github_url(repo_url, commit_sha, "blob", rel_readme)
            readme_zh_file = entry_fs / "README.zh-CN.md"
            if readme_zh_file.is_file():
                rel_readme_zh = readme_zh_file.relative_to(src).as_posix()
                record["suite_readme_zh_url"] = _github_url(
                    repo_url, commit_sha, "blob", rel_readme_zh
                )

        entries.append(record)
    if include_companion_papers and check_companion_assets:
        missing_pdfs = sorted(set(PAPER_PDF_ASSETS) - matched_pdfs)
        if missing_pdfs:
            raise RuntimeError(
                "PAPER_PDF_ASSETS entries did not match proved suites with paper/main.tex: "
                + ", ".join(missing_pdfs)
            )
        missing_dois = sorted(set(PAPER_ZENODO_DOIS) - matched_dois)
        if missing_dois:
            raise RuntimeError(
                "PAPER_ZENODO_DOIS entries did not match proved suites: "
                + ", ".join(missing_dois)
            )
    return entries


def domain_rows(declared: list[str], entries: list[dict]) -> list[dict]:
    """Per-domain totals. Only proved entries count: an open domain reads as
    open, not as a domain with zero theorems."""
    rows = []
    for name in declared:
        proved = [e for e in entries if e["domain"] == name and e["proved"]]
        rows.append(
            {
                "name": name,
                "label": DISPLAY.get(name, name),
                "label_zh": LABEL_ZH.get(name, name),
                "scope": DOMAIN_SCOPE.get(name, ""),
                "scope_zh": SCOPE_ZH.get(name, ""),
                "monogram": MONOGRAM.get(name, name[:2]),
                "kind": "infrastructure" if name in INFRASTRUCTURE else "scientific",
                "entries": len(proved),
                "theorems": sum(e["theorems"] for e in proved),
                "state": "live" if proved else "open",
            }
        )
    return rows


def declaration_index(entries: list[dict]) -> list[dict]:
    return [
        {
            "name": n,
            "short": n.rsplit(".", 1)[-1],
            "module": block["module"],
            "entry": e["id"],
            "domain": e["domain"],
            "kind": e["kind"],
        }
        for e in entries if e["proved"]
        for block in e["declarations"]
        for n in block["declarations"]
    ]


def group_rows(domains: list[dict]) -> list[dict]:
    """Roll the declared namespaces up into the four presentation layers."""
    by_name = {d["name"]: d for d in domains}
    rows = []
    for gid, members in GROUPS.items():
        group = [by_name[m] for m in members if m in by_name]
        rows.append(
            {
                "id": gid,
                "members": [d["name"] for d in group],
                "domains": len(group),
                "theorems": sum(d["theorems"] for d in group),
                "entries": sum(d["entries"] for d in group),
                "live": sum(1 for d in group if d["state"] == "live"),
            }
        )
    return rows


def board_rows(entries: list[dict]) -> list[dict]:
    rows = []
    for bid, bucket, group in (
        ("proved", "proved", "foundation"),
        ("bricks", "bricks", "foundation"),
        ("challenges", "challenges", "foundation"),
        ("conjectures", "conjectures", "problems"),
    ):
        on_board = [e for e in entries if e["board"] == bucket]
        rows.append(
            {
                "id": bid,
                "group": group,
                "entries": len(on_board),
                "theorems": sum(e["theorems"] for e in on_board),
                "domains": len({e["domain"] for e in on_board}),
            }
        )
    return rows


def stats_of(
    core_src: Path,
    core_root: str,
    entries: list[dict],
    domains: list[dict],
    *,
    include_companion_papers: bool = PUBLISH_COMPANION_PAPERS,
) -> dict:
    scientific = [d for d in domains if d["kind"] == "scientific"]
    stats: dict = {
        "theorems": sum(e["theorems"] for e in entries),
        "entries": sum(1 for e in entries if e["proved"]),
        "all_entries": len(entries),
        "domains": len(domains),
        "scientific_domains": len(scientific),
        "scientific_live": sum(1 for d in scientific if d["state"] == "live"),
        "planned_scientific": sum(1 for d in scientific if d["state"] == "open"),
        "paper_entries": sum(1 for e in entries if e["kind"] == "paper" and e["proved"]),
        "extra_axioms": undisclosed_axioms(core_src, core_root),
        "bricks": sum(1 for e in entries if e["board"] == "bricks"),
        "challenges": sum(1 for e in entries if e["board"] == "challenges"),
        "open_conjectures": sum(1 for e in entries if e["board"] == "conjectures"),
    }
    if include_companion_papers:
        stats["companion_pdfs"] = sum(1 for e in entries if e.get("paper_pdf_url"))
        stats["zenodo_dois"] = sum(1 for e in entries if e.get("paper_doi_url"))
    return stats


def _assert_no_dual_repo_collisions(
    chemlib_src: Path,
    platform_src: Path,
    entries: list[dict],
) -> None:
    """Fail closed if entry IDs, proved declaration FQNs, or relative Lean module
    paths collide across chemlib and FormalChem."""
    seen_ids: set[str] = set()
    dup_ids: list[str] = []
    seen_fqns: set[str] = set()
    dup_fqns: list[str] = []
    for entry in entries:
        eid = entry["id"]
        if eid in seen_ids:
            dup_ids.append(eid)
        else:
            seen_ids.add(eid)
        if entry.get("proved"):
            for block in entry.get("declarations") or []:
                for fqn in block.get("declarations") or []:
                    if fqn in seen_fqns:
                        dup_fqns.append(fqn)
                    else:
                        seen_fqns.add(fqn)
    if dup_ids:
        raise RuntimeError(
            "Duplicate entry IDs across chemlib and FormalChem: "
            + ", ".join(sorted(set(dup_ids))[:10])
        )
    if dup_fqns:
        raise RuntimeError(
            "Duplicate proved declaration FQNs across chemlib and FormalChem: "
            + ", ".join(sorted(set(dup_fqns))[:10])
        )

    chemlib_dir = chemlib_src / "Chemlib"
    formalchem_dir = platform_src / "FormalChem"
    chemlib_rel = {
        p.relative_to(chemlib_dir).as_posix() for p in chemlib_dir.rglob("*.lean")
    }
    formalchem_rel = {
        p.relative_to(formalchem_dir).as_posix() for p in formalchem_dir.rglob("*.lean")
    }
    overlap = sorted(chemlib_rel & formalchem_rel)
    if overlap:
        raise RuntimeError(
            "Duplicate relative .lean paths across Chemlib/ and FormalChem/: "
            + ", ".join(overlap[:10])
        )


def load_catalog(
    src: Path,
    translations: dict | None = None,
    entry_zh: dict | None = None,
    *,
    platform_data: dict,
    topology: str,
    repo_url: str,
    platform_full_sha: str,
    chemlib_src: Path | None = None,
    chemlib_data: dict | None = None,
    chemlib_repo_url: str | None = None,
    chemlib_full_sha: str | None = None,
    chemlib_short: str | None = None,
    manifest_chemlib: dict | None = None,
    include_companion_papers: bool = PUBLISH_COMPANION_PAPERS,
) -> tuple[dict, dict, dict, dict[str, set[str]]]:
    is_dual = topology == "dual_repo"
    if is_dual:
        assert (
            chemlib_src is not None
            and chemlib_data is not None
            and chemlib_repo_url is not None
            and chemlib_full_sha is not None
            and chemlib_short is not None
            and manifest_chemlib is not None
        )
        chemlib_entries = entry_records(
            chemlib_src,
            chemlib_data,
            entry_zh,
            repo_url=chemlib_repo_url,
            commit_sha=chemlib_full_sha,
            source_repo="chemlib",
            include_companion_papers=include_companion_papers,
            check_companion_assets=False,
        )
        platform_entries = entry_records(
            src,
            platform_data,
            entry_zh,
            repo_url=repo_url,
            commit_sha=platform_full_sha,
            source_repo="formalchem",
            include_companion_papers=include_companion_papers,
            check_companion_assets=False,
        )
        entries = chemlib_entries + platform_entries
        _assert_no_dual_repo_collisions(chemlib_src, src, entries)

        declared_domains = list(platform_data["domains"])
        seen_domains = set(declared_domains)
        for dom in chemlib_data.get("domains") or []:
            if dom not in seen_domains:
                declared_domains.append(dom)
                seen_domains.add(dom)
        core_src = chemlib_src
        core_root = "Chemlib"
        proved_ids = {
            "chemlib": {e["id"] for e in chemlib_entries if e["proved"]},
            "formalchem": {e["id"] for e in platform_entries if e["proved"]},
        }
    else:
        entries = entry_records(
            src,
            platform_data,
            entry_zh,
            repo_url=repo_url,
            commit_sha=platform_full_sha,
            source_repo=None,
            include_companion_papers=include_companion_papers,
            check_companion_assets=include_companion_papers,
        )
        declared_domains = list(platform_data["domains"])
        core_src = src
        core_root = "ChemPaperLib"
        proved_ids = {
            "formalchem": {e["id"] for e in entries if e["proved"]},
        }

    domains = domain_rows(declared_domains, entries)
    domain_catalog, statements_en, statements_zh = load_domain_catalog(
        src, translations, repo_url=repo_url, commit_sha=platform_full_sha
    )
    payload: dict = {
        "topology": topology,
        "project": platform_data.get("project", "FormalChem"),
        "library": platform_data.get("core_library", "ChemPaperLib"),
        "package_name": detect_package_name(src, platform_data.get("project", "FormalChem")),
        "license": platform_data.get("license", "Apache-2.0"),
        "lean": platform_data.get("lean_version", ""),
        "toolchain": platform_data.get("toolchain", ""),
        "repo": repo_url,
    }
    if platform_data.get("alpha_library"):
        payload["alpha_library"] = platform_data["alpha_library"]
    if is_dual:
        assert (
            chemlib_src is not None
            and chemlib_data is not None
            and chemlib_repo_url is not None
            and chemlib_full_sha is not None
            and chemlib_short is not None
            and manifest_chemlib is not None
        )
        chemlib_proved_entries = [
            e for e in entries if e.get("source_repo") == "chemlib" and e["proved"]
        ]
        manifest_input_rev = manifest_chemlib["inputRev"]
        if _FULL_SHA_RE.fullmatch(manifest_input_rev):
            # Use the exact selected checkout for both locked and preview builds.
            upstream_rev = chemlib_full_sha
        else:
            # Release tag: dereference in local chemlib checkout. If present and
            # mismatched, fail closed; if tag is not fetched locally, emit the
            # verified exact commit SHA so install snippets never point to an
            # unverified ref.
            tag_target = git(
                chemlib_src,
                "rev-parse",
                "--verify",
                "--quiet",
                f"refs/tags/{manifest_input_rev}^{{commit}}",
            ).lower()
            if tag_target:
                if tag_target != manifest_chemlib["rev"]:
                    raise RuntimeError(
                        f"chemlib release tag {manifest_input_rev!r} resolves to {tag_target}, "
                        f"expected locked commit {manifest_chemlib['rev']}"
                    )
                upstream_rev = manifest_input_rev
            else:
                upstream_rev = chemlib_full_sha
        payload["upstream_core"] = {
            "repo": chemlib_repo_url,
            "package_name": detect_package_name(
                chemlib_src, chemlib_data.get("project", "chemlib")
            ),
            "library": chemlib_data.get("core_library", "Chemlib"),
            "rev": upstream_rev,
            "commit": chemlib_short,
            "commit_full": chemlib_full_sha,
            "entries": len(chemlib_proved_entries),
            "theorems": sum(e["theorems"] for e in chemlib_proved_entries),
        }
        if chemlib_full_sha != manifest_chemlib["rev"]:
            payload["upstream_core"].update(
                rev=chemlib_full_sha, preview=True, locked_rev=manifest_chemlib["rev"]
            )
    if include_companion_papers:
        payload["papers_release_url"] = f"{repo_url}/releases/tag/{PAPERS_RELEASE_TAG}"
    if (src / "docs" / "ASSUMPTION_LEDGER.md").is_file():
        payload["assumption_ledger_url"] = _github_url(
            repo_url, platform_full_sha, "blob", "docs/ASSUMPTION_LEDGER.md"
        )
    if (src / "docs" / "zh-CN" / "ASSUMPTION_LEDGER.md").is_file():
        payload["assumption_ledger_zh_url"] = _github_url(
            repo_url, platform_full_sha, "blob", "docs/zh-CN/ASSUMPTION_LEDGER.md"
        )
    if is_dual:
        assert chemlib_src is not None and chemlib_repo_url is not None and chemlib_full_sha is not None
        if (chemlib_src / "docs" / "ASSUMPTION_LEDGER.md").is_file():
            payload["chemlib_assumption_ledger_url"] = _github_url(
                chemlib_repo_url, chemlib_full_sha, "blob", "docs/ASSUMPTION_LEDGER.md"
            )
        if (chemlib_src / "docs" / "zh-CN" / "ASSUMPTION_LEDGER.md").is_file():
            payload["chemlib_assumption_ledger_zh_url"] = _github_url(
                chemlib_repo_url, chemlib_full_sha, "blob", "docs/zh-CN/ASSUMPTION_LEDGER.md"
            )

    if is_dual:
        assert chemlib_src is not None and chemlib_data is not None
        chemlib_roots = detect_library_roots(
            chemlib_src,
            chemlib_data.get("core_library", "Chemlib"),
            exclude_script_libs=True,
        )
        platform_roots = detect_library_roots(src, payload["library"])
        merged_roots: list[str] = []
        seen_roots: set[str] = set()
        for root in chemlib_roots + platform_roots:
            if root not in seen_roots:
                seen_roots.add(root)
                merged_roots.append(root)
        payload["library_roots"] = merged_roots
    else:
        payload["library_roots"] = detect_library_roots(src, payload["library"])

    community_docs = detect_community_docs(
        src,
        repo_url=repo_url,
        commit_sha=platform_full_sha,
        include_companion_papers=include_companion_papers,
    )
    if community_docs:
        payload["community_docs"] = community_docs
    payload.update(
        {
            "entries": entries,
            "domains": domains,
            "groups": group_rows(domains),
            "boards": board_rows(entries),
            "roadmap": ROADMAP,
            "catalog": domain_catalog,
            "declarations": declaration_index(entries),
            "stats": stats_of(
                core_src,
                core_root,
                entries,
                domains,
                include_companion_papers=include_companion_papers,
            ),
        }
    )
    return payload, statements_en, statements_zh, proved_ids
