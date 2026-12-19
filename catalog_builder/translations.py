"""Load portal translations and resolve legacy declaration names."""

from __future__ import annotations

import json
from pathlib import Path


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


def active_translations(
    base: Path, declarations: list[dict], new_to_old: dict[str, str],
) -> tuple[dict[str, str], dict[str, str]]:
    """Resolve each language independently and omit inactive declarations."""
    decl_texts = load_declaration_texts(base)
    decl_en = {k: v.get("en", "") for k, v in decl_texts.items() if v.get("en")}
    decl_zh = {k: v.get("zh", "") for k, v in decl_texts.items() if v.get("zh")}
    active_fqns = sorted({item["name"] for item in declarations})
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

    out_decl_en = {fqn: decl_en[fqn] for fqn in active_fqns if fqn in decl_en}
    out_decl_zh = {fqn: decl_zh[fqn] for fqn in active_fqns if fqn in decl_zh}
    return out_decl_en, out_decl_zh
