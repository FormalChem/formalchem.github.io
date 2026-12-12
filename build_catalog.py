#!/usr/bin/env python3
"""Generate the static data payload for the FormalChem portal.

Single source of truth: formalization.yaml, Conjectures/README.md and the git
history of the library repository. Nothing is typed by hand, so the site cannot
drift from the catalog.

The script lives in the site repository and reads the library repository from
--source (default: the parent directory, which is the layout when this folder is
checked out inside the library). In CI, pass a checkout of FormalChem/FormalChem.

Usage:  python3 -B build_catalog.py --source ../FormalChem [--out assets/catalog.data.js]
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

import yaml

BASE = Path(__file__).resolve().parent          # site root = this repository
SRC = BASE.parent                                # library checkout, overridden by --source
REPO_URL = "https://github.com/FormalChem/FormalChem"
PAPERS_RELEASE_TAG = "papers-v0.3"
PAPERS_RELEASE_URL = f"{REPO_URL}/releases/tag/{PAPERS_RELEASE_TAG}"

# Verified companion paper PDFs published on the GitHub release for each suite.
PAPER_PDF_ASSETS: dict[str, tuple[str, int]] = {
    "Conjectures/Mohar": ("Mohar_MedianEigenvalues.pdf", 25),
    "Conjectures/LJ8GlobalMin": ("LJ8GlobalMin.pdf", 30),
    "Conjectures/PerdewSunFx": ("PerdewSunFx.pdf", 15),
    "Conjectures/PhaseEqThermo": ("PhaseEqThermo.pdf", 23),
    "Conjectures/MullerQ2Atomic": ("MullerQ2Atomic.pdf", 35),
    "Conjectures/MorseAnd2DLJ": ("MorseAnd2DLJ.pdf", 13),
    "Conjectures/CatalysisHopfERK": ("CatalysisHopfERK.pdf", 22),
    "Conjectures/FancherHorowitz": ("FancherHorowitz_TUR.pdf", 23),
    "Conjectures/BeIonization": ("BeIonization.pdf", 38),
    "Conjectures/UniversalIonization": ("UniversalIonization.pdf", 22),
    "Conjectures/ElectrocatalysisGlobalLimits": ("ElectrocatalysisGlobalLimits.pdf", 31),
    "Conjectures/LowerEndotacticPersistence": ("LowerEndotacticPersistence.pdf", 37),
}

# Verified live Zenodo permanent DOIs for companion papers.
PAPER_ZENODO_DOIS: dict[str, str] = {
    "Conjectures/UniversalIonization": "10.5281/zenodo.25106392",
    "Conjectures/ElectrocatalysisGlobalLimits": "10.5281/zenodo.25106397",
    "Conjectures/LowerEndotacticPersistence": "10.5281/zenodo.25106402",
    "Conjectures/PerdewSunFx": "10.5281/zenodo.25106406",
    "Conjectures/LJ8GlobalMin": "10.5281/zenodo.25106408",
    "Conjectures/BeIonization": "10.5281/zenodo.25106414",
    "Conjectures/MullerQ2Atomic": "10.5281/zenodo.25106416",
    "Conjectures/MorseAnd2DLJ": "10.5281/zenodo.25106421",
    "Conjectures/CatalysisHopfERK": "10.5281/zenodo.25106429",
    "Conjectures/PhaseEqThermo": "10.5281/zenodo.25106434",
    "Conjectures/FancherHorowitz": "10.5281/zenodo.25106436",
    "Conjectures/Mohar": "10.5281/zenodo.25106438",
}

INFRASTRUCTURE = {"Megatheorems", "Meta"}

# Which board an entry lands on, keyed by its (kind, status). A proved entry is
# ground no matter what kind it is, so that test comes first; anything not
# matched here is "other" and stays off every board.
BOARD_RULES = {
    ("core_library", "planned"): "bricks",
    ("comparator", "statement_audited"): "challenges",
    ("conjecture", "statement_audited"): "conjectures",
}

# Long-range coverage targets. These are commitments, not measurements: the
# site renders them as targets and always shows the measured position next to
# them, so a reader can tell what exists from what is planned.
ROADMAP = [
    {
        "id": "tier1",
        "modules": [600, 800],
        "theorems": [8000, 12000],
        "per_domain": [30, 40],
        "sources": "Atkins, McQuarrie, Szabo–Ostlund, Chandler, Feinberg, Bard–Faulkner, Cotton, Rubinstein–Colby, Fogler",
    },
    {
        "id": "tier2",
        "modules": [1500, 2500],
        "theorems": [20000, 40000],
        "per_domain": [80, 150],
        "sources": "",
    },
    {
        "id": "tier3",
        "modules": None,
        "theorems": None,
        "conjectures": [50, 150],
        "per_domain": None,
        "sources": "",
    },
]

# Presentation grouping of the 21 namespaces into four layers. The Lean
# namespaces and the catalog enumeration stay untouched; this only orders the
# portal's domain overview.
GROUPS = {
    "foundations": ["Foundations", "Dynamics", "Composition", "Megatheorems", "Meta"],
    "physical": [
        "Structure", "QuantumChemistry", "Thermodynamics", "StatisticalMechanics",
        "Kinetics", "SpectroscopyAndPhotochemistry",
    ],
    "subdisciplines": [
        "OrganicAndInorganic", "AnalyticalChemistry", "Biochemistry",
        "NuclearAndRadiochemistry", "ComputationalChemistry",
    ],
    "applied": [
        "SurfaceAndCatalysis", "Electrochemistry", "MaterialsAndSolidState",
        "PolymerAndSoftMatter", "ChemicalEngineering", "EnvironmentalAndGeochemistry",
    ],
}

# One-line scope blurbs, taken from the directory annotations in README.md.
DOMAIN_SCOPE = {
    "Foundations": "Stoichiometry, conservation laws, SI and CODATA units",
    "Structure": "Molecular graphs, bonding, stereochemistry, point and space groups",
    "QuantumChemistry": "Born–Oppenheimer bridges, orbital symmetry, DFT/RDM interface bounds",
    "Thermodynamics": "Axiomatic entropy, state functions, phase rule, dissipation",
    "StatisticalMechanics": "Ensembles, partition functions, Legendre duality, rate theory",
    "Kinetics": "Reaction network theory, mass action, persistence and reduction",
    "SurfaceAndCatalysis": "Adsorption isotherms, coverage simplices, microkinetics",
    "Electrochemistry": "Nernst, Butler–Volmer, Marcus theory, electrocatalytic networks",
    "MaterialsAndSolidState": "Lattices, band theory, convex-hull stability, transport",
    "OrganicAndInorganic": "Ligand field theory, electron counting, supramolecular chemistry",
    "Biochemistry": "Flux balance analysis, elementary modes, metabolic control, PK/PD",
    "Dynamics": "Positive-orthant invariance, Lyapunov, LaSalle and Chetaev tools",
    "Composition": "Mechanism morphisms, compositional interfaces, trajectory transport",
    "AnalyticalChemistry": "Acid–base equilibria, Beer–Lambert, chromatography, chemometrics",
    "PolymerAndSoftMatter": "Step growth, Flory–Stockmayer gelation, Flory–Huggins",
    "ChemicalEngineering": "Reactors, transport, separations, process safety, green metrics",
    "SpectroscopyAndPhotochemistry": "Selection rules, vibronic spectra, lineshapes, photophysics",
    "NuclearAndRadiochemistry": "Bateman decay chains, nuclear stability, isotope effects",
    "ComputationalChemistry": "Equivariant potentials, symplectic integrators, basis sets",
    "EnvironmentalAndGeochemistry": "Pourbaix diagrams, carbonate equilibria, box models",
    "Megatheorems": "Audited textbook axioms pending discharge",
    "Meta": "Typed proof-status tags and formalization metadata",
}

# Human-readable labels for long compound domain names.
DISPLAY = {
    "QuantumChemistry": "Quantum Chemistry",
    "StatisticalMechanics": "Statistical Mechanics",
    "SurfaceAndCatalysis": "Surface & Catalysis",
    "MaterialsAndSolidState": "Materials & Solid State",
    "OrganicAndInorganic": "Organic & Inorganic",
    "AnalyticalChemistry": "Analytical Chemistry",
    "PolymerAndSoftMatter": "Polymer & Soft Matter",
    "ChemicalEngineering": "Chemical Engineering",
    "SpectroscopyAndPhotochemistry": "Spectroscopy & Photochemistry",
    "NuclearAndRadiochemistry": "Nuclear & Radiochemistry",
    "ComputationalChemistry": "Computational Chemistry",
    "EnvironmentalAndGeochemistry": "Environmental & Geochemistry",
}

LABEL_ZH = {
    "Foundations": "基础", "Structure": "结构", "QuantumChemistry": "量子化学",
    "Thermodynamics": "热力学", "StatisticalMechanics": "统计力学", "Kinetics": "动力学",
    "SurfaceAndCatalysis": "表面与催化", "Electrochemistry": "电化学",
    "MaterialsAndSolidState": "材料与固体", "OrganicAndInorganic": "有机与无机",
    "Biochemistry": "生物化学", "Dynamics": "动力系统", "AnalyticalChemistry": "分析化学",
    "PolymerAndSoftMatter": "高分子与软物质", "ChemicalEngineering": "化学工程",
    "SpectroscopyAndPhotochemistry": "光谱与光化学", "NuclearAndRadiochemistry": "核与放射化学",
    "ComputationalChemistry": "计算化学", "EnvironmentalAndGeochemistry": "环境与地球化学",
    "Composition": "机制组合",
    "Megatheorems": "Megatheorems", "Meta": "元数据",
}

SCOPE_ZH = {
    "Foundations": "化学计量、守恒律、SI 与 CODATA 单位",
    "Structure": "分子图、成键、立体化学、点群与空间群",
    "QuantumChemistry": "Born–Oppenheimer 桥接、轨道对称性、DFT/RDM 接口界",
    "Thermodynamics": "公理化熵、状态函数、相律、耗散",
    "StatisticalMechanics": "系综、配分函数、Legendre 对偶、速率理论",
    "Kinetics": "反应网络理论、质量作用、持久性与降维",
    "SurfaceAndCatalysis": "吸附等温线、覆盖度单纯形、微观动力学",
    "Electrochemistry": "Nernst、Butler–Volmer、Marcus 理论、电催化网络",
    "MaterialsAndSolidState": "晶格、能带理论、凸包稳定性、输运",
    "OrganicAndInorganic": "配体场理论、电子计数、超分子化学",
    "Biochemistry": "通量平衡分析、基本通量模式、代谢控制、PK/PD",
    "Dynamics": "正象限不变性、Lyapunov、LaSalle 与 Chetaev 工具",
    "Composition": "机理态射、组合接口、轨迹搬运",
    "AnalyticalChemistry": "酸碱平衡、Beer–Lambert、色谱、化学计量学",
    "PolymerAndSoftMatter": "逐步聚合、Flory–Stockmayer 凝胶化、Flory–Huggins",
    "ChemicalEngineering": "反应器、传递、分离、过程安全与绿色指标",
    "SpectroscopyAndPhotochemistry": "选择定则、电子振动光谱、线型、光物理",
    "NuclearAndRadiochemistry": "Bateman 衰变链、核稳定性、同位素效应",
    "ComputationalChemistry": "等变势能面、辛积分器、基组",
    "EnvironmentalAndGeochemistry": "Pourbaix 图、碳酸盐平衡、箱式模型",
    "Megatheorems": "待消解的、经审计的教科书公理",
    "Meta": "带类型的证明状态标签与形式化元数据",
}

MONOGRAM = {
    "Foundations": "Fo", "Structure": "St", "QuantumChemistry": "Qc",
    "Thermodynamics": "Td", "StatisticalMechanics": "Sm", "Kinetics": "Ki",
    "SurfaceAndCatalysis": "Su", "Electrochemistry": "El", "MaterialsAndSolidState": "Ma",
    "OrganicAndInorganic": "Oi", "Biochemistry": "Bi", "Dynamics": "Dy",
    "Composition": "Co",
    "AnalyticalChemistry": "Ac", "PolymerAndSoftMatter": "Po", "ChemicalEngineering": "Ce",
    "SpectroscopyAndPhotochemistry": "Sp", "NuclearAndRadiochemistry": "Nu",
    "ComputationalChemistry": "Cc", "EnvironmentalAndGeochemistry": "Eg",
    "Megatheorems": "Mg", "Meta": "Me",
}


def git(src: Path, *args: str) -> str:
    try:
        return subprocess.run(
            ["git", *args], cwd=src, capture_output=True, text=True, check=True
        ).stdout.strip()
    except (subprocess.CalledProcessError, FileNotFoundError):
        return ""


# The target catalog has one translation file per domain; the proved-catalog
# entries and the conjecture backlog have one each. These two are read by name
# so the per-domain merge never picks them up.
_NON_DOMAIN_TR = {"entries.json", "entries-w3.json", "conjectures.json"}


def _read_json(path: Path) -> dict:
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return {}
    return {k: v for k, v in doc.items() if isinstance(v, dict)} if isinstance(doc, dict) else {}


def load_translations(base: Path) -> dict:
    """Merge the per-domain target-catalog translations, keyed by CAT-* id.

    The library is written in English; these files are the site's own work and
    are committed, not generated. A target with no translation falls back to the
    English text rather than showing an empty row.
    """
    if not base.is_dir():
        return {}
    merged = {}
    for path in sorted(base.glob("*.json")):
        if path.name in _NON_DOMAIN_TR:
            continue
        merged.update(_read_json(path))
    return merged


def load_declaration_texts(base: Path) -> dict:
    """Read translations/declarations/*.json: one natural sentence per theorem.

    A declaration name such as `concentration_add_volume` means nothing to a
    reader outside the project. These files say, in plain language, what the
    theorem asserts; they are the site's own writing and are committed.
    """
    out = {}
    folder = base / "declarations"
    if not folder.is_dir():
        return out
    # Batch files first; the redo file carries corrected statements and must
    # win over anything it repeats, so it is applied last whatever the sort.
    for path in sorted(folder.glob("*.json")):
        if path.name != "redo.json":
            out.update(_read_json(path))
    redo = folder / "redo.json"
    if redo.is_file():
        out.update(_read_json(redo))
    return out


def load_domain_catalog(src: Path, translations: dict | None = None) -> tuple[dict, dict, dict]:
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
        sources[domain] = f"{REPO_URL}/blob/main/catalog/domains/{path.name}"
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


def board_of(kind: str, status: str) -> str:
    """Two boards, four buckets. The foundation holds what is already understood
    as solid ground: the proved base, the core modules nobody has claimed yet,
    and classic theorems that were never formalized. Unresolved chemistry
    conjectures are problems, not ground, and are rendered separately so the two
    are never mixed."""
    if status == "proved":
        return "proved"
    return BOARD_RULES.get((kind, status), "other")


def entry_records(src: Path, data: dict, entry_zh: dict | None = None) -> list[dict]:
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
                "url": f"{REPO_URL}/{'tree' if '.' not in path.rsplit('/', 1)[-1] else 'blob'}/main/{path}",
        }
        if zh.get("title"):
            record["title_zh"] = zh["title"]
        if zh.get("notes"):
            record["notes_zh"] = zh["notes"]

        entry_fs = src / path
        norm_path = path.rstrip("/")
        if entry_fs.is_dir():
            tex_file = entry_fs / "paper" / "main.tex"
            if tex_file.is_file():
                rel_tex = tex_file.relative_to(src).as_posix()
                record["paper_tex_url"] = f"{REPO_URL}/blob/main/{rel_tex}"
                if proved and norm_path in PAPER_PDF_ASSETS:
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
            deriv_file = entry_fs / "DERIVATION.md"
            if deriv_file.is_file():
                rel_deriv = deriv_file.relative_to(src).as_posix()
                record["derivation_url"] = f"{REPO_URL}/blob/main/{rel_deriv}"

        entries.append(record)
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


def stats_of(src: Path, entries: list[dict], domains: list[dict]) -> dict:
    scientific = [d for d in domains if d["kind"] == "scientific"]
    return {
        "theorems": sum(e["theorems"] for e in entries),
        "entries": sum(1 for e in entries if e["proved"]),
        "all_entries": len(entries),
        "domains": len(domains),
        "scientific_domains": len(scientific),
        "scientific_live": sum(1 for d in scientific if d["state"] == "live"),
        "planned_scientific": sum(1 for d in scientific if d["state"] == "open"),
        "paper_entries": sum(1 for e in entries if e["kind"] == "paper" and e["proved"]),
        "companion_pdfs": sum(1 for e in entries if e.get("paper_pdf_url")),
        "zenodo_dois": sum(1 for e in entries if e.get("paper_doi_url")),
        "extra_axioms": undisclosed_axioms(src),
        "bricks": sum(1 for e in entries if e["board"] == "bricks"),
        "challenges": sum(1 for e in entries if e["board"] == "challenges"),
        "open_conjectures": sum(1 for e in entries if e["board"] == "conjectures"),
    }


def load_catalog(
    src: Path, translations: dict | None = None, entry_zh: dict | None = None
) -> tuple[dict, dict, dict]:
    data = yaml.safe_load((src / "formalization.yaml").read_text(encoding="utf-8"))
    entries = entry_records(src, data, entry_zh)
    domains = domain_rows(list(data["domains"]), entries)
    domain_catalog, statements_en, statements_zh = load_domain_catalog(src, translations)
    payload: dict = {
        "project": data.get("project", "FormalChem"),
        "library": data.get("core_library", "ChemPaperLib"),
        "license": data.get("license", "Apache-2.0"),
        "lean": data.get("lean_version", ""),
        "toolchain": data.get("toolchain", ""),
        "repo": REPO_URL,
        "papers_release_url": PAPERS_RELEASE_URL,
    }
    if (src / "docs" / "ASSUMPTION_LEDGER.md").is_file():
        payload["assumption_ledger_url"] = f"{REPO_URL}/blob/main/docs/ASSUMPTION_LEDGER.md"
    if (src / "docs" / "zh-CN" / "ASSUMPTION_LEDGER.md").is_file():
        payload["assumption_ledger_zh_url"] = f"{REPO_URL}/blob/main/docs/zh-CN/ASSUMPTION_LEDGER.md"
    payload.update(
        {
            "entries": entries,
            "domains": domains,
            "groups": group_rows(domains),
            "boards": board_rows(entries),
            "roadmap": ROADMAP,
            "catalog": domain_catalog,
            "declarations": declaration_index(entries),
            "stats": stats_of(src, entries, domains),
        }
    )
    return payload, statements_en, statements_zh


def undisclosed_axioms(src: Path) -> int:
    """Axioms in the megatheorem registry that are still waiting to be discharged."""
    registry = src / "ChemPaperLib" / "Megatheorems" / "registry.yaml"
    if not registry.is_file():
        return 0
    try:
        data = yaml.safe_load(registry.read_text(encoding="utf-8")) or {}
    except yaml.YAMLError:
        return 0
    items = data.get("megatheorems") or []
    pending = 0
    for item in items:
        if not isinstance(item, dict):
            continue
        state = str(item.get("discharge_status", item.get("status", ""))).lower()
        if state not in {"discharged", "proved", "closed"}:
            pending += 1
    return pending


def parse_conjectures(src: Path, conj_zh: dict | None = None) -> list[dict]:
    conj_zh = conj_zh or {}
    text = (src / "Conjectures" / "README.md").read_text(encoding="utf-8")
    items: list[dict] = []
    domain = ""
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


def parse_activity(src: Path, limit: int = 8) -> list[dict]:
    # Merge commits say nothing a reader can use, and their subjects carry
    # branch names and account handles. Only real changes belong in the feed.
    raw = git(src, "log", "--no-merges", f"-{limit}", "--date=short",
              "--pretty=format:%ad|%h|%s")
    out = []
    for line in raw.splitlines():
        parts = line.split("|", 2)
        if len(parts) == 3:
            out.append({"date": parts[0], "sha": parts[1], "subject": parts[2]})
    return out


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=SRC,
                        help="checkout of the FormalChem library repository")
    parser.add_argument("--out", type=Path, default=BASE / "src" / "data" / "catalog.json",
                        help="output payload (default: src/data/catalog.json)")
    parser.add_argument("--data-dir", type=Path, default=BASE / "src" / "data",
                        help="output directory for the generated payloads "
                             "(default: src/data)")
    args = parser.parse_args()

    src = args.source.resolve()
    if not (src / "formalization.yaml").is_file():
        parser.error(f"no formalization.yaml in {src}; pass --source <library checkout>")

    tr_dir = BASE / "translations"
    translations = load_translations(tr_dir)
    entry_zh = {**_read_json(tr_dir / "entries.json"), **_read_json(tr_dir / "entries-w3.json")}
    conj_zh = _read_json(tr_dir / "conjectures.json")
    catalog, statements_en, statements_zh = load_catalog(src, translations, entry_zh)
    catalog["conjectures"] = parse_conjectures(src, conj_zh)
    catalog["activity"] = parse_activity(src)
    catalog["source_commit"] = git(src, "rev-parse", "--short", "HEAD")
    catalog["generated"] = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    def write(path: Path, data: dict) -> int:
        path.parent.mkdir(parents=True, exist_ok=True)
        text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
        path.write_text(text, encoding="utf-8")
        return path.stat().st_size

    data_dir = args.out.parent if args.out else args.data_dir
    size = write(args.out, catalog)
    en_size = write(data_dir / "statements.en.json", statements_en)
    zh_size = write(data_dir / "statements.zh.json", statements_zh)

    decl_texts = load_declaration_texts(tr_dir)
    decl_en = {k: v.get("en", "") for k, v in decl_texts.items() if v.get("en")}
    decl_zh = {k: v.get("zh", "") for k, v in decl_texts.items() if v.get("zh")}
    d_en = write(data_dir / "declaration-text.en.json", decl_en)
    d_zh = write(data_dir / "declaration-text.zh.json", decl_zh)

    s = catalog["stats"]
    print(
        f"wrote {args.out} ({size / 1024:.1f} KB)  "
        f"theorems={s['theorems']} entries={s['entries']} "
        f"companion_pdfs={s['companion_pdfs']} zenodo_dois={s['zenodo_dois']} "
        f"domains={s['scientific_live']}/{s['scientific_domains']} live, "
        f"conjectures={len(catalog['conjectures'])}"
    )
    print(f"wrote statements.en.json ({en_size / 1024:.1f} KB, {len(statements_en)} targets)")
    print(f"wrote statements.zh.json ({zh_size / 1024:.1f} KB, {len(statements_zh)} targets)")
    print(f"wrote declaration-text.en.json ({d_en / 1024:.1f} KB, {len(decl_en)} declarations)")
    print(f"wrote declaration-text.zh.json ({d_zh / 1024:.1f} KB, {len(decl_zh)} declarations)")


if __name__ == "__main__":
    main()
