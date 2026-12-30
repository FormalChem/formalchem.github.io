"""Portal metadata, publication defaults and shared classification rules."""

from __future__ import annotations

import re
from pathlib import Path


BASE = Path(__file__).resolve().parents[1]  # Site repository
SRC = BASE.parent  # Library checkout, overridden by --source
REPO_URL = "https://github.com/FormalChem/FormalChem"
CHEMLIB_REPO_URL = "https://github.com/FormalChem/chemlib"
DEFAULT_CHEMLIB_REPO_URL = CHEMLIB_REPO_URL
RESEARCH_REPO_URL = "https://github.com/FormalChem/FormalChem-Research"
PAPERS_RELEASE_TAG = "papers-v0.3"
PAPERS_RELEASE_URL = f"{REPO_URL}/releases/tag/{PAPERS_RELEASE_TAG}"
_FULL_SHA_RE = re.compile(r"^[0-9a-f]{40}$")
_IMMUTABLE_RELEASE_TAG_RE = re.compile(
    r"^v[0-9]+\.[0-9]+(?:\.[0-9]+)?(?:[-+][A-Za-z0-9.-]+)?$"
)
_GITHUB_REPO_SLUG_RE = re.compile(
    r"^https://github\.com/([A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+)$"
)
# Publication defaults can be overridden independently on the command line.
PUBLISH_COMPANION_PAPERS = True
PUBLISH_OPEN_CONJECTURES = True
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

# Only exact study-to-deposit matches. MorseAnd2DLJ covers just part of the v4 monograph.
STUDY_ZENODO_SUITES = {
    "perdew-sun-exact-exchange": "Conjectures/PerdewSunFx",
    "muller-q2-atomic": "Conjectures/MullerQ2Atomic",
    "universal-ionization-67": "Conjectures/UniversalIonization",
    "be-ionization": "Conjectures/BeIonization",
    "lj8-global-optimality": "Conjectures/LJ8GlobalMin",
    "mohar-median-eigenvalues": "Conjectures/Mohar",
    "lower-endotactic-persistence": "Conjectures/LowerEndotacticPersistence",
    "catalysis-hopf-erk": "Conjectures/CatalysisHopfERK",
    "electrocatalysis-limits": "Conjectures/ElectrocatalysisGlobalLimits",
    "fancher-horowitz-tur": "Conjectures/FancherHorowitz",
    "phase-eq-nrtl": "Conjectures/PhaseEqThermo",
}

# `Megatheorems` was retired in chemlib v0.34.0 / FormalChem v0.12.0; it stays
# in INFRASTRUCTURE solely so parse_growth() excludes it when replaying
# historical pre-v0.12.0 git snapshots.
INFRASTRUCTURE = {"Megatheorems", "Meta"}

# Curated showcase declarations rendered on the portal with verbatim Lean 4
# type signatures extracted directly from dual-blind-audited core chemistry modules.
FEATURED_EXAMPLE_FQNS: tuple[str, ...] = (
    "ChemPaperLib.Thermodynamics.GibbsPhaseRule.gibbs_phase_rule_nonreactive",
    "ChemPaperLib.StatisticalMechanics.Equipartition.equipartition_per_degree",
    "ChemPaperLib.Electrochemistry.Marcus.marcusBarrier_from_parabolas",
    "ChemPaperLib.Kinetics.ArrheniusLaw.log_arrhenius",
    "ChemPaperLib.QuantumChemistry.SpinHalf.bloch_orthogonal_iff_antipodal",
    "ChemPaperLib.Foundations.Stoichiometry.dotProduct_eq_zero_of_mem_conservationSubspace",
)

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

# Presentation grouping of the 22 active namespaces (21 scientific + Meta) into
# four layers. The Lean namespaces and the catalog enumeration stay untouched;
# this only orders the portal's domain overview.
GROUPS = {
    "foundations": ["Foundations", "Bridges", "Dynamics", "Composition", "Meta"],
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
    "Bridges": "Cross-domain dimensional, transport and stoichiometric bridges",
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
    "Composition": "机制组合", "Bridges": "跨域桥接",
    "Meta": "元数据",
}

SCOPE_ZH = {
    "Foundations": "化学计量、守恒律、SI 与 CODATA 单位",
    "Bridges": "跨领域量纲、输运与化学计量桥接",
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
    "Meta": "带类型的证明状态标签与形式化元数据",
}

MONOGRAM = {
    "Foundations": "Fo", "Structure": "St", "QuantumChemistry": "Qc",
    "Thermodynamics": "Td", "StatisticalMechanics": "Sm", "Kinetics": "Ki",
    "SurfaceAndCatalysis": "Su", "Electrochemistry": "El", "MaterialsAndSolidState": "Ma",
    "OrganicAndInorganic": "Oi", "Biochemistry": "Bi", "Dynamics": "Dy",
    "Composition": "Co", "Bridges": "Br",
    "AnalyticalChemistry": "Ac", "PolymerAndSoftMatter": "Po", "ChemicalEngineering": "Ce",
    "SpectroscopyAndPhotochemistry": "Sp", "NuclearAndRadiochemistry": "Nu",
    "ComputationalChemistry": "Cc", "EnvironmentalAndGeochemistry": "Eg",
    "Meta": "Me",
}

_AUDIT_VERDICT_SEVERITY: dict[str, int] = {
    "verified_faithful": 0,
    "verified_with_caveats": 1,
    "needs_revision": 2,
}
_VALID_AUDIT_VERDICTS = frozenset(_AUDIT_VERDICT_SEVERITY)


def board_of(kind: str, status: str) -> str:
    """Two boards, four buckets. The foundation holds what is already understood
    as solid ground: the proved base, the core modules nobody has claimed yet,
    and classic theorems that were never formalized. Unresolved chemistry
    conjectures are problems, not ground, and are rendered separately so the two
    are never mixed."""
    if status == "proved":
        return "proved"
    return BOARD_RULES.get((kind, status), "other")
