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
import hashlib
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


class _UniqueKeyLoader(_YAML_LOADER):
    def construct_mapping(self, node, deep=False):
        mapping = super().construct_mapping(node, deep=deep)
        if len(mapping) != len(node.value):
            raise yaml.YAMLError(f"Duplicate mapping key near {node.start_mark}")
        return mapping


def _unique_json_object(pairs: list[tuple]) -> dict:
    mapping = dict(pairs)
    if len(mapping) != len(pairs):
        raise ValueError("Duplicate JSON key")
    return mapping


def _load_evidence(path: Path, *, as_json: bool = False) -> dict:
    try:
        text = path.read_text(encoding="utf-8")
        if as_json:
            doc = json.loads(text, object_pairs_hook=_unique_json_object)
        else:
            doc = yaml.load(text, Loader=_UniqueKeyLoader)
    except (ValueError, yaml.YAMLError) as exc:
        raise RuntimeError(f"Invalid evidence file {path}: {exc}") from exc
    if not isinstance(doc, dict) or type(doc.get("schema_version")) is not int or doc["schema_version"] != 1:
        raise RuntimeError(f"{path}: expected schema_version 1")
    return doc


def _nonempty(value: object) -> bool:
    return isinstance(value, str) and bool(value.strip())


def _valid_caveats(value: object) -> bool:
    return isinstance(value, list) and all(_nonempty(item) for item in value)


BASE = Path(__file__).resolve().parent          # site root = this repository
SRC = BASE.parent                                # library checkout, overridden by --source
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
# Keep companion papers and unformalized open-conjecture backlog unpublished
# until flagship manuscripts / audited hard open problems are ready; pass
# --include-companion-papers or --include-open-conjectures to enable.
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


def undisclosed_axioms(core_src: Path, core_root: str) -> int:
    """Axioms in the megatheorem registry that are still waiting to be discharged.

    Fails closed (RuntimeError) if registry.yaml is missing, unreadable, invalid
    YAML, not a mapping, or lacks a list-typed `megatheorems` field.
    """
    registry = core_src / core_root / "Megatheorems" / "registry.yaml"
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


def load_open_tasks(src: Path, repo_url: str = REPO_URL) -> list[dict]:
    """Read FormalChem/roadmap/open_tasks.yaml; return [] when the file is absent."""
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
        tid = tid.strip()
        if tid in seen_ids:
            raise RuntimeError(f"{path}: duplicate open task id {tid!r}")
        seen_ids.add(tid)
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
        for key in ("difficulty", "acceptance_command", "suggested_body"):
            if key in raw and raw[key] is not None and not isinstance(raw[key], str):
                raise RuntimeError(f"{path}: {key} must be a string for task {tid!r}")
        task = {
            "id": tid,
            "title": title.strip(),
            "domain": domain.strip(),
            "difficulty": str(raw.get("difficulty") or "").strip(),
            "target_files": [x.strip() for x in target_files],
            "acceptance_command": str(raw.get("acceptance_command") or "").strip(),
            "labels": [x.strip() for x in labels],
            "suggested_body": str(raw.get("suggested_body") or "").strip(),
        }
        if issue_number is not None:
            task["issue_number"] = issue_number
            task["issue_url"] = f"{repo_url}/issues/{issue_number}"
        tasks.append(task)
    return tasks


def load_research_archive(
    research_src: Path,
    research_repo_url: str,
    entry_zh: dict | None = None,
    include_companion_papers: bool = PUBLISH_COMPANION_PAPERS,
) -> dict:
    """Read FormalChem-Research/registry/formalization.yaml into a companion archive.

    The audited core+platform catalog stays in catalog["entries"]; research entries
    are kept separately so entry ownership and 528-entry accounting never collide.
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

    entries: list[dict] = []
    seen_ids: set[str] = set()
    matched_pdfs: set[str] = set()
    matched_dois: set[str] = set()
    for raw in doc["entries"]:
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

        if entry_fs.is_dir():
            for field, filename in (
                ("suite_readme_url", "README.md"),
                ("suite_readme_zh_url", "README.zh-CN.md"),
                ("derivation_url", "DERIVATION.md"),
            ):
                candidate = entry_fs / filename
                if candidate.is_file():
                    record[field] = _github_url(
                        repo_url, full_sha, "blob", candidate.relative_to(research_src).as_posix()
                    )

        if include_companion_papers:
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

    if include_companion_papers:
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
        "schema_version": 1,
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


_LEDGER_FQN_RE = re.compile(r"`((?:ChemPaperLib|Chemlib|FormalChem)\.[A-Za-z0-9_'.]+)`")
_COMPACT_LINK_RE = re.compile(r"\(\.\./([^#)]+\.lean)(?:#L(\d+))?\)")
_FIELD_COLON_RE = re.compile(
    r"^\s*[\w'?]+(?:\s+(?:\{[^{}]*\}|\([^()]*\)|\[[^\[\]]*\]))*\s*:\s*(.*)$"
)


def _classify_lean_struct_kind(repo_src: Path, rel_file: str, line_no: int | None) -> str:
    """Classify a Lean structure at rel_file:line_no as 'prop' or 'data'.

    Scans multi-line structure headers (up to 30 lines) stripping line comments
    and nested `/- ... -/` block comments up to top-level `where` / `:=`, and
    checks for an explicit `: Prop` return type at delimiter depth 0.
    """
    lean_path = repo_src / rel_file
    if not lean_path.is_file() or line_no is None or line_no <= 0:
        return "data"
    try:
        lines = lean_path.read_text(encoding="utf-8").splitlines()
    except OSError:
        return "data"
    idx = line_no - 1
    if idx >= len(lines):
        return "data"

    base_indent = len(lines[idx]) - len(lines[idx].lstrip(" "))
    depth = 0
    in_block_comment = 0
    openers = "({[⟨"
    closers = ")}]⟩"
    header_top_parts: list[str] = []
    header_end_idx = idx
    end_idx = min(len(lines), idx + 30)

    for cur in range(idx, end_idx):
        line = lines[cur]
        stripped = line.lstrip(" ")
        line_indent = len(line) - len(stripped)
        if (
            cur > idx
            and depth == 0
            and in_block_comment == 0
            and stripped
            and line_indent <= base_indent
            and not re.match(r"^(?:where\b|extends\b|:|--|/-)", stripped)
        ):
            break

        i = 0
        n = len(line)
        in_str = False
        top_chars: list[str] = []
        while i < n:
            ch = line[i]
            nxt = line[i + 1] if i + 1 < n else ""
            if in_block_comment > 0:
                if ch == "/" and nxt == "-":
                    in_block_comment += 1
                    i += 2
                    top_chars.append(" ")
                    continue
                if ch == "-" and nxt == "/":
                    in_block_comment -= 1
                    i += 2
                    top_chars.append(" ")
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
                top_chars.append(" ")
                continue
            if ch == '"':
                in_str = True
                i += 1
                top_chars.append(" ")
                continue
            if ch in openers:
                depth += 1
                top_chars.append(" ")
            elif ch in closers:
                if depth > 0:
                    depth -= 1
                top_chars.append(" ")
            elif depth == 0:
                top_chars.append(ch)
            else:
                top_chars.append(" ")
            i += 1

        top_line = "".join(top_chars)
        header_end_idx = cur
        m_end = re.search(r"\bwhere\b|:=", top_line)
        if m_end:
            header_top_parts.append(top_line[:m_end.start()])
            break
        header_top_parts.append(top_line)

    header_top = " ".join(header_top_parts)
    if re.search(r":\s*Prop\b", header_top):
        return "prop"

    block: list[str] = []
    cur = header_end_idx + 1
    while cur < len(lines):
        line = lines[cur]
        if not line.strip():
            cur += 1
            continue
        if len(line) - len(line.lstrip(" ")) <= base_indent:
            break
        block.append(line)
        cur += 1
    if not block:
        return "data"
    least = min(len(line) - len(line.lstrip(" ")) for line in block)
    field_types: list[str] = []
    for line in block:
        if len(line) - len(line.lstrip(" ")) != least:
            continue
        m = _FIELD_COLON_RE.match(line)
        if m:
            field_types.append(m.group(1).strip())
    if field_types and all(t == "Prop" or t.endswith(" Prop") for t in field_types):
        return "prop"
    return "data"


def _parse_assumption_ledger_single(repo_src: Path) -> dict:
    """Parse a single repository's docs/ASSUMPTION_LEDGER.md (fail-closed).

    Supports both the FormalChem generated-summary ledger format and the compact
    5-column Chemlib ledger table emitted by chemlib/scripts/docs_build.py.
    """
    ledger = repo_src / "docs" / "ASSUMPTION_LEDGER.md"
    if not ledger.is_file():
        raise RuntimeError(f"Missing docs/ASSUMPTION_LEDGER.md in {repo_src}")
    text = ledger.read_text(encoding="utf-8")

    begin_marker = "<!-- generated:ledger-summary:begin -->"
    end_marker = "<!-- generated:ledger-summary:end -->"
    start = text.find(begin_marker)
    end = text.find(end_marker)
    if start != -1:
        if end == -1 or end <= start:
            raise RuntimeError(
                f"Malformed ledger-summary markers in {ledger}"
            )
        block = text[start + len(begin_marker):end]
        header_cols: list[str] = []
        domain_names: set[str] = set()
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
                m_dom = re.match(r"^`([^`]+)`$", cells[0])
                domain_names.add(m_dom.group(1) if m_dom else cells[0].strip("`"))
                continue
            if cells and cells[0].replace("*", "").strip().lower() == "total":
                total_cells = cells

        if not total_cells or len(total_cells) < 9:
            raise RuntimeError(f"Incomplete summary Total row in {ledger}")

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
            raise RuntimeError(f"Unparseable numeric summary fields in {ledger}")
        assert (
            structures is not None
            and witnessed is not None
            and modules is not None
            and data_structures is not None
            and prop_structures is not None
            and shared_base_migrations is not None
        )

        fqns: set[str] = set()
        for raw_line in text.splitlines():
            line = raw_line.strip()
            if not line.startswith("|"):
                continue
            cells = [c.strip() for c in line.strip("|").split("|")]
            if len(cells) >= 2 and cells[0].isdigit():
                m_fqn = _LEDGER_FQN_RE.search(cells[1])
                if m_fqn:
                    fqns.add(m_fqn.group(1))

        return {
            "structures": structures,
            "witnessed": witnessed,
            "modules": modules,
            "data_structures": data_structures,
            "prop_structures": prop_structures,
            "shared_base_migrations": shared_base_migrations,
            "domain_names": domain_names,
            "fqns": fqns,
        }

    # Compact 5-column table format (chemlib/scripts/docs_build.py).
    header_cols = []
    seen_sep = False
    fqns = set()
    domain_names = set()
    modules_set: set[str] = set()
    structures = 0
    witnessed = 0
    data_structures = 0
    prop_structures = 0
    shared_base_migrations = 0

    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line.startswith("|") or not line.endswith("|"):
            continue
        cells = [c.strip() for c in line[1:-1].split("|")]
        if not header_cols:
            if [c.lower() for c in cells] == [
                "structure",
                "local fields",
                "extends",
                "inherited from premises",
                "witness",
            ]:
                header_cols = [c.lower() for c in cells]
            continue
        if not seen_sep:
            if all(re.fullmatch(r":?-+:?", c) for c in cells if c):
                seen_sep = True
            continue
        if len(cells) < 5:
            continue
        m_fqn = _LEDGER_FQN_RE.search(cells[0])
        if not m_fqn:
            continue
        fqn = m_fqn.group(1)
        # Shared base structures in Foundations/Premises.lean are tracked in
        # shared_bases rather than as model premise structures.
        if ".Foundations.Premises." in fqn:
            continue
        fqns.add(fqn)
        structures += 1
        parts = fqn.split(".")
        if len(parts) >= 3:
            domain_names.add(parts[1])
        m_link = _COMPACT_LINK_RE.search(cells[0])
        rel_file = m_link.group(1) if m_link else ""
        line_no = int(m_link.group(2)) if (m_link and m_link.group(2)) else None
        modules_set.add(rel_file or fqn.rsplit(".", 1)[0])
        inherited_val = _clean_md_int(cells[3])
        if inherited_val is None:
            raise RuntimeError(f"Invalid inherited field count for {fqn} in {ledger}")
        if inherited_val > 0:
            shared_base_migrations += 1
        witness_cell = cells[4].strip()
        if witness_cell and witness_cell not in {"—", "-", "none", "None"}:
            witnessed += 1
        kind = _classify_lean_struct_kind(repo_src, rel_file, line_no)
        if kind == "prop":
            prop_structures += 1
        else:
            data_structures += 1

    if not (header_cols and seen_sep and structures > 0):
        raise RuntimeError(f"Unable to parse docs/ASSUMPTION_LEDGER.md in {repo_src}")

    return {
        "structures": structures,
        "witnessed": witnessed,
        "modules": len(modules_set),
        "data_structures": data_structures,
        "prop_structures": prop_structures,
        "shared_base_migrations": shared_base_migrations,
        "domain_names": domain_names,
        "fqns": fqns,
    }


def parse_premise_audit(
    src: Path,
    chemlib_src: Path | None = None,
    *,
    is_dual_repo: bool = False,
) -> dict | None:
    """Parse repository-wide premise audit stats from docs/ASSUMPTION_LEDGER.md
    and shared base structures from Foundations/Premises.lean (fail-closed)."""
    if is_dual_repo:
        if chemlib_src is None:
            raise RuntimeError("Dual-repo parse_premise_audit requires chemlib_src")
        premises_file = chemlib_src / "Chemlib" / "Foundations" / "Premises.lean"
    else:
        premises_file = src / "ChemPaperLib" / "Foundations" / "Premises.lean"

    if not premises_file.is_file():
        raise RuntimeError(f"Missing required shared premise base: {premises_file}")

    shared_bases: list[str] = []
    for line in premises_file.read_text(encoding="utf-8").splitlines():
        m = re.match(r"^structure\s+([A-Za-z_][A-Za-z0-9_']*)\b", line)
        if m:
            shared_bases.append(m.group(1))
    if not shared_bases:
        raise RuntimeError(
            f"Shared premise base {premises_file} yielded 0 structure definitions"
        )

    if not is_dual_repo:
        ledger = src / "docs" / "ASSUMPTION_LEDGER.md"
        if not ledger.is_file():
            return None
        parsed = _parse_assumption_ledger_single(src)
        return {
            "structures": parsed["structures"],
            "witnessed": parsed["witnessed"],
            "modules": parsed["modules"],
            "data_structures": parsed["data_structures"],
            "prop_structures": parsed["prop_structures"],
            "shared_base_migrations": parsed["shared_base_migrations"],
            "shared_bases": shared_bases,
            "domains": len(parsed["domain_names"]),
        }

    assert chemlib_src is not None
    chemlib_ledger = _parse_assumption_ledger_single(chemlib_src)
    platform_ledger = _parse_assumption_ledger_single(src)

    chemlib_fqns: set[str] = chemlib_ledger["fqns"]
    platform_fqns: set[str] = platform_ledger["fqns"]

    legacy_chemlib = sorted(f for f in chemlib_fqns if f.startswith("ChemPaperLib."))
    if legacy_chemlib:
        raise RuntimeError(
            "Dual-repo chemlib ASSUMPTION_LEDGER.md contains legacy ChemPaperLib.* FQNs: "
            + ", ".join(legacy_chemlib[:10])
        )
    legacy_platform = sorted(f for f in platform_fqns if f.startswith("ChemPaperLib."))
    if legacy_platform:
        raise RuntimeError(
            "Dual-repo FormalChem ASSUMPTION_LEDGER.md contains legacy ChemPaperLib.* FQNs: "
            + ", ".join(legacy_platform[:10])
        )

    if chemlib_fqns and platform_fqns:
        overlap = chemlib_fqns & platform_fqns
        if not overlap:
            combined = {
                "structures": chemlib_ledger["structures"] + platform_ledger["structures"],
                "witnessed": chemlib_ledger["witnessed"] + platform_ledger["witnessed"],
                "modules": chemlib_ledger["modules"] + platform_ledger["modules"],
                "data_structures": (
                    chemlib_ledger["data_structures"] + platform_ledger["data_structures"]
                ),
                "prop_structures": (
                    chemlib_ledger["prop_structures"] + platform_ledger["prop_structures"]
                ),
                "shared_base_migrations": (
                    chemlib_ledger["shared_base_migrations"]
                    + platform_ledger["shared_base_migrations"]
                ),
                "domains": len(chemlib_ledger["domain_names"] | platform_ledger["domain_names"]),
            }
        elif chemlib_fqns < platform_fqns:
            combined = {
                "structures": platform_ledger["structures"],
                "witnessed": platform_ledger["witnessed"],
                "modules": platform_ledger["modules"],
                "data_structures": platform_ledger["data_structures"],
                "prop_structures": platform_ledger["prop_structures"],
                "shared_base_migrations": platform_ledger["shared_base_migrations"],
                "domains": len(platform_ledger["domain_names"]),
            }
        else:
            raise RuntimeError(
                "Partial or duplicate FQN overlap between chemlib and FormalChem "
                f"ASSUMPTION_LEDGER.md ({len(overlap)} overlapping structures, "
                f"chemlib={len(chemlib_fqns)}, formalchem={len(platform_fqns)})"
            )
    else:
        combined = {
            "structures": chemlib_ledger["structures"] + platform_ledger["structures"],
            "witnessed": chemlib_ledger["witnessed"] + platform_ledger["witnessed"],
            "modules": chemlib_ledger["modules"] + platform_ledger["modules"],
            "data_structures": (
                chemlib_ledger["data_structures"] + platform_ledger["data_structures"]
            ),
            "prop_structures": (
                chemlib_ledger["prop_structures"] + platform_ledger["prop_structures"]
            ),
            "shared_base_migrations": (
                chemlib_ledger["shared_base_migrations"]
                + platform_ledger["shared_base_migrations"]
            ),
            "domains": len(chemlib_ledger["domain_names"] | platform_ledger["domain_names"]),
        }

    combined["shared_bases"] = shared_bases
    return combined


_AUDIT_SHA_RE = re.compile(r"^[0-9a-f]{7,40}$")
# The v1 split is frozen at the same source as FormalChem/scripts/audit.py.
_RESEARCH_MIGRATION = "SA-MIGRATION-RESEARCH-v1"
_RESEARCH_SOURCE = "0839c4c5d7c4f2a8b8de4ff043fd7e34eef76fc5"
_RESEARCH_PREFIXES = ("Papers/", "Conjectures/", "ComparatorChallenges/")
_V051_SOURCE = "94e9ea7b45c7aa2481ddd4020a1e8368aaa4a05a"
_LINEAGE_ANCHORS = {
    "v05_base_commit": "2bba3ddb9f57c41160c17241b1bb4ba2137c9399",
    "pre_v05_blocks": 319,
    "research_base_commit": _RESEARCH_SOURCE,
    "pre_research_blocks": 793,
    "transferred_entry_count": 31,
    "v051_base_commit": _V051_SOURCE,
}
_AUDIT_VERDICT_SEVERITY: dict[str, int] = {
    "verified_faithful": 0,
    "verified_with_caveats": 1,
    "needs_revision": 2,
}
_VALID_AUDIT_VERDICTS = frozenset(_AUDIT_VERDICT_SEVERITY)


def _proved_decls_at_commit(repo_src: Path, commit_sha: str) -> dict[str, frozenset[str]] | None:
    """Read proved entry IDs and their verified declaration FQN sets from
    `<commit_sha>:formalization.yaml` in `repo_src`.

    Returns None if `commit_sha` is not a valid git commit in `repo_src` or has
    no readable `formalization.yaml`.
    """
    if not _AUDIT_SHA_RE.fullmatch(commit_sha.lower()):
        return None
    try:
        chk = subprocess.run(
            ["git", "cat-file", "-t", f"{commit_sha}^{{commit}}"],
            cwd=repo_src,
            capture_output=True,
            text=True,
            check=True,
        )
        if chk.stdout.strip() != "commit":
            return None
        blob = subprocess.run(
            ["git", "cat-file", "-p", f"{commit_sha}:formalization.yaml"],
            cwd=repo_src,
            capture_output=True,
            text=True,
            check=True,
        ).stdout
    except (subprocess.CalledProcessError, FileNotFoundError):
        return None
    try:
        doc = yaml.load(blob, Loader=_YAML_LOADER) or {}
    except yaml.YAMLError:
        return None
    if not isinstance(doc, dict):
        return None
    out: dict[str, frozenset[str]] = {}
    for raw in doc.get("entries") or []:
        if isinstance(raw, dict) and raw.get("status") == "proved":
            eid = raw.get("id")
            if isinstance(eid, str) and eid.strip():
                decls: set[str] = set()
                for block in raw.get("verified_declarations") or []:
                    if isinstance(block, dict):
                        for d in block.get("declarations") or []:
                            if isinstance(d, str) and d.strip():
                                decls.add(d.strip())
                out[eid.strip()] = frozenset(decls)
    return out


_YAML_FENCE_RE = re.compile(r"```(?:yaml|yml)\s*\n(.*?)\n```", flags=re.S | re.I)


def _check_lineage(src: Path) -> None:
    path = src / "catalog" / "lineage.yaml"
    if not path.exists():
        return
    doc = _load_evidence(path)
    # Read the count from the immutable ledger. It is never a schema cutoff.
    frozen = git(src, "show", f"{_V051_SOURCE}:docs/SEMANTIC_AUDIT.md")
    count = len(_YAML_FENCE_RE.findall(frozen))
    if not count:
        raise RuntimeError(f"{path}: cannot read frozen v0.5.1 audit ledger")
    expected = {**_LINEAGE_ANCHORS, "v051_frozen_blocks": count}
    anchors = doc.get("anchors")
    if not isinstance(anchors, dict) or anchors.keys() != expected.keys():
        raise RuntimeError(f"{path}: invalid lineage anchor keys")
    for key, value in expected.items():
        if type(anchors[key]) is not type(value) or anchors[key] != value:
            raise RuntimeError(f"{path}: inconsistent anchor {key}")
    repos = doc.get("repositories")
    research = repos.get("research") if isinstance(repos, dict) else None
    if not isinstance(research, dict) or research.get("prefixes") != list(_RESEARCH_PREFIXES):
        raise RuntimeError(f"{path}: inconsistent repositories.research.prefixes")


def _assert_commits_ancestors_of(
    repo_src: Path, commits: set[str], target_ref: str, label: str
) -> None:
    """Verify every commit SHA in `commits` is an ancestor of (or equal to) `target_ref`."""
    for sha in sorted(commits):
        proc = subprocess.run(
            ["git", "merge-base", "--is-ancestor", sha, target_ref],
            cwd=repo_src,
            capture_output=True,
            text=True,
        )
        if proc.returncode != 0:
            raise RuntimeError(
                f"{label}: commit {sha} is not an ancestor of {target_ref} in {repo_src}"
            )


def _research_transfer_ids(
    repo_src: Path, migration: dict, blocks: list[str], records: list[dict],
    catalog_entries: list[dict],
) -> set[str] | None:
    """Validate the frozen history before allowing any ownership exclusion."""
    source = migration["source_commit"]
    _assert_commits_ancestors_of(repo_src, {source}, "HEAD", _RESEARCH_MIGRATION)
    try:
        frozen = yaml.load(git(repo_src, "show", f"{source}:formalization.yaml"), Loader=_YAML_LOADER)
    except yaml.YAMLError:
        return None
    if not isinstance(frozen, dict) or not isinstance(frozen.get("entries"), list):
        return None
    seen: set[str] = set()
    transferred: set[str] = set()
    for entry in frozen["entries"]:
        if not isinstance(entry, dict):
            return None
        eid, path = entry.get("id"), entry.get("path")
        if not isinstance(eid, str) or not eid.strip() or eid in seen or not isinstance(path, str):
            return None
        seen.add(eid)
        if path.startswith(_RESEARCH_PREFIXES):
            transferred.add(eid)

    def matches(field: str, expected: set[str]) -> bool:
        listed = migration.get(field)
        return (
            isinstance(listed, list) and len(listed) == len(expected)
            and all(isinstance(item, str) for item in listed) and set(listed) == expected
        )

    if not transferred or not matches("transferred_entries", transferred):
        return None
    history = _YAML_FENCE_RE.findall(git(repo_src, "show", f"{source}:docs/SEMANTIC_AUDIT.md"))
    split = len(history)
    if (
        not history or blocks[:split] != history
        or split >= len(records) or records[split] is not migration
    ):
        return None
    # Check every appended record, even if a subsequent one supersedes it.
    for rec in records[split + 1:]:
        if rec.get("audit_kind") == "catalog_entry" and rec["entry_id"].strip() in transferred:
            return None
    # With the prefix fixed and no tail edits to these subjects, active records
    # for transferred entries are exactly the latest ones in the frozen ledger.
    audited = {
        rec["entry_id"]: rec["record_id"] for rec in catalog_entries
        if rec["entry_id"] in transferred
    }
    if not matches("transferred_records", set(audited.values())):
        return None
    if not matches("unaudited_transferred_entries", transferred - audited.keys()):
        return None
    return transferred


def _parse_audit_yaml_records(text: str, repo_src: Path) -> dict | None:
    """Extract and strictly validate all fenced ```yaml audit records in SEMANTIC_AUDIT.md.

    Validates strict same-kind, same-subject acyclic `supersedes` chains (forbidding
    migration records from superseding audit records), selects active latest records,
    rejects duplicate active `entry_id`s or `record_id`s, checks `audited_declarations`
    list length equals `audited_declarations_count`, recomputes each active record's
    conservative joint verdict from `auditors`, verifies every active record's
    `audited_commit` resolves to a real git commit in `repo_src` via a single batched
    `git cat-file --batch-check`, and separates `catalog_entry`, `infrastructure_module`,
    and `migration` (`SA-MIGRATION-*`) records.
    """
    yaml_blocks = _YAML_FENCE_RE.findall(text)
    if not yaml_blocks:
        return None

    parsed_records: list[dict] = []
    by_record_id: dict[str, dict] = {}
    for raw_block in yaml_blocks:
        try:
            rec = yaml.load(raw_block, Loader=_UniqueKeyLoader)
        except yaml.YAMLError:
            return None
        if not isinstance(rec, dict):
            return None
        rec_id = rec.get("record_id")
        if not isinstance(rec_id, str) or not rec_id.strip():
            return None
        rec_id = rec_id.strip()
        if rec_id in by_record_id:
            return None
        by_record_id[rec_id] = rec
        parsed_records.append(rec)

    _MIGRATION_KINDS = frozenset({"migration", "migration_record"})

    def _classify_record(rec: dict, rid: str) -> str:
        """Strictly bind record_id prefix, audit_kind, and identity fields across
        all three legal record kinds ('migration', 'infrastructure_module',
        'catalog_entry'), returning 'invalid' on any cross-kind disguise or mismatch."""
        kind = rec.get("audit_kind")
        if kind is not None and not isinstance(kind, str):
            return "invalid"
        has_mig_id = rid.startswith("SA-MIGRATION-")
        has_mig_kind = kind in _MIGRATION_KINDS
        has_infra_id = rid.startswith("SA-INFRA-")
        has_infra_kind = kind == "infrastructure_module"

        if has_mig_id or has_mig_kind:
            if not has_mig_id or (kind is not None and not has_mig_kind):
                return "invalid"
            if rid == _RESEARCH_MIGRATION:
                source = rec.get("source_commit")
                if (
                    not isinstance(source, str) or not _FULL_SHA_RE.fullmatch(source)
                    or source != _RESEARCH_SOURCE
                    or rec.get("migrated_to_repo") != "FormalChem/FormalChem-Research"
                    or "migration_commit" in rec
                ):
                    return "invalid"
            elif not isinstance(rec.get("migration_commit"), str) or not rec["migration_commit"].strip():
                return "invalid"
            if rec.get("entry_id") is not None:
                return "invalid"
            raw_sup = rec.get("supersedes")
            if raw_sup is not None:
                return "invalid"
            return "migration"

        if has_infra_id or has_infra_kind:
            if not (has_infra_id and has_infra_kind):
                return "invalid"
            if rec.get("entry_id") is not None:
                return "invalid"
            mod = rec.get("module")
            if not isinstance(mod, str) or not mod.strip():
                return "invalid"
            return "infrastructure_module"

        if kind == "catalog_entry":
            raw_eid = rec.get("entry_id")
            if not isinstance(raw_eid, str) or not raw_eid.strip():
                return "invalid"
            eid = raw_eid.strip()
            if not re.fullmatch(rf"SA-{re.escape(eid)}-v\d+", rid):
                return "invalid"
            return "catalog_entry"

        return "invalid"

    record_classes: dict[str, str] = {}
    for rec in parsed_records:
        rec_id = str(rec["record_id"]).strip()
        cls = _classify_record(rec, rec_id)
        if cls == "invalid":
            return None
        record_classes[rec_id] = cls

    superseded_ids: set[str] = set()
    for rec in parsed_records:
        rec_id = str(rec["record_id"]).strip()
        cls = record_classes[rec_id]
        if cls == "migration":
            continue
        raw_sup = rec.get("supersedes")
        if raw_sup is None:
            continue
        if not isinstance(raw_sup, str) or not raw_sup.strip():
            return None
        sup_id = raw_sup.strip()
        if sup_id == rec_id:
            return None
        target = by_record_id.get(sup_id)
        if target is None or record_classes.get(sup_id) != cls:
            return None
        if cls == "catalog_entry":
            e1 = str(rec["entry_id"]).strip()
            e2 = str(target["entry_id"]).strip()
            if e1 != e2:
                return None
        elif cls == "infrastructure_module":
            m1 = str(rec["module"]).strip()
            m2 = str(target["module"]).strip()
            if m1 != m2:
                return None
        # Reject cycles in the supersedes chain.
        cursor: str | None = sup_id
        visited: set[str] = {rec_id}
        while cursor is not None:
            if cursor in visited:
                return None
            visited.add(cursor)
            nxt = by_record_id.get(cursor)
            if nxt is None:
                break
            nxt_sup = nxt.get("supersedes")
            cursor = nxt_sup.strip() if isinstance(nxt_sup, str) and nxt_sup.strip() else None
        superseded_ids.add(sup_id)

    seen_active_entries: set[str] = set()
    active_commits: set[str] = set()
    catalog_entries: list[dict] = []
    infrastructure_modules: list[dict] = []
    migration_records: list[dict] = []

    for rec in parsed_records:
        rec_id = str(rec["record_id"]).strip()
        cls = record_classes[rec_id]
        audit_kind = rec.get("audit_kind")
        status = str(rec.get("derived_status") or "").strip().lower()
        verdict = str(rec.get("verdict") or "").strip()
        raw_commit = rec.get("audited_commit")
        rec_commit = raw_commit.strip().lower() if isinstance(raw_commit, str) else ""
        has_provenance = "provenance" in rec
        if "caveats" in rec:
            caveats = rec["caveats"]
            if not _valid_caveats(caveats):
                return None
            if status != "stale" and verdict == "verified_faithful" and caveats:
                return None
            if verdict == "verified_with_caveats" and not caveats:
                return None
        if has_provenance:
            provenance = rec["provenance"]
            if (
                "caveats" not in rec or not isinstance(provenance, dict)
                or provenance.get("independent_of_author") is not True
                or not _AUDIT_SHA_RE.fullmatch(rec_commit)
                or provenance.get("review_commit") != rec_commit
            ):
                return None
        if cls == "migration":
            if rec_id == _RESEARCH_MIGRATION:
                active_commits.add(rec["source_commit"])
            for sha_key in ("migration_commit", "audited_commit", "commit", "platform_commit"):
                val = rec.get(sha_key)
                if isinstance(val, str) and val.strip():
                    sha_clean = val.strip().lower()
                    if not _AUDIT_SHA_RE.fullmatch(sha_clean):
                        return None
                    active_commits.add(sha_clean)
            migration_records.append(rec)
            continue

        # Derive superseded strictly from validated `supersedes` links — never
        # let an unsuperseded active record drop itself via self-reported status.
        if rec_id in superseded_ids:
            continue
        if status == "superseded":
            return None
        if not _AUDIT_SHA_RE.fullmatch(rec_commit):
            return None
        active_commits.add(rec_commit)

        dcount = rec.get("audited_declarations_count")
        if type(dcount) is not int or dcount < 0:
            return None
        dlist = rec.get("audited_declarations")
        if not isinstance(dlist, list) or len(dlist) != dcount:
            return None
        if any(not isinstance(item, str) or not item.strip() for item in dlist):
            return None
        decl_set = frozenset(item.strip() for item in dlist)
        if len(decl_set) != dcount:
            return None

        if audit_kind == "catalog_entry":
            raw_eid = rec.get("entry_id")
            if not isinstance(raw_eid, str) or not raw_eid.strip():
                return None
            eid = raw_eid.strip()
            if eid in seen_active_entries:
                return None
            seen_active_entries.add(eid)
            if status != "stale":
                if verdict not in _VALID_AUDIT_VERDICTS:
                    return None
                auditors = rec.get("auditors")
                if not isinstance(auditors, dict) or len(auditors) < 2:
                    return None
                auditor_verdicts: list[str] = []
                for aud_val in auditors.values():
                    if not isinstance(aud_val, str):
                        return None
                    av = aud_val.strip()
                    if av not in _AUDIT_VERDICT_SEVERITY:
                        return None
                    auditor_verdicts.append(av)
                expected_joint = max(
                    auditor_verdicts, key=lambda v: _AUDIT_VERDICT_SEVERITY[v]
                )
                if verdict != expected_joint:
                    return None
            catalog_entries.append(
                {
                    "record_id": rec_id,
                    "entry_id": eid,
                    "verdict": verdict,
                    "derived_status": status,
                    "audited_declarations_count": dcount,
                    "audited_declarations": decl_set,
                    "audited_commit": rec_commit,
                    "audit_schema_version": 2 if has_provenance else 1,
                    **{key: rec[key] for key in ("caveats", "provenance") if key in rec},
                }
            )
        elif audit_kind == "infrastructure_module":
            infrastructure_modules.append(
                {
                    "record_id": rec_id,
                    "derived_status": status,
                    "audited_declarations_count": dcount,
                    "audited_commit": rec_commit,
                }
            )
        else:
            return None

    if not active_commits:
        return None

    sorted_commits = sorted(active_commits)
    queries = "".join(f"{sha}^{{commit}}\n" for sha in sorted_commits)
    try:
        proc = subprocess.run(
            ["git", "cat-file", "--batch-check=%(objecttype)"],
            cwd=repo_src,
            input=queries,
            capture_output=True,
            text=True,
            check=True,
        )
    except (subprocess.CalledProcessError, FileNotFoundError):
        return None

    lines = proc.stdout.splitlines()
    if len(lines) != len(sorted_commits):
        return None
    for actual in lines:
        if actual.strip() != "commit":
            return None

    research_transferred_ids: set[str] = set()
    research = by_record_id.get(_RESEARCH_MIGRATION)
    if research is not None:
        validated = _research_transfer_ids(repo_src, research, yaml_blocks, parsed_records, catalog_entries)
        if validated is None:
            return None
        research_transferred_ids = validated

    infra_decls = sum(
        rec["audited_declarations_count"]
        for rec in infrastructure_modules
        if rec["derived_status"] != "stale"
    )
    return {
        "records_total": len(parsed_records),
        "audit_records_total": len(parsed_records) - len(migration_records),
        "superseded_ids": superseded_ids,
        "active_commits": active_commits,
        "catalog_entries": catalog_entries,
        "infrastructure_modules": infrastructure_modules,
        "migration_records": migration_records,
        "research_transferred_ids": research_transferred_ids,
        "infra_decls": infra_decls,
    }


def _tally_audit_catalog_records(
    records: list[dict],
) -> tuple[int, int, int, int, int, int]:
    """Tally (verified_faithful, verified_with_caveats, needs_revision, stale,
    entries_audited, declarations_audited) from active catalog_entry records."""
    vf = vwc = nr = stale = decls = 0
    for rec in records:
        if rec["derived_status"] == "stale":
            stale += 1
            continue
        verdict = rec["verdict"]
        if verdict == "verified_faithful":
            vf += 1
        elif verdict == "verified_with_caveats":
            vwc += 1
        elif verdict == "needs_revision":
            nr += 1
        else:
            raise RuntimeError(f"Unsupported semantic audit verdict: {verdict!r}")
        decls += rec["audited_declarations_count"]
    audited = vf + vwc + nr
    return vf, vwc, nr, stale, audited, decls


def _parse_semantic_audit_bulleted(
    text: str,
    repo_src: Path,
    repo_url: str,
    commit_ref: str,
    *,
    allowed_proved_ids: set[str] | None = None,
) -> dict | None:
    """Parse bulleted `## Coverage Summary` + fenced YAML audit records (fail-closed).

    Used by standalone `FormalChem/chemlib/docs/SEMANTIC_AUDIT.md`, where the
    summary is rendered as bullets and cross-checked 1-to-1 against all active
    fenced ```yaml record blocks in the same file.
    """
    summary_lines: list[str] = []
    in_summary = False
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if line.startswith("## ") or line.startswith("### "):
            if in_summary:
                break
            if re.match(r"^##\s+Coverage Summary\b", line):
                in_summary = True
            continue
        if in_summary and line.startswith("- "):
            summary_lines.append(line)

    if not summary_lines:
        return None

    anchor_commits: set[str] = set()
    catalog_audited: int | None = None
    catalog_total: int | None = None
    verified_faithful: int | None = None
    verified_with_caveats: int | None = None
    needs_revision: int | None = None
    stale: int | None = None
    headline_total_decls: int | None = None
    declarations_audited: int | None = None
    seen_bullets: set[str] = set()

    anchor_re = re.compile(
        r"^\-\s+\*\*(?:Latest\s+)?Anchor commit[^*]*\*\*:\s*`([0-9a-f]{7,40})`",
        re.IGNORECASE,
    )
    entries_re = re.compile(
        r"^\-\s+\*\*Catalog entries audited\*\*:\s*\*{0,2}([0-9,]+)\s*/\s*([0-9,]+)",
        re.IGNORECASE,
    )
    faithful_re = re.compile(r"\*{0,2}([+-]?[0-9,]+)\*{0,2}\s+`verified_faithful`")
    caveats_re = re.compile(r"\*{0,2}([+-]?[0-9,]+)\*{0,2}\s+`verified_with_caveats`")
    revision_re = re.compile(r"\*{0,2}([+-]?[0-9,]+)\*{0,2}\s+`needs_revision`")
    stale_re = re.compile(r"\*{0,2}([+-]?[0-9,]+)\*{0,2}\s+`stale`")
    decls_bullet_re = re.compile(r"^\-\s+\*\*Total audited declarations\*\*:(.*)$", re.IGNORECASE)
    cat_decls_re = re.compile(r"\*{0,2}([0-9,]+)\*{0,2}\s+catalog\s+(?:theorems|declarations)", re.IGNORECASE)
    first_int_re = re.compile(r"\*{0,2}([0-9,]+)\*{0,2}")

    for line in summary_lines:
        m_anc = anchor_re.match(line)
        if m_anc:
            if "anchor" in seen_bullets:
                return None
            seen_bullets.add("anchor")
            anchor_commits.add(m_anc.group(1).lower())
            continue
        m_ent = entries_re.match(line)
        if m_ent:
            if "entries" in seen_bullets:
                return None
            seen_bullets.add("entries")
            catalog_audited = _clean_md_int(m_ent.group(1))
            catalog_total = _clean_md_int(m_ent.group(2))
            m_vf = faithful_re.search(line)
            m_vc = caveats_re.search(line)
            m_nr = revision_re.search(line)
            m_st = stale_re.search(line)
            if not (m_vf and m_vc and m_nr and m_st):
                return None
            verified_faithful = _clean_md_int(m_vf.group(1))
            verified_with_caveats = _clean_md_int(m_vc.group(1))
            needs_revision = _clean_md_int(m_nr.group(1))
            stale = _clean_md_int(m_st.group(1))
            continue
        m_dec = decls_bullet_re.match(line)
        if m_dec:
            if "decls" in seen_bullets:
                return None
            seen_bullets.add("decls")
            rest = m_dec.group(1)
            m_head = first_int_re.search(rest)
            headline_total_decls = _clean_md_int(m_head.group(1)) if m_head else None
            m_cat = cat_decls_re.search(rest)
            if m_cat:
                declarations_audited = _clean_md_int(m_cat.group(1))
            else:
                declarations_audited = headline_total_decls

    if len(anchor_commits) != 1:
        return None
    anchor_commit = next(iter(anchor_commits))
    if any(
        v is None
        for v in (
            catalog_audited,
            catalog_total,
            verified_faithful,
            verified_with_caveats,
            needs_revision,
            stale,
            headline_total_decls,
            declarations_audited,
        )
    ):
        return None
    assert (
        catalog_audited is not None
        and catalog_total is not None
        and verified_faithful is not None
        and verified_with_caveats is not None
        and needs_revision is not None
        and stale is not None
        and headline_total_decls is not None
        and declarations_audited is not None
    )

    entries_passing = verified_faithful + verified_with_caveats
    pending = catalog_total - catalog_audited - stale
    if (
        catalog_total <= 0
        or pending < 0
        or entries_passing + needs_revision != catalog_audited
        or declarations_audited <= 0
        or headline_total_decls <= 0
    ):
        return None

    yaml_info = _parse_audit_yaml_records(text, repo_src)
    if yaml_info is None:
        return None

    saw_anchor_match = any(
        c == anchor_commit or c.startswith(anchor_commit) or anchor_commit.startswith(c)
        for c in yaml_info["active_commits"]
    )
    if not saw_anchor_match:
        return None

    cat_records = yaml_info["catalog_entries"]
    if allowed_proved_ids is not None:
        for rec in cat_records:
            if rec["entry_id"] not in allowed_proved_ids:
                return None

    yaml_vf, yaml_vwc, yaml_nr, yaml_stale, yaml_audited, yaml_cat_decls = (
        _tally_audit_catalog_records(cat_records)
    )
    yaml_infra_decls = yaml_info["infra_decls"]

    if (
        yaml_vf != verified_faithful
        or yaml_vwc != verified_with_caveats
        or yaml_nr != needs_revision
        or yaml_stale != stale
        or yaml_audited != catalog_audited
        or yaml_cat_decls != declarations_audited
        or headline_total_decls != yaml_cat_decls + yaml_infra_decls
    ):
        return None

    records_total = yaml_info["records_total"]
    if records_total < catalog_audited:
        return None

    result: dict = {
        "scope": "repository",
        "catalog_total": catalog_total,
        "entries_audited": catalog_audited,
        "entries_passing": entries_passing,
        "verified_faithful": verified_faithful,
        "verified_with_caveats": verified_with_caveats,
        "needs_revision": needs_revision,
        "stale": stale,
        "pending": pending,
        "declarations_audited": declarations_audited,
        "records_total": records_total,
        "audited_commit": anchor_commit[:8],
        "url": _github_url(repo_url, commit_ref, "blob", "docs/SEMANTIC_AUDIT.md"),
    }
    if (repo_src / "docs" / "zh-CN" / "SEMANTIC_AUDIT.md").is_file():
        result["zh_url"] = _github_url(
            repo_url, commit_ref, "blob", "docs/zh-CN/SEMANTIC_AUDIT.md"
        )
    return result


def _parse_semantic_audit_single(
    repo_src: Path,
    repo_url: str,
    commit_ref: str,
    *,
    allowed_proved_ids: set[str] | None = None,
) -> dict | None:
    """Parse semantic audit coverage summary from a single repo's docs/SEMANTIC_AUDIT.md.

    Supports Repository / Platform / Chemlib / Core library `proved` layouts
    and earlier Tier-0 layouts, failing closed (returning None) if any required
    metric is missing, malformed, duplicated, or inconsistent.
    """
    audit_path = repo_src / "docs" / "SEMANTIC_AUDIT.md"
    if not audit_path.is_file():
        return None
    text = audit_path.read_text(encoding="utf-8")

    in_summary = False
    seen_header = False
    seen_sep = False
    seen_table = False
    denom_scope: str | None = None
    audited_scope: str | None = None
    denom_label: str | None = None
    audited_label: str | None = None
    header_tier0_denom: int | None = None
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

    # Unified strict snapshot commit extractor: inspects every `at <code-span>`
    # candidate (case-insensitive, including multi-backtick spans) and rejects
    # malformed, uppercase, non-hex, unbackticked/quoted-hex, multi-backtick,
    # or unpaired-bold commit anchors instead of silently skipping them.
    anchor_cand_re = re.compile(r"\b(at)\s+(\**)(`+)([^`]*)(`+)(\**)", re.IGNORECASE)
    bare_at_hex_re = re.compile(r"\bat\s+\**['\"]?[0-9a-fA-F]{7,40}\b", re.IGNORECASE)
    intro_anchor_re = re.compile(
        r"\b(?:coverage|evaluated)\s+(at)\s+(\**)(`+)([^`]*)(`+)(\**)",
        re.IGNORECASE,
    )
    intro_bare_hex_re = re.compile(
        r"\b(?:coverage|evaluated)\s+at\s+\**['\"]?[0-9a-fA-F]{7,40}\b",
        re.IGNORECASE,
    )
    faithful_re = re.compile(r"\*{0,2}([+-]?[0-9,]+)\*{0,2}\s+`verified_faithful`")
    caveats_re = re.compile(r"\*{0,2}([+-]?[0-9,]+)\*{0,2}\s+`verified_with_caveats`")
    ratio_re = re.compile(r"^\*{0,2}([+-]?[0-9,]+)\s*/\s*([+-]?[0-9,]+)\*{0,2}$")
    passing_ratio_re = re.compile(
        r"\*{0,2}([+-]?[0-9,]+)\s*/\s*([+-]?[0-9,]+)(?:\s*\([^)]*\))?\*{0,2}\s+passing"
    )

    repo_scope_labels = ("Repository", "Platform", "Chemlib", "Core library")

    def _collect_strict_commits(
        fragment: str,
        *,
        pattern: re.Pattern[str] = anchor_cand_re,
        bare_pattern: re.Pattern[str] = bare_at_hex_re,
    ) -> set[str] | None:
        if fragment.count("`") % 2 != 0 or bare_pattern.search(fragment):
            return None
        found: set[str] = set()
        for m in pattern.finditer(fragment):
            at_word, open_b, open_t, token, close_t, close_b = m.groups()
            if (
                at_word != "at"
                or open_t != "`"
                or close_t != "`"
                or open_b != close_b
                or open_b not in ("", "**")
                or not _AUDIT_SHA_RE.fullmatch(token)
            ):
                return None
            found.add(token)
        return found

    def _match_scoped_prefix(metric_text: str, suffix: str) -> str | None:
        for lbl in repo_scope_labels:
            pref = f"{lbl} {suffix}"
            if (
                metric_text == pref
                or metric_text.startswith(f"{pref} ")
                or metric_text.startswith(f"{pref}(")
            ):
                return lbl
        return None

    def mark_metric(key: str) -> bool:
        if key in seen_metrics:
            return False
        seen_metrics.add(key)
        return True

    intro_para_buf: list[str] = []

    def _flush_intro_para() -> bool:
        if not intro_para_buf:
            return True
        paragraph = " ".join(intro_para_buf)
        intro_para_buf.clear()
        intro_commits = _collect_strict_commits(
            paragraph,
            pattern=intro_anchor_re,
            bare_pattern=intro_bare_hex_re,
        )
        if intro_commits is None:
            return False
        snapshot_commits.update(intro_commits)
        return True

    for raw_line in text.splitlines():
        line = raw_line.strip()
        if line.startswith("## ") or line.startswith("### "):
            if in_summary:
                if not _flush_intro_para():
                    return None
                break
            if re.match(r"^##\s+Coverage Summary\b", line):
                in_summary = True
            continue
        if not in_summary:
            continue
        if not line.startswith("|"):
            if not seen_table:
                if not line or line.startswith(">"):
                    if not _flush_intro_para():
                        return None
                else:
                    intro_para_buf.append(line)
            continue

        if not _flush_intro_para():
            return None

        if not line.endswith("|"):
            return None
        cells = [c.strip() for c in line[1:-1].split("|")]
        if len(cells) != 4:
            return None

        if not seen_header:
            header0 = cells[0]
            header2 = cells[2].lower()
            if cells[1].lower() != "count" or cells[3].lower() != "notes":
                return None
            if header2 == "share":
                header_tier0_denom = None
            else:
                m_t0 = re.fullmatch(r"share of tier-0 \((\d+)\)", header2)
                if not m_t0:
                    return None
                header_tier0_denom = int(m_t0.group(1))
            if header0.lower() == "metric":
                pass
            else:
                m_hdr = re.fullmatch(
                    r"Metric \(([^()]*?)\bat\s+(?:\*\*`([0-9a-f]{7,40})`\*\*|`([0-9a-f]{7,40})`)\)",
                    header0,
                )
                if not m_hdr:
                    return None
                hdr_prefix = m_hdr.group(1)
                hdr_sha = m_hdr.group(2) or m_hdr.group(3)
                if (
                    hdr_prefix.count("`") % 2 != 0
                    or re.search(r"\bat\b", hdr_prefix, re.IGNORECASE)
                    or re.search(r"\b[0-9a-fA-F]{7,40}\b", hdr_prefix)
                ):
                    return None
                snapshot_commits.add(hdr_sha)
            seen_header = True
            seen_table = True
            continue
        if not seen_sep:
            if not all(re.fullmatch(r":?-+:?", c) for c in cells):
                return None
            seen_sep = True
            continue

        metric, count_cell, share_cell, notes = cells
        count_val = _clean_md_int(count_cell)
        row_text = f"{metric}\n{share_cell}\n{notes}"

        denom_lbl = _match_scoped_prefix(metric, "`proved` catalog denominator")
        audited_lbl = _match_scoped_prefix(metric, "`proved` entries audited")

        if denom_lbl is not None:
            if not mark_metric("catalog_total"):
                return None
            denom_scope = "repository"
            denom_label = denom_lbl
            catalog_total = count_val
            row_commits = _collect_strict_commits(row_text)
            if row_commits is None:
                return None
            snapshot_commits.update(row_commits)
        elif metric.startswith("Tier-0 deduplicated"):
            if not mark_metric("catalog_total"):
                return None
            denom_scope = "tier0"
            denom_label = "Tier-0"
            catalog_total = count_val
            row_commits = _collect_strict_commits(row_text)
            if row_commits is None:
                return None
            snapshot_commits.update(row_commits)
        elif audited_lbl is not None:
            if not mark_metric("entries_audited"):
                return None
            audited_scope = "repository"
            audited_label = audited_lbl
            entries_audited = count_val
            row_commits = _collect_strict_commits(row_text)
            if not row_commits:
                return None
            snapshot_commits.update(row_commits)
        elif metric.startswith("Tier-0 audited"):
            if not mark_metric("entries_audited"):
                return None
            audited_scope = "tier0"
            audited_label = "Tier-0"
            entries_audited = count_val
            row_commits = _collect_strict_commits(row_text)
            if not row_commits:
                return None
            snapshot_commits.update(row_commits)
        elif metric.startswith("`current` passing"):
            if not mark_metric("entries_passing"):
                return None
            entries_passing = count_val
            row_commits = _collect_strict_commits(row_text)
            if row_commits is None:
                return None
            snapshot_commits.update(row_commits)
            m_vf = faithful_re.search(notes)
            if m_vf:
                verified_faithful = _clean_md_int(m_vf.group(1))
            m_vc = caveats_re.search(notes)
            if m_vc:
                verified_with_caveats = _clean_md_int(m_vc.group(1))
        elif metric.startswith("Priority / High-Impact Baseline"):
            if not mark_metric("baseline"):
                return None
            row_commits = _collect_strict_commits(row_text)
            if row_commits is None:
                return None
            snapshot_commits.update(row_commits)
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
            row_commits = _collect_strict_commits(row_text)
            if row_commits is None:
                return None
            snapshot_commits.update(row_commits)
        elif metric.startswith("`pending`"):
            if not mark_metric("pending"):
                return None
            pending = count_val
            row_commits = _collect_strict_commits(row_text)
            if row_commits is None:
                return None
            snapshot_commits.update(row_commits)
        elif metric.startswith("`stale`"):
            if not mark_metric("stale"):
                return None
            stale = count_val
            row_commits = _collect_strict_commits(row_text)
            if row_commits is None:
                return None
            snapshot_commits.update(row_commits)
        elif metric.startswith("Registered declarations audited") or metric.startswith(
            "Total registered declarations audited"
        ):
            if not mark_metric("declarations_audited"):
                return None
            declarations_audited = count_val
            row_commits = _collect_strict_commits(row_text)
            if row_commits is None:
                return None
            snapshot_commits.update(row_commits)
        elif (
            metric in ("Total appended records", "Total appended YAML blocks")
            or metric.startswith("Total appended records ")
            or metric.startswith("Total appended YAML blocks ")
        ):
            if not mark_metric("records_total"):
                return None
            records_total = count_val
            row_commits = _collect_strict_commits(row_text)
            if row_commits is None:
                return None
            snapshot_commits.update(row_commits)

    if not seen_table:
        return _parse_semantic_audit_bulleted(
            text,
            repo_src,
            repo_url,
            commit_ref,
            allowed_proved_ids=allowed_proved_ids,
        )
    if not (seen_header and seen_sep):
        return None
    if (
        len(snapshot_commits) != 1
        or denom_scope not in ("repository", "tier0")
        or denom_scope != audited_scope
        or denom_label != audited_label
        or (
            header_tier0_denom is not None
            and (denom_scope != "tier0" or catalog_total != header_tier0_denom)
        )
    ):
        return None
    scope = denom_scope
    audited_commit = next(iter(snapshot_commits))

    # Allow `pending` row to be omitted ONLY when 100% audited (audited + stale == total).
    if (
        pending is None
        and catalog_total is not None
        and entries_audited is not None
        and stale is not None
        and entries_audited + stale == catalog_total
    ):
        pending = 0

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
        "url": _github_url(repo_url, commit_ref, "blob", "docs/SEMANTIC_AUDIT.md"),
    }
    if baseline_passing is not None and baseline_total is not None:
        result["baseline_passing"] = baseline_passing
        result["baseline_total"] = baseline_total
    if (repo_src / "docs" / "zh-CN" / "SEMANTIC_AUDIT.md").is_file():
        result["zh_url"] = _github_url(
            repo_url, commit_ref, "blob", "docs/zh-CN/SEMANTIC_AUDIT.md"
        )
    return result


def _owned_audit_records(
    src: Path, text: str, ledger: dict, summary: dict,
    platform_ids: set[str] | None, chemlib_ids: set[str] | None,
) -> list[dict]:
    """Partition preserved history only after verifying the research split."""
    research = ledger["research_transferred_ids"]
    upstream = chemlib_ids or set()
    if research:
        if platform_ids is None:
            current = _proved_decls_at_commit(src, _resolve_commit_sha(src, "FormalChem")[0])
            if current is None:
                raise RuntimeError("Cannot verify current proved catalog for research migration")
            platform_ids = set(current)
        if chemlib_ids is None:
            # A standalone ledger has no separate chemlib checkout. The original
            # upstream transfer list is part of the verified frozen prefix.
            migrated = {
                rid for rec in ledger["migration_records"] if rec["record_id"] == "SA-MIGRATION-v05"
                for rid in rec["migrated_records"]
            }
            upstream = {
                rec["entry_id"] for rec in ledger["catalog_entries"] if rec["record_id"] in migrated
            }
        if research & (platform_ids | upstream) or platform_ids & upstream:
            raise RuntimeError("Research migration or upstream IDs overlap a current proved catalog")

        # The split itself retained the pre-split summary verbatim. Only that
        # exact snapshot, with no appended audits, can use historical counts.
        if summary["records_total"] != ledger["records_total"]:
            frozen = git(src, "show", f"{_RESEARCH_SOURCE}:docs/SEMANTIC_AUDIT.md")
            section = re.compile(r"^## Coverage Summary\b.*?(?=^## )", re.M | re.S)
            original = section.findall(frozen)
            if (
                len(original) != 1 or section.findall(text) != original
                or summary["records_total"] != len(_YAML_FENCE_RE.findall(frozen))
                or ledger["records_total"] != summary["records_total"] + 1
                or platform_ids != (
                    {r["entry_id"] for r in ledger["catalog_entries"]} - research - upstream
                )
            ):
                raise RuntimeError("Research migration ledger disagrees with summary record count")
            removed = [r for r in ledger["catalog_entries"] if r["entry_id"] in research]
            vf, vwc, nr, stale, audited, decls = _tally_audit_catalog_records(removed)
            summary["verified_faithful"] -= vf
            summary["verified_with_caveats"] -= vwc
            summary["needs_revision"] -= nr
            summary["stale"] -= stale
            summary["entries_passing"] -= vf + vwc
            summary["entries_audited"] -= audited
            summary["catalog_total"] -= audited + stale
            summary["declarations_audited"] -= decls
            summary["records_total"] = ledger["records_total"]

    owned = []
    for rec in ledger["catalog_entries"]:
        eid = rec["entry_id"]
        if eid in upstream or eid in research:
            continue
        if platform_ids is not None and eid not in platform_ids:
            raise RuntimeError(f"SEMANTIC_AUDIT active catalog_entry {eid!r} has no proved owner")
        owned.append(rec)
    return owned


def _attach_entry_audits(entries: list[dict], records: list[dict]) -> None:
    """Only use validated, owner-partitioned records, never the combined history."""
    by_id = {rec["entry_id"]: rec for rec in records}
    fields = (
        "record_id", "verdict", "derived_status", "audited_commit",
        "audit_schema_version", "caveats", "provenance",
    )
    for entry in entries:
        rec = by_id.get(entry["id"])
        if entry["proved"] and rec is not None:
            entry["semantic_audit"] = {key: rec[key] for key in fields if key in rec}


def parse_semantic_audit(
    src: Path,
    *,
    repo_url: str = REPO_URL,
    commit_sha: str,
    chemlib_src: Path | None = None,
    chemlib_repo_url: str | None = None,
    chemlib_commit_sha: str | None = None,
    is_dual_repo: bool = False,
    chemlib_proved_ids: set[str] | None = None,
    platform_proved_ids: set[str] | None = None,
    old_to_new: dict[str, str] | None = None,
    entries: list[dict] | None = None,
) -> dict | None:
    """Parse coverage summaries and optionally annotate proved catalog entries."""
    fqn_map = old_to_new or {}

    def _norm_decls(decls: frozenset[str]) -> frozenset[str]:
        return frozenset(fqn_map.get(d, d) for d in decls)

    if not is_dual_repo:
        audit_path = src / "docs" / "SEMANTIC_AUDIT.md"
        if not audit_path.is_file():
            return None
        parsed = _parse_semantic_audit_single(
            src,
            repo_url,
            commit_sha,
            allowed_proved_ids=platform_proved_ids,
        )
        if parsed is None:
            raise RuntimeError(
                f"Invalid or inconsistent docs/SEMANTIC_AUDIT.md in {src}"
            )
        single_text = audit_path.read_text(encoding="utf-8")
        require_yaml = parsed["scope"] == "repository" or bool(_YAML_FENCE_RE.search(single_text))
        if require_yaml:
            single_yaml = _parse_audit_yaml_records(single_text, src)
            if single_yaml is None:
                raise RuntimeError(
                    f"Invalid or missing YAML audit records in {audit_path}"
                )
            if single_yaml["research_transferred_ids"]:
                if old_to_new is None:
                    fqn_map, _, _ = load_v05_fqn_map(src)
                if chemlib_src is not None and chemlib_proved_ids is None:
                    head, _ = _resolve_commit_sha(chemlib_src, "chemlib")
                    upstream = _proved_decls_at_commit(chemlib_src, head)
                    if upstream is None:
                        raise RuntimeError("Cannot verify current chemlib proved catalog")
                    chemlib_proved_ids = set(upstream)
            single_owned = _owned_audit_records(
                src, single_text, single_yaml, parsed, platform_proved_ids, chemlib_proved_ids
            )
            s_vf, s_vwc, s_nr, s_stale, s_audited, s_decls = _tally_audit_catalog_records(single_owned)
            s_expected = (s_vf, s_vwc, s_nr, s_stale, s_audited, s_decls)
            s_actual = (
                parsed["verified_faithful"],
                parsed["verified_with_caveats"],
                parsed["needs_revision"],
                parsed["stale"],
                parsed["entries_audited"],
                parsed["declarations_audited"],
            )
            if s_expected != s_actual:
                raise RuntimeError(
                    f"SEMANTIC_AUDIT Coverage Summary disagrees with YAML records in {src} "
                    f"(yaml={s_expected}, summary={s_actual})"
                )
            if parsed["records_total"] not in {
                single_yaml["audit_records_total"],
                single_yaml["records_total"],
            }:
                raise RuntimeError(
                    f"SEMANTIC_AUDIT records_total ({parsed['records_total']}) disagrees with "
                    f"YAML record count in {src} "
                    f"(audit={single_yaml['audit_records_total']}, all={single_yaml['records_total']})"
                )
            single_anchor_decls = _proved_decls_at_commit(src, parsed["audited_commit"])
            if single_anchor_decls is None:
                raise RuntimeError(
                    f"SEMANTIC_AUDIT anchor commit {parsed['audited_commit']!r} "
                    f"does not resolve to a valid commit with formalization.yaml in {src}"
                )
            _assert_commits_ancestors_of(
                src,
                {rec["audited_commit"] for rec in single_owned},
                parsed["audited_commit"],
                "Single-repo SEMANTIC_AUDIT",
            )
            _assert_commits_ancestors_of(
                src, {parsed["audited_commit"]}, "HEAD", "Single-repo SEMANTIC_AUDIT anchor"
            )
            if parsed["scope"] == "repository":
                for eid in single_yaml["research_transferred_ids"]:
                    single_anchor_decls.pop(eid, None)
                if parsed["catalog_total"] != len(single_anchor_decls):
                    raise RuntimeError(
                        f"SEMANTIC_AUDIT catalog_total ({parsed['catalog_total']}) must equal "
                        f"proved entries at anchor commit {parsed['audited_commit']} "
                        f"({len(single_anchor_decls)})"
                    )
                for rec in single_owned:
                    eid = rec["entry_id"]
                    if eid not in single_anchor_decls:
                        raise RuntimeError(
                            f"SEMANTIC_AUDIT active entry {eid!r} was not a proved "
                            f"entry at anchor commit {parsed['audited_commit']}"
                        )
                    if (
                        rec["derived_status"] != "stale"
                        and _norm_decls(rec["audited_declarations"]) != _norm_decls(single_anchor_decls[eid])
                    ):
                        raise RuntimeError(
                            f"SEMANTIC_AUDIT declarations for {eid!r} disagree with "
                            f"formalization.yaml at anchor commit {parsed['audited_commit']}"
                        )
            if entries is not None:
                _attach_entry_audits(entries, single_owned)
        return parsed

    if chemlib_src is None or not chemlib_repo_url or not chemlib_commit_sha:
        raise RuntimeError("Dual-repo parse_semantic_audit requires chemlib coordinates")
    if chemlib_proved_ids is None or platform_proved_ids is None:
        raise RuntimeError(
            "Dual-repo parse_semantic_audit requires chemlib_proved_ids and platform_proved_ids"
        )
    if not chemlib_proved_ids.isdisjoint(platform_proved_ids):
        overlap = sorted(chemlib_proved_ids & platform_proved_ids)
        raise RuntimeError(
            "Overlapping proved entry IDs between chemlib and FormalChem: "
            + ", ".join(overlap[:10])
        )

    chemlib_audit = _parse_semantic_audit_single(
        chemlib_src,
        chemlib_repo_url,
        chemlib_commit_sha,
        allowed_proved_ids=chemlib_proved_ids,
    )
    if chemlib_audit is None:
        raise RuntimeError(
            f"Missing or invalid docs/SEMANTIC_AUDIT.md in chemlib checkout {chemlib_src}"
        )
    platform_audit = _parse_semantic_audit_single(src, repo_url, commit_sha)
    if platform_audit is None:
        raise RuntimeError(
            f"Missing or invalid docs/SEMANTIC_AUDIT.md in FormalChem checkout {src}"
        )

    # Cross-check chemlib YAML records strictly against chemlib_proved_ids.
    chemlib_text = (chemlib_src / "docs" / "SEMANTIC_AUDIT.md").read_text(encoding="utf-8")
    chemlib_yaml = _parse_audit_yaml_records(chemlib_text, chemlib_src)
    if chemlib_yaml is None:
        raise RuntimeError(
            f"Invalid or missing YAML audit records in {chemlib_src / 'docs' / 'SEMANTIC_AUDIT.md'}"
        )
    for rec in chemlib_yaml["catalog_entries"]:
        eid = rec["entry_id"]
        if eid in platform_proved_ids or eid not in chemlib_proved_ids:
            raise RuntimeError(
                f"chemlib SEMANTIC_AUDIT active catalog_entry {eid!r} is not in chemlib proved catalog"
            )
    c_vf, c_vwc, c_nr, c_stale, c_audited, c_decls = _tally_audit_catalog_records(
        chemlib_yaml["catalog_entries"]
    )
    c_expected = (c_vf, c_vwc, c_nr, c_stale, c_audited, c_decls, chemlib_yaml["records_total"])
    c_actual = (
        chemlib_audit["verified_faithful"],
        chemlib_audit["verified_with_caveats"],
        chemlib_audit["needs_revision"],
        chemlib_audit["stale"],
        chemlib_audit["entries_audited"],
        chemlib_audit["declarations_audited"],
        chemlib_audit["records_total"],
    )
    if c_expected != c_actual:
        raise RuntimeError(
            "chemlib SEMANTIC_AUDIT summary disagrees with YAML records "
            f"(yaml={c_expected}, summary={c_actual})"
        )

    # Cross-check FormalChem platform YAML records partitioned by ownership.
    platform_text = (src / "docs" / "SEMANTIC_AUDIT.md").read_text(encoding="utf-8")
    platform_yaml = _parse_audit_yaml_records(platform_text, src)
    if platform_yaml is None:
        raise RuntimeError(
            f"Invalid or missing YAML audit records in {src / 'docs' / 'SEMANTIC_AUDIT.md'}"
        )
    platform_owned_records = _owned_audit_records(
        src, platform_text, platform_yaml, platform_audit, platform_proved_ids, chemlib_proved_ids
    )
    p_vf, p_vwc, p_nr, p_stale, p_audited, p_decls = _tally_audit_catalog_records(
        platform_owned_records
    )
    p_expected = (p_vf, p_vwc, p_nr, p_stale, p_audited, p_decls)
    p_actual = (
        platform_audit["verified_faithful"],
        platform_audit["verified_with_caveats"],
        platform_audit["needs_revision"],
        platform_audit["stale"],
        platform_audit["entries_audited"],
        platform_audit["declarations_audited"],
    )
    if p_expected != p_actual:
        raise RuntimeError(
            "FormalChem SEMANTIC_AUDIT Coverage Summary disagrees with platform-owned YAML records "
            f"(yaml={p_expected}, summary={p_actual}); possible double-counting of migrated chemlib "
            "entries or verdict mismatch"
        )
    if platform_audit["records_total"] not in {
        platform_yaml["audit_records_total"],
        platform_yaml["records_total"],
    }:
        raise RuntimeError(
            f"FormalChem SEMANTIC_AUDIT records_total ({platform_audit['records_total']}) "
            f"disagrees with YAML record count (audit={platform_yaml['audit_records_total']}, "
            f"all={platform_yaml['records_total']})"
        )

    if chemlib_audit["scope"] != "repository":
        raise RuntimeError(
            f"Dual-repo chemlib SEMANTIC_AUDIT must use repository scope, got {chemlib_audit['scope']!r}"
        )
    if platform_audit["scope"] != "repository":
        raise RuntimeError(
            f"Dual-repo FormalChem SEMANTIC_AUDIT must use repository scope, got {platform_audit['scope']!r}"
        )

    # Verify both summary anchor commits exist in their own git repos, are
    # ancestors of HEAD, cover every active audited record's commit, entry ID,
    # and verified declaration set, and match each repository's exact proved
    # denominator at its anchor commit.
    chemlib_anchor_decls = _proved_decls_at_commit(chemlib_src, chemlib_audit["audited_commit"])
    if chemlib_anchor_decls is None:
        raise RuntimeError(
            f"chemlib SEMANTIC_AUDIT anchor commit {chemlib_audit['audited_commit']!r} "
            f"does not resolve to a valid commit with formalization.yaml in {chemlib_src}"
        )
    _assert_commits_ancestors_of(
        chemlib_src, {chemlib_audit["audited_commit"]}, "HEAD", "chemlib SEMANTIC_AUDIT anchor"
    )
    _assert_commits_ancestors_of(
        chemlib_src,
        {rec["audited_commit"] for rec in chemlib_yaml["catalog_entries"]},
        chemlib_audit["audited_commit"],
        "chemlib SEMANTIC_AUDIT",
    )
    if chemlib_audit["catalog_total"] != len(chemlib_anchor_decls):
        raise RuntimeError(
            f"chemlib SEMANTIC_AUDIT catalog_total ({chemlib_audit['catalog_total']}) "
            f"must equal proved entries at anchor commit {chemlib_audit['audited_commit']} "
            f"({len(chemlib_anchor_decls)})"
        )
    for rec in chemlib_yaml["catalog_entries"]:
        eid = rec["entry_id"]
        if eid not in chemlib_anchor_decls:
            raise RuntimeError(
                f"chemlib SEMANTIC_AUDIT active entry {eid!r} was not a proved "
                f"entry at anchor commit {chemlib_audit['audited_commit']}"
            )
        if rec["derived_status"] != "stale" and rec["audited_declarations"] != chemlib_anchor_decls[eid]:
            raise RuntimeError(
                f"chemlib SEMANTIC_AUDIT declarations for {eid!r} disagree with "
                f"formalization.yaml at anchor commit {chemlib_audit['audited_commit']}"
            )
    if chemlib_audit["catalog_total"] > len(chemlib_proved_ids):
        raise RuntimeError(
            f"chemlib SEMANTIC_AUDIT catalog_total ({chemlib_audit['catalog_total']}) "
            f"exceeds chemlib proved entries ({len(chemlib_proved_ids)})"
        )

    platform_anchor_decls = _proved_decls_at_commit(src, platform_audit["audited_commit"])
    if platform_anchor_decls is None:
        raise RuntimeError(
            f"FormalChem SEMANTIC_AUDIT anchor commit {platform_audit['audited_commit']!r} "
            f"does not resolve to a valid commit with formalization.yaml in {src}"
        )
    _assert_commits_ancestors_of(
        src, {platform_audit["audited_commit"]}, "HEAD", "FormalChem SEMANTIC_AUDIT anchor"
    )
    _assert_commits_ancestors_of(
        src,
        {rec["audited_commit"] for rec in platform_owned_records},
        platform_audit["audited_commit"],
        "FormalChem SEMANTIC_AUDIT",
    )
    expected_platform_anchor_ids = (
        set(platform_anchor_decls) - chemlib_proved_ids - platform_yaml["research_transferred_ids"]
    )
    if platform_audit["catalog_total"] != len(expected_platform_anchor_ids):
        raise RuntimeError(
            f"FormalChem SEMANTIC_AUDIT catalog_total ({platform_audit['catalog_total']}) "
            f"must equal platform proved entries at anchor commit "
            f"{platform_audit['audited_commit']} ({len(expected_platform_anchor_ids)})"
        )
    for rec in platform_owned_records:
        eid = rec["entry_id"]
        if eid not in expected_platform_anchor_ids:
            raise RuntimeError(
                f"FormalChem SEMANTIC_AUDIT active entry {eid!r} was not a "
                f"platform proved entry at anchor commit {platform_audit['audited_commit']}"
            )
        if rec["derived_status"] != "stale" and _norm_decls(rec["audited_declarations"]) != _norm_decls(platform_anchor_decls[eid]):
            raise RuntimeError(
                f"FormalChem SEMANTIC_AUDIT declarations for {eid!r} disagree with "
                f"formalization.yaml at anchor commit {platform_audit['audited_commit']}"
            )
    if platform_audit["catalog_total"] > len(platform_proved_ids):
        raise RuntimeError(
            f"FormalChem SEMANTIC_AUDIT catalog_total ({platform_audit['catalog_total']}) "
            f"exceeds platform proved entries ({len(platform_proved_ids)}); "
            "possible double-counting of migrated chemlib entries"
        )

    audited_commit = (
        chemlib_audit["audited_commit"]
        if chemlib_audit["audited_commit"] == platform_audit["audited_commit"]
        else f"{chemlib_audit['audited_commit']} + {platform_audit['audited_commit']}"
    )
    combined: dict = {
        "scope": "repository",
        "catalog_total": chemlib_audit["catalog_total"] + platform_audit["catalog_total"],
        "entries_audited": chemlib_audit["entries_audited"] + platform_audit["entries_audited"],
        "entries_passing": chemlib_audit["entries_passing"] + platform_audit["entries_passing"],
        "verified_faithful": (
            chemlib_audit["verified_faithful"] + platform_audit["verified_faithful"]
        ),
        "verified_with_caveats": (
            chemlib_audit["verified_with_caveats"] + platform_audit["verified_with_caveats"]
        ),
        "needs_revision": chemlib_audit["needs_revision"] + platform_audit["needs_revision"],
        "stale": chemlib_audit["stale"] + platform_audit["stale"],
        "pending": chemlib_audit["pending"] + platform_audit["pending"],
        "declarations_audited": (
            chemlib_audit["declarations_audited"] + platform_audit["declarations_audited"]
        ),
        "records_total": chemlib_audit["records_total"] + platform_audit["records_total"],
        "audited_commit": audited_commit,
        "url": platform_audit["url"],
        "chemlib_url": chemlib_audit["url"],
        "repos": {
            "chemlib": chemlib_audit,
            "formalchem": platform_audit,
        },
    }
    if "zh_url" in platform_audit:
        combined["zh_url"] = platform_audit["zh_url"]
    if "zh_url" in chemlib_audit:
        combined["chemlib_zh_url"] = chemlib_audit["zh_url"]
    if (
        "baseline_passing" in chemlib_audit
        and "baseline_passing" in platform_audit
    ):
        combined["baseline_passing"] = (
            chemlib_audit["baseline_passing"] + platform_audit["baseline_passing"]
        )
        combined["baseline_total"] = (
            chemlib_audit["baseline_total"] + platform_audit["baseline_total"]
        )
    if entries is not None:
        _attach_entry_audits(entries, chemlib_yaml["catalog_entries"] + platform_owned_records)
    return combined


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
            continue
        entry, module = hit
        if not module:
            continue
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
            continue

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
            continue

        signature = _extract_lean_signature(lines, line_idx)
        if not signature:
            continue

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


def verify_payload(
    catalog: dict,
    *,
    src: Path,
    repo_url: str,
    platform_full_sha: str,
    chemlib_src: Path | None = None,
    chemlib_repo_url: str | None = None,
    chemlib_full_sha: str | None = None,
    research_src: Path | None = None,
    research_repo_url: str | None = None,
    research_full_sha: str | None = None,
) -> None:
    """Fail-closed post-build verification of generated catalog invariants.

    Checks:
      1. Zero duplicate entry IDs and zero duplicate proved declaration FQNs.
      2. All curated featured examples resolved with non-empty Lean signatures.
      3. Zero `/blob/main/` or `/tree/main/` in ANY generated URL.
      4. Every proved entry carries a commit-pinned URL; every generated URL
         binds strictly to its exact owning repo, owning 40-hex commit SHA,
         entry path (for entry URLs), and git object type (`tree` vs `blob`)
         verified via batched `git cat-file --batch-check`.
    """
    entries = catalog.get("entries") or []
    seen_ids: set[str] = set()
    dup_ids: list[str] = []
    seen_fqns: set[str] = set()
    dup_fqns: list[str] = []
    fqn_owner: dict[str, str] = {}
    for entry in entries:
        eid = entry.get("id", "")
        if eid in seen_ids:
            dup_ids.append(eid)
        else:
            seen_ids.add(eid)
        owner = "chemlib" if entry.get("source_repo") == "chemlib" else "formalchem"
        if entry.get("proved"):
            for block in entry.get("declarations") or []:
                for fqn in block.get("declarations") or []:
                    if fqn in seen_fqns:
                        dup_fqns.append(fqn)
                    else:
                        seen_fqns.add(fqn)
                        fqn_owner[fqn] = owner
    if dup_ids:
        raise RuntimeError(
            "verify_payload: duplicate entry IDs: " + ", ".join(sorted(set(dup_ids))[:10])
        )
    if dup_fqns:
        raise RuntimeError(
            "verify_payload: duplicate proved declaration FQNs: "
            + ", ".join(sorted(set(dup_fqns))[:10])
        )

    examples = catalog.get("examples") or []
    if len(examples) != len(FEATURED_EXAMPLE_FQNS):
        raise RuntimeError(
            f"verify_payload: expected {len(FEATURED_EXAMPLE_FQNS)} featured examples, "
            f"resolved {len(examples)}"
        )
    for ex in examples:
        if not str(ex.get("signature") or "").strip():
            raise RuntimeError(
                f"verify_payload: featured example {ex.get('fqn')!r} has empty Lean signature"
            )

    # Collect all generated URLs bound to their exact owning repository.
    # Each tuple is (label, url, expected_owner, expected_rel_path_or_none).
    urls: list[tuple[str, str, str, str | None]] = []

    research_entries = catalog.get("research_entries") or []
    seen_research_ids: set[str] = set()
    dup_research_ids: list[str] = []
    for entry in research_entries:
        eid = entry.get("id", "")
        if eid in seen_research_ids:
            dup_research_ids.append(eid)
        else:
            seen_research_ids.add(eid)
    if dup_research_ids:
        raise RuntimeError(
            "verify_payload: duplicate research entry IDs: "
            + ", ".join(sorted(set(dup_research_ids))[:10])
        )

    for entry in entries:
        eid = entry.get("id", "<unknown>")
        owner = "chemlib" if entry.get("source_repo") == "chemlib" else "formalchem"
        entry_url = entry.get("url")
        if entry.get("proved"):
            if not (isinstance(entry_url, str) and entry_url):
                raise RuntimeError(
                    f"verify_payload: proved entry {eid!r} is missing required commit-pinned url"
                )
        if isinstance(entry_url, str) and entry_url:
            expected_rel = str(entry.get("path") or "").strip().lstrip("/").rstrip("/")
            urls.append((f"entry[{eid}].url", entry_url, owner, expected_rel))
        for field in (
            "paper_tex_url",
            "in_tree_pdf_url",
            "derivation_url",
            "suite_readme_url",
            "suite_readme_zh_url",
        ):
            val = entry.get(field)
            if isinstance(val, str) and val:
                urls.append((f"entry[{eid}].{field}", val, owner, None))

    for entry in research_entries:
        eid = entry.get("id", "<unknown>")
        entry_url = entry.get("url")
        if entry.get("proved") and not (isinstance(entry_url, str) and entry_url):
            raise RuntimeError(
                f"verify_payload: proved research entry {eid!r} is missing required commit-pinned url"
            )
        if isinstance(entry_url, str) and entry_url:
            expected_rel = str(entry.get("path") or "").strip().lstrip("/").rstrip("/")
            urls.append(
                (f"research_entry[{eid}].url", entry_url, "formalchem-research", expected_rel)
            )
        for field in (
            "derivation_url",
            "suite_readme_url",
            "suite_readme_zh_url",
        ):
            val = entry.get(field)
            if isinstance(val, str) and val:
                urls.append(
                    (f"research_entry[{eid}].{field}", val, "formalchem-research", None)
                )

    for ex in examples:
        fqn = ex.get("fqn", "<unknown>")
        ex_owner = fqn_owner.get(fqn, "formalchem")
        for field in ("url", "derivation_url"):
            val = ex.get(field)
            if isinstance(val, str) and val:
                urls.append((f"example[{fqn}].{field}", val, ex_owner, None))

    for dom in (catalog.get("catalog") or {}).get("domains") or []:
        val = dom.get("url")
        if isinstance(val, str) and val:
            urls.append((f"catalog.domains[{dom.get('name')}].url", val, "formalchem", None))

    for field, owner in (
        ("assumption_ledger_url", "formalchem"),
        ("assumption_ledger_zh_url", "formalchem"),
        ("chemlib_assumption_ledger_url", "chemlib"),
        ("chemlib_assumption_ledger_zh_url", "chemlib"),
    ):
        val = catalog.get(field)
        if isinstance(val, str) and val:
            urls.append((field, val, owner, None))

    sa = catalog.get("semantic_audit")
    if isinstance(sa, dict):
        for field, owner in (
            ("url", "formalchem"),
            ("zh_url", "formalchem"),
            ("chemlib_url", "chemlib"),
            ("chemlib_zh_url", "chemlib"),
        ):
            val = sa.get(field)
            if isinstance(val, str) and val:
                urls.append((f"semantic_audit.{field}", val, owner, None))
        repos_map = sa.get("repos")
        if isinstance(repos_map, dict):
            for rname, rdoc in repos_map.items():
                if isinstance(rdoc, dict):
                    rowner = "chemlib" if rname == "chemlib" else "formalchem"
                    for field in ("url", "zh_url"):
                        val = rdoc.get(field)
                        if isinstance(val, str) and val:
                            urls.append(
                                (f"semantic_audit.repos.{rname}.{field}", val, rowner, None)
                            )

    community = catalog.get("community_docs")
    if isinstance(community, dict):
        for k, val in community.items():
            if isinstance(val, str) and val:
                urls.append((f"community_docs.{k}", val, "formalchem", None))

    main_violations = [
        f"{label}={url}"
        for label, url, _owner, _rel in urls
        if "/blob/main/" in url or "/tree/main/" in url
    ]
    if main_violations:
        raise RuntimeError(
            "verify_payload: found forbidden /blob/main/ or /tree/main/ URLs: "
            + "; ".join(main_violations[:10])
        )

    owner_specs: dict[str, tuple[str, Path, str, re.Pattern[str]]] = {
        "formalchem": (
            repo_url,
            src,
            platform_full_sha.lower(),
            re.compile(
                rf"^{re.escape(repo_url)}/(blob|tree)/([0-9a-f]{{40}})/([^#]+?)(?:#.*)?$"
            ),
        )
    }
    if chemlib_src is not None and chemlib_repo_url and chemlib_full_sha:
        owner_specs["chemlib"] = (
            chemlib_repo_url,
            chemlib_src,
            chemlib_full_sha.lower(),
            re.compile(
                rf"^{re.escape(chemlib_repo_url)}/(blob|tree)/([0-9a-f]{{40}})/([^#]+?)(?:#.*)?$"
            ),
        )
    if research_src is not None and research_repo_url and research_full_sha:
        owner_specs["formalchem-research"] = (
            research_repo_url,
            research_src,
            research_full_sha.lower(),
            re.compile(
                rf"^{re.escape(research_repo_url)}/(blob|tree)/([0-9a-f]{{40}})/([^#]+?)(?:#.*)?$"
            ),
        )

    # Group unique git-object checks per repository checkout.
    checks_by_repo: dict[Path, list[tuple[str, str, str, str]]] = defaultdict(list)
    seen_specs: dict[Path, set[tuple[str, str, str]]] = defaultdict(set)

    for label, url, expected_owner, expected_rel in urls:
        spec = owner_specs.get(expected_owner)
        if spec is None:
            raise RuntimeError(
                f"verify_payload: URL {label} belongs to {expected_owner!r} but that repo checkout is unavailable: {url}"
            )
        _rurl, rpath, expected_sha, pat = spec
        m = pat.match(url)
        if not m:
            raise RuntimeError(
                f"verify_payload: URL {label} does not match owning repo {expected_owner!r} "
                f"({_rurl}) with a 40-hex commit SHA: {url}"
            )
        kind, sha, rel_path = m.group(1), m.group(2).lower(), m.group(3).rstrip("/")
        if sha != expected_sha:
            raise RuntimeError(
                f"verify_payload: URL {label} pinned to SHA {sha}, expected {expected_sha}: {url}"
            )
        if expected_rel is not None and rel_path != expected_rel:
            raise RuntimeError(
                f"verify_payload: URL {label} path {rel_path!r} does not match entry path "
                f"{expected_rel!r}: {url}"
            )
        key = (sha, rel_path, kind)
        if key not in seen_specs[rpath]:
            seen_specs[rpath].add(key)
            checks_by_repo[rpath].append((sha, rel_path, kind, f"{label}={url}"))

    for rpath, items in checks_by_repo.items():
        if not items:
            continue
        queries = "".join(f"{sha}:{rel}\n" for sha, rel, _kind, _desc in items)
        try:
            proc = subprocess.run(
                ["git", "cat-file", "--batch-check=%(objecttype)"],
                cwd=rpath,
                input=queries,
                capture_output=True,
                text=True,
                check=True,
            )
        except (subprocess.CalledProcessError, FileNotFoundError) as exc:
            raise RuntimeError(
                f"verify_payload: git cat-file --batch-check failed in {rpath}: {exc}"
            ) from exc

        lines = proc.stdout.splitlines()
        if len(lines) != len(items):
            raise RuntimeError(
                f"verify_payload: git cat-file returned {len(lines)} lines for {len(items)} queries in {rpath}"
            )
        broken: list[str] = []
        for (_sha, _rel, expected_kind, desc), actual in zip(items, lines):
            if actual.strip() != expected_kind:
                broken.append(f"{desc} (expected {expected_kind}, got {actual.strip()!r})")
        if broken:
            raise RuntimeError(
                f"verify_payload: broken commit-pinned URLs in {rpath}: "
                + "; ".join(broken[:10])
            )


_DERIVATION_DEPTHS = (
    "L0_mathematical_foundation", "L1_constitutive",
    "L2_reduced_derivation", "L3_first_principles",
)


def _expert_review_summary(path: Path, proved_ids: dict[str, set[str]]) -> dict:
    doc = _load_evidence(path)
    counts = {"queued": 0, "assigned": 0, "reviewed": 0}
    seen: set[str] = set()
    for group, owner, repo in (
        ("formalchem_targets", "formalchem", "FormalChem/FormalChem"),
        ("upstream_chemlib_targets", "chemlib", "FormalChem/chemlib"),
    ):
        targets = doc.get(group)
        if not isinstance(targets, list) or not targets:
            raise RuntimeError(f"{path}: expected a nonempty list for {group}")
        for target in targets:
            if not isinstance(target, dict):
                raise RuntimeError(f"{path}: invalid target in {group}")
            eid = target.get("id")
            if (
                not isinstance(eid, str) or eid in seen or target.get("repo") != repo
                or eid not in proved_ids.get(owner, set())
            ):
                raise RuntimeError(f"{path}: duplicate or invalid {group} target {eid!r}")
            seen.add(eid)
            status = target.get("status")
            reviewer = target.get("reviewer")
            commit = target.get("reviewed_commit")
            verdict = target.get("verdict")
            if (
                not isinstance(status, str) or status not in counts
                or not {"reviewer", "reviewed_commit", "verdict"} <= target.keys()
                or (status == "queued" and reviewer is not None)
                or (status != "queued" and not _nonempty(reviewer))
                or (status != "reviewed" and (commit is not None or verdict is not None))
                or (status == "reviewed" and (
                    not isinstance(commit, str) or not _FULL_SHA_RE.fullmatch(commit)
                    or not isinstance(verdict, str) or verdict not in _VALID_AUDIT_VERDICTS
                ))
            ):
                raise RuntimeError(f"{path}: invalid review state for {eid}")
            counts[status] += 1
    return {"total_targets": len(seen), **counts}


def _merge_local_evidence(src: Path, entries: list[dict], proved_ids: dict[str, set[str]]) -> dict:
    """Attach FormalChem metadata and return optional public summary fields."""
    summary: dict = {}
    local = {
        entry["id"]: entry for entry in entries
        if entry["proved"] and entry.get("source_repo", "formalchem") == "formalchem"
    }
    metadata_path = src / "catalog" / "semantic_metadata.yaml"
    fingerprint_path = src / "scripts" / "statement_fingerprints.json"
    declarations = {
        eid: {name for block in entry["declarations"] for name in block["declarations"]}
        for eid, entry in local.items()
    }
    if metadata_path.exists():
        metadata = _load_evidence(metadata_path).get("entries")
        if not isinstance(metadata, dict) or metadata.keys() != local.keys():
            raise RuntimeError(f"{metadata_path}: entries must match FormalChem proved IDs exactly")
        counts = dict.fromkeys(_DERIVATION_DEPTHS, 0)
        for eid, item in metadata.items():
            if (
                not isinstance(item, dict) or item.get("derivation_depth") not in _DERIVATION_DEPTHS
                or not _nonempty(item.get("primary_theorem"))
                or item["primary_theorem"] not in declarations[eid]
                or not _nonempty(item.get("rationale")) or not _valid_caveats(item.get("caveats"))
            ):
                raise RuntimeError(f"{metadata_path}: invalid semantic metadata for {eid}")
            counts[item["derivation_depth"]] += 1
            for key in ("derivation_depth", "primary_theorem", "rationale", "caveats"):
                local[eid][key] = item[key]
        summary["derivation_depth_counts"] = counts

    if fingerprint_path.exists():
        doc = _load_evidence(fingerprint_path, as_json=True)
        fingerprints = doc.get("fingerprints")
        if not _nonempty(doc.get("format")) or not isinstance(fingerprints, dict):
            raise RuntimeError(f"{fingerprint_path}: invalid format or fingerprints")
        if fingerprints.keys() != {name for names in declarations.values() for name in names}:
            raise RuntimeError(f"{fingerprint_path}: fingerprints must match FormalChem declarations exactly")
        summary["statement_fingerprints"] = {"format": doc["format"], "count": len(fingerprints)}

    queue_path = src / "catalog" / "expert_review_queue.yaml"
    if queue_path.exists():
        summary["expert_review"] = _expert_review_summary(queue_path, proved_ids)
    return summary


def _load_pde_summary(src: Path, path: Path) -> dict:
    doc = _load_evidence(path, as_json=True)
    if doc.get("repo") != "FormalChem/FormalChem-PDE":
        raise RuntimeError(f"{path}: invalid PDE repo")
    if type(doc.get("contracts_count")) is not int or doc["contracts_count"] <= 0:
        raise RuntimeError(f"{path}: contracts_count must be a positive integer")
    toolchain = (src / "lean-toolchain").read_text(encoding="utf-8").strip()
    if not toolchain or doc.get("lean_toolchain") != toolchain:
        raise RuntimeError(f"{path}: lean_toolchain differs from FormalChem")
    manifest = json.loads((src / "lake-manifest.json").read_text(encoding="utf-8"),
                          object_pairs_hook=_unique_json_object)
    packages = manifest.get("packages") if isinstance(manifest, dict) else None
    if not isinstance(packages, list):
        raise RuntimeError(f"Invalid lake-manifest.json packages in {src}")
    revs = [pkg.get("rev") for pkg in packages if isinstance(pkg, dict) and pkg.get("name") == "mathlib"]
    if (
        len(revs) != 1 or not isinstance(revs[0], str) or not _FULL_SHA_RE.fullmatch(revs[0])
        or doc.get("mathlib_rev") != revs[0]
    ):
        raise RuntimeError(f"{path}: expected the unique FormalChem manifest mathlib_rev")
    return doc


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


def main() -> None:
    default_out = BASE / "src" / "data" / "catalog.json"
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
    parser.add_argument("--out", type=Path, default=default_out,
                        help="output payload (default: src/data/catalog.json)")
    parser.add_argument("--data-dir", type=Path, default=BASE / "src" / "data",
                        help="output directory for the generated payloads "
                             "(default: src/data)")
    parser.add_argument("--public-data-dir", type=Path, default=None,
                        help="output directory for public downloadable JSON files "
                             "(default: public/data when --out is default, else <out-dir>/public-data)")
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
    args = parser.parse_args()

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
        or args.out.resolve().parent == default_out.resolve().parent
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
                f"chemlib_rev={manifest_chemlib['rev']}",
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
    decl_texts = load_declaration_texts(tr_dir)
    decl_en = {k: v.get("en", "") for k, v in decl_texts.items() if v.get("en")}
    decl_zh = {k: v.get("zh", "") for k, v in decl_texts.items() if v.get("zh")}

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
    active_fqns = {decl_item["name"] for decl_item in catalog["declarations"]}
    for fqn in active_fqns:
        if fqn in decl_en and fqn in decl_zh:
            continue
        legacy_candidates: list[str] = []
        mapped_old = new_to_old.get(fqn)
        if mapped_old:
            legacy_candidates.append(mapped_old)
        for prefix in ("Chemlib.", "FormalChem.", "ChemlibAlpha."):
            if fqn.startswith(prefix):
                legacy_candidates.append("ChemPaperLib." + fqn[len(prefix):])
                break
        for old_key in legacy_candidates:
            if fqn not in decl_en and old_key in decl_en:
                decl_en[fqn] = decl_en[old_key]
            if fqn not in decl_zh and old_key in decl_zh:
                decl_zh[fqn] = decl_zh[old_key]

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
    evidence_summary = _merge_local_evidence(src, catalog["entries"], proved_ids)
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
    out_decl_en = {fqn: decl_en[fqn] for fqn in active_fqns if fqn in decl_en}
    out_decl_zh = {fqn: decl_zh[fqn] for fqn in active_fqns if fqn in decl_zh}
    s = catalog["stats"]
    catalog["growth"] = parse_growth(
        src,
        expected_head=(s["entries"], s["theorems"], s["scientific_live"]),
        chemlib_src=chemlib_src,
        chemlib_preview_rev=args.chemlib_preview_rev,
    )
    catalog["source_commit"] = source_commit
    catalog["source_commit_full"] = platform_full_sha
    catalog["generated"] = datetime.now(timezone.utc).strftime("%Y-%m-%d")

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
    summary_export.update(evidence_summary)
    pub_summary_size = write_pretty(public_data_dir / "library-summary.json", summary_export)
    pub_growth_size = write_pretty(public_data_dir / "growth.json", growth_export)
    research_size = 0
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
        "source_commit_full": platform_full_sha,
        "generated": catalog["generated"],
        "count": len(catalog["open_tasks"]),
        "tasks": catalog["open_tasks"],
    }
    open_tasks_size = write_pretty(public_data_dir / "open-tasks.json", open_tasks_export)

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
    print(f"wrote statements.en.json ({en_size / 1024:.1f} KB, {len(statements_en)} targets)")
    print(f"wrote statements.zh.json ({zh_size / 1024:.1f} KB, {len(statements_zh)} targets)")
    print(f"wrote declaration-text.en.json ({d_en / 1024:.1f} KB, {len(out_decl_en)} declarations)")
    print(f"wrote declaration-text.zh.json ({d_zh / 1024:.1f} KB, {len(out_decl_zh)} declarations)")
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


if __name__ == "__main__":
    main()
