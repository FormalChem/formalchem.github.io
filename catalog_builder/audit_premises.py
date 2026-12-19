"""Parse and reconcile the premise ledgers."""

from __future__ import annotations

import re
from pathlib import Path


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
