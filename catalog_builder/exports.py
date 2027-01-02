"""Serialize public contracts, build data and lazy-loaded portal indexes."""

from __future__ import annotations

import json
from pathlib import Path

from .atlas import build_indexes
from .config import CHEMLIB_REPO_URL, PUBLISH_COMPANION_PAPERS, REPO_URL
from .expert_workbench import write_expert_review_pack
from .validation import (
    TYPE_INDEX_CODEC,
    encode_type_index_list,
    load_type_index,
    validate_search_types_index,
)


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
    "id", "canonical_id", "title", "title_zh", "domain", "kind", "source_repo", "path", "status",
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
        row = {
            key: entry.get(key)
            for key in _INDEX_FIELDS
            if key != "canonical_id" or entry.get(key) is not None
        }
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


def build_search_types_index(
    catalog: dict, *, source: Path, chemlib: Path | None
) -> dict:
    """Build the compact Loogle-style declaration type index.

    Each row is ``[repo, module, kind, name, head, hyps, classes, concl_consts,
    entry]``. ``name`` is stored relative to its module with a leading ``.``
    when the declaration is defined inside that module's namespace. ``head`` and
    ``entry`` index their string tables (``-1`` when absent); ``hyps``,
    ``classes`` and ``concl_consts`` are compact ``list_codec``-encoded lists of
    ``consts`` indices. The ``consts`` table is ordered by descending occurrence
    frequency so the shortest list codes cover the most frequent constants.
    ``extra_consts`` maps row indices (as decimal strings) to encoded lists of
    the constants present in the full signature (``all_consts``) but absent
    from the union of head, hypotheses, classes and conclusion constants, so
    the client can reproduce upstream free-token search exactly.
    ``entry`` is ``-1`` when the defining module belongs to no catalog entry;
    the client derives the GitHub source URL from the repo descriptor and the
    module path.
    """
    repo_specs: list[dict] = []
    if chemlib is not None:
        upstream = catalog.get("upstream_core") or {}
        repo_specs.append(
            {
                "id": "chemlib",
                "label": "chemlib",
                "repo_url": upstream.get("repo") or CHEMLIB_REPO_URL,
                "commit": str(upstream.get("commit_full") or ""),
                "path": chemlib / "catalog" / "type_index.json.gz",
            }
        )
    repo_specs.append(
        {
            "id": "formalchem",
            "label": "FormalChem",
            "repo_url": catalog.get("repo") or REPO_URL,
            "commit": str(catalog.get("source_commit_full") or ""),
            "path": source / "catalog" / "type_index.json.gz",
        }
    )

    module_entries: dict[str, str] = {}
    for entry in catalog.get("entries") or []:
        entry_id = entry.get("id")
        if not isinstance(entry_id, str) or not entry_id:
            continue
        for block in entry.get("declarations") or []:
            module = block.get("module")
            if isinstance(module, str) and module:
                module_entries.setdefault(module, entry_id)
        path = str(entry.get("path") or "")
        if path.endswith(".lean"):
            module_entries.setdefault(path[:-5].replace("/", "."), entry_id)

    loaded: list[tuple[dict, list[dict]]] = [
        (spec, load_type_index(spec["path"], spec["id"])) for spec in repo_specs
    ]
    kinds = sorted({row["kind"] for _, rows in loaded for row in rows})
    modules = sorted({row["module"] for _, rows in loaded for row in rows})

    ordered: list[tuple[int, dict, str, list[str]]] = []
    for repo_index, (_spec, rows) in enumerate(loaded):
        for row in sorted(rows, key=lambda item: (item["module"], item["name"])):
            module = row["module"]
            name = row["name"]
            if name.startswith(module + "."):
                name = "." + name[len(module) + 1 :]
            union = set(row["hyps"]) | set(row["classes"]) | set(row["concl_consts"])
            if row["concl_head"]:
                union.add(row["concl_head"])
            all_consts = row.get("all_consts")
            extra = sorted(set(all_consts) - union) if all_consts is not None else []
            ordered.append((repo_index, row, name, extra))

    const_frequency: dict[str, int] = {}
    const_names: set[str] = set()
    for _repo_index, row, _name, extra in ordered:
        if row["concl_head"]:
            const_names.add(row["concl_head"])
        for field in ("hyps", "classes", "concl_consts"):
            for value in row[field]:
                const_names.add(value)
                const_frequency[value] = const_frequency.get(value, 0) + 1
        for value in extra:
            const_names.add(value)
            const_frequency[value] = const_frequency.get(value, 0) + 1
    consts = sorted(
        const_names, key=lambda name: (-const_frequency.get(name, 0), name)
    )
    entry_ids = sorted(
        {
            module_entries[row["module"]]
            for _, rows in loaded
            for row in rows
            if row["module"] in module_entries
        }
    )
    kind_idx = {value: i for i, value in enumerate(kinds)}
    module_idx = {value: i for i, value in enumerate(modules)}
    const_idx = {value: i for i, value in enumerate(consts)}
    entry_idx = {value: i for i, value in enumerate(entry_ids)}

    out_rows: list[list] = []
    extra_consts: dict[str, str] = {}
    for row_index, (repo_index, row, name, extra) in enumerate(ordered):
        module = row["module"]
        head = row["concl_head"]
        entry_id = module_entries.get(module)
        out_rows.append(
            [
                repo_index,
                module_idx[module],
                kind_idx[row["kind"]],
                name,
                const_idx[head] if head else -1,
                encode_type_index_list([const_idx[item] for item in row["hyps"]]),
                encode_type_index_list([const_idx[item] for item in row["classes"]]),
                encode_type_index_list(
                    [const_idx[item] for item in row["concl_consts"]]
                ),
                entry_idx[entry_id] if entry_id else -1,
            ]
        )
        if extra:
            extra_consts[str(row_index)] = encode_type_index_list(
                [const_idx[item] for item in extra]
            )

    index = {
        "schema_version": 1,
        "generated": catalog.get("generated"),
        "relative_name_prefix": ".",
        "list_codec": TYPE_INDEX_CODEC,
        "repos": [
            {
                "id": spec["id"],
                "label": spec["label"],
                "repo_url": spec["repo_url"],
                "commit": spec["commit"],
                "declarations": len(rows),
            }
            for spec, rows in loaded
        ],
        "kinds": kinds,
        "modules": modules,
        "consts": consts,
        "entry_ids": entry_ids,
        "extra_consts": extra_consts,
        "rows": out_rows,
        "counts": {
            "declarations": len(out_rows),
            "by_repo": {spec["id"]: len(rows) for spec, rows in loaded},
        },
    }
    validate_search_types_index(index)
    return index


def write_search_types_index(
    catalog: dict, *, source: Path, chemlib: Path | None, public_data_dir: Path
) -> int:
    """Write ``search-types.json`` and return its byte size."""
    index = build_search_types_index(catalog, source=source, chemlib=chemlib)
    size = write(public_data_dir / "search-types.json", index)
    counts = index["counts"]
    by_repo = " ".join(f"{key}={value}" for key, value in counts["by_repo"].items())
    print(
        f"wrote {public_data_dir / 'search-types.json'} ({size / 1024:.1f} KB, "
        f"declarations={counts['declarations']} {by_repo})"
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
    else:
        research_export = {
            "schema_version": 1,
            "repo": "FormalChem/FormalChem-Research",
            "repo_url": "https://github.com/FormalChem/FormalChem-Research",
            "source_commit": "",
            "source_commit_full": "",
            "generated": catalog["generated"],
            "summary": {
                "entries_count": 0,
                "proved_count": 0,
                "statement_audited_count": 0,
                "declarations_count": 0,
            },
            "entries": [],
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
    write_search_types_index(
        catalog, source=source, chemlib=chemlib, public_data_dir=public_data_dir
    )
    payload = dict(
        catalog,
        companion_repos=summary_export.get("companion_repos", {}),
        expert_review_workbench={
            "total_units": pack["summary"]["total_units"],
            "by_tier": pack["summary"]["by_tier"],
        },
    )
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
