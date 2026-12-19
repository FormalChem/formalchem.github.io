"""Deterministic Lean import graph and semantic review projections."""

from __future__ import annotations

import math
import re
from collections import defaultdict
from itertools import combinations
from pathlib import Path

from .sources import _github_url
from .validation import _load_evidence

_CENTERS = {
    "foundations": (-500, 375), "physical": (-500, -375),
    "subdisciplines": (500, -375), "applied": (500, 375),
}
_GOLDEN_ANGLE = math.pi * (3 - math.sqrt(5))


def _imports(path: Path):
    """Read only the header, skipping line comments and nested Lean comments."""
    depth = 0
    with path.open(encoding="utf-8-sig") as stream:
        for line in stream:
            code = ""
            while line:
                if depth:
                    marker = re.search(r"/-|-/", line)
                    if not marker:
                        break
                    depth += 1 if marker[0] == "/-" else -1
                else:
                    marker = re.search(r"/-|--", line)
                    if not marker:
                        code += line
                        break
                    code += line[:marker.start()] + " "
                    if marker[0] == "--":
                        break
                    depth = 1
                line = line[marker.end():]
            code = code.strip()
            if not code or code in ("module", "prelude"):
                continue
            match = re.fullmatch(r"(?:(?:public|meta|private)\s+)*import\s+(?:all\s+)?(\S+)", code)
            if not match:
                break
            yield match[1]


def _edges(entries: list[dict], nodes: list[dict], source: Path, chemlib: Path | None) -> list:
    # A directory entry can own several modules. Collapse their imports by entry.
    owners = {block["module"]: i for i, entry in enumerate(entries)
              for block in entry["declarations"]}
    pairs = set()
    for module, target in owners.items():
        root = chemlib if chemlib and nodes[target]["repo"] == "chemlib" else source
        path = root.joinpath(*module.split(".")).with_suffix(".lean")
        for imported in _imports(path):
            upstream = owners.get(imported)
            if upstream is not None and upstream != target:
                pairs.add((upstream, target))
    result = []
    for a, b in sorted(pairs):
        nodes[a]["out_deg"] += 1
        nodes[b]["in_deg"] += 1
        result.append([a, b, int(nodes[a]["domain"] != nodes[b]["domain"])])
    return result


def _decls(entry: dict) -> list[dict]:
    # Lean namespaces need not match the file's module name.
    groups = defaultdict(list)
    for block in entry["declarations"]:
        for name in block["declarations"]:
            prefix, _, short = name.rpartition(".")
            groups[prefix].append(short)
    return [{"m": prefix, "n": names} for prefix, names in groups.items()]


def _entry_caveats(entry: dict, audit: dict) -> list[str]:
    merged = [*(entry.get("caveats") or []), *(audit.get("caveats") or [])]
    return list(dict.fromkeys(c.strip() for c in merged if isinstance(c, str) and c.strip()))


def review_index(entries: list[dict], summary: dict, source: Path) -> dict:
    queue = {}
    if "expert_review" in summary:
        doc = _load_evidence(source / "catalog" / "expert_review_queue.yaml")
        for group in ("formalchem_targets", "upstream_chemlib_targets"):
            queue.update((item["id"], item["status"]) for item in doc[group])
    semantic = summary.get("semantic_audit", {})
    rows = []
    for entry in entries:
        audit = entry.get("semantic_audit") or {}
        repo = entry.get("source_repo") or "formalchem"
        report = semantic.get("repos", {}).get(repo, semantic)
        status = queue.get(entry["id"])
        depth = entry.get("derivation_depth")
        rows.append({
            **{key: entry.get(key) for key in
               ("id", "title", "title_zh", "domain", "path", "url", "theorems")},
            "repo": repo, "depth": depth.split("_", 1)[0] if depth else None,
            "verdict": audit.get("verdict"), "schema_version": audit.get("audit_schema_version"),
            "audited_commit": audit.get("audited_commit"),
            "audit_url": report.get("url"), "audit_zh_url": report.get("zh_url"),
            "caveats": _entry_caveats(entry, audit),
            "expert_queued": status == "queued", "expert_status": status,
        })
    return {"summary": {k: summary[k] for k in ("semantic_audit", "expert_review") if k in summary},
            "entries": rows}


def _position(item: dict, x: float, y: float) -> None:
    item.update(x=round(x, 2), y=round(y, 2))


def _place_nodes(galaxy: dict, members: list[dict]) -> None:
    ordered = sorted(members, key=lambda n: (n["repo"] != "chemlib", -n["out_deg"], n["id"]))
    limit = galaxy["r"] * 0.88
    points = []
    for i in range(len(ordered)):
        radius = limit * math.sqrt(i / max(1, len(ordered) - 1))
        angle = i * _GOLDEN_ANGLE
        points.append([radius * math.cos(angle), radius * math.sin(angle)])

    for _ in range(25):
        for a, b in combinations(points, 2):
            dx, dy = b[0] - a[0], b[1] - a[1]
            distance = math.hypot(dx, dy)
            if distance >= 23:
                continue
            shift = (23 - distance) / (2 * distance)
            a[0] -= dx * shift
            a[1] -= dy * shift
            b[0] += dx * shift
            b[1] += dy * shift
        for p in points:
            distance = math.hypot(*p)
            if distance > limit:
                p[0] *= limit / distance
                p[1] *= limit / distance
    for node, (x, y) in zip(ordered, points):
        _position(node, galaxy["x"] + x, galaxy["y"] + y)


def _layout(catalog: dict, nodes: list[dict], satellites: list[dict]) -> tuple[list, list]:
    domains = {d["name"]: d for d in catalog["domains"]}
    sectors, galaxies = [], []
    for group in catalog["groups"]:
        key = group["id"]
        cx, cy = _CENTERS[key]
        sectors.append(dict(id=key, cx=cx, cy=cy, r=450))
        for i, name in enumerate(group["members"]):
            domain = domains[name]
            members = [n for n in nodes if n["domain"] == name]
            for node in members:
                node["group"] = key
            # Reserve a small visible disc for domains with no registered entries.
            galaxy = {k: domain[k] for k in
                      ("name", "label", "label_zh", "monogram", "kind", "entries", "theorems")}
            galaxy.update(
                group=key, r=round(18 * math.sqrt(max(1, len(members))), 2),
                chemlib_entries=sum(n["repo"] == "chemlib" for n in members),
                formalchem_entries=sum(n["repo"] == "formalchem" for n in members),
                faithful=sum(n["verdict"] == "verified_faithful" for n in members),
                caveats=sum(n["verdict"] == "verified_with_caveats" for n in members),
            )
            angle = math.tau * i / len(group["members"])
            _position(galaxy, cx + 332 * math.cos(angle), cy + 215 * math.sin(angle))
            galaxies.append(galaxy)
            _place_nodes(galaxy, members)
            halo = [s for s in satellites if s.get("mapped_domain", s["domain"]) == name]
            for j, item in enumerate(halo):
                theta = angle + math.tau * j / len(halo)
                r = galaxy["r"] + 10
                _position(item, galaxy["x"] + r * math.cos(theta), galaxy["y"] + r * math.sin(theta))
    return sectors, galaxies


def _satellites(catalog: dict, summary: dict, research: dict | None) -> tuple[list, list, list]:
    originals = {e["id"]: e for e in catalog.get("research_entries", catalog["entries"])}
    papers = []
    for paper in summary.get("companion_papers", []):
        if paper["pdf_url"] or paper["doi_url"]:
            papers.append({
                **{k: paper[k] for k in ("id", "title", "domain", "pdf_url", "doi_url",
                                         "derivation_url", "theorems")},
                "entry_id": paper["id"], "title_zh": originals[paper["id"]].get("title_zh"),
                "pages": paper["pdf_pages"],
            })
    conjectures = []
    for i, item in enumerate(catalog["conjectures"], 1):
        if research and item["source_repo"] == "formalchem-research":
            url = _github_url(research["repo_url"], research["commit"], "blob",
                              "lean/Conjectures/README.md")
        else:
            url = _github_url(catalog["repo"], catalog["source_commit_full"], "blob",
                              "Conjectures/README.md")
        conjectures.append({
            **{k: item.get(k) for k in ("title", "title_zh", "domain", "body", "body_zh")},
            "id": f"CONJ-{i:02d}", "repo_url": url,
        })
    tasks = []
    for task in catalog["open_tasks"]:
        domain = task["domain"]
        tasks.append({
            **{k: task.get(k) for k in ("id", "title", "domain", "difficulty", "issue_number", "issue_url")},
            "mapped_domain": "Dynamics" if domain == "ChemicalReactionNetworks" else domain,
        })
    return papers, conjectures, tasks


def build_indexes(catalog: dict, summary: dict, source: Path, chemlib: Path | None,
                  research: dict | None) -> tuple[dict, dict]:
    entries = sorted(catalog["entries"], key=lambda e: e["id"])
    review = review_index(entries, summary, source)
    nodes = []
    for entry, row in zip(entries, review["entries"]):
        pdf = entry.get("paper_pdf_url") or entry.get("in_tree_pdf_url")
        nodes.append({
            **{k: row[k] for k in ("id", "title", "title_zh", "domain", "repo", "theorems",
                                   "depth", "verdict", "url", "path")},
            "caveats_count": len(row["caveats"]), "has_pdf": bool(pdf), "pdf_url": pdf,
            "doi_url": entry.get("paper_doi_url"), "in_deg": 0, "out_deg": 0,
            "decls": _decls(entry),
        })
    edges = _edges(entries, nodes, source, chemlib)
    papers, conjectures, tasks = _satellites(catalog, summary, research)
    sectors, galaxies = _layout(catalog, nodes, papers + conjectures + tasks)
    audit = summary.get("semantic_audit", {})
    stats = {
        "nodes": len(nodes), "edges": len(edges), "cross_domain_edges": sum(e[2] for e in edges),
        "papers": len(papers), "conjectures": len(conjectures), "tasks": len(tasks),
        "theorems": catalog["stats"]["theorems"],
        "audit_coverage": audit["entries_audited"] / audit["catalog_total"] if audit.get("catalog_total") else None,
        "source_commit": catalog["source_commit"], "chemlib_rev": catalog.get("upstream_core", {}).get("rev"),
        "generated": catalog["generated"],
    }
    return dict(stats=stats, sectors=sectors, galaxies=galaxies, nodes=nodes, edges=edges,
                papers=papers, conjectures=conjectures, tasks=tasks), review
