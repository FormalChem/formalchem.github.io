"""Validate portal payloads and integrate supplementary evidence."""

from __future__ import annotations

import gzip
import json
import re
import subprocess
from collections import defaultdict
from pathlib import Path
from urllib.parse import urlsplit

import yaml

from .config import (
    FEATURED_EXAMPLE_FQNS, PAPERS_RELEASE_TAG, PAPER_PDF_ASSETS, REPO_URL,
    _FULL_SHA_RE, _VALID_AUDIT_VERDICTS,
)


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


# Compact encoding for the per-row constant-index lists in search-types.json.
# The ``consts`` table is ordered by descending occurrence frequency, so the
# most frequently referenced constants receive the shortest codes. Codes are
# prefix-free base64url strings: a first character with alphabet index < 56
# starts a two-character code (values 0..3583), index 56..59 a three-character
# code (3584..19967) and index 60..63 a four-character code (19968..1068543).
# A list is the concatenation of its codes with no separator; "" is empty.
TYPE_INDEX_CODEC = "compact-base64url-v1"
_TYPE_INDEX_ALPHABET = (
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
)
_TYPE_INDEX_CHAR_INDEX = {ch: i for i, ch in enumerate(_TYPE_INDEX_ALPHABET)}
_TYPE_INDEX_TWO_CHAR_LIMIT = 56 * 64
_TYPE_INDEX_THREE_CHAR_LIMIT = _TYPE_INDEX_TWO_CHAR_LIMIT + 4 * 64 * 64
_TYPE_INDEX_FOUR_CHAR_LIMIT = _TYPE_INDEX_THREE_CHAR_LIMIT + 4 * 64**3


def encode_type_index_list(indices: list[int]) -> str:
    """Encode constant-table indices with the compact search-types list codec."""
    alphabet = _TYPE_INDEX_ALPHABET
    parts: list[str] = []
    for value in indices:
        if type(value) is not int or not 0 <= value < _TYPE_INDEX_FOUR_CHAR_LIMIT:
            raise ValueError(f"type index constant index out of range: {value!r}")
        if value < _TYPE_INDEX_TWO_CHAR_LIMIT:
            parts.append(alphabet[value // 64] + alphabet[value % 64])
        elif value < _TYPE_INDEX_THREE_CHAR_LIMIT:
            w = value - _TYPE_INDEX_TWO_CHAR_LIMIT
            parts.append(
                alphabet[56 + w // 4096]
                + alphabet[(w // 64) % 64]
                + alphabet[w % 64]
            )
        else:
            w = value - _TYPE_INDEX_THREE_CHAR_LIMIT
            parts.append(
                alphabet[60 + w // (64**3)]
                + alphabet[(w // 4096) % 64]
                + alphabet[(w // 64) % 64]
                + alphabet[w % 64]
            )
    return "".join(parts)


def decode_type_index_list(text: object, *, limit: int, where: str) -> list[int]:
    """Decode and bounds-check a compact search-types constant-index list."""
    if not isinstance(text, str):
        raise RuntimeError(f"{where}: expected a compact index string")
    out: list[int] = []
    i = 0
    n = len(text)
    while i < n:
        a = _TYPE_INDEX_CHAR_INDEX.get(text[i])
        if a is None:
            raise RuntimeError(f"{where}: invalid codec character at offset {i}")
        if a < 56:
            if i + 1 >= n:
                raise RuntimeError(f"{where}: truncated 2-character code at offset {i}")
            b = _TYPE_INDEX_CHAR_INDEX.get(text[i + 1])
            if b is None:
                raise RuntimeError(f"{where}: invalid codec character at offset {i + 1}")
            value = a * 64 + b
            i += 2
        elif a < 60:
            if i + 2 >= n:
                raise RuntimeError(f"{where}: truncated 3-character code at offset {i}")
            b = _TYPE_INDEX_CHAR_INDEX.get(text[i + 1])
            c = _TYPE_INDEX_CHAR_INDEX.get(text[i + 2])
            if b is None or c is None:
                raise RuntimeError(f"{where}: invalid codec character at offset {i}")
            value = _TYPE_INDEX_TWO_CHAR_LIMIT + (a - 56) * 4096 + b * 64 + c
            i += 3
        else:
            if i + 3 >= n:
                raise RuntimeError(f"{where}: truncated 4-character code at offset {i}")
            b = _TYPE_INDEX_CHAR_INDEX.get(text[i + 1])
            c = _TYPE_INDEX_CHAR_INDEX.get(text[i + 2])
            d = _TYPE_INDEX_CHAR_INDEX.get(text[i + 3])
            if b is None or c is None or d is None:
                raise RuntimeError(f"{where}: invalid codec character at offset {i}")
            value = (
                _TYPE_INDEX_THREE_CHAR_LIMIT
                + (a - 60) * (64**3)
                + b * 4096
                + c * 64
                + d
            )
            i += 4
        if not 0 <= value < limit:
            raise RuntimeError(f"{where}: constant index {value} out of range")
        out.append(value)
    return out


def load_type_index(path: Path, repo: str) -> list[dict]:
    """Load and validate ``catalog/type_index.json.gz`` for one repository.

    A missing index is an older fixture and yields no declarations; a present
    but malformed index fails closed with the offending path and row. Every
    declaration must carry ``concl_head``, ``concl_consts``, ``hyps`` and
    ``classes``: only ``concl_head`` may be null, the other three must be
    string lists.
    """
    if not path.is_file():
        return []
    try:
        with gzip.open(path, "rt", encoding="utf-8") as stream:
            doc = json.load(stream, object_pairs_hook=_unique_json_object)
    except (OSError, EOFError, ValueError, UnicodeDecodeError) as exc:
        raise RuntimeError(f"Invalid type index {path} ({repo}): {exc}") from exc
    if not isinstance(doc, dict):
        raise RuntimeError(f"Invalid type index {path} ({repo}): expected a JSON object")
    if type(doc.get("schema_version")) is not int or doc["schema_version"] != 1:
        raise RuntimeError(
            f"Invalid type index {path} ({repo}): expected schema_version 1"
        )
    rows = doc.get("declarations")
    if not isinstance(rows, list):
        raise RuntimeError(
            f"Invalid type index {path} ({repo}): declarations must be a list"
        )
    if type(doc.get("declaration_count")) is not int or doc["declaration_count"] != len(rows):
        raise RuntimeError(
            f"Invalid type index {path} ({repo}): declaration_count "
            f"{doc.get('declaration_count')!r} does not match {len(rows)} declarations"
        )
    out: list[dict] = []
    seen: set[str] = set()
    for index, row in enumerate(rows):
        where = f"{path} ({repo}) declarations[{index}]"
        if not isinstance(row, dict):
            raise RuntimeError(f"Invalid type index {where}: expected an object")
        name = row.get("name")
        module = row.get("module")
        kind = row.get("kind")
        if not (_nonempty(name) and _nonempty(module) and _nonempty(kind)):
            raise RuntimeError(
                f"Invalid type index {where}: name, module and kind must be nonempty strings"
            )
        for field in ("concl_head", "concl_consts", "hyps", "classes"):
            if field not in row:
                raise RuntimeError(
                    f"Invalid type index {where}: missing required field {field!r}"
                )
        head = row["concl_head"]
        if head is not None and not _nonempty(head):
            raise RuntimeError(
                f"Invalid type index {where}: concl_head must be a nonempty string or null"
            )
        for field in ("concl_consts", "hyps", "classes"):
            value = row[field]
            if not isinstance(value, list) or not all(_nonempty(item) for item in value):
                raise RuntimeError(
                    f"Invalid type index {where}: {field} must be a list of nonempty strings"
                )
        if "all_consts" in row:
            all_consts = row["all_consts"]
            if not isinstance(all_consts, list) or not all(
                _nonempty(item) for item in all_consts
            ):
                raise RuntimeError(
                    f"Invalid type index {where}: all_consts must be a list of nonempty strings"
                )
        else:
            all_consts = None
        if name in seen:
            raise RuntimeError(
                f"Invalid type index {where}: duplicate declaration name {name!r}"
            )
        seen.add(name)
        out.append(
            {
                "name": name,
                "module": module,
                "kind": kind,
                "concl_head": head,
                "concl_consts": list(row["concl_consts"]),
                "hyps": list(row["hyps"]),
                "classes": list(row["classes"]),
                "all_consts": list(all_consts) if all_consts is not None else None,
            }
        )
    return out


def validate_search_types_index(index: dict) -> None:
    """Fail-closed structural validation of the compact public type index."""
    if (
        not isinstance(index, dict)
        or type(index.get("schema_version")) is not int
        or index["schema_version"] != 1
    ):
        raise RuntimeError("search-types.json: expected schema_version 1")
    if index.get("list_codec") != TYPE_INDEX_CODEC:
        raise RuntimeError(
            f"search-types.json: expected list_codec {TYPE_INDEX_CODEC!r}"
        )
    repos = index.get("repos")
    kinds = index.get("kinds")
    modules = index.get("modules")
    consts = index.get("consts")
    entry_ids = index.get("entry_ids")
    rows = index.get("rows")
    if not (
        isinstance(repos, list)
        and isinstance(kinds, list)
        and isinstance(modules, list)
        and isinstance(consts, list)
        and isinstance(entry_ids, list)
        and isinstance(rows, list)
    ):
        raise RuntimeError("search-types.json: missing or malformed string tables")
    if not repos:
        raise RuntimeError("search-types.json: repos must be nonempty")
    for repo in repos:
        if (
            not isinstance(repo, dict)
            or not _nonempty(repo.get("id"))
            or not _nonempty(repo.get("label"))
            or not _nonempty(repo.get("repo_url"))
            or not isinstance(repo.get("commit"), str)
            or type(repo.get("declarations")) is not int
        ):
            raise RuntimeError("search-types.json: malformed repo descriptor")
    if not all(_nonempty(item) for item in [*kinds, *modules, *consts, *entry_ids]):
        raise RuntimeError("search-types.json: string tables must hold nonempty strings")
    counts = index.get("counts")
    if not isinstance(counts, dict) or type(counts.get("declarations")) is not int:
        raise RuntimeError("search-types.json: missing declaration count")
    if counts["declarations"] != len(rows):
        raise RuntimeError(
            "search-types.json: declaration count does not match row count"
        )
    prefix = str(index.get("relative_name_prefix") or ".")
    order: list[tuple[int, str, str]] = []
    for row_index, row in enumerate(rows):
        where = f"search-types.json rows[{row_index}]"
        if not isinstance(row, list) or len(row) != 9:
            raise RuntimeError(f"{where}: expected a 9-element row")
        repo_i, module_i, kind_i, name, head_i, hyps, classes, concl_consts, entry_i = row
        if not (
            type(repo_i) is int and 0 <= repo_i < len(repos)
            and type(module_i) is int and 0 <= module_i < len(modules)
            and type(kind_i) is int and 0 <= kind_i < len(kinds)
            and isinstance(name, str) and name
            and type(head_i) is int and (head_i == -1 or 0 <= head_i < len(consts))
            and isinstance(hyps, str)
            and isinstance(classes, str)
            and isinstance(concl_consts, str)
            and type(entry_i) is int and (entry_i == -1 or 0 <= entry_i < len(entry_ids))
        ):
            raise RuntimeError(f"{where}: invalid index or field type")
        for field, encoded in (
            ("hyps", hyps),
            ("classes", classes),
            ("concl_consts", concl_consts),
        ):
            decode_type_index_list(
                encoded, limit=len(consts), where=f"{where}.{field}"
            )
        module = modules[module_i]
        full_name = module + name if name.startswith(prefix) else name
        if not full_name:
            raise RuntimeError(f"{where}: invalid declaration name {name!r}")
        order.append((repo_i, module, full_name))
    if order != sorted(order):
        raise RuntimeError("search-types.json: rows are not in deterministic sorted order")
    extra_consts = index.get("extra_consts")
    if not isinstance(extra_consts, dict):
        raise RuntimeError("search-types.json: missing or malformed extra_consts")
    for key, encoded in extra_consts.items():
        if not (
            isinstance(key, str)
            and key.isascii()
            and key.isdigit()
            and (key == "0" or not key.startswith("0"))
        ):
            raise RuntimeError(
                f"search-types.json extra_consts: invalid row key {key!r}"
            )
        row_index = int(key)
        if not 0 <= row_index < len(rows):
            raise RuntimeError(
                f"search-types.json extra_consts: row key {key!r} out of range"
            )
        decode_type_index_list(
            encoded,
            limit=len(consts),
            where=f"search-types.json extra_consts[{key!r}]",
        )
    for repo in repos:
        repo_i = next(i for i, r in enumerate(repos) if r["id"] == repo["id"])
        actual = sum(1 for row in rows if row[0] == repo_i)
        if actual != repo["declarations"]:
            raise RuntimeError(
                f"search-types.json: repo {repo['id']!r} count mismatch"
            )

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

    release_pdfs = {
        f"{REPO_URL}/releases/download/{PAPERS_RELEASE_TAG}/{filename}"
        for filename, _ in PAPER_PDF_ASSETS.values()
    }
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
        pdf = entry.get("paper_pdf_url")
        if pdf and urlsplit(pdf).hostname == "github.com" and pdf not in release_pdfs:
            urls.append((f"research_entry[{eid}].paper_pdf_url", pdf, "formalchem-research", None))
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


def _merge_local_evidence(
    src: Path,
    entries: list[dict],
    proved_ids: dict[str, set[str]],
    chemlib_src: Path | None = None,
) -> dict:
    """Attach FormalChem (and optional chemlib) semantic metadata and return public summary fields."""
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
    counts = dict.fromkeys(_DERIVATION_DEPTHS, 0)
    have_depth = False
    if metadata_path.exists():
        metadata = _load_evidence(metadata_path).get("entries")
        if not isinstance(metadata, dict) or metadata.keys() != local.keys():
            raise RuntimeError(f"{metadata_path}: entries must match FormalChem proved IDs exactly")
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
        have_depth = True

    if chemlib_src is not None:
        chemlib_meta_path = chemlib_src / "catalog" / "semantic_metadata.yaml"
        if chemlib_meta_path.exists():
            upstream = {
                entry["id"]: entry for entry in entries
                if entry["proved"] and entry.get("source_repo") == "chemlib"
            }
            upstream_decls = {
                eid: {name for block in entry["declarations"] for name in block["declarations"]}
                for eid, entry in upstream.items()
            }
            cmeta = _load_evidence(chemlib_meta_path).get("entries")
            if not isinstance(cmeta, dict) or cmeta.keys() != upstream.keys():
                raise RuntimeError(f"{chemlib_meta_path}: entries must match chemlib proved IDs exactly")
            for eid, item in cmeta.items():
                # chemlib allows audit records without a rationale field (its own
                # check_repo.py only requires record_id, reference and caveats_en).
                if not isinstance(item, dict):
                    raise RuntimeError(f"{chemlib_meta_path}: invalid semantic metadata for {eid}")
                cavs = item.get("caveats") if "caveats" in item else item.get("caveats_en")
                rationale = item.get("rationale")
                if (
                    item.get("derivation_depth") not in _DERIVATION_DEPTHS
                    or not _nonempty(item.get("primary_theorem"))
                    or item["primary_theorem"] not in upstream_decls[eid]
                    or not _nonempty(item.get("record_id"))
                    or not _nonempty(item.get("reference"))
                    or (rationale is not None and not isinstance(rationale, str))
                    or not _valid_caveats(cavs)
                ):
                    raise RuntimeError(f"{chemlib_meta_path}: invalid semantic metadata for {eid}")
                counts[item["derivation_depth"]] += 1
                upstream[eid]["derivation_depth"] = item["derivation_depth"]
                upstream[eid]["primary_theorem"] = item["primary_theorem"]
                if _nonempty(rationale):
                    upstream[eid]["rationale"] = rationale
                upstream[eid]["caveats"] = cavs
                upstream[eid]["reference"] = item["reference"]
            have_depth = True

    if have_depth:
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
