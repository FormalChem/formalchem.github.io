"""Generate static data for the FormalChem portal from library checkouts."""

from __future__ import annotations

import argparse
from datetime import date, datetime, timezone
from pathlib import Path

import yaml

from .audit_premises import parse_premise_audit
from .audit_semantic import _assert_commits_ancestors_of, _check_lineage, parse_semantic_audit
from .catalog import load_catalog
from .config import (
    BASE,
    CHEMLIB_REPO_URL,
    DEFAULT_CHEMLIB_REPO_URL,
    PUBLISH_COMPANION_PAPERS,
    PUBLISH_OPEN_CONJECTURES,
    REPO_URL,
    RESEARCH_REPO_URL,
    SRC,
    _FULL_SHA_RE,
    _GITHUB_REPO_SLUG_RE,
)
from .examples import extract_featured_examples, parse_citation, parse_growth
from .exports import write_exports
from .research import load_open_tasks, load_research_archive, parse_activity, parse_conjectures
from .sources import (
    _assert_clean_tracked_worktree,
    _normalize_https_repo_url,
    _resolve_commit_sha,
    detect_snapshot_topology,
    load_v05_fqn_map,
    load_v05_module_map,
)
from .translations import _read_json, active_translations, load_translations
from .validation import _load_pde_summary, _merge_local_evidence, verify_payload


def _generated_date(value: str) -> str:
    try:
        if date.fromisoformat(value).isoformat() == value:
            return value
    except ValueError:
        pass
    raise argparse.ArgumentTypeError("expected a valid date in YYYY-MM-DD format")


def main() -> None:
    default_dir = BASE / "src" / "data"
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=SRC,
                        help="checkout of the FormalChem library repository")
    parser.add_argument("--pde-summary", type=Path,
                        help="include a compatible FormalChem-PDE JSON summary in library-summary.json")
    parser.add_argument("--chemlib", type=Path, default=None,
                        help="checkout of the upstream FormalChem/chemlib repository "
                             "(used only for post-split dual-repo snapshots; ignored for pre-split)")
    parser.add_argument("--research", type=Path, default=None,
                        help="checkout of the companion FormalChem/FormalChem-Research archive "
                             "whose research entries are emitted separately from catalog entries")
    parser.add_argument("--research-repo-url", type=str, default=RESEARCH_REPO_URL,
                        help=f"public HTTPS URL for FormalChem/FormalChem-Research "
                             f"(default: {RESEARCH_REPO_URL})")
    parser.add_argument("--chemlib-preview-rev", help="preview an explicit 40-hex chemlib "
                        "descendant of the manifest lock with --chemlib and a separate --out")
    parser.add_argument("--repo-url", type=str, default=REPO_URL,
                        help=f"public HTTPS URL for FormalChem/FormalChem (default: {REPO_URL})")
    parser.add_argument("--chemlib-repo-url", type=str, default=None,
                        help="public HTTPS URL for FormalChem/chemlib (default: derived from "
                             f"lake-manifest.json chemlib.url or {CHEMLIB_REPO_URL})")
    parser.add_argument("--out", type=Path,
                        help="output payload (default: src/data/site.json)")
    parser.add_argument("--data-dir", type=Path, default=default_dir,
                        help="directory for the Astro site.json mirror "
                             "(default: src/data)")
    parser.add_argument("--public-data-dir", type=Path, default=None,
                        help="output directory for public downloadable JSON files "
                             "(default: public/data for outputs in src/data, else <out-dir>/public-data)")
    parser.add_argument("--include-companion-papers",
                        action=argparse.BooleanOptionalAction,
                        default=PUBLISH_COMPANION_PAPERS,
                        help="emit companion paper PDF/DOI/TeX metadata into portal payloads "
                             "and public JSON exports (on by default; disable with "
                             "--no-include-companion-papers)")
    parser.add_argument("--include-open-conjectures",
                        action=argparse.BooleanOptionalAction,
                        default=PUBLISH_OPEN_CONJECTURES,
                        help="emit literature candidate open conjectures from Conjectures/README.md "
                             "(on by default; disable with --no-include-open-conjectures)")
    parser.add_argument("--detect-ci", action="store_true", default=False,
                        help="detect single-repo vs dual-repo topology for CI and print "
                             "dual_repo / chemlib_repo / chemlib_rev without building payloads")
    parser.add_argument("--github-output", type=Path, default=None,
                        help="append --detect-ci outputs to this GitHub Actions output file")
    parser.add_argument("--allow-dirty", action="store_true", default=False,
                        help="allow uncommitted tracked modifications in --source/--chemlib "
                             "(disallowed by default to prevent HEAD-vs-worktree drift)")
    parser.add_argument("--generated-date", type=_generated_date, metavar="YYYY-MM-DD",
                        help="override the generation date (default: today in UTC)")
    parser.add_argument("--emit-legacy-catalog", action="store_true",
                        help="include the declaration index and write legacy language files")
    args = parser.parse_args()
    site = args.data_dir / "site.json"
    if args.out is None:
        args.out = site
    in_site_dir = args.out.resolve().parent == default_dir.resolve()
    # Keep preview exports isolated even if the requested revision equals the lock.
    if args.chemlib_preview_rev is not None:
        site = args.out.parent / "site.json"

    src = args.source.resolve()
    if not (src / "formalization.yaml").is_file():
        parser.error(f"no formalization.yaml in {src}; pass --source <library checkout>")

    expected_chemlib_url = (
        args.chemlib_repo_url
        if args.chemlib_repo_url is not None
        else DEFAULT_CHEMLIB_REPO_URL
    )
    platform_data = yaml.safe_load((src / "formalization.yaml").read_text(encoding="utf-8"))
    if not isinstance(platform_data, dict):
        raise RuntimeError(f"Invalid formalization.yaml in {src}: expected mapping")

    topology, manifest_chemlib = detect_snapshot_topology(
        src,
        platform_data,
        expected_chemlib_repo_url=expected_chemlib_url,
    )
    is_dual = topology == "dual_repo"

    if args.chemlib_preview_rev is not None and (
        not is_dual or args.detect_ci or args.chemlib is None or args.allow_dirty
        or in_site_dir
        or args.public_data_dir is not None or not _FULL_SHA_RE.fullmatch(args.chemlib_preview_rev)
    ):
        parser.error("--chemlib-preview-rev requires a full SHA, clean dual-repo checkouts, "
                     "explicit --chemlib and a separate --out directory without --public-data-dir")

    if args.detect_ci:
        if not is_dual:
            ci_lines = ["dual_repo=false", "chemlib_repo=", "chemlib_rev="]
        else:
            assert manifest_chemlib is not None
            norm_chemlib_url = _normalize_https_repo_url(
                manifest_chemlib["url"], "chemlib manifest"
            )
            m_slug = _GITHUB_REPO_SLUG_RE.fullmatch(norm_chemlib_url)
            if not m_slug:
                raise RuntimeError(
                    f"Unsupported chemlib repository URL for GitHub Actions checkout: "
                    f"{norm_chemlib_url!r}"
                )
            ci_lines = [
                "dual_repo=true",
                f"chemlib_repo={m_slug.group(1)}",
                f"chemlib_rev={manifest_chemlib['inputRev']}",
            ]
        out_text = "\n".join(ci_lines) + "\n"
        if args.github_output is not None:
            args.github_output.parent.mkdir(parents=True, exist_ok=True)
            with args.github_output.open("a", encoding="utf-8") as fh:
                fh.write(out_text)
        print("\n".join(ci_lines))
        return

    if not args.allow_dirty:
        _assert_clean_tracked_worktree(src, "FormalChem")

    research_src: Path | None = None
    research_repo_url: str | None = None
    if args.research is not None:
        research_src = args.research.resolve()
        if not research_src.is_dir():
            raise RuntimeError(f"Research checkout does not exist: {research_src}")
        if not (research_src / "registry" / "formalization.yaml").is_file():
            raise RuntimeError(
                f"Missing registry/formalization.yaml in research checkout {research_src}"
            )
        if not args.allow_dirty:
            _assert_clean_tracked_worktree(research_src, "FormalChem-Research")
        research_repo_url = _normalize_https_repo_url(
            args.research_repo_url, "FormalChem-Research"
        )

    _check_lineage(src)
    pde_summary = _load_pde_summary(src, args.pde_summary) if args.pde_summary is not None else None

    repo_url = _normalize_https_repo_url(args.repo_url, "FormalChem")
    platform_full_sha, source_commit = _resolve_commit_sha(src, "FormalChem")

    chemlib_src: Path | None = None
    chemlib_data: dict | None = None
    chemlib_repo_url: str | None = None
    chemlib_full_sha: str | None = None
    chemlib_short: str | None = None

    if not is_dual:
        if args.chemlib is not None:
            print(
                f"note: snapshot {src} is pre-split (single_repo); "
                f"ignoring --chemlib {args.chemlib} to prevent double-counting"
            )
    else:
        assert manifest_chemlib is not None
        chemlib_src = (
            args.chemlib.resolve()
            if args.chemlib is not None
            else (src / ".lake" / "packages" / "chemlib").resolve()
        )
        if not chemlib_src.is_dir():
            raise RuntimeError(
                f"Dual-repo snapshot requires chemlib checkout at {chemlib_src}; "
                "pass --chemlib <path> or populate .lake/packages/chemlib"
            )
        if not (chemlib_src / "formalization.yaml").is_file():
            raise RuntimeError(f"Missing formalization.yaml in chemlib checkout {chemlib_src}")
        if not (chemlib_src / "Chemlib").is_dir():
            raise RuntimeError(f"Missing Chemlib/ directory in chemlib checkout {chemlib_src}")
        if (chemlib_src / "ChemPaperLib").exists():
            raise RuntimeError(
                f"Invalid chemlib checkout {chemlib_src}: unexpected ChemPaperLib/ directory"
            )

        if not args.allow_dirty:
            _assert_clean_tracked_worktree(chemlib_src, "chemlib")

        chemlib_full_sha, chemlib_short = _resolve_commit_sha(chemlib_src, "chemlib")
        locked_rev = manifest_chemlib["rev"]
        if args.chemlib_preview_rev is not None:
            if chemlib_full_sha != args.chemlib_preview_rev:
                raise RuntimeError("chemlib HEAD does not match --chemlib-preview-rev")
            _assert_commits_ancestors_of(chemlib_src, {locked_rev}, chemlib_full_sha, "chemlib preview")
            if chemlib_full_sha == locked_rev:
                args.chemlib_preview_rev = None
        elif chemlib_full_sha.lower() != locked_rev:
            raise RuntimeError(
                f"chemlib HEAD SHA {chemlib_full_sha} does not match lake-manifest.json "
                f"locked rev {locked_rev}"
            )

        chemlib_repo_url = _normalize_https_repo_url(manifest_chemlib["url"], "chemlib")

        chemlib_data = yaml.safe_load(
            (chemlib_src / "formalization.yaml").read_text(encoding="utf-8")
        )
        if not isinstance(chemlib_data, dict):
            raise RuntimeError(f"Invalid formalization.yaml in {chemlib_src}: expected mapping")
        if str(chemlib_data.get("core_library") or "").strip() != "Chemlib":
            raise RuntimeError(
                f"chemlib formalization.yaml must declare core_library='Chemlib', "
                f"got {chemlib_data.get('core_library')!r}"
            )

    include_papers = bool(args.include_companion_papers)
    include_conjectures = bool(args.include_open_conjectures)
    tr_dir = BASE / "translations"
    translations = load_translations(tr_dir)
    entry_zh = {**_read_json(tr_dir / "entries.json"), **_read_json(tr_dir / "entries-w3.json")}
    conj_zh = _read_json(tr_dir / "conjectures.json")
    research = (
        load_research_archive(
            research_src,
            research_repo_url,
            entry_zh,
            include_companion_papers=include_papers,
        )
        if research_src is not None and research_repo_url is not None
        else None
    )
    catalog, statements_en, statements_zh, proved_ids = load_catalog(
        src,
        translations,
        entry_zh,
        platform_data=platform_data,
        topology=topology,
        repo_url=repo_url,
        platform_full_sha=platform_full_sha,
        chemlib_src=chemlib_src,
        chemlib_data=chemlib_data,
        chemlib_repo_url=chemlib_repo_url,
        chemlib_full_sha=chemlib_full_sha,
        chemlib_short=chemlib_short,
        manifest_chemlib=manifest_chemlib,
        include_companion_papers=include_papers,
    )

    # Validate v05 migration maps (mandatory & byte-for-byte identical in dual-repo mode).
    load_v05_module_map(src, chemlib_src, require_both=is_dual)
    old_to_new, new_to_old, target_repos = load_v05_fqn_map(
        src, chemlib_src, require_both=is_dual
    )
    if is_dual:
        repo_mismatches: list[str] = []
        for entry in catalog["entries"]:
            if not entry.get("proved"):
                continue
            owner_repo = entry.get("source_repo")
            for block in entry.get("declarations") or []:
                for fqn in block.get("declarations") or []:
                    mapped_repo = target_repos.get(fqn)
                    if mapped_repo is not None and mapped_repo != owner_repo:
                        repo_mismatches.append(
                            f"{fqn} (entry {entry['id']}: {owner_repo!r} != map {mapped_repo!r})"
                        )
        if repo_mismatches:
            raise RuntimeError(
                "v05_fqn_map.json target_repo contradicts owning repository for proved declarations: "
                + "; ".join(repo_mismatches[:10])
            )
    decl_en, decl_zh = active_translations(tr_dir, catalog["declarations"], new_to_old)

    if research is not None:
        catalog["research_entries"] = research["entries"]
        if include_papers:
            all_paper_entries = catalog["entries"] + research["entries"]
            catalog["stats"]["companion_pdfs"] = sum(
                1 for e in all_paper_entries if e.get("paper_pdf_url")
            )
            catalog["stats"]["zenodo_dois"] = sum(
                1 for e in all_paper_entries if e.get("paper_doi_url")
            )
    catalog["open_tasks"] = load_open_tasks(src, repo_url=repo_url)
    catalog["conjectures"] = (
        parse_conjectures(src, conj_zh, research_src=research_src)
        if include_conjectures
        else []
    )
    catalog["activity"] = parse_activity(src, include_companion_papers=include_papers)
    citation = parse_citation(src, repo_url=repo_url)
    if citation is not None:
        catalog["citation"] = citation
    premise_audit = parse_premise_audit(src, chemlib_src, is_dual_repo=is_dual)
    if premise_audit is not None:
        catalog["premise_audit"] = premise_audit
    semantic_audit = parse_semantic_audit(
        src,
        repo_url=repo_url,
        commit_sha=platform_full_sha,
        chemlib_src=chemlib_src,
        chemlib_repo_url=chemlib_repo_url,
        chemlib_commit_sha=chemlib_full_sha,
        is_dual_repo=is_dual,
        chemlib_proved_ids=proved_ids.get("chemlib"),
        platform_proved_ids=proved_ids.get("formalchem"),
        old_to_new=old_to_new,
        entries=catalog["entries"],
    )
    if semantic_audit is not None:
        catalog["semantic_audit"] = semantic_audit
    evidence_summary = _merge_local_evidence(
        src, catalog["entries"], proved_ids, chemlib_src=chemlib_src if is_dual else None
    )
    for key in ("derivation_depth_counts", "statement_fingerprints", "expert_review"):
        if key in evidence_summary:
            catalog[key] = evidence_summary[key]
    companion_repos: dict = {}
    if pde_summary is not None:
        companion_repos["formalchem_pde"] = pde_summary
    if research is not None:
        companion_repos["formalchem_research"] = research["summary"]
    if companion_repos:
        evidence_summary["companion_repos"] = companion_repos
    catalog["examples"] = extract_featured_examples(
        src,
        catalog["entries"],
        decl_en,
        decl_zh,
        repo_url=repo_url,
        platform_full_sha=platform_full_sha,
        chemlib_src=chemlib_src,
        chemlib_repo_url=chemlib_repo_url,
        chemlib_full_sha=chemlib_full_sha,
        old_to_new=old_to_new,
    )
    s = catalog["stats"]
    catalog["growth"] = parse_growth(
        src,
        expected_head=(s["entries"], s["theorems"], s["scientific_live"]),
        chemlib_src=chemlib_src,
        chemlib_preview_rev=args.chemlib_preview_rev,
    )
    catalog["source_commit"] = source_commit
    catalog["source_commit_full"] = platform_full_sha
    catalog["generated"] = args.generated_date or datetime.now(timezone.utc).date().isoformat()

    verify_payload(
        catalog,
        src=src,
        repo_url=repo_url,
        platform_full_sha=platform_full_sha,
        chemlib_src=chemlib_src,
        chemlib_repo_url=chemlib_repo_url,
        chemlib_full_sha=chemlib_full_sha,
        research_src=research_src,
        research_repo_url=research_repo_url,
        research_full_sha=research["commit"] if research is not None else None,
    )

    public_data_dir = args.public_data_dir
    if public_data_dir is None:
        if in_site_dir:
            public_data_dir = BASE / "public" / "data"
        else:
            public_data_dir = args.out.parent / "public-data"

    size = write_exports(
        catalog, source=src, chemlib=chemlib_src, out=args.out, site=site, public_data_dir=public_data_dir,
        include_papers=include_papers, research=research, evidence_summary=evidence_summary,
        texts={"en": decl_en, "zh": decl_zh},
        statements={"en": statements_en, "zh": statements_zh},
        legacy=args.emit_legacy_catalog,
    )
    pa_label = (
        f"{premise_audit['witnessed']}/{premise_audit['structures']}"
        if premise_audit is not None
        else "none"
    )
    sa_label = (
        f"{semantic_audit['entries_passing']}/{semantic_audit['entries_audited']}"
        f" ({semantic_audit['entries_audited']}/{semantic_audit['catalog_total']})"
        if semantic_audit is not None
        else "none"
    )
    papers_label = (
        f"companion_pdfs={s['companion_pdfs']} zenodo_dois={s['zenodo_dois']}"
        if include_papers
        else "companion_papers=hidden"
    )
    print(
        f"wrote {args.out} ({size / 1024:.1f} KB)  "
        f"topology={topology} "
        f"theorems={s['theorems']} entries={s['entries']} "
        f"{papers_label} "
        f"domains={s['scientific_live']}/{s['scientific_domains']} live, "
        f"conjectures={len(catalog['conjectures'])}, "
        f"examples={len(catalog['examples'])}, "
        f"growth={len(catalog['growth'])} points, "
        f"premise_audit={pa_label}, "
        f"semantic_audit={sa_label}"
    )
