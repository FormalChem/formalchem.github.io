"""Build the Human Chemistry Expert Review Workbench data pack.

The workbench exposes every proved catalog entry across ``chemlib`` and
``FormalChem`` plus the shared non-cataloged ``chemlib`` infrastructure
modules, together with everything a chemist needs to audit a unit without
installing Lean: the module summary, model assumptions, premise structures and
witnesses, dual-blind caveats, declaration list, and commit-pinned links.

Tiers are deterministic and non-overlapping:

* ``T0`` -- foundation trusted computing base (shared infrastructure, Meta /
  Foundations / Bridges domains, core interface modules, high downstream
  fan-in, and entries in the upstream human expert review queue).
* ``T1`` -- remaining ``chemlib`` core entries.
* ``T2`` -- ``FormalChem`` flagship, foundations, synthesis and promotion
  candidates (review-queue targets, ``verified_faithful`` verdicts, synthesis
  modules, Foundations domain).
* ``T3`` -- remaining ``FormalChem`` domain entries.
"""

from __future__ import annotations

import json
import re
from collections import Counter, defaultdict
from pathlib import Path

import yaml

from .config import BASE, CHEMLIB_REPO_URL, REPO_URL

_SCHEMA_VERSION = 1

_IMPORT_RE = re.compile(
    r"^\s*(?:(?:public|private|meta)\s+)*import\s+([A-Za-z0-9_.']+)", re.MULTILINE
)
_VERSION_RE = re.compile(r'^version\s*=\s*"([^"]+)"', re.MULTILINE)
_HEADING_RE = re.compile(r"^##\s+(.*)$")
_BULLET_RE = re.compile(r"^\s*(?:[-*]\s+|\d+\.\s+)(.*)$")

# Module basenames (or dotted suffixes) of the core interface / operator /
# representation / manifold / measure / nonideal set that anchors the T0
# foundation review tier.
_CORE_MODULE_SUFFIXES: tuple[str, ...] = (
    "Operators.Symmetric",
    "Operators.Uncertainty",
    "Operators.BoundedEvolution",
    "Operators.Rayleigh",
    "Operators.Unbounded",
    "Operators.SpectralBridge",
    "PointGroupRepresentation",
    "RepresentationSelection",
    "ThermodynamicManifold",
    "ConfigurationManifold",
    "ThermodynamicLimit",
    "ReactionDiffusionMeasure",
    "NonidealSolution",
    "NonidealOpenThermodynamics",
    "EquationOfStateClass",
    "EquationOfStateInterface",
    "CanonicalEnsembleClass",
    "CanonicalInterface",
    "ActivatedRateClass",
    "ActivatedRateInterface",
    "ReversibleClass",
    "ReversibleInterface",
    "IsothermClass",
    "IsothermInterface",
)

_FOUNDATION_DOMAINS = ("Meta", "Foundations", "Bridges")
# Domains that are mathematical / dimensional scaffolding rather than a
# chemistry law; pure chemistry units sort ahead of them within each tier.
_FOUNDATIONAL_MATH_DOMAINS = ("Foundations", "Meta", "Bridges", "Composition")
_FANIN_THRESHOLD = 6

# Chinese labels for domains that are not present in the library's target
# catalog (or whose catalog label is still English).
_DOMAIN_LABEL_ZH_FALLBACK = {
    "Bridges": "跨域桥接",
}

_BLUEPRINT_URLS = {
    "chemlib": "https://formalchem.github.io/chemlib/blueprint/",
    "formalchem": "https://formalchem.github.io/FormalChem/blueprint/",
}
_DOCGEN_BASES = {
    "chemlib": "https://formalchem.github.io/chemlib/",
    "formalchem": "https://formalchem.github.io/FormalChem/docs/",
}


def _load_json_dict(path: Path) -> dict:
    """Read a JSON object whose values are objects; missing files yield {}."""
    if not path.is_file():
        return {}
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    if not isinstance(doc, dict):
        return {}
    return {key: value for key, value in doc.items() if isinstance(value, dict)}


def _load_expert_review_zh() -> dict:
    """Optional hand-written Chinese copy for expert review units."""
    return _load_json_dict(BASE / "translations" / "expert-review-zh.json")


def _load_expert_review_chemist_briefs() -> dict:
    """Optional chemist-first brief per unit id.

    Missing or malformed files yield {}, so the pack still builds before the
    hand-written briefs are merged in. Each value is the raw JSON object for
    one unit (one-liner, symbols, assumptions, limitations, review questions).
    """
    return _load_json_dict(BASE / "translations" / "expert-review-chemist-briefs.json")


def _load_expert_review_formulas() -> dict[str, list[dict]]:
    """Optional per-unit formula translations keyed by unit id.

    Each value is a list of formula items with ``decl`` (exact Lean declaration
    name), ``kind``, ``label_zh`` / ``label_en``, ``latex`` and optional
    ``conditions_zh`` / ``conditions_en``. Missing or malformed files yield {}.
    """
    path = BASE / "translations" / "expert-review-formulas.json"
    if not path.is_file():
        return {}
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    if not isinstance(doc, dict):
        return {}
    out: dict[str, list[dict]] = {}
    for key, value in doc.items():
        if not isinstance(key, str) or not isinstance(value, list):
            continue
        items = [item for item in value if isinstance(item, dict)]
        if items:
            out[key] = items
    return out


def _load_entry_titles_zh() -> dict[str, str]:
    """Chinese entry titles from the portal translation tables."""
    titles: dict[str, str] = {}
    for name in ("entries.json", "entries-w3.json"):
        for key, value in _load_json_dict(BASE / "translations" / name).items():
            title = value.get("title")
            if isinstance(title, str) and title.strip():
                titles[key] = title.strip()
    return titles


def _domain_label_zh(name: str, label_zh: str | None = None) -> str:
    label = (label_zh or "").strip() or name
    if label == name and name in _DOMAIN_LABEL_ZH_FALLBACK:
        return _DOMAIN_LABEL_ZH_FALLBACK[name]
    return label


def _tier_reason_zh(reason: str, domain_zh: dict[str, str]) -> str:
    """Translate every deterministic tier-reason template into natural Chinese."""
    if reason == "Shared core infrastructure module":
        return "共享核心底座模块"
    if reason.startswith("Foundation domain: "):
        domain = reason[len("Foundation domain: ") :]
        return f"核心基础域：{domain_zh.get(domain, _domain_label_zh(domain))}"
    if reason == "Core interface / operator / manifold module":
        return "核心类型类 / 算符 / 流形模块"
    fan = re.fullmatch(r"High downstream fan-in \((\d+) importing modules\)", reason)
    if fan:
        return f"跨仓高入度（被 {fan.group(1)} 个模块依赖）"
    if reason == "Queued for human expert review":
        return "原人类专家待审队列"
    if reason == "Remaining chemlib core entry":
        return "其余 chemlib 核心条目"
    if reason == "Dual-blind verdict: verified_faithful":
        return "双盲裁决：无附加限定"
    if reason == "Flagship synthesis module":
        return "跨领域综合模块"
    if reason == "Foundations domain":
        return "物理基础域"
    if reason == "FormalChem domain entry":
        return "FormalChem 拓展领域条目"
    return reason


def _zh_text(translation: dict, key: str) -> str:
    value = translation.get(key)
    return value.strip() if isinstance(value, str) else ""


def _zh_list(translation: dict, key: str) -> list[str]:
    value = translation.get(key)
    if not isinstance(value, list):
        return []
    return [item.strip() for item in value if isinstance(item, str) and item.strip()]


def _checked_caveats_zh(
    unit_id: str, caveats: list[str], translation: dict
) -> list[str]:
    """Return ``caveats_zh`` for ``unit_id``, failing closed on length drift."""
    caveats_zh = _zh_list(translation, "caveats_zh")
    if translation and len(caveats_zh) != len(caveats):
        raise ValueError(
            f"expert-review-zh.json caveat length mismatch for {unit_id}: "
            f"len(caveats)={len(caveats)} != len(caveats_zh)={len(caveats_zh)}"
        )
    return caveats_zh

_TIER_META: list[dict] = [
    {
        "id": "T0",
        "label_en": "Foundation TCB — must audit first",
        "label_zh": "地基必审",
        "description_en": (
            "Shared infrastructure modules, Meta / Foundations / Bridges entries, core "
            "interface and operator modules, high fan-in hubs, and upstream review-queue "
            "targets. Errors here propagate to the whole stack."
        ),
        "description_zh": (
            "共享基础设施模块、Meta / Foundations / Bridges 条目、核心接口与算子模块、"
            "高被依赖枢纽以及上游专家待审队列条目。这里的错误会沿依赖链传播到整个体系。"
        ),
    },
    {
        "id": "T1",
        "label_en": "Core library — full coverage",
        "label_zh": "核心全量",
        "description_en": (
            "Every remaining chemlib core entry. Together with T0 this gives 100% coverage "
            "of the upstream Chemlib library."
        ),
        "description_zh": (
            "其余全部 chemlib 核心条目。与 T0 合并即覆盖上游 Chemlib 库的 100%。"
        ),
    },
    {
        "id": "T2",
        "label_en": "Flagship, foundations & synthesis",
        "label_zh": "旗舰入核",
        "description_en": (
            "FormalChem flagship derivations, Foundations entries, synthesis modules, "
            "verified-faithful entries and review-queue targets."
        ),
        "description_zh": (
            "FormalChem 旗舰推导、Foundations 条目、综合模块、双盲判定为忠实无误的条目"
            "以及专家待审队列条目。"
        ),
    },
    {
        "id": "T3",
        "label_en": "Domain extensions — full coverage",
        "label_zh": "拓展全量",
        "description_en": (
            "Every remaining FormalChem domain entry. Together with T2 this gives 100% "
            "coverage of the FormalChem core library."
        ),
        "description_zh": (
            "其余全部 FormalChem 领域条目。与 T2 合并即覆盖 FormalChem 核心库的 100%。"
        ),
    },
]

# The three shared, non-cataloged chemlib infrastructure modules.
_INFRA_UNITS: list[dict] = [
    {
        "id": "INFRA-CHEMLIB-Premises",
        "title": "Shared symbolic premise base (positive physical scales)",
        "title_zh": "共享符号前提基（正物理尺度）",
        "domain": "Foundations",
        "path": "Chemlib/Foundations/Premises.lean",
        "module": "Chemlib.Foundations.Premises",
        "primary_theorem": "Chemlib.Foundations.Premises.positiveTemperature_nonempty",
        "theorems": 27,
        "verdict": "verified_faithful",
        "audited_commit": "27760afdb75f6fd333931c757fd8c47c60dc285f",
        "declarations": [
            "PositiveTemperature",
            "GasConstant",
            "BoltzmannConstant",
            "FaradayConstant",
            "PlanckConstant",
            "ThermalState",
            "positiveTemperature_nonempty",
            "gasConstant_nonempty",
            "boltzmannConstant_nonempty",
            "faradayConstant_nonempty",
            "planckConstant_nonempty",
            "thermalState_nonempty",
            "PositiveVolume",
            "PositivePressure",
            "PositiveAmount",
            "PositiveConcentration",
            "PositiveActivity",
            "FluidState",
            "SolutionState",
            "positiveVolume_nonempty",
            "positivePressure_nonempty",
            "positiveAmount_nonempty",
            "positiveConcentration_nonempty",
            "positiveActivity_nonempty",
            "fluidState_nonempty",
            "solutionState_nonempty",
            "FluidState.idealPressure_pos",
        ],
        "tier_reasons": ["Shared core infrastructure module"],
        "caveats": [],
    },
    {
        "id": "INFRA-CHEMLIB-DimEq",
        "title": "Dimension-equality proof tactic (dim_eq)",
        "title_zh": "量纲等式证明策略（dim_eq）",
        "domain": "Meta",
        "path": "Chemlib/Meta/DimEq.lean",
        "module": "Chemlib.Meta.DimEq",
        "primary_theorem": "dim_eq",
        "theorems": 0,
        "verdict": None,
        "audited_commit": None,
        "declarations": ["dim_eq"],
        "tier_reasons": ["Shared core infrastructure module"],
        "caveats": [],
    },
    {
        "id": "INFRA-CHEMLIB-SimpSets",
        "title": "Chemistry simplification attributes (chemlib_dim, chemlib_simp)",
        "title_zh": "化学化简属性注册（chemlib_dim、chemlib_simp）",
        "domain": "Meta",
        "path": "Chemlib/Meta/SimpSets.lean",
        "module": "Chemlib.Meta.SimpSets",
        "primary_theorem": "chemlib_simp",
        "theorems": 0,
        "verdict": None,
        "audited_commit": None,
        "declarations": ["chemlib_dim", "chemlib_simp"],
        "tier_reasons": ["Shared core infrastructure module"],
        "caveats": [],
    },
]


def _strip_block_comments(text: str) -> str:
    """Remove Lean block comments (``/- ... -/``) with nesting support."""
    out: list[str] = []
    depth = 0
    i = 0
    n = len(text)
    while i < n:
        if text.startswith("/-", i):
            depth += 1
            i += 2
            continue
        if depth and text.startswith("-/", i):
            depth -= 1
            i += 2
            continue
        if depth == 0:
            out.append(text[i])
        i += 1
    return "".join(out)


def _is_barrel(text: str) -> bool:
    """A barrel module contains only ``module``, imports and comments."""
    body = _strip_block_comments(text)
    for line in body.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("--") or stripped == "module":
            continue
        if re.match(r"^(?:(?:public|private|meta)\s+)*import\b", stripped):
            continue
        return False
    return True


def _module_of_rel(rel: str) -> str:
    return rel[:-5].replace("/", ".") if rel.endswith(".lean") else rel.replace("/", ".")


def _collect_lean_sources(
    source: Path, chemlib: Path | None
) -> dict[str, tuple[str, Path]]:
    """Map module name -> (repo key, file path) across both repositories."""
    roots: list[tuple[str, Path]] = []
    if chemlib is not None and (chemlib / "Chemlib").is_dir():
        roots.append(("chemlib", chemlib / "Chemlib"))
    for name in ("FormalChem", "Chemlib", "ChemPaperLib"):
        candidate = source / name
        if candidate.is_dir():
            roots.append(("formalchem", candidate))
    modules: dict[str, tuple[str, Path]] = {}
    for repo, root in roots:
        for path in sorted(root.rglob("*.lean")):
            rel = path.relative_to(root).with_suffix("").as_posix().replace("/", ".")
            prefix = root.name
            module = f"{prefix}.{rel}" if not rel.startswith(prefix) else rel
            modules.setdefault(module, (repo, path))
    return modules


def _build_fan_in(
    source: Path, chemlib: Path | None
) -> tuple[dict[str, int], dict[str, str]]:
    """Return (importer module set per module, module -> catalog domain)."""
    modules = _collect_lean_sources(source, chemlib)
    importers: dict[str, set[str]] = defaultdict(set)
    for module, (_repo, path) in modules.items():
        try:
            text = path.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue
        for match in _IMPORT_RE.finditer(text):
            importers[match.group(1)].add(module)

    # Barrels are excluded from the downstream consumer count.
    barrels: set[str] = set()
    for module, (_repo, path) in modules.items():
        try:
            text = path.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue
        if _is_barrel(text):
            barrels.add(module)

    # Cross-domain bridge glue modules are themselves foundation-TCB entries
    # and are counted as foundation units rather than independent consumers.
    bridge_importers: set[str] = set()
    for module, (_repo, path) in modules.items():
        try:
            text = path.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue
        if "/Bridges/" in path.as_posix():
            bridge_importers.add(module)

    cleaned: dict[str, set[str]] = {}
    for module, users in importers.items():
        cleaned[module] = {
            user for user in users if user not in barrels and user not in bridge_importers
        }
    return cleaned  # type: ignore[return-value]


def _entry_fan_in(
    entry_modules: list[str], fan_in_map: dict[str, set[str]]
) -> int:
    own = set(entry_modules)
    users: set[str] = set()
    for module in entry_modules:
        users |= fan_in_map.get(module, set())
    users -= own
    return len(users)


def _extract_docstring(text: str) -> str:
    start = text.find("/-!")
    if start == -1:
        return ""
    end = text.find("-/", start + 3)
    if end == -1:
        return ""
    return text[start + 3 : end]


def _clean_inline(text: str) -> str:
    cleaned = text.replace("**", "").replace("`", "").replace("__", "")
    cleaned = re.sub(r"(?<!\w)\*([^*]+)\*(?!\w)", r"\1", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned)
    return cleaned.strip()


def _extract_doc_summary(text: str, limit: int = 600) -> str:
    doc = _extract_docstring(text)
    if not doc:
        return ""
    lines = doc.splitlines()
    title = ""
    body: list[str] = []
    i = 0
    while i < len(lines):
        line = lines[i].strip()
        if not line:
            i += 1
            continue
        if line.startswith("# "):
            if not title:
                title = line[2:].strip()
                i += 1
                continue
            break
        if line.startswith("## "):
            break
        if line.startswith("<!--") or line.startswith("#!"):
            i += 1
            continue
        # First prose paragraph.
        paragraph: list[str] = []
        while i < len(lines):
            cur = lines[i].strip()
            if not cur or cur.startswith("#") or cur.startswith("<!--"):
                break
            paragraph.append(cur)
            i += 1
        body = paragraph
        break
    if not body:
        # Fallback for docstrings that open with a section heading: use the
        # first prose or bullet line under the first section.
        for i, raw in enumerate(lines):
            stripped = raw.strip()
            if not stripped or stripped.startswith("#") or stripped.startswith("<!--"):
                continue
            bullet = _BULLET_RE.match(stripped)
            text_line = bullet.group(1).strip() if bullet else stripped
            collected = [text_line]
            for follow in lines[i + 1 :]:
                cur = follow.strip()
                if not cur or cur.startswith("#") or _BULLET_RE.match(cur):
                    break
                collected.append(cur)
            body = collected
            break
    summary = _clean_inline(" ".join(body))
    if title:
        summary = f"{title} — {summary}" if summary else title
    if len(summary) > limit:
        cut = summary[:limit].rsplit(" ", 1)[0]
        summary = cut.rstrip(",;:") + "…"
    return summary


def _extract_model_assumptions(text: str) -> list[str]:
    doc = _extract_docstring(text)
    if not doc:
        return []
    lines = doc.splitlines()
    items: list[str] = []
    i = 0
    while i < len(lines):
        match = _HEADING_RE.match(lines[i].strip())
        if match and re.match(
            r"^(?:model\s*assumptions|physical\s+scope)\b", match.group(1), re.IGNORECASE
        ):
            i += 1
            block: list[str] = []
            while i < len(lines):
                stripped = lines[i].strip()
                if _HEADING_RE.match(stripped):
                    break
                if stripped:
                    block.append(stripped)
                elif block:
                    block.append("")
                i += 1
            bullets: list[str] = []
            current: list[str] = []
            for line in block:
                bullet = _BULLET_RE.match(line)
                if bullet:
                    if current:
                        bullets.append(" ".join(current))
                    current = [bullet.group(1).strip()]
                elif not line:
                    if current:
                        bullets.append(" ".join(current))
                        current = []
                elif current:
                    current.append(line)
            if current:
                bullets.append(" ".join(current))
            if bullets:
                items.extend(_clean_inline(b) for b in bullets if _clean_inline(b))
            else:
                # Plain-prose ModelAssumptions sections: split into paragraphs.
                paragraph: list[str] = []
                for line in block:
                    if not line:
                        if paragraph:
                            items.append(_clean_inline(" ".join(paragraph)))
                            paragraph = []
                        continue
                    paragraph.append(line)
                if paragraph:
                    items.append(_clean_inline(" ".join(paragraph)))
                items = [item for item in items if item]
            break
        i += 1
    return items


def _load_premise_metadata(chemlib: Path | None) -> list[dict]:
    if chemlib is None:
        return []
    path = chemlib / "catalog" / "premise_metadata.json"
    if not path.is_file():
        return []
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    structures = doc.get("structures") if isinstance(doc, dict) else None
    return structures if isinstance(structures, list) else []


def _premise_structures_for_path(structures: list[dict], rel_path: str) -> list[dict]:
    prefix = rel_path.rstrip("/") + "/"
    matched = []
    for item in structures:
        if not isinstance(item, dict):
            continue
        file_rel = str(item.get("file") or "")
        if file_rel != rel_path and not file_rel.startswith(prefix):
            continue
        fields = item.get("field_names")
        matched.append(
            {
                "name": str(item.get("name") or ""),
                "fields": list(fields) if isinstance(fields, list) else [],
                "inherited": int(item.get("inherited") or 0),
                "witness": item.get("witness_display") or None,
            }
        )
    return matched


def _parse_structure_fields(text: str, name: str) -> tuple[list[str], list[str]]:
    """Extract local field names and ``extends`` parents of a Lean structure."""
    pattern = re.compile(
        r"^(?P<indent>[ \t]*)(?:@\[[^\]]*\]\s*)*(?:private\s+|protected\s+)?"
        rf"(?:structure|class)\s+{re.escape(name)}\b(?P<rest>.*)$",
        re.MULTILINE,
    )
    match = pattern.search(text)
    if not match:
        return [], []
    base_indent = len(match.group("indent").expandtabs(4))
    header_lines = [match.group("rest")]
    pos = match.end()
    lines = text.splitlines()
    # Locate the line index of the declaration.
    line_no = text.count("\n", 0, match.start())
    idx = line_no + 1
    while idx < len(lines) and "where" not in " ".join(header_lines):
        stripped = lines[idx].strip()
        if stripped.startswith("--") or stripped.startswith("/-"):
            idx += 1
            continue
        header_lines.append(lines[idx])
        idx += 1
    header = " ".join(header_lines)
    parents: list[str] = []
    ext = re.search(r"\bextends\s+([A-Za-z0-9_.,' ]+)", header)
    if ext:
        for part in ext.group(1).split(","):
            token = part.strip().split()[0] if part.strip() else ""
            if token:
                parents.append(token)
    fields: list[str] = []
    for line in lines[idx:]:
        if not line.strip():
            continue
        indent = len(line.expandtabs(4)) - len(line.expandtabs(4).lstrip(" "))
        stripped = line.strip()
        if indent <= base_indent:
            break
        if stripped.startswith("--") or stripped.startswith("/-") or stripped.startswith("@["):
            continue
        field = re.match(r"([A-Za-z_][A-Za-z0-9_']*)\s*:", stripped)
        if field:
            fields.append(field.group(1))
    return fields, parents


def _load_formalchem_ledger_structures(
    source: Path, entries: list[dict]
) -> dict[str, list[dict]]:
    """Parse FormalChem docs/ASSUMPTION_LEDGER.md domain tables by entry id."""
    ledger = source / "docs" / "ASSUMPTION_LEDGER.md"
    if not ledger.is_file():
        return {}
    try:
        text = ledger.read_text(encoding="utf-8")
    except OSError:
        return {}

    module_to_entry: dict[str, str] = {}
    for entry in entries:
        for block in entry.get("declarations") or []:
            module_to_entry[block.get("module", "")] = entry["id"]

    # Total field counts for base structures (from chemlib premise metadata)
    # are added by the caller through the chemlib map.
    rows: list[dict] = []
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped.startswith("|") or not stripped.endswith("|"):
            continue
        cells = [c.strip() for c in stripped[1:-1].split("|")]
        if len(cells) < 8:
            continue
        fqn_match = re.fullmatch(r"`([A-Za-z0-9_.]+)`", cells[1]) if len(cells) > 1 else None
        if not fqn_match:
            continue
        fqn = fqn_match.group(1)
        if not fqn.startswith("FormalChem."):
            continue
        rows.append(
            {
                "fqn": fqn,
                "kind": cells[2].strip("`"),
                "extends": [
                    part.strip().strip("`")
                    for part in re.split(r"[,，]", cells[4])
                    if part.strip() and part.strip() not in {"—", "-"}
                ],
                "fields_cell": cells[5],
                "witness_cell": cells[6],
            }
        )

    by_entry: dict[str, list[dict]] = defaultdict(list)
    # Resolve local fields from the Lean source for complete field lists.
    structure_cache: dict[tuple[str, str], tuple[list[str], list[str]]] = {}
    for row in rows:
        fqn = row["fqn"]
        name = fqn.rsplit(".", 1)[-1]
        module = fqn.rsplit(".", 1)[0]
        entry_id = module_to_entry.get(module)
        if entry_id is None:
            # Match the longest module prefix that owns the structure.
            for candidate, owner in module_to_entry.items():
                if module.startswith(candidate + "."):
                    if entry_id is None or len(candidate) > len(module_to_entry.get(entry_id, "")):
                        entry_id = owner
        if entry_id is None:
            continue
        entry = next(e for e in entries if e["id"] == entry_id)
        lean_path = source / entry["path"]
        if lean_path.is_dir():
            lean_path = lean_path / "Main.lean"
        fields: list[str] = []
        parents: list[str] = row["extends"]
        if lean_path.is_file():
            key = (str(lean_path), name)
            if key not in structure_cache:
                try:
                    structure_cache[key] = _parse_structure_fields(
                        lean_path.read_text(encoding="utf-8", errors="ignore"), name
                    )
                except OSError:
                    structure_cache[key] = ([], [])
            parsed_fields, parsed_parents = structure_cache[key]
            fields = parsed_fields
            if parsed_parents:
                parents = parsed_parents
        witness = "✓" if row["witness_cell"] not in {"", "—", "-"} else None
        by_entry[entry_id].append(
            {
                "name": name,
                "fields": fields,
                "inherited": 0,
                "witness": witness,
                "_parents": parents,
                "_kind": row["kind"],
            }
        )
    return by_entry


def _resolve_inherited(
    by_entry: dict[str, list[dict]],
    base_structures: list[dict],
) -> None:
    """Fill ``inherited`` field counts by walking ``extends`` chains."""
    totals: dict[str, int] = {}
    parents_map: dict[str, list[str]] = {}
    for item in base_structures:
        if not isinstance(item, dict):
            continue
        name = str(item.get("name") or "")
        if not name:
            continue
        local = int(item.get("nfields") or len(item.get("field_names") or []))
        totals[name] = local + int(item.get("inherited") or 0)
        parents_map[name] = [str(p) for p in (item.get("extends") or [])]
    for items in by_entry.values():
        for item in items:
            name = item["name"]
            totals[name] = len(item.get("fields") or [])
            parents_map[name] = list(item.get("_parents") or [])

    def total(name: str, seen: frozenset[str]) -> int:
        if name in seen:
            return 0
        if name in totals:
            local = totals[name]
        else:
            return 0
        inherited = sum(
            total(parent, seen | {name}) for parent in parents_map.get(name, [])
        )
        return local + inherited

    for items in by_entry.values():
        for item in items:
            inherited = sum(
                total(parent, frozenset({item["name"]}))
                for parent in parents_map.get(item["name"], [])
            )
            item["inherited"] = inherited
            item.pop("_parents", None)
            item.pop("_kind", None)


def _load_expert_queue(source: Path) -> dict[str, dict]:
    path = source / "catalog" / "expert_review_queue.yaml"
    if not path.is_file():
        return {}
    try:
        doc = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    except (OSError, yaml.YAMLError):
        return {}
    queue: dict[str, dict] = {}
    for group in ("formalchem_targets", "upstream_chemlib_targets"):
        for target in doc.get(group) or []:
            if isinstance(target, dict) and isinstance(target.get("id"), str):
                queue[target["id"]] = target
    return queue


def _read_version(repo: Path | None) -> str | None:
    if repo is None:
        return None
    for rel, pattern in (
        ("lakefile.toml", _VERSION_RE),
        ("CITATION.cff", re.compile(r'^version:\s*"?([^"\n]+)"?', re.MULTILINE)),
    ):
        path = repo / rel
        if path.is_file():
            try:
                match = pattern.search(path.read_text(encoding="utf-8"))
            except OSError:
                continue
            if match:
                version = match.group(1).strip()
                return version if version.startswith("v") else f"v{version}"
    return None


def _module_docgen_url(repo: str, module: str) -> str:
    base = _DOCGEN_BASES.get(repo, _DOCGEN_BASES["formalchem"])
    return base + module.replace(".", "/") + ".html"


def _entry_lean_path(source: Path, chemlib: Path | None, repo: str, path: str) -> Path | None:
    root = chemlib if repo == "chemlib" else source
    if root is None:
        return None
    candidate = root / path
    if candidate.is_file():
        return candidate
    if candidate.is_dir():
        main = candidate / "Main.lean"
        if main.is_file():
            return main
        lean_files = sorted(candidate.glob("*.lean"))
        if lean_files:
            return lean_files[0]
    return None


_DECL_RE = re.compile(
    r"^[ \t]*(?:@\[[^\]]*\][ \t]*)?"
    r"(?:(?:noncomputable|private|protected|partial|unsafe|scoped)[ \t]+)*"
    r"(?P<kw>def|abbrev|theorem|lemma|structure|class)[ \t]+"
    r"(?P<name>[A-Za-z_][A-Za-z0-9_.']*)",
    re.MULTILINE,
)
_REGISTER_ATTR_RE = re.compile(
    r"^[ \t]*register_simp_attr[ \t]+(?P<name>[A-Za-z_][A-Za-z0-9_.']*)",
    re.MULTILINE,
)
_SYNTAX_RE = re.compile(
    r"^[ \t]*syntax\b[^\n]*?\(name[ \t]*:=[ \t]*(?P<name>[A-Za-z_][A-Za-z0-9_']*)\)",
    re.MULTILINE,
)
_MACRO_RULES_RE = re.compile(r"^[ \t]*macro_rules\b", re.MULTILINE)


_LEAN_CHAR = re.compile(r"'(?:[^'\\\n]|\\(?:x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|[^\n]))'")


def _mask_lean(text: str) -> str:
    """Blank out Lean comments, character and string literals while preserving newlines."""
    out = list(text)
    i = 0
    n = len(text)
    depth = 0
    while i < n:
        ch = text[i]
        if depth:
            if text.startswith("/-", i):
                depth += 1
                out[i] = " "
                out[i + 1] = " "
                i += 2
                continue
            if text.startswith("-/", i):
                depth -= 1
                out[i] = " "
                out[i + 1] = " "
                i += 2
                continue
            if ch != "\n":
                out[i] = " "
            i += 1
            continue
        if text.startswith("/-", i):
            depth = 1
            out[i] = " "
            out[i + 1] = " "
            i += 2
            continue
        if text.startswith("--", i):
            while i < n and text[i] != "\n":
                out[i] = " "
                i += 1
            continue
        if ch == "'" and (literal := _LEAN_CHAR.match(text, i)):
            out[i:literal.end()] = " " * len(literal[0])
            i = literal.end()
            continue
        if ch == '"':
            out[i] = " "
            i += 1
            while i < n:
                if text[i] == "\\" and i + 1 < n:
                    out[i] = " "
                    out[i + 1] = " "
                    i += 2
                    continue
                if text[i] == '"':
                    out[i] = " "
                    i += 1
                    break
                if text[i] != "\n":
                    out[i] = " "
                i += 1
            continue
        i += 1
    return "".join(out)


def _leading_indent(line: str) -> int:
    expanded = line.expandtabs(4)
    return len(expanded) - len(expanded.lstrip(" "))


def _collect_decl_lines(
    lines: list[str], start_idx: int, max_lines: int
) -> list[str]:
    """Collect a declaration block from ``start_idx`` up to ``max_lines``."""
    base_indent = _leading_indent(lines[start_idx])
    collected = [lines[start_idx].rstrip()]
    continuation = (
        "|",
        ":=",
        "where",
        "else",
        "then",
        "deriving",
        "termination_by",
        "decreasing_by",
        "fun ",
        "match ",
        "if ",
        "by",
    )
    for j in range(start_idx + 1, len(lines)):
        if len(collected) >= max_lines:
            break
        raw = lines[j]
        stripped = raw.strip()
        if not stripped:
            break
        if _leading_indent(raw) <= base_indent and not stripped.startswith(continuation):
            break
        collected.append(raw.rstrip())
    return collected


def _top_level_assign_index(block: str) -> int:
    """Index of the first top-level ``:=`` terminating the type, or -1.

    ``let``/``have`` bindings inside a type also use ``:=``; skip those so the
    extracted statement keeps the full conclusion rather than cutting at the
    binding.
    """
    depth = 0
    i = 0
    n = len(block)
    pending_binding = False
    while i < n:
        ch = block[i]
        if ch in "([{⟨":
            depth += 1
        elif ch in ")]}⟩":
            depth = max(0, depth - 1)
        elif ch == '"':
            i += 1
            while i < n:
                if block[i] == "\\":
                    i += 2
                    continue
                if block[i] == '"':
                    break
                i += 1
        elif depth == 0 and (ch.isalpha() or ch == "_"):
            j = i
            while j < n and (block[j].isalnum() or block[j] in "_'"):
                j += 1
            if block[i:j] in ("let", "have"):
                pending_binding = True
            i = j
            continue
        elif depth == 0 and block.startswith(":=", i):
            if pending_binding:
                pending_binding = False
            else:
                return i
        i += 1
    return -1


def _declaration_code(kind: str, block_lines: list[str]) -> str:
    block = "\n".join(block_lines)
    if kind in ("theorem", "lemma"):
        cut = _top_level_assign_index(block)
        if cut != -1:
            block = block[:cut]
    elif kind in ("def", "abbrev"):
        match = re.search(r":=\s*by\b", block)
        if match:
            block = block[: match.start()]
    return block.rstrip()


def _extract_file_declarations(
    text: str, rel_file: str, module: str, repo_url: str, full_sha: str | None
) -> list[dict]:
    """Extract verbatim ``def``/``abbrev``/``theorem``/``lemma``/``structure``/``class``."""
    masked = _mask_lean(text)
    lines = text.splitlines()
    items: list[dict] = []
    sha = full_sha or "HEAD"

    # Track Lean namespaces so the fully qualified name matches the real
    # declaration name even when a file basename differs from its namespace.
    namespace_by_line: list[str] = [""] * (len(lines) + 1)
    ns_stack: list[tuple[str, str]] = []
    for idx, raw_line in enumerate(lines):
        stripped = raw_line.strip()
        ns_match = re.match(r"namespace\s+([A-Za-z_][A-Za-z0-9_.']*)", stripped)
        sec_match = re.match(r"section\b(?:\s+([A-Za-z_][A-Za-z0-9_.']*))?", stripped)
        end_match = re.match(r"end\b(?:\s+([A-Za-z_][A-Za-z0-9_.']*))?\s*$", stripped)
        if ns_match:
            ns_stack.append(("namespace", ns_match.group(1)))
        elif sec_match:
            ns_stack.append(("section", sec_match.group(1) or ""))
        elif end_match:
            end_name = end_match.group(1) or ""
            if end_name:
                while ns_stack:
                    kind, name = ns_stack.pop()
                    if name == end_name or name.endswith("." + end_name):
                        break
            elif ns_stack:
                ns_stack.pop()
        namespace_by_line[idx + 1] = ".".join(
            name for kind, name in ns_stack if kind == "namespace" and name
        )

    def add_item(
        kind: str, name: str, start_idx: int, max_lines: int, namespace: str = ""
    ) -> None:
        if start_idx >= len(lines):
            return
        line_no = start_idx + 1
        block_lines = _collect_decl_lines(lines, start_idx, max_lines)
        code = _declaration_code(kind, block_lines)
        if not code:
            return
        if namespace and not (name == namespace or name.startswith(namespace + ".")):
            fqn = f"{namespace}.{name}"
        elif namespace:
            fqn = name
        else:
            fqn = f"{module}.{name}" if module else name
        items.append(
            {
                "name": name,
                "fqn": fqn,
                "kind": kind,
                "lean_code": code,
                "lean_file": rel_file,
                "lean_line": line_no,
                "lean_url": f"{repo_url}/blob/{sha}/{rel_file}#L{line_no}",
            }
        )

    for match in _DECL_RE.finditer(masked):
        kind = match.group("kw")
        name = match.group("name").rstrip(".")
        if not name:
            continue
        line_no = masked.count("\n", 0, match.start()) + 1
        max_lines = 16 if kind in ("theorem", "lemma") else 14 if kind in ("structure", "class") else 10
        add_item(kind, name, line_no - 1, max_lines, namespace_by_line[line_no])

    # Last-resort commands for meta/tactic modules with no def/theorem at all.
    if not items:
        for match in _REGISTER_ATTR_RE.finditer(masked):
            line_no = masked.count("\n", 0, match.start()) + 1
            add_item("command", match.group("name").rstrip("."), line_no - 1, 2)
        for match in _SYNTAX_RE.finditer(masked):
            line_no = masked.count("\n", 0, match.start()) + 1
            add_item("syntax", match.group("name").rstrip("."), line_no - 1, 2)
        for match in _MACRO_RULES_RE.finditer(masked):
            line_no = masked.count("\n", 0, match.start()) + 1
            add_item("macro", "macro_rules", line_no - 1, 10)
    return items


def _unit_lean_files(
    source: Path, chemlib: Path | None, repo: str, path: str
) -> list[tuple[str, Path]]:
    """Return (repo-relative file path, absolute path) pairs for a unit."""
    root = chemlib if repo == "chemlib" else source
    if root is None:
        return []
    candidate = root / path
    if candidate.is_file():
        return [(path, candidate)]
    if candidate.is_dir():
        out: list[tuple[str, Path]] = []
        for lean_file in sorted(candidate.rglob("*.lean")):
            try:
                rel = lean_file.relative_to(root).as_posix()
            except ValueError:
                rel = lean_file.as_posix()
            out.append((rel, lean_file))
        return out
    return []


def _extract_unit_declarations(
    source: Path,
    chemlib: Path | None,
    repo: str,
    path: str,
    repo_url: str,
    full_sha: str | None,
) -> list[dict]:
    """Extract verbatim Lean declarations from a unit's file(s) on disk."""
    items: list[dict] = []
    for rel_file, lean_file in _unit_lean_files(source, chemlib, repo, path):
        try:
            text = lean_file.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue
        module = rel_file[:-5].replace("/", ".") if rel_file.endswith(".lean") else rel_file.replace("/", ".")
        items.extend(
            _extract_file_declarations(text, rel_file, module, repo_url, full_sha)
        )
    return items


def _fallback_key_formulas(declarations: list[dict], limit: int = 3) -> list[dict]:
    """Up to ``limit`` verbatim def/theorem declarations without LaTeX copy."""
    picked: list[dict] = []
    for kinds in (("def", "abbrev"), ("theorem", "lemma"), ("structure", "class"), ("command", "syntax", "macro")):
        for item in declarations:
            if len(picked) >= limit:
                break
            if item["kind"] in kinds:
                picked.append(item)
    return [
        {
            "decl": item["name"],
            "kind": item["kind"],
            "label_zh": "",
            "label_en": "",
            "latex": "",
            "conditions_zh": "",
            "conditions_en": "",
            "lean_code": item["lean_code"],
            "lean_file": item["lean_file"],
            "lean_line": item["lean_line"],
            "lean_url": item["lean_url"],
        }
        for item in picked[:limit]
    ]


def _unit_key_formulas(
    formula_items: list[dict] | None, declarations: list[dict]
) -> list[dict]:
    """Attach verbatim Lean source to each translated formula item."""
    if not formula_items:
        return _fallback_key_formulas(declarations)
    by_name: dict[str, list[dict]] = {}
    by_fqn: dict[str, dict] = {}
    for item in declarations:
        by_name.setdefault(item["name"], []).append(item)
        by_fqn.setdefault(item["fqn"], item)
    out: list[dict] = []
    for raw in formula_items:
        decl = str(raw.get("decl") or "").strip()
        found = by_fqn.get(decl)
        if found is None:
            named = by_name.get(decl, [])
            if len(named) == 1:
                found = named[0]
        if found is None and "." in decl:
            suffix = "." + decl
            matches = [item for item in declarations if item["fqn"].endswith(suffix)]
            if len(matches) == 1:
                found = matches[0]
        if found is None and "." in decl:
            named = by_name.get(decl.rsplit(".", 1)[-1], [])
            if len(named) == 1:
                found = named[0]
        if found is None:
            # Pre-existing short-name formulas may be ambiguous across nested
            # namespaces; keep the first declaration as before.
            named = by_name.get(decl) or (
                by_name.get(decl.rsplit(".", 1)[-1]) if "." in decl else None
            )
            if named:
                found = named[0]
        out.append(
            {
                "decl": decl,
                "kind": str(raw.get("kind") or (found["kind"] if found else "")),
                "label_zh": str(raw.get("label_zh") or ""),
                "label_en": str(raw.get("label_en") or ""),
                "latex": str(raw.get("latex") or ""),
                "conditions_zh": str(raw.get("conditions_zh") or ""),
                "conditions_en": str(raw.get("conditions_en") or ""),
                "lean_code": found["lean_code"] if found else "",
                "lean_file": found["lean_file"] if found else "",
                "lean_line": found["lean_line"] if found else None,
                "lean_url": found["lean_url"] if found else "",
            }
        )
    return out


def _is_infra_unit(unit_id: str, domain: str) -> bool:
    return unit_id.startswith("INFRA-") or domain == "Meta"


def _is_foundational_math(is_infra: bool, domain: str) -> bool:
    """True for maths / dimensional infrastructure rather than a chemistry law."""
    return bool(is_infra) or domain in _FOUNDATIONAL_MATH_DOMAINS


def _short_declarations(entry: dict) -> list[str]:
    names: list[str] = []
    seen: set[str] = set()
    for block in entry.get("declarations") or []:
        for fqn in block.get("declarations") or []:
            short = str(fqn).rsplit(".", 1)[-1]
            if short and short not in seen:
                seen.add(short)
                names.append(short)
    return names


def _merge_caveats(entry: dict) -> list[str]:
    audit = entry.get("semantic_audit") or {}
    merged = list(
        dict.fromkeys(
            c.strip()
            for c in [*(entry.get("caveats") or []), *(audit.get("caveats") or [])]
            if isinstance(c, str) and c.strip()
        )
    )
    return merged


def build_expert_review_pack(
    catalog: dict,
    *,
    source: Path,
    chemlib: Path | None,
) -> dict:
    """Assemble the complete zero-omission expert review data pack."""
    entries = [e for e in catalog.get("entries") or [] if e.get("proved")]
    upstream = catalog.get("upstream_core") or {}
    chemlib_repo_url = str(upstream.get("repo") or CHEMLIB_REPO_URL)
    chemlib_full_sha = upstream.get("commit_full")
    chemlib_rev = upstream.get("rev")
    formalchem_repo_url = str(catalog.get("repo") or REPO_URL)
    formalchem_full_sha = catalog.get("source_commit_full")

    fan_in_map = _build_fan_in(source, chemlib)
    premise_metadata = _load_premise_metadata(chemlib)
    queue = _load_expert_queue(source)
    expert_zh = _load_expert_review_zh()
    chemist_briefs = _load_expert_review_chemist_briefs()
    formulas = _load_expert_review_formulas()
    entry_titles_zh = _load_entry_titles_zh()
    domain_zh: dict[str, str] = {}
    for domain in catalog.get("domains") or []:
        name = domain.get("name")
        if name:
            domain_zh[name] = _domain_label_zh(name, domain.get("label_zh"))

    formalchem_entries = [e for e in entries if e.get("source_repo") != "chemlib"]
    ledger_structures = _load_formalchem_ledger_structures(source, formalchem_entries)
    _resolve_inherited(ledger_structures, premise_metadata)

    units: list[dict] = []

    for entry in entries:
        repo = "chemlib" if entry.get("source_repo") == "chemlib" else "formalchem"
        modules = [
            block.get("module", "")
            for block in entry.get("declarations") or []
            if block.get("module")
        ]
        module = modules[0] if modules else _module_of_rel(str(entry.get("path") or ""))
        entry_modules = modules or [module]
        path = str(entry.get("path") or "")
        fan_in = _entry_fan_in(entry_modules, fan_in_map)
        audit = entry.get("semantic_audit") or {}
        verdict = audit.get("verdict")
        target = queue.get(entry["id"])

        tier_reasons: list[str] = []
        if repo == "chemlib":
            if entry.get("domain") in _FOUNDATION_DOMAINS:
                tier_reasons.append(f"Foundation domain: {entry.get('domain')}")
            if any(
                m == suffix or m.endswith("." + suffix)
                for m in entry_modules
                for suffix in _CORE_MODULE_SUFFIXES
            ):
                tier_reasons.append("Core interface / operator / manifold module")
            if fan_in >= _FANIN_THRESHOLD:
                tier_reasons.append(
                    f"High downstream fan-in ({fan_in} importing modules)"
                )
            if target is not None:
                tier_reasons.append("Queued for human expert review")
            tier = "T0" if tier_reasons else "T1"
            if tier == "T1":
                tier_reasons = ["Remaining chemlib core entry"]
        else:
            if target is not None:
                tier_reasons.append("Queued for human expert review")
            if verdict == "verified_faithful":
                tier_reasons.append("Dual-blind verdict: verified_faithful")
            if any(m.endswith("Synthesis") for m in entry_modules):
                tier_reasons.append("Flagship synthesis module")
            if entry.get("domain") == "Foundations":
                tier_reasons.append("Foundations domain")
            tier = "T2" if tier_reasons else "T3"
            if tier == "T3":
                tier_reasons = ["FormalChem domain entry"]

        lean_path = _entry_lean_path(source, chemlib, repo, path)
        lean_text = ""
        if lean_path is not None:
            try:
                lean_text = lean_path.read_text(encoding="utf-8", errors="ignore")
            except OSError:
                lean_text = ""

        if repo == "chemlib":
            premise_structures = _premise_structures_for_path(premise_metadata, path)
            repo_url = chemlib_repo_url
            full_sha = chemlib_full_sha
        else:
            premise_structures = list(ledger_structures.get(entry["id"], []))
            repo_url = formalchem_repo_url
            full_sha = formalchem_full_sha

        source_url = entry.get("url")
        if not source_url and full_sha:
            kind = "tree" if (source / path).is_dir() else "blob"
            source_url = f"{repo_url}/{kind}/{full_sha}/{path}"

        translation = expert_zh.get(entry["id"]) or {}
        caveats = _merge_caveats(entry)
        caveats_zh = _checked_caveats_zh(entry["id"], caveats, translation)
        declarations = _extract_unit_declarations(
            source, chemlib, repo, path, repo_url, full_sha
        )
        is_infra = _is_infra_unit(entry["id"], entry.get("domain", ""))
        units.append(
            {
                "id": entry["id"],
                "title": entry.get("title", ""),
                "title_zh": (
                    _zh_text(translation, "title_zh")
                    or entry_titles_zh.get(entry["id"])
                    or entry.get("title", "")
                ),
                "repo": repo,
                "domain": entry.get("domain", ""),
                "is_infra": is_infra,
                "is_foundational_math": _is_foundational_math(
                    is_infra, entry.get("domain", "")
                ),
                "path": path,
                "module": module,
                "tier": tier,
                "tier_reasons": tier_reasons,
                "tier_reasons_zh": [
                    _tier_reason_zh(reason, domain_zh) for reason in tier_reasons
                ],
                "fan_in": fan_in,
                "theorems": int(entry.get("theorems") or 0),
                "depth": entry.get("derivation_depth"),
                "verdict": verdict,
                "caveats": caveats,
                "caveats_zh": caveats_zh,
                "audited_commit": audit.get("audited_commit"),
                "primary_theorem": entry.get("primary_theorem"),
                "declarations": _short_declarations(entry),
                "doc_summary": _extract_doc_summary(lean_text),
                "doc_summary_zh": _zh_text(translation, "doc_summary_zh"),
                "model_assumptions": _extract_model_assumptions(lean_text),
                "model_assumptions_zh": _zh_list(translation, "model_assumptions_zh"),
                "premise_structures": premise_structures,
                "key_formulas": _unit_key_formulas(formulas.get(entry["id"]), declarations),
                "source_url": source_url,
                "blueprint_url": _BLUEPRINT_URLS[repo],
                "docgen_url": _module_docgen_url(repo, module),
                "entry_url": f"/library/entry/{entry['id']}/",
                "expert_queued": target is not None,
                "expert_status": target.get("status") if target else None,
                "expert_priority": target.get("priority_tier") if target else None,
                "expert_rationale": target.get("selection_rationale") if target else None,
                "expert_rationale_zh": _zh_text(translation, "expert_rationale_zh"),
                "chemist_brief": chemist_briefs.get(entry["id"]),
            }
        )

    # Shared non-cataloged chemlib infrastructure modules. Only emit them when
    # an upstream chemlib checkout is available, the module file exists, and a
    # commit-pinned source URL can be built (single-repo mode emits none).
    if chemlib is not None:
        for spec in _INFRA_UNITS:
            module = spec["module"]
            lean_path = _entry_lean_path(source, chemlib, "chemlib", spec["path"])
            if lean_path is None or not lean_path.is_file():
                continue
            source_url = None
            if chemlib_full_sha:
                source_url = f"{chemlib_repo_url}/blob/{chemlib_full_sha}/{spec['path']}"
            if not source_url:
                continue
            lean_text = ""
            try:
                lean_text = lean_path.read_text(encoding="utf-8", errors="ignore")
            except OSError:
                lean_text = ""
            premise_structures = (
                _premise_structures_for_path(premise_metadata, spec["path"])
                if spec["id"] == "INFRA-CHEMLIB-Premises"
                else []
            )
            translation = expert_zh.get(spec["id"]) or {}
            infra_caveats = list(spec["caveats"])
            infra_caveats_zh = _checked_caveats_zh(
                spec["id"], infra_caveats, translation
            )
            declarations = _extract_unit_declarations(
                source, chemlib, "chemlib", spec["path"], chemlib_repo_url, chemlib_full_sha
            )
            infra_is_infra = _is_infra_unit(spec["id"], spec["domain"])
            units.append(
                {
                    "id": spec["id"],
                    "title": spec["title"],
                    "title_zh": _zh_text(translation, "title_zh") or spec["title_zh"],
                    "repo": "chemlib",
                    "domain": spec["domain"],
                    "is_infra": infra_is_infra,
                    "is_foundational_math": _is_foundational_math(
                        infra_is_infra, spec["domain"]
                    ),
                    "path": spec["path"],
                    "module": module,
                    "tier": "T0",
                    "tier_reasons": list(spec["tier_reasons"]),
                    "tier_reasons_zh": [
                        _tier_reason_zh(reason, domain_zh)
                        for reason in spec["tier_reasons"]
                    ],
                    "fan_in": _entry_fan_in([module], fan_in_map),
                    "theorems": spec["theorems"],
                    "depth": None,
                    "verdict": spec["verdict"],
                    "caveats": infra_caveats,
                    "caveats_zh": infra_caveats_zh,
                    "audited_commit": spec["audited_commit"],
                    "primary_theorem": spec["primary_theorem"],
                    "declarations": list(spec["declarations"]),
                    "doc_summary": _extract_doc_summary(lean_text),
                    "doc_summary_zh": _zh_text(translation, "doc_summary_zh"),
                    "model_assumptions": _extract_model_assumptions(lean_text),
                    "model_assumptions_zh": _zh_list(translation, "model_assumptions_zh"),
                    "premise_structures": premise_structures,
                    "key_formulas": _unit_key_formulas(formulas.get(spec["id"]), declarations),
                    "source_url": source_url,
                    "blueprint_url": _BLUEPRINT_URLS["chemlib"],
                    "docgen_url": _module_docgen_url("chemlib", module),
                    "entry_url": None,
                    "expert_queued": False,
                    "expert_status": None,
                    "expert_priority": None,
                    "expert_rationale": None,
                    "expert_rationale_zh": _zh_text(translation, "expert_rationale_zh"),
                    "chemist_brief": chemist_briefs.get(spec["id"]),
                }
            )

    tier_order = {"T0": 0, "T1": 1, "T2": 2, "T3": 3}
    # Within each tier, pure chemistry domain laws come ahead of foundational
    # maths / dimensional scaffolding, and chemistry units come ahead of
    # compiler/meta infrastructure tools, so chemists land on a real chemistry
    # law first. Tier memberships are unchanged.
    units.sort(
        key=lambda u: (
            tier_order[u["tier"]],
            bool(u.get("is_foundational_math")),
            bool(u.get("is_infra")),
            -u["fan_in"],
            u["id"],
        )
    )

    by_tier = Counter(u["tier"] for u in units)
    by_domain = Counter(u["domain"] for u in units)
    by_repo = Counter(u["repo"] for u in units)
    by_verdict = Counter(u["verdict"] or "none" for u in units)

    domains = []
    for domain in catalog.get("domains") or []:
        name = domain.get("name")
        if not name:
            continue
        domains.append(
            {
                "name": name,
                "label": domain.get("label", name),
                "label_zh": _domain_label_zh(name, domain.get("label_zh")),
                "count": by_domain.get(name, 0),
            }
        )
    known = {d["name"] for d in domains}
    for name in sorted(by_domain):
        if name not in known:
            domains.append(
                {
                    "name": name,
                    "label": name,
                    "label_zh": _domain_label_zh(name),
                    "count": by_domain[name],
                }
            )

    summary = {
        "total_units": len(units),
        "by_tier": {tier: by_tier.get(tier, 0) for tier in ("T0", "T1", "T2", "T3")},
        "by_domain": dict(sorted(by_domain.items())),
        "by_repo": {
            "chemlib": by_repo.get("chemlib", 0),
            "formalchem": by_repo.get("formalchem", 0),
        },
        "by_verdict": {
            "verified_faithful": by_verdict.get("verified_faithful", 0),
            "verified_with_caveats": by_verdict.get("verified_with_caveats", 0),
            "needs_revision": by_verdict.get("needs_revision", 0),
            "none": by_verdict.get("none", 0),
        },
        "chemlib_commit": chemlib_full_sha,
        "chemlib_rev": chemlib_rev,
        "formalchem_commit": formalchem_full_sha,
        "formalchem_rev": _read_version(source),
        "generated_date": catalog.get("generated"),
    }

    tiers = []
    for meta in _TIER_META:
        item = dict(meta)
        item["count"] = summary["by_tier"][meta["id"]]
        tiers.append(item)

    return {
        "schema_version": _SCHEMA_VERSION,
        "generated": catalog.get("generated"),
        "summary": summary,
        "tiers": tiers,
        "domains": domains,
        "units": units,
    }


def write_expert_review_pack(
    catalog: dict,
    *,
    source: Path,
    chemlib: Path | None,
    public_data_dir: Path,
) -> tuple[int, dict]:
    """Write ``expert-review-pack.json`` and return its byte size and payload."""
    pack = build_expert_review_pack(catalog, source=source, chemlib=chemlib)
    path = public_data_dir / "expert-review-pack.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(pack, ensure_ascii=False, separators=(",", ":"))
    path.write_text(text, encoding="utf-8")
    size = path.stat().st_size
    s = pack["summary"]
    print(
        f"wrote {path} ({size / 1024:.1f} KB, units={s['total_units']} "
        f"T0={s['by_tier']['T0']} T1={s['by_tier']['T1']} "
        f"T2={s['by_tier']['T2']} T3={s['by_tier']['T3']})"
    )
    return size, pack
