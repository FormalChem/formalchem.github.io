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
import textwrap
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

import yaml

try:
    import tomllib  # Python 3.11+
except ModuleNotFoundError:  # pragma: no cover - Python 3.10 fallback
    tomllib = None  # type: ignore[assignment]

_YAML_LOADER = getattr(yaml, "CSafeLoader", yaml.SafeLoader)

BASE = Path(__file__).resolve().parent          # site root = this repository
SRC = BASE.parent                                # library checkout, overridden by --source
REPO_URL = "https://github.com/FormalChem/FormalChem"
PAPERS_RELEASE_TAG = "papers-v0.3"
PAPERS_RELEASE_URL = f"{REPO_URL}/releases/tag/{PAPERS_RELEASE_TAG}"
# Keep companion papers and unformalized open-conjecture backlog unpublished
# until flagship manuscripts / audited hard open problems are ready; pass
# --include-companion-papers or --include-open-conjectures to enable.
PUBLISH_COMPANION_PAPERS = False
PUBLISH_OPEN_CONJECTURES = False
_COMPANION_PAPER_ACTIVITY_RE = re.compile(
    r"companion[-\s]+paper|preprint[-\s]+paper|papers-v\d|papers[-\s]+index|zenodo",
    re.IGNORECASE,
)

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

# Curated showcase declarations rendered on the portal with verbatim Lean 4
# type signatures extracted directly from the library source at build time.
FEATURED_EXAMPLE_FQNS: list[str] = [
    "ChemPaperLib.Thermodynamics.GibbsPhaseRule.gibbs_phase_rule_nonreactive",
    "ChemPaperLib.StatisticalMechanics.NonequilibriumWork.jarzynski",
    "ChemPaperLib.Electrochemistry.Marcus.marcusBarrier_from_parabolas",
    "ChemPaperLib.Kinetics.ArrheniusLaw.log_arrhenius",
    "ChemPaperLib.QuantumChemistry.UniformElectronGas.fock_dirac",
    "ChemPaperLib.Foundations.Stoichiometry.dotProduct_eq_zero_of_mem_conservationSubspace",
    "Conjectures.UniversalIonization.MainTheorems.fermion_ionization_s3_m6_Z4",
    "Conjectures.ElectrocatalysisGlobalLimits.Statement.thm1a_sabatier_global_ceiling",
]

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


def entry_records(
    src: Path,
    data: dict,
    entry_zh: dict | None = None,
    *,
    include_companion_papers: bool = PUBLISH_COMPANION_PAPERS,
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
        if raw.get("tier"):
            record["tier"] = raw["tier"]
        if zh.get("title"):
            record["title_zh"] = zh["title"]
        if zh.get("notes"):
            record["notes_zh"] = zh["notes"]

        entry_fs = src / path
        norm_path = path.rstrip("/")
        if entry_fs.is_dir():
            if include_companion_papers:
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
                in_tree_pdf = entry_fs / "paper" / "main.pdf"
                if in_tree_pdf.is_file() and "paper_pdf_url" not in record:
                    rel_pdf = in_tree_pdf.relative_to(src).as_posix()
                    record["in_tree_pdf_url"] = f"{REPO_URL}/blob/main/{rel_pdf}"
            deriv_file = entry_fs / "DERIVATION.md"
            if deriv_file.is_file():
                rel_deriv = deriv_file.relative_to(src).as_posix()
                record["derivation_url"] = f"{REPO_URL}/blob/main/{rel_deriv}"
            readme_file = entry_fs / "README.md"
            if readme_file.is_file():
                rel_readme = readme_file.relative_to(src).as_posix()
                record["suite_readme_url"] = f"{REPO_URL}/blob/main/{rel_readme}"
            readme_zh_file = entry_fs / "README.zh-CN.md"
            if readme_zh_file.is_file():
                rel_readme_zh = readme_zh_file.relative_to(src).as_posix()
                record["suite_readme_zh_url"] = f"{REPO_URL}/blob/main/{rel_readme_zh}"

        entries.append(record)
    if include_companion_papers:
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
    src: Path,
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
        "extra_axioms": undisclosed_axioms(src),
        "bricks": sum(1 for e in entries if e["board"] == "bricks"),
        "challenges": sum(1 for e in entries if e["board"] == "challenges"),
        "open_conjectures": sum(1 for e in entries if e["board"] == "conjectures"),
    }
    if include_companion_papers:
        stats["companion_pdfs"] = sum(1 for e in entries if e.get("paper_pdf_url"))
        stats["zenodo_dois"] = sum(1 for e in entries if e.get("paper_doi_url"))
    return stats


def load_catalog(
    src: Path,
    translations: dict | None = None,
    entry_zh: dict | None = None,
    *,
    include_companion_papers: bool = PUBLISH_COMPANION_PAPERS,
) -> tuple[dict, dict, dict]:
    data = yaml.safe_load((src / "formalization.yaml").read_text(encoding="utf-8"))
    entries = entry_records(
        src, data, entry_zh, include_companion_papers=include_companion_papers
    )
    domains = domain_rows(list(data["domains"]), entries)
    domain_catalog, statements_en, statements_zh = load_domain_catalog(src, translations)
    payload: dict = {
        "project": data.get("project", "FormalChem"),
        "library": data.get("core_library", "ChemPaperLib"),
        "package_name": detect_package_name(src, data.get("project", "FormalChem")),
        "license": data.get("license", "Apache-2.0"),
        "lean": data.get("lean_version", ""),
        "toolchain": data.get("toolchain", ""),
        "repo": REPO_URL,
    }
    if data.get("alpha_library"):
        payload["alpha_library"] = data["alpha_library"]
    if include_companion_papers:
        payload["papers_release_url"] = PAPERS_RELEASE_URL
    if (src / "docs" / "ASSUMPTION_LEDGER.md").is_file():
        payload["assumption_ledger_url"] = f"{REPO_URL}/blob/main/docs/ASSUMPTION_LEDGER.md"
    if (src / "docs" / "zh-CN" / "ASSUMPTION_LEDGER.md").is_file():
        payload["assumption_ledger_zh_url"] = f"{REPO_URL}/blob/main/docs/zh-CN/ASSUMPTION_LEDGER.md"
    payload["library_roots"] = detect_library_roots(src, payload["library"])
    community_docs = detect_community_docs(
        src, include_companion_papers=include_companion_papers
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
                src, entries, domains, include_companion_papers=include_companion_papers
            ),
        }
    )
    return payload, statements_en, statements_zh


def undisclosed_axioms(src: Path) -> int:
    """Axioms in the megatheorem registry that are still waiting to be discharged."""
    registry: Path | None = None
    for root_name in ("Chemlib", "ChemPaperLib"):
        cand = src / root_name / "Megatheorems" / "registry.yaml"
        if cand.is_file():
            registry = cand
            break
    if registry is None:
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


_ASCII_INT_RE = re.compile(r"^(?:0|[1-9][0-9]{0,2}(?:,[0-9]{3})*|[1-9][0-9]*)$")


def _clean_md_int(cell: str) -> int | None:
    cleaned = cell.replace("*", "").strip()
    if not _ASCII_INT_RE.fullmatch(cleaned):
        return None
    digits = cleaned.replace(",", "")
    if len(digits) > 18:
        return None
    try:
        return int(digits)
    except ValueError:
        return None


def parse_premise_audit(src: Path) -> dict | None:
    """Parse repository-wide premise audit stats from docs/ASSUMPTION_LEDGER.md
    and shared base structures from ChemPaperLib/Foundations/Premises.lean."""
    ledger = src / "docs" / "ASSUMPTION_LEDGER.md"
    if not ledger.is_file():
        return None
    text = ledger.read_text(encoding="utf-8")
    begin_marker = "<!-- generated:ledger-summary:begin -->"
    end_marker = "<!-- generated:ledger-summary:end -->"
    start = text.find(begin_marker)
    end = text.find(end_marker)
    if start == -1 or end == -1 or end <= start:
        return None

    block = text[start + len(begin_marker):end]
    header_cols: list[str] = []
    domains = 0
    total_cells: list[str] | None = None

    for raw_line in block.splitlines():
        line = raw_line.strip()
        if not line.startswith("|"):
            continue
        cells = [c.strip() for c in line.strip("|").split("|")]
        if not header_cols:
            header_cols = [c.lower() for c in cells]
            continue
        if all(re.fullmatch(r":?-+:?", c) for c in cells if c):
            continue
        if line.startswith("| `"):
            domains += 1
            continue
        if cells and cells[0].replace("*", "").strip().lower() == "total":
            total_cells = cells

    if not total_cells or len(total_cells) < 9:
        return None

    col_idx = {name: i for i, name in enumerate(header_cols)}

    def cell_at(name: str, fallback: int) -> str:
        idx = col_idx.get(name, fallback)
        return total_cells[idx] if idx < len(total_cells) else ""

    structures = _clean_md_int(cell_at("structures", 1))
    modules = _clean_md_int(cell_at("modules", 2))
    data_structures = _clean_md_int(cell_at("data", 5))
    prop_structures = _clean_md_int(cell_at("prop", 6))
    shared_base_migrations = _clean_md_int(cell_at("shared-base migrations", 7))
    witness_raw = cell_at("witnessed structures", 8).replace("*", "").strip()
    witness_match = re.match(r"^([\d,]+)\s*/\s*[\d,]+$", witness_raw)
    witnessed = int(witness_match.group(1).replace(",", "")) if witness_match else None

    if None in (
        structures,
        witnessed,
        modules,
        data_structures,
        prop_structures,
        shared_base_migrations,
    ):
        return None

    shared_bases: list[str] = []
    premises_file: Path | None = None
    for root_name in ("Chemlib", "ChemPaperLib"):
        cand = src / root_name / "Foundations" / "Premises.lean"
        if cand.is_file():
            premises_file = cand
            break
    if premises_file is not None:
        for line in premises_file.read_text(encoding="utf-8").splitlines():
            m = re.match(r"^structure\s+([A-Za-z_][A-Za-z0-9_']*)\b", line)
            if m:
                shared_bases.append(m.group(1))

    return {
        "structures": structures,
        "witnessed": witnessed,
        "modules": modules,
        "data_structures": data_structures,
        "prop_structures": prop_structures,
        "shared_base_migrations": shared_base_migrations,
        "shared_bases": shared_bases,
        "domains": domains,
    }


def parse_semantic_audit(src: Path) -> dict | None:
    """Parse semantic audit coverage summary from docs/SEMANTIC_AUDIT.md.

    Supports both the repository-wide Coverage Summary layout (160/525+ proved
    entries, introduced in PR #75) and the earlier Tier-0-only layout, failing
    closed (returning None) if any required metric is missing, malformed,
    duplicated, or inconsistent.
    """
    audit_path = src / "docs" / "SEMANTIC_AUDIT.md"
    if not audit_path.is_file():
        return None
    text = audit_path.read_text(encoding="utf-8")

    in_summary = False
    seen_header = False
    seen_sep = False
    seen_table = False
    denom_scope: str | None = None
    audited_scope: str | None = None
    catalog_total: int | None = None
    entries_audited: int | None = None
    entries_passing: int | None = None
    baseline_audited: int | None = None
    baseline_passing: int | None = None
    baseline_total: int | None = None
    verified_faithful: int | None = None
    verified_with_caveats: int | None = None
    needs_revision: int | None = None
    pending: int | None = None
    stale: int | None = None
    declarations_audited: int | None = None
    records_total: int | None = None
    seen_metrics: set[str] = set()
    snapshot_commits: set[str] = set()

    # Unified snapshot commit matcher (accepts bold or unbolded code spans).
    commit_re = re.compile(r"\bat\s+\*{0,2}`([0-9a-f]{7,40})`\*{0,2}")
    faithful_re = re.compile(r"\*{0,2}([+-]?[0-9,]+)\*{0,2}\s+`verified_faithful`")
    caveats_re = re.compile(r"\*{0,2}([+-]?[0-9,]+)\*{0,2}\s+`verified_with_caveats`")
    ratio_re = re.compile(r"^\*{0,2}([+-]?[0-9,]+)\s*/\s*([+-]?[0-9,]+)\*{0,2}$")
    passing_ratio_re = re.compile(
        r"\*{0,2}([+-]?[0-9,]+)\s*/\s*([+-]?[0-9,]+)(?:\s*\([^)]*\))?\*{0,2}\s+passing"
    )

    def mark_metric(key: str) -> bool:
        if key in seen_metrics:
            return False
        seen_metrics.add(key)
        return True

    for raw_line in text.splitlines():
        line = raw_line.strip()
        if line.startswith("## ") or line.startswith("### "):
            if in_summary:
                break
            if re.match(r"^##\s+Coverage Summary\b", line):
                in_summary = True
            continue
        if not in_summary:
            continue
        if not line.startswith("|"):
            if not seen_table and not line.startswith(">"):
                for sha in commit_re.findall(line):
                    snapshot_commits.add(sha)
            continue

        if not line.endswith("|"):
            return None
        cells = [c.strip() for c in line[1:-1].split("|")]
        if len(cells) != 4:
            return None

        if not seen_header:
            if cells[0].lower() != "metric":
                return None
            seen_header = True
            seen_table = True
            continue
        if not seen_sep:
            if not all(re.fullmatch(r":?-+:?", c) for c in cells):
                return None
            seen_sep = True
            continue

        metric, count_cell, _share_cell, notes = cells
        count_val = _clean_md_int(count_cell)

        if metric.startswith("Repository `proved` catalog denominator"):
            if not mark_metric("catalog_total"):
                return None
            denom_scope = "repository"
            catalog_total = count_val
        elif metric.startswith("Tier-0 deduplicated"):
            if not mark_metric("catalog_total"):
                return None
            denom_scope = "tier0"
            catalog_total = count_val
        elif metric.startswith("Repository `proved` entries audited"):
            if not mark_metric("entries_audited"):
                return None
            audited_scope = "repository"
            entries_audited = count_val
            for sha in commit_re.findall(metric) + commit_re.findall(notes):
                snapshot_commits.add(sha)
        elif metric.startswith("Tier-0 audited"):
            if not mark_metric("entries_audited"):
                return None
            audited_scope = "tier0"
            entries_audited = count_val
            for sha in commit_re.findall(metric) + commit_re.findall(notes):
                snapshot_commits.add(sha)
        elif metric.startswith("`current` passing"):
            if not mark_metric("entries_passing"):
                return None
            entries_passing = count_val
            for sha in commit_re.findall(metric) + commit_re.findall(notes):
                snapshot_commits.add(sha)
            m_vf = faithful_re.search(notes)
            if m_vf:
                verified_faithful = _clean_md_int(m_vf.group(1))
            m_vc = caveats_re.search(notes)
            if m_vc:
                verified_with_caveats = _clean_md_int(m_vc.group(1))
        elif metric.startswith("Priority / High-Impact Baseline"):
            if not mark_metric("baseline"):
                return None
            m_cell = ratio_re.fullmatch(count_cell)
            m_bp = passing_ratio_re.search(notes)
            if not (m_cell and m_bp):
                return None
            cell_num = _clean_md_int(m_cell.group(1))
            cell_den = _clean_md_int(m_cell.group(2))
            note_pass = _clean_md_int(m_bp.group(1))
            note_den = _clean_md_int(m_bp.group(2))
            if (
                cell_num is None
                or cell_den is None
                or note_pass is None
                or note_den is None
                or cell_den != note_den
                or not (0 <= note_pass <= cell_num <= cell_den)
            ):
                return None
            baseline_audited = cell_num
            baseline_passing = note_pass
            baseline_total = note_den
        elif metric.startswith("`needs_revision`"):
            if not mark_metric("needs_revision"):
                return None
            needs_revision = count_val
        elif metric.startswith("`pending`"):
            if not mark_metric("pending"):
                return None
            pending = count_val
        elif metric.startswith("`stale`"):
            if not mark_metric("stale"):
                return None
            stale = count_val
            for sha in commit_re.findall(metric) + commit_re.findall(notes):
                snapshot_commits.add(sha)
        elif metric.startswith("Registered declarations audited") or metric.startswith(
            "Total registered declarations audited"
        ):
            if not mark_metric("declarations_audited"):
                return None
            declarations_audited = count_val
            for sha in commit_re.findall(metric) + commit_re.findall(notes):
                snapshot_commits.add(sha)
        elif metric.startswith("Total appended records"):
            if not mark_metric("records_total"):
                return None
            records_total = count_val

    if not (seen_header and seen_sep):
        return None
    if (
        len(snapshot_commits) != 1
        or denom_scope not in ("repository", "tier0")
        or denom_scope != audited_scope
    ):
        return None
    scope = denom_scope
    audited_commit = next(iter(snapshot_commits))

    required_ints = (
        catalog_total,
        entries_audited,
        entries_passing,
        verified_faithful,
        verified_with_caveats,
        needs_revision,
        stale,
        pending,
        declarations_audited,
        records_total,
    )
    if any(v is None for v in required_ints):
        return None
    assert (
        catalog_total is not None
        and entries_audited is not None
        and entries_passing is not None
        and verified_faithful is not None
        and verified_with_caveats is not None
        and needs_revision is not None
        and stale is not None
        and pending is not None
        and declarations_audited is not None
        and records_total is not None
    )
    if (
        catalog_total <= 0
        or not (0 <= entries_passing <= entries_audited <= catalog_total)
        or verified_faithful < 0
        or verified_with_caveats < 0
        or verified_faithful + verified_with_caveats != entries_passing
        or needs_revision < 0
        or stale < 0
        or pending < 0
        or entries_passing + needs_revision != entries_audited
        or entries_audited + pending + stale != catalog_total
        or declarations_audited <= 0
        or records_total < entries_audited
    ):
        return None
    if scope == "repository" and (baseline_passing is None or baseline_total is None):
        return None
    if baseline_passing is not None or baseline_total is not None:
        if (
            baseline_audited is None
            or baseline_passing is None
            or baseline_total is None
            or baseline_total <= 0
            or not (0 <= baseline_passing <= baseline_audited <= baseline_total <= entries_audited)
            or baseline_passing > entries_passing
            or (baseline_audited - baseline_passing) > needs_revision
        ):
            return None

    result: dict = {
        "scope": scope,
        "catalog_total": catalog_total,
        "entries_audited": entries_audited,
        "entries_passing": entries_passing,
        "verified_faithful": verified_faithful,
        "verified_with_caveats": verified_with_caveats,
        "needs_revision": needs_revision,
        "stale": stale,
        "pending": pending,
        "declarations_audited": declarations_audited,
        "records_total": records_total,
        "audited_commit": audited_commit,
        "url": f"{REPO_URL}/blob/main/docs/SEMANTIC_AUDIT.md",
    }
    if baseline_passing is not None and baseline_total is not None:
        result["baseline_passing"] = baseline_passing
        result["baseline_total"] = baseline_total
    if (src / "docs" / "zh-CN" / "SEMANTIC_AUDIT.md").is_file():
        result["zh_url"] = f"{REPO_URL}/blob/main/docs/zh-CN/SEMANTIC_AUDIT.md"
    return result


def detect_community_docs(
    src: Path, *, include_companion_papers: bool = PUBLISH_COMPANION_PAPERS
) -> dict:
    """Detect community, papers index, and governance docs present in src.

    Checks v0.5 docs/ and roadmap/ destinations first with automatic fallback
    to v0.4 root paths so PR 4 / PR 5 migrations never break links.
    """
    docs: dict[str, str] = {}
    file_candidates: list[tuple[str, tuple[str, ...]]] = [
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
                docs[key] = f"{REPO_URL}/blob/main/{rel}"
                break
    dir_checks = (
        ("roadmap_dir_url", "roadmap"),
        ("rubrics_url", "review/rubrics"),
    )
    for key, rel in dir_checks:
        if (src / rel).is_dir():
            docs[key] = f"{REPO_URL}/tree/main/{rel}"
    return docs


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


def load_v05_fqn_map(src: Path) -> tuple[dict[str, str], dict[str, str]]:
    """Load catalog/v05_fqn_map.json when present (PR 4+ dual-root transition).

    Returns (old_to_new, new_to_old) string mappings. Supports both the v2.2
    object schema {old_fqn: {"new_fqn": ...}} and flat {old_fqn: new_fqn}.
    """
    path = src / "catalog" / "v05_fqn_map.json"
    if not path.is_file():
        return {}, {}
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}, {}
    if not isinstance(raw, dict):
        return {}, {}
    old_to_new: dict[str, str] = {}
    new_to_old: dict[str, str] = {}
    for old_fqn, val in raw.items():
        if not isinstance(old_fqn, str):
            continue
        new_fqn = val.get("new_fqn") if isinstance(val, dict) else val
        if isinstance(new_fqn, str) and new_fqn:
            old_to_new[old_fqn] = new_fqn
            new_to_old.setdefault(new_fqn, old_fqn)
    return old_to_new, new_to_old


def detect_library_roots(src: Path, fallback_lib: str) -> list[str]:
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
                        if isinstance(item, dict) and isinstance(item.get("name"), str):
                            name = item["name"].strip()
                            if name and name not in seen:
                                seen.add(name)
                                roots.append(name)
        else:
            in_lean_lib = False
            for raw_line in text.splitlines():
                line = raw_line.strip()
                if not line or line.startswith("#"):
                    continue
                if line.startswith("["):
                    in_lean_lib = bool(re.match(r"^\[\[\s*lean_lib\s*\]\]\s*(?:#.*)?$", line))
                    continue
                if in_lean_lib:
                    m = re.match(r'^name\s*=\s*(?:"([^"]+)"|\'([^\']+)\')', line)
                    if m:
                        name = (m.group(1) or m.group(2) or "").strip()
                        if name and name not in seen:
                            seen.add(name)
                            roots.append(name)
    return roots or [fallback_lib]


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
    commit_ref: str = "main",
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

    file_cache: dict[str, list[str]] = {}
    examples: list[dict] = []

    for canonical_fqn in FEATURED_EXAMPLE_FQNS:
        candidates = [canonical_fqn]
        mapped = old_to_new.get(canonical_fqn)
        if mapped and mapped not in candidates:
            candidates.append(mapped)
        if canonical_fqn.startswith("ChemPaperLib."):
            suffix = canonical_fqn[len("ChemPaperLib."):]
            for alt_root in ("Chemlib.", "ChemlibAlpha."):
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
            continue
        entry, module = hit
        if not module:
            continue
        rel_file = module.replace(".", "/") + ".lean"
        lean_path = src / rel_file
        if not lean_path.is_file():
            continue

        lines = file_cache.get(rel_file)
        if lines is None:
            lines = lean_path.read_text(encoding="utf-8").splitlines()
            file_cache[rel_file] = lines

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
            continue

        signature = _extract_lean_signature(lines, line_idx)
        if not signature:
            continue

        line_no = line_idx + 1
        blob_ref = commit_ref or "main"
        item: dict = {
            "fqn": fqn,
            "entry_title": entry["title"],
            "entry_title_zh": entry.get("title_zh", ""),
            "domain": entry["domain"],
            "module": module,
            "file": rel_file,
            "line": line_no,
            "url": f"{REPO_URL}/blob/{blob_ref}/{rel_file}#L{line_no}",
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


def _count_formalization_fast(text: str) -> tuple[int, int, int]:
    """Fast line-based counter for formalization.yaml commits.
    Returns (proved_entries, verified_theorems, active_scientific_domains)."""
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
    return entries, theorems, len(domains)


def _count_formalization_yaml(text: str) -> tuple[int, int, int]:
    """Fallback YAML counter using CSafeLoader when indentation diverges."""
    try:
        data = yaml.load(text, Loader=_YAML_LOADER) or {}
    except yaml.YAMLError:
        return 0, 0, 0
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


def parse_citation(src: Path) -> dict | None:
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
    url = str(doc.get("repository-code") or REPO_URL).strip()
    if not title:
        return None
    return {
        "title": title,
        "version": version,
        "date_released": date_released,
        "url": url,
    }


def parse_growth(src: Path, expected_head: tuple[int, int, int] | None = None) -> list[dict]:
    """Build a commit-by-commit growth timeline of proved entries, theorems,
    and active scientific domains from formalization.yaml git history."""
    raw = git(
        src,
        "log",
        "--first-parent",
        "--reverse",
        "--format=%H\t%cs",
        "HEAD",
        "--",
        "formalization.yaml",
    )
    if not raw:
        return []

    commits: list[tuple[str, str]] = []
    for line in raw.splitlines():
        parts = line.split("\t", 1)
        if len(parts) == 2:
            commits.append((parts[0], parts[1]))
    if not commits:
        return []

    blobs = _read_git_blobs(src, [sha for sha, _ in commits], "formalization.yaml")
    points: list[dict] = []
    for (sha, day), text in zip(commits, blobs):
        if text is None:
            continue
        entries, theorems, domains = _count_formalization_fast(text)
        if entries == 0 and theorems == 0 and "proved" in text:
            entries, theorems, domains = _count_formalization_yaml(text)
        points.append(
            {
                "date": day,
                "commit": sha[:7],
                "entries": entries,
                "theorems": theorems,
                "domains": domains,
            }
        )

    if not points:
        return []

    # Cross-check the fast counter against HEAD's full YAML parse; fall back
    # to CSafeLoader if an unusual formatting shift ever causes drift.
    if expected_head is not None and (
        points[-1]["entries"],
        points[-1]["theorems"],
        points[-1]["domains"],
    ) != expected_head:
        points = []
        for (sha, day), text in zip(commits, blobs):
            if text is None:
                continue
            entries, theorems, domains = _count_formalization_yaml(text)
            points.append(
                {
                    "date": day,
                    "commit": sha[:7],
                    "entries": entries,
                    "theorems": theorems,
                    "domains": domains,
                }
            )
        if not points:
            return []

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

    return deduped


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
            for e in catalog["entries"]
            if e.get("proved")
            and (e.get("paper_pdf_url") or e.get("paper_doi_url") or e.get("derivation_url"))
        ]

    growth_export = {
        "project": catalog["project"],
        "repo": catalog["repo"],
        "source_commit": catalog["source_commit"],
        "generated": catalog["generated"],
        "series": catalog.get("growth") or [],
    }
    return summary, growth_export


def main() -> None:
    default_out = BASE / "src" / "data" / "catalog.json"
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=SRC,
                        help="checkout of the FormalChem library repository")
    parser.add_argument("--out", type=Path, default=default_out,
                        help="output payload (default: src/data/catalog.json)")
    parser.add_argument("--data-dir", type=Path, default=BASE / "src" / "data",
                        help="output directory for the generated payloads "
                             "(default: src/data)")
    parser.add_argument("--public-data-dir", type=Path, default=None,
                        help="output directory for public downloadable JSON files "
                             "(default: public/data when --out is default, else <out-dir>/public-data)")
    parser.add_argument("--include-companion-papers", action="store_true",
                        default=PUBLISH_COMPANION_PAPERS,
                        help="emit companion paper PDF/DOI/TeX metadata into portal payloads "
                             "and public JSON exports (off by default)")
    parser.add_argument("--include-open-conjectures", action="store_true",
                        default=PUBLISH_OPEN_CONJECTURES,
                        help="emit literature candidate open conjectures from Conjectures/README.md "
                             "(off by default)")
    args = parser.parse_args()

    src = args.source.resolve()
    if not (src / "formalization.yaml").is_file():
        parser.error(f"no formalization.yaml in {src}; pass --source <library checkout>")

    include_papers = bool(args.include_companion_papers)
    include_conjectures = bool(args.include_open_conjectures)
    tr_dir = BASE / "translations"
    translations = load_translations(tr_dir)
    entry_zh = {**_read_json(tr_dir / "entries.json"), **_read_json(tr_dir / "entries-w3.json")}
    conj_zh = _read_json(tr_dir / "conjectures.json")
    decl_texts = load_declaration_texts(tr_dir)
    decl_en = {k: v.get("en", "") for k, v in decl_texts.items() if v.get("en")}
    decl_zh = {k: v.get("zh", "") for k, v in decl_texts.items() if v.get("zh")}

    catalog, statements_en, statements_zh = load_catalog(
        src, translations, entry_zh, include_companion_papers=include_papers
    )
    old_to_new, new_to_old = load_v05_fqn_map(src)
    active_fqns = {decl_item["name"] for decl_item in catalog["declarations"]}
    for fqn in active_fqns:
        if fqn in decl_en and fqn in decl_zh:
            continue
        legacy_candidates: list[str] = []
        mapped_old = new_to_old.get(fqn)
        if mapped_old:
            legacy_candidates.append(mapped_old)
        for prefix in ("Chemlib.", "ChemlibAlpha."):
            if fqn.startswith(prefix):
                legacy_candidates.append("ChemPaperLib." + fqn[len(prefix):])
                break
        for old_key in legacy_candidates:
            if fqn not in decl_en and old_key in decl_en:
                decl_en[fqn] = decl_en[old_key]
            if fqn not in decl_zh and old_key in decl_zh:
                decl_zh[fqn] = decl_zh[old_key]

    source_commit = git(src, "rev-parse", "--short", "HEAD")
    catalog["conjectures"] = parse_conjectures(src, conj_zh) if include_conjectures else []
    catalog["activity"] = parse_activity(src, include_companion_papers=include_papers)
    citation = parse_citation(src)
    if citation is not None:
        catalog["citation"] = citation
    premise_audit = parse_premise_audit(src)
    if premise_audit is not None:
        catalog["premise_audit"] = premise_audit
    semantic_audit = parse_semantic_audit(src)
    if semantic_audit is not None:
        catalog["semantic_audit"] = semantic_audit
    catalog["examples"] = extract_featured_examples(
        src,
        catalog["entries"],
        decl_en,
        decl_zh,
        commit_ref=source_commit or "main",
        old_to_new=old_to_new,
    )
    out_decl_en = {fqn: decl_en[fqn] for fqn in active_fqns if fqn in decl_en}
    out_decl_zh = {fqn: decl_zh[fqn] for fqn in active_fqns if fqn in decl_zh}
    s = catalog["stats"]
    catalog["growth"] = parse_growth(
        src, expected_head=(s["entries"], s["theorems"], s["scientific_live"])
    )
    catalog["source_commit"] = source_commit
    catalog["generated"] = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    def write(path: Path, data: dict) -> int:
        path.parent.mkdir(parents=True, exist_ok=True)
        text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
        path.write_text(text, encoding="utf-8")
        return path.stat().st_size

    def write_pretty(path: Path, data: dict) -> int:
        path.parent.mkdir(parents=True, exist_ok=True)
        text = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
        path.write_text(text, encoding="utf-8")
        return path.stat().st_size

    data_dir = args.out.parent if args.out else args.data_dir
    if args.public_data_dir is not None:
        public_data_dir = args.public_data_dir
    elif args.out.resolve() == default_out.resolve():
        public_data_dir = BASE / "public" / "data"
    else:
        public_data_dir = data_dir / "public-data"

    size = write(args.out, catalog)
    en_size = write(data_dir / "statements.en.json", statements_en)
    zh_size = write(data_dir / "statements.zh.json", statements_zh)
    d_en = write(data_dir / "declaration-text.en.json", out_decl_en)
    d_zh = write(data_dir / "declaration-text.zh.json", out_decl_zh)

    summary_export, growth_export = build_public_exports(
        catalog, include_companion_papers=include_papers
    )
    pub_summary_size = write_pretty(public_data_dir / "library-summary.json", summary_export)
    pub_growth_size = write_pretty(public_data_dir / "growth.json", growth_export)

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
        f"theorems={s['theorems']} entries={s['entries']} "
        f"{papers_label} "
        f"domains={s['scientific_live']}/{s['scientific_domains']} live, "
        f"conjectures={len(catalog['conjectures'])}, "
        f"examples={len(catalog['examples'])}, "
        f"growth={len(catalog['growth'])} points, "
        f"premise_audit={pa_label}, "
        f"semantic_audit={sa_label}"
    )
    print(f"wrote statements.en.json ({en_size / 1024:.1f} KB, {len(statements_en)} targets)")
    print(f"wrote statements.zh.json ({zh_size / 1024:.1f} KB, {len(statements_zh)} targets)")
    print(f"wrote declaration-text.en.json ({d_en / 1024:.1f} KB, {len(out_decl_en)} declarations)")
    print(f"wrote declaration-text.zh.json ({d_zh / 1024:.1f} KB, {len(out_decl_zh)} declarations)")
    print(
        f"wrote {public_data_dir / 'library-summary.json'} ({pub_summary_size / 1024:.1f} KB) "
        f"and {public_data_dir / 'growth.json'} ({pub_growth_size / 1024:.1f} KB)"
    )


if __name__ == "__main__":
    main()
