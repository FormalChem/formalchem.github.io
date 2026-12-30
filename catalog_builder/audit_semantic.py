"""Validate semantic audit records, ownership, lineage and migrations."""

from __future__ import annotations

import hashlib
import json
import re
import subprocess
from pathlib import Path

import yaml

from .audit_premises import _clean_md_int
from .config import REPO_URL, _AUDIT_VERDICT_SEVERITY, _FULL_SHA_RE, _VALID_AUDIT_VERDICTS
from .sources import _github_url, _resolve_commit_sha, git, load_v05_fqn_map
from .validation import _UniqueKeyLoader, _YAML_LOADER, _load_evidence, _valid_caveats


_AUDIT_SHA_RE = re.compile(r"^[0-9a-f]{7,40}$")
_COMPACT_BASELINE = "SA-BASELINE-COMPACT-v1"
# Match the family aliases in FormalChem/scripts/audit.py.
_AUDITOR_PREFIX = re.compile(
    r"(?:(?P<openai>gpt|openai|codex)|(?P<google>gemini|google)|"
    r"claude|deepseek|kimi|qwen|llama|grok|minimax)(?=$|[._ -]|\d)"
)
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
# Mirrors FormalChem/scripts/audit.py:validate_releases and its hash-chain head.
_CHEMLIB_RELEASE_PREFIX = (
    "dddb44e6c57377c2f8910e1b1497d9304cc5fd630a0461a427a16178422af9d5",
    "d869da4fbe39d9d59880407ddf0d1ccda3448b669eb2e9e6a330a70672279f5a",
)
_CHEMLIB_RELEASES_HEAD = "2d4309f762a9da55e28fb100772c2d3342f4ca803a9a44e74be019e2107352f6"
_CHEMLIB_RELEASE_KEYS = {
    "tag", "tag_sha", "commit", "record_id", "base_commit", "lock_commit",
    "frozen_blocks", "promoted_entries", "chain_sha256",
}
_CHEMLIB_TAG_RE = re.compile(r"^v(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*)){2}$")
_CHEMLIB_V0150_FROZEN_BLOCKS = 1009
_CHEMLIB_INITIAL_VERSION = (0, 15, 0)


def _chemlib_release_digest(entry: dict, previous: str | None) -> str:
    """Reproduce FormalChem/scripts/audit.py:release_digest byte for byte."""
    fields = {k: v for k, v in entry.items() if k != "chain_sha256"}
    canonical = json.dumps(fields, sort_keys=True, separators=(",", ":"), ensure_ascii=False) + "\n"
    return hashlib.sha256(((previous or "GENESIS") + "\n" + canonical).encode("utf-8")).hexdigest()


def _check_chemlib_releases(path: Path, repos: dict) -> None:
    doc = _load_evidence(path)
    releases = doc.get("chemlib_releases")
    prefix = _CHEMLIB_RELEASE_PREFIX
    if not isinstance(releases, list) or len(releases) < len(prefix):
        raise RuntimeError(f"{path}: missing chemlib release prefix")
    previous: str | None = None
    version = _CHEMLIB_INITIAL_VERSION
    frozen = _CHEMLIB_V0150_FROZEN_BLOCKS
    records: set[str] = set()
    for i, entry in enumerate(releases):
        if not isinstance(entry, dict) or entry.keys() != _CHEMLIB_RELEASE_KEYS:
            raise RuntimeError(f"{path}: invalid chemlib release fields")
        tag = entry["tag"]
        if not isinstance(tag, str) or not _CHEMLIB_TAG_RE.fullmatch(tag):
            raise RuntimeError(f"{path}: invalid chemlib tag")
        current = tuple(int(part) for part in tag[1:].split("."))
        if current <= version:
            raise RuntimeError(f"{path}: duplicate or unordered chemlib tag: {tag}")
        version = current
        rid = entry["record_id"]
        if rid != "SA-MIGRATION-CHEMLIB-" + tag.replace(".", "") or rid in records:
            raise RuntimeError(f"{path}: invalid chemlib record: {tag}")
        records.add(rid)
        for field in ("tag_sha", "commit", "base_commit", "lock_commit"):
            value = entry[field]
            if not isinstance(value, str) or not _FULL_SHA_RE.fullmatch(value):
                raise RuntimeError(f"{path}: invalid {tag} {field}")
        if type(entry["frozen_blocks"]) is not int or entry["frozen_blocks"] <= frozen:
            raise RuntimeError(f"{path}: invalid {tag} frozen_blocks")
        frozen = entry["frozen_blocks"]
        promoted = entry["promoted_entries"]
        if (
            not isinstance(promoted, list)
            or not all(isinstance(key, str) and key.strip() for key in promoted)
            or promoted != sorted(set(promoted))
        ):
            raise RuntimeError(f"{path}: invalid {tag} promoted_entries")
        previous = _chemlib_release_digest(entry, previous)
        if entry["chain_sha256"] != previous:
            raise RuntimeError(f"{path}: invalid {tag} chain_sha256")
        if i < len(prefix) and previous != prefix[i]:
            raise RuntimeError(f"{path}: changed chemlib release prefix: {tag}")
    if previous != _CHEMLIB_RELEASES_HEAD:
        raise RuntimeError(f"{path}: invalid chemlib releases head")
    chemlib = repos.get("chemlib")
    if not isinstance(chemlib, dict):
        raise RuntimeError(f"{path}: missing repositories.chemlib")
    last = releases[-1]
    if (last["tag"], last["commit"]) != (chemlib.get("pinned_tag"), chemlib.get("pinned_commit")):
        raise RuntimeError(f"{path}: chemlib release head does not match pinned tag/commit")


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
_ARCHIVE_YAML_BLOCK_RE = re.compile(r"^```ya?ml[ \t]*\n(.*?)^```[ \t]*$", re.M | re.S)
_ARCHIVE_BEGIN = "<!-- generated:archive:begin -->"
_ARCHIVE_END = "<!-- generated:archive:end -->"
_ARCHIVE_DIGEST_RE = re.compile(r"^[0-9a-f]{64}$")


def _load_audit_ledger_text(repo_src: Path) -> str:
    """Return the full semantic-audit ledger text, resolving verified archive shards.

    Mirrors ``chemlib/scripts/audit.py::load_ledger_text`` 1:1: ``""`` if the ledger
    file is absent; the raw file if it carries no archive markers; otherwise
    ``[baseline block] + [shards in sorted name order] + [remaining active blocks]``
    after fail-closed verification of every manifest row (shard exists under
    ``docs/audit_archive/``, SHA-256 matches byte-for-byte, no unlisted ``*.md``).
    """
    path = repo_src / "docs" / "SEMANTIC_AUDIT.md"
    if not path.is_file():
        return ""
    text = path.read_text(encoding="utf-8")
    if _ARCHIVE_BEGIN not in text:
        if _ARCHIVE_END in text:
            raise RuntimeError(f"invalid archive markers in {path}")
        return text
    if text.count(_ARCHIVE_BEGIN) != 1 or text.count(_ARCHIVE_END) != 1:
        raise RuntimeError(f"invalid archive markers in {path}")
    before, rest = text.split(_ARCHIVE_BEGIN, 1)
    if _ARCHIVE_END not in rest:
        raise RuntimeError(f"invalid archive markers in {path}")
    manifest, after = rest.split(_ARCHIVE_END, 1)
    if _YAML_FENCE_RE.search(after) or _ARCHIVE_YAML_BLOCK_RE.search(after):
        raise RuntimeError(f"unexpected YAML code fence after archive end marker in {path}")
    archive_dir = repo_src / "docs" / "audit_archive"
    archive_root = archive_dir.resolve()
    rows: list[tuple[str, str]] = []
    for line in manifest.splitlines():
        if (
            not line.startswith("|")
            or "Shard" in line
            or line.replace("|", "").replace("-", "").strip() == ""
        ):
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) != 3:
            continue
        rel, _count, digest = cells
        if not _ARCHIVE_DIGEST_RE.fullmatch(digest):
            raise RuntimeError(f"invalid archive shard digest: {rel}")
        shard = archive_dir / rel
        if not shard.is_file() or not shard.resolve().is_relative_to(archive_root):
            raise RuntimeError(f"missing archive shard: {rel}")
        data = shard.read_bytes()
        if hashlib.sha256(data).hexdigest() != digest:
            raise RuntimeError(f"archive shard SHA-256 mismatch: {rel}")
        rows.append((rel, data.decode("utf-8")))
    listed = {rel for rel, _ in rows}
    actual = {p.name for p in archive_dir.glob("*.md")} if archive_dir.is_dir() else set()
    if actual != listed:
        raise RuntimeError(f"unlisted archive shards: {sorted(actual - listed)}")
    blocks = _ARCHIVE_YAML_BLOCK_RE.findall(before)
    if not blocks:
        raise RuntimeError(f"missing baseline record in {path}")
    baseline = "```yaml\n" + blocks[0] + "\n```\n"
    active = "\n".join("```yaml\n" + block + "\n```" for block in blocks[1:])
    shards = "\n".join(data for _, data in sorted(rows))
    return baseline + shards + ("\n" + active if active else "")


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
    _check_chemlib_releases(path, repos)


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
    `baseline`, and `migration` (`SA-MIGRATION-*`) records.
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
        """Bind each record ID to its kind and subject."""
        kind = rec.get("audit_kind")
        if kind is not None and not isinstance(kind, str):
            return "invalid"
        if kind == "baseline" or rid.startswith("SA-BASELINE-COMPACT-v"):
            bcommit = rec.get("baseline_commit")
            asha = rec.get("archived_ledger_sha256")
            ccount = rec.get("carried_records_count")
            if (
                kind != "baseline" or rid != _COMPACT_BASELINE
                or rec.get("entry_id") is not None or rec.get("supersedes") is not None
                or not isinstance(bcommit, str) or not _FULL_SHA_RE.fullmatch(bcommit)
                or not isinstance(asha, str) or not re.fullmatch(r"[0-9a-f]{64}", asha)
                or type(ccount) is not int or ccount < 0
            ):
                return "invalid"
            return "baseline"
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

        if kind in ("catalog_entry", "retired_entry", "promoted_entry"):
            raw_eid = rec.get("entry_id")
            if not isinstance(raw_eid, str) or not raw_eid.strip():
                return "invalid"
            eid = raw_eid.strip()
            if not re.fullmatch(rf"SA-{re.escape(eid)}-v\d+", rid):
                return "invalid"
            return kind

        return "invalid"

    record_classes: dict[str, str] = {}
    for rec in parsed_records:
        rec_id = str(rec["record_id"]).strip()
        cls = _classify_record(rec, rec_id)
        if cls == "invalid":
            return None
        record_classes[rec_id] = cls

    baseline = by_record_id.get(_COMPACT_BASELINE)
    compact = baseline is not None
    records_total = len(parsed_records) - sum(cls == "baseline" for cls in record_classes.values())
    superseded_ids: set[str] = set()
    for rec in parsed_records:
        rec_id = str(rec["record_id"]).strip()
        cls = record_classes[rec_id]
        if cls in ("migration", "baseline"):
            continue
        raw_sup = rec.get("supersedes")
        if raw_sup is None:
            if cls in ("retired_entry", "promoted_entry"):
                return None
            continue
        if not isinstance(raw_sup, str) or not raw_sup.strip():
            return None
        sup_id = raw_sup.strip()
        if sup_id == rec_id:
            return None
        target = by_record_id.get(sup_id)
        expected_target_cls = "catalog_entry" if cls in ("retired_entry", "promoted_entry") else cls
        if target is None or record_classes.get(sup_id) != expected_target_cls:
            return None
        if cls in ("catalog_entry", "retired_entry", "promoted_entry"):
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
        if cls == "baseline":
            continue
        audit_kind = rec.get("audit_kind")
        status = str(rec.get("derived_status") or "").strip().lower()
        verdict = str(rec.get("verdict") or "").strip()
        raw_commit = rec.get("audited_commit")
        rec_commit = raw_commit.strip().lower() if isinstance(raw_commit, str) else ""
        has_provenance = "provenance" in rec
        # Only records carried from this baseline may omit pre-v2 caveats.
        carried = baseline is not None and "baseline_commit" in rec
        if carried and (
            not isinstance(rec["baseline_commit"], str)
            or not _FULL_SHA_RE.fullmatch(rec["baseline_commit"])
            or rec["baseline_commit"] != baseline.get("baseline_commit")
        ):
            return None
        if "caveats" in rec or (compact and not carried and cls != "migration"):
            caveats = rec.get("caveats")
            if not _valid_caveats(caveats):
                return None
            if status != "stale" and verdict == "verified_faithful" and caveats:
                return None
            if verdict == "verified_with_caveats" and not caveats:
                return None
        if has_provenance:
            provenance = rec["provenance"]
            if (
                (not carried and "caveats" not in rec) or not isinstance(provenance, dict)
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
                families = set()
                for name in auditors:
                    match = _AUDITOR_PREFIX.match(name.lower()) if isinstance(name, str) else None
                    if not match:
                        return None
                    families.add(match.lastgroup or match[0])
                if len(families) < 2:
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
        elif audit_kind in ("retired_entry", "promoted_entry"):
            expected_verdict = "retired" if audit_kind == "retired_entry" else "promoted"
            target_field = "retired_into" if audit_kind == "retired_entry" else "promoted_to_upstream"
            target_val = rec.get(target_field)
            if (
                verdict != expected_verdict
                or dcount != 0
                or rec.get("caveats") != []
                or rec.get("watched_files") != []
                or not isinstance(target_val, str)
                or not target_val.strip()
            ):
                return None
            auditors = rec.get("auditors")
            if not isinstance(auditors, dict) or len(auditors) < 2:
                return None
            families = set()
            for name in auditors:
                match = _AUDITOR_PREFIX.match(name.lower()) if isinstance(name, str) else None
                if not match:
                    return None
                families.add(match.lastgroup or match[0])
            if len(families) < 2 or any(
                not isinstance(v, str) or v.strip() != expected_verdict for v in auditors.values()
            ):
                return None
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
    if research is not None and not compact:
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
        "compact": compact,
        "records_total": records_total,
        "audit_records_total": records_total - len(migration_records),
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

    yaml_info = _parse_audit_yaml_records(_load_audit_ledger_text(repo_src), repo_src)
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
    ledger: dict | None = None,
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

    full_text = _load_audit_ledger_text(repo_src)
    if ledger is None and _COMPACT_BASELINE in full_text:
        ledger = _parse_audit_yaml_records(full_text, repo_src)
        if ledger is None:
            return None
    if ledger and ledger["compact"]:
        return _derive_audit_summary(
            repo_src, ledger["catalog_entries"], _proved_decls_at_commit(repo_src, commit_ref),
            repo_url, commit_ref, ledger["records_total"], label="Single-repo",
        )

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
    if ledger["compact"]:
        return ledger["catalog_entries"]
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


def _derive_audit_summary(
    repo_src: Path,
    records: list[dict],
    proved_decls: dict[str, frozenset[str]] | None,
    repo_url: str,
    commit_ref: str,
    records_total: int,
    *,
    label: str,
    normalize=None,
) -> dict:
    """Derive current audit coverage from the active YAML records at HEAD.

    The ledger is append-only: upstream appends re-audit records without
    rewriting the prose Coverage Summary, which is anchored at an earlier
    release. The active records are authoritative, so every proved entry at
    HEAD must have exactly one active record whose declarations match
    `formalization.yaml`, and every record commit must be an ancestor of HEAD.
    """
    if proved_decls is None:
        raise RuntimeError(
            f"{label} SEMANTIC_AUDIT snapshot commit {commit_ref!r} does not resolve to a "
            f"valid commit with formalization.yaml in {repo_src}"
        )
    norm = normalize or (lambda decls: decls)
    proved_ids = set(proved_decls)
    unknown = sorted({rec["entry_id"] for rec in records} - proved_ids)
    if unknown:
        raise RuntimeError(
            f"{label} SEMANTIC_AUDIT active records are not in the proved catalog: "
            + ", ".join(unknown[:10])
        )
    active = {rec["entry_id"]: rec for rec in records if rec["derived_status"] != "stale"}
    missing = sorted(proved_ids - set(active))
    if missing:
        raise RuntimeError(
            f"{label} SEMANTIC_AUDIT is missing active records for proved entries: "
            + ", ".join(missing[:10])
        )
    for eid, rec in active.items():
        if norm(rec["audited_declarations"]) != norm(proved_decls[eid]):
            raise RuntimeError(
                f"{label} SEMANTIC_AUDIT declarations for {eid!r} disagree with "
                f"formalization.yaml at {commit_ref}"
            )
    _assert_commits_ancestors_of(
        repo_src,
        {rec["audited_commit"] for rec in records},
        commit_ref,
        f"{label} SEMANTIC_AUDIT",
    )
    vf, vwc, nr, stale, audited, decls = _tally_audit_catalog_records(records)
    catalog_total = len(proved_decls)
    pending = catalog_total - audited - stale
    if pending < 0:
        raise RuntimeError(
            f"{label} SEMANTIC_AUDIT active record count ({audited} audited + {stale} stale) "
            f"exceeds proved catalog ({catalog_total})"
        )
    summary: dict = {
        "scope": "repository",
        "catalog_total": catalog_total,
        "entries_audited": audited,
        "entries_passing": vf + vwc,
        "verified_faithful": vf,
        "verified_with_caveats": vwc,
        "needs_revision": nr,
        "stale": stale,
        "pending": pending,
        "declarations_audited": decls,
        "records_total": records_total,
        "audited_commit": commit_ref,
        "url": _github_url(repo_url, commit_ref, "blob", "docs/SEMANTIC_AUDIT.md"),
    }
    if (repo_src / "docs" / "zh-CN" / "SEMANTIC_AUDIT.md").is_file():
        summary["zh_url"] = _github_url(
            repo_url, commit_ref, "blob", "docs/zh-CN/SEMANTIC_AUDIT.md"
        )
    return summary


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
        single_text = audit_path.read_text(encoding="utf-8") if audit_path.is_file() else ""
        single_full_text = _load_audit_ledger_text(src)
        single_yaml = _parse_audit_yaml_records(single_full_text, src)
        if (src / "catalog/lineage.yaml").exists() and not (single_yaml and single_yaml["compact"]):
            _check_lineage(src)
        if not audit_path.is_file():
            return None
        parsed = _parse_semantic_audit_single(
            src,
            repo_url,
            commit_sha,
            allowed_proved_ids=platform_proved_ids,
            ledger=single_yaml,
        )
        if parsed is None:
            raise RuntimeError(
                f"Invalid or inconsistent docs/SEMANTIC_AUDIT.md in {src}"
            )
        require_yaml = parsed["scope"] == "repository" or bool(_YAML_FENCE_RE.search(single_full_text))
        if require_yaml:
            if single_yaml is None:
                raise RuntimeError(
                    f"Invalid or missing YAML audit records in {audit_path}"
                )
            if single_yaml["compact"]:
                if entries is not None:
                    _attach_entry_audits(entries, single_yaml["catalog_entries"])
                return parsed
            if single_yaml["research_transferred_ids"]:
                if old_to_new is None:
                    fqn_map, _, _ = load_v05_fqn_map(src)
                if chemlib_src is not None and chemlib_proved_ids is None:
                    head, _ = _resolve_commit_sha(chemlib_src, "chemlib")
                    upstream = _proved_decls_at_commit(chemlib_src, head)
                    if upstream is None:
                        raise RuntimeError("Cannot verify current chemlib proved catalog")
                    chemlib_proved_ids = set(upstream)
            # Pass raw single_text so non-compact research-split ledgers retain
            # `## Coverage Summary` prose while single_yaml carries full sharded records.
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

    chemlib_text = _load_audit_ledger_text(chemlib_src)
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

    platform_raw = (src / "docs" / "SEMANTIC_AUDIT.md").read_text(encoding="utf-8")
    platform_full = _load_audit_ledger_text(src)
    platform_yaml = _parse_audit_yaml_records(platform_full, src)
    if platform_yaml is None:
        raise RuntimeError(
            f"Invalid or missing YAML audit records in {src / 'docs' / 'SEMANTIC_AUDIT.md'}"
        )
    if not platform_yaml["compact"] and (src / "catalog/lineage.yaml").exists():
        _check_lineage(src)
    # Pass raw platform_raw so `## Coverage Summary` prose is preserved for
    # non-compact research-split ledgers; platform_yaml holds all sharded records.
    platform_owned_records = _owned_audit_records(
        src,
        platform_raw,
        platform_yaml,
        {"records_total": platform_yaml["records_total"]},
        platform_proved_ids,
        chemlib_proved_ids,
    )

    chemlib_audit = _derive_audit_summary(
        chemlib_src,
        chemlib_yaml["catalog_entries"],
        _proved_decls_at_commit(chemlib_src, chemlib_commit_sha),
        chemlib_repo_url,
        chemlib_commit_sha,
        chemlib_yaml["records_total"],
        label="chemlib",
    )
    platform_audit = _derive_audit_summary(
        src,
        platform_owned_records,
        _proved_decls_at_commit(src, commit_sha),
        repo_url,
        commit_sha,
        platform_yaml["records_total"],
        label="FormalChem",
        normalize=_norm_decls,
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
