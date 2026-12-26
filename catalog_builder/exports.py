"""Serialize public contracts, build data and lazy-loaded portal indexes."""

from __future__ import annotations

import json
from pathlib import Path

from .atlas import build_indexes
from .config import PUBLISH_COMPANION_PAPERS
from .expert_workbench import write_expert_review_pack


def build_public_exports(
    catalog: dict, *, include_companion_papers: bool = PUBLISH_COMPANION_PAPERS
) -> tuple[dict, dict]:
    """Build compact human-readable public JSON exports for downloads."""
    summary: dict = {
        "project": catalog["project"],
        "repo": catalog["repo"],
        "license": catalog["license"],
        "lean": catalog["lean"],
        "toolchain": catalog["toolchain"],
        "source_commit": catalog["source_commit"],
        "generated": catalog["generated"],
        "stats": catalog["stats"],
    }
    if "topology" in catalog:
        summary["topology"] = catalog["topology"]
    if "source_commit_full" in catalog:
        summary["source_commit_full"] = catalog["source_commit_full"]
    if "upstream_core" in catalog:
        summary["upstream_core"] = catalog["upstream_core"]
    if "premise_audit" in catalog:
        summary["premise_audit"] = catalog["premise_audit"]
    if "semantic_audit" in catalog:
        summary["semantic_audit"] = catalog["semantic_audit"]
    if "community_docs" in catalog:
        summary["community_docs"] = catalog["community_docs"]
    if "library_roots" in catalog:
        summary["library_roots"] = catalog["library_roots"]
    if "package_name" in catalog:
        summary["package_name"] = catalog["package_name"]
    if "alpha_library" in catalog:
        summary["alpha_library"] = catalog["alpha_library"]
    summary["domains"] = [
        {
            "name": d["name"],
            "kind": d["kind"],
            "live": d["state"] == "live",
            "entries": d["entries"],
            "theorems": d["theorems"],
        }
        for d in catalog["domains"]
    ]
    if include_companion_papers:
        summary["companion_papers"] = [
            {
                "id": e["id"],
                "title": e["title"],
                "domain": e["domain"],
                "theorems": e["theorems"],
                "pdf_url": e.get("paper_pdf_url"),
                "pdf_pages": e.get("paper_pages"),
                "doi": e.get("paper_doi"),
                "doi_url": e.get("paper_doi_url"),
                "derivation_url": e.get("derivation_url"),
            }
            for e in (
                catalog["research_entries"]
                if "research_entries" in catalog
                else catalog["entries"]
            )
            if e.get("proved")
            and (e.get("paper_pdf_url") or e.get("paper_doi_url") or e.get("derivation_url"))
        ]

    growth_export: dict = {
        "project": catalog["project"],
        "repo": catalog["repo"],
        "source_commit": catalog["source_commit"],
        "generated": catalog["generated"],
        "series": catalog.get("growth") or [],
    }
    if "source_commit_full" in catalog:
        growth_export["source_commit_full"] = catalog["source_commit_full"]
    return summary, growth_export


def write(path: Path, data: dict | list) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    path.write_text(text, encoding="utf-8")
    return path.stat().st_size


def write_pretty(path: Path, data: dict) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    path.write_text(text, encoding="utf-8")
    return path.stat().st_size


_INDEX_FIELDS = (
    "id", "title", "title_zh", "domain", "kind", "source_repo", "path", "status",
    "proved", "board", "theorems", "derivation_depth", "url", "notes", "notes_zh",
)


def write_indexes(directory: Path, catalog: dict, texts: dict[str, dict]) -> None:
    rows = []
    search = {}
    for entry in catalog["entries"]:
        blocks = entry["declarations"]
        audit = entry.get("semantic_audit") or {}
        caveats = list(dict.fromkeys(
            c.strip()
            for c in [*(entry.get("caveats") or []), *(audit.get("caveats") or [])]
            if isinstance(c, str) and c.strip()
        ))
        row = {key: entry.get(key) for key in _INDEX_FIELDS}
        row.update(
            audit_verdict=audit.get("verdict"),
            audit_caveats_count=len(caveats),
            audit_schema_version=audit.get("audit_schema_version"),
            audit_commit=audit.get("audited_commit"),
            paper_pdf=entry.get("paper_pdf_url") or entry.get("in_tree_pdf_url"),
            zenodo_doi=entry.get("paper_doi"),
            modules=list(dict.fromkeys(block["module"] for block in blocks)),
        )
        rows.append(row)
        search[entry["id"]] = list(dict.fromkeys(
            name for block in blocks for name in block["declarations"]
        ))
    write(directory / "entries-index.json", rows)
    write(directory / "search-decls.json", {"entries": dict(sorted(search.items()))})

    by_domain = {domain["name"]: set() for domain in catalog["domains"]}
    for item in catalog["declarations"]:
        by_domain[item["domain"]].add(item["name"])
    for domain, names in by_domain.items():
        if not domain.isidentifier():
            raise ValueError(f"Invalid domain name: {domain!r}")
        keys = sorted(names)
        for lang, translations in texts.items():
            write(directory / "declarations" / lang / f"{domain}.json",
                  {name: translations[name] for name in keys if name in translations})


def build_search_formulas_index(pack: dict) -> dict:
    """Build the compact client-side formula and physical-symbol index."""
    units: list[dict] = []
    formula_total = 0
    symbol_total = 0
    for unit in pack.get("units") or []:
        formulas: list[dict] = []
        for index, formula in enumerate(unit.get("key_formulas") or []):
            formulas.append(
                {
                    "formulaIndex": index,
                    "decl": formula.get("decl") or "",
                    "kind": formula.get("kind") or "",
                    "label": formula.get("label_en") or "",
                    "label_zh": formula.get("label_zh") or "",
                    "latex": formula.get("latex") or "",
                    "conditions": formula.get("conditions_en") or "",
                    "conditions_zh": formula.get("conditions_zh") or "",
                }
            )
        brief = unit.get("chemist_brief") or {}
        symbols: list[dict] = []
        for item in brief.get("symbols") or []:
            if not isinstance(item, dict):
                continue
            sym = str(item.get("sym") or "").strip()
            if not sym:
                continue
            symbols.append(
                {
                    "sym": sym,
                    "meaning": str(item.get("en") or "").strip(),
                    "meaning_zh": str(item.get("zh") or "").strip(),
                }
            )
        brief_text = {
            key: brief.get(key)
            for key in (
                "one_liner_en",
                "one_liner_zh",
                "assumptions_en",
                "assumptions_zh",
                "limitations_en",
                "limitations_zh",
                "review_questions_en",
                "review_questions_zh",
            )
            if brief.get(key)
        }
        formula_total += len(formulas)
        symbol_total += len(symbols)
        units.append(
            {
                "id": unit.get("id") or "",
                "title": unit.get("title") or "",
                "title_zh": unit.get("title_zh") or "",
                "domain": unit.get("domain") or "",
                "formulas": formulas,
                "symbols": symbols,
                "brief": brief_text,
            }
        )
    units.sort(key=lambda item: item["id"])
    summary = pack.get("summary") or {}
    return {
        "schema_version": 1,
        "generated": pack.get("generated"),
        "chemlib_rev": summary.get("chemlib_rev"),
        "formalchem_rev": summary.get("formalchem_rev"),
        "counts": {
            "units": len(units),
            "formulas": formula_total,
            "symbols": symbol_total,
        },
        "units": units,
    }


def write_search_formulas_index(pack: dict, public_data_dir: Path) -> int:
    """Write ``search-formulas.json`` and return its byte size."""
    index = build_search_formulas_index(pack)
    size = write(public_data_dir / "search-formulas.json", index)
    counts = index["counts"]
    print(
        f"wrote {public_data_dir / 'search-formulas.json'} ({size / 1024:.1f} KB, "
        f"units={counts['units']} formulas={counts['formulas']} symbols={counts['symbols']})"
    )
    return size


def write_exports(
    catalog: dict, *, source: Path, chemlib: Path | None, out: Path, site: Path, public_data_dir: Path,
    include_papers: bool, research: dict | None, evidence_summary: dict,
    texts: dict[str, dict], statements: dict[str, dict], legacy: bool,
) -> int:
    """Publish validated data without modifying the complete internal catalog."""
    summary_export, growth_export = build_public_exports(
        catalog, include_companion_papers=include_papers
    )
    summary_export.update(evidence_summary)
    pub_summary_size = write_pretty(public_data_dir / "library-summary.json", summary_export)
    pub_growth_size = write_pretty(public_data_dir / "growth.json", growth_export)
    if research is not None:
        research_export = {
            "schema_version": 1,
            "repo": "FormalChem/FormalChem-Research",
            "repo_url": research["repo_url"],
            "source_commit": research["commit_short"],
            "source_commit_full": research["commit"],
            "generated": catalog["generated"],
            "summary": research["summary"],
            "entries": research["entries"],
        }
        research_size = write_pretty(
            public_data_dir / "research-catalog.json", research_export
        )
    open_tasks_export = {
        "schema_version": 1,
        "repo": "FormalChem/FormalChem",
        "source_commit": catalog["source_commit"],
        "source_commit_full": catalog["source_commit_full"],
        "generated": catalog["generated"],
        "count": len(catalog["open_tasks"]),
        "tasks": catalog["open_tasks"],
    }
    open_tasks_size = write_pretty(public_data_dir / "open-tasks.json", open_tasks_export)

    print(
        f"wrote {public_data_dir / 'library-summary.json'} ({pub_summary_size / 1024:.1f} KB) "
        f"and {public_data_dir / 'growth.json'} ({pub_growth_size / 1024:.1f} KB)"
    )
    if research is not None:
        rs = research["summary"]
        print(
            f"wrote {public_data_dir / 'research-catalog.json'} ({research_size / 1024:.1f} KB, "
            f"entries={rs['entries_count']} proved={rs['proved_count']} "
            f"statement_audited={rs['statement_audited_count']} "
            f"declarations={rs['declarations_count']})"
        )
    print(
        f"wrote {public_data_dir / 'open-tasks.json'} ({open_tasks_size / 1024:.1f} KB, "
        f"{len(catalog['open_tasks'])} tasks)"
    )

    atlas, review = build_indexes(catalog, summary_export, source, chemlib, research)
    write(public_data_dir / "atlas.json", atlas)
    write(public_data_dir / "review-index.json", review)
    write_indexes(public_data_dir, catalog, texts)
    _, pack = write_expert_review_pack(
        catalog, source=source, chemlib=chemlib, public_data_dir=public_data_dir
    )
    write_search_formulas_index(pack, public_data_dir)
    payload = dict(catalog, companion_repos=summary_export.get("companion_repos", {}))
    if research is not None and research["summary"]["schema_version"] == 2:
        payload["research_archive"] = research
    if legacy:
        for lang, mapping in statements.items():
            write(out.parent / f"statements.{lang}.json", mapping)
            write(out.parent / f"declaration-text.{lang}.json", texts[lang])
    else:
        del payload["declarations"]
    size = write(out, payload)
    if out.resolve() != site.resolve():
        write(site, payload)
    return size
