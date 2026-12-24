import raw from "../data/site.json"
import type {
  CommunityDocs,
  Conjecture,
  Domain,
  Entry,
  Group,
  Lang,
  ResearchEntry,
  SiteData,
} from "./types"

/* Server-side data access. This module imports site.json and must only be
   imported from .astro frontmatter or other server-only modules — never from
   a React island. */

export const SITE = raw as unknown as SiteData

export const ENTRIES: Entry[] = SITE.entries
export const DOMAINS: Domain[] = SITE.domains
export const GROUPS: Group[] = SITE.groups

export function domainByName(name: string): Domain | undefined {
  return DOMAINS.find((d) => d.name === name)
}

export function domainLabel(lang: Lang, name: string): string {
  const d = domainByName(name)
  if (!d) return name
  return lang === "zh" ? d.label_zh : d.label
}

export function domainScope(lang: Lang, name: string): string {
  const d = domainByName(name)
  if (!d) return ""
  return lang === "zh" ? d.scope_zh : d.scope
}

export function groupForDomain(name: string): Group | undefined {
  return GROUPS.find((g) => g.members.includes(name))
}

export function entryById(id: string): Entry | undefined {
  return ENTRIES.find((e) => e.id === id)
}

export function entriesForDomain(domain: string): Entry[] {
  return ENTRIES.filter((e) => e.domain === domain)
}

export type DomainStats = {
  entries: number
  theorems: number
  chemlib: number
  formalchem: number
  faithful: number
  caveats: number
  depthCounts: Record<string, number>
}

export function domainStats(domain: string): DomainStats {
  const stats: DomainStats = {
    entries: 0,
    theorems: 0,
    chemlib: 0,
    formalchem: 0,
    faithful: 0,
    caveats: 0,
    depthCounts: { L0: 0, L1: 0, L2: 0, L3: 0 },
  }
  for (const e of entriesForDomain(domain)) {
    stats.entries += 1
    stats.theorems += e.theorems
    if (e.source_repo === "chemlib") stats.chemlib += 1
    if (e.source_repo === "formalchem") stats.formalchem += 1
    const verdict = e.semantic_audit?.verdict
    if (verdict === "verified_faithful") stats.faithful += 1
    if (verdict === "verified_with_caveats") stats.caveats += 1
    if (e.derivation_depth) {
      const code = e.derivation_depth.slice(0, 2)
      stats.depthCounts[code] = (stats.depthCounts[code] ?? 0) + 1
    }
  }
  return stats
}

export function repoEntryCount(repo: string): number {
  return ENTRIES.filter((e) => e.source_repo === repo).length
}

export function repoTheoremCount(repo: string): number {
  return ENTRIES.filter((e) => e.source_repo === repo).reduce((sum, e) => sum + e.theorems, 0)
}

export function auditCaveats(entry: Entry): string[] {
  const merged = [...(entry.caveats ?? []), ...(entry.semantic_audit?.caveats ?? [])]
  return [...new Set(merged.map((c) => c.trim()).filter(Boolean))]
}

export function declarationCount(entry: Pick<Entry, "declarations">): number {
  return entry.declarations.reduce((sum, block) => sum + block.declarations.length, 0)
}

export function semanticAuditUrl(lang: Lang, repo: "formalchem" | "chemlib" = "formalchem"): string | undefined {
  const audit = SITE.semantic_audit
  if (repo === "chemlib") {
    return lang === "zh"
      ? (audit.chemlib_zh_url ?? audit.chemlib_url ?? audit.url)
      : (audit.chemlib_url ?? audit.chemlib_zh_url ?? audit.url)
  }
  return lang === "zh" ? (audit.zh_url ?? audit.url) : (audit.url ?? audit.zh_url)
}

export function assumptionLedgerUrl(lang: Lang, repo: "formalchem" | "chemlib" = "formalchem"): string | undefined {
  if (repo === "chemlib") return SITE.chemlib_assumption_ledger_url
  return lang === "zh"
    ? (SITE.assumption_ledger_zh_url ?? SITE.assumption_ledger_url)
    : (SITE.assumption_ledger_url ?? SITE.assumption_ledger_zh_url)
}

export function docsUrl(
  key: "getting_started" | "papers_index",
  lang: Lang,
): string | undefined {
  const docs = SITE.community_docs
  if (!docs) return undefined
  const zhKey = `${key}_zh_url` as keyof CommunityDocs
  const enKey = `${key}_url` as keyof CommunityDocs
  return lang === "zh" ? (docs[zhKey] ?? docs[enKey]) : (docs[enKey] ?? docs[zhKey])
}

export function researchRepo(): { url: string; slug: string; commit: string; commitShort: string } {
  const r = SITE.companion_repos?.formalchem_research
  if (!r) {
    return {
      url: "https://github.com/FormalChem/FormalChem-Research",
      slug: "FormalChem/FormalChem-Research",
      commit: "",
      commitShort: "—",
    }
  }
  return {
    url: r.repo_url,
    slug: r.repo,
    commit: r.commit,
    commitShort: r.commit_short,
  }
}

export function chemlibRepoUrl(): string {
  return SITE.upstream_core.repo
}

export function researchArchiveCounts() {
  const entries = SITE.research_entries ?? []
  const count = (pred: (e: ResearchEntry) => boolean) => entries.filter(pred).length
  return {
    total: entries.length,
    papers: count((e) => e.kind === "paper"),
    conjectures: count((e) => e.kind === "conjecture"),
    comparators: count((e) => e.kind === "comparator"),
    proved: count((e) => e.status === "proved"),
    statementAudited: count((e) => e.status === "statement_audited"),
    declarations: entries.reduce(
      (sum, e) => sum + e.declarations.reduce((n, b) => n + b.declarations.length, 0),
      0,
    ),
  }
}

export function companionPapers(): ResearchEntry[] {
  return (SITE.research_entries ?? [])
    .filter(
      (e) =>
        e.proved &&
        Boolean(e.paper_pdf_url || e.paper_doi_url || e.derivation_url || e.suite_readme_url),
    )
    .slice()
    .sort((a, b) => a.domain.localeCompare(b.domain) || a.id.localeCompare(b.id))
}

export function companionPaperTotals() {
  const papers = companionPapers()
  return {
    items: papers.length,
    pdfs: papers.filter((p) => Boolean(p.paper_pdf_url)).length,
    dois: papers.filter((p) => Boolean(p.paper_doi_url || p.paper_doi)).length,
    derivations: papers.filter((p) => Boolean(p.derivation_url)).length,
    pages: papers.reduce((sum, p) => sum + (p.paper_pages ?? 0), 0),
  }
}

function issueUrl(title: string, body: string, repoUrl: string, labels?: string): string {
  const params = new URLSearchParams({ title, body })
  const base = `${repoUrl}/issues/new?${params.toString()}`
  return labels ? `${base}&labels=${encodeURIComponent(labels)}` : base
}

/** GitHub issue claim link for an open candidate conjecture in FormalChem-Research. */
export function conjectureClaimUrl(c: Conjecture): string {
  const repo = researchRepo().url
  const domains = c.domains?.length ? c.domains : [c.domain]
  const body = [
    "## Target",
    c.title,
    "",
    `Domain: ${domains.map((d) => `\`${d}\``).join(", ")}`,
    `Backlog label: \`${c.label}\``,
    "",
    "## Statement",
    c.body,
    "",
    "## Plan",
    "- [ ] Draft the Lean 4 statement with explicit `ModelAssumptions`",
    "- [ ] Verify the open-problem status against the literature",
    "- [ ] Register in `registry/formalization.yaml`",
    "- [ ] Open a pull request",
  ].join("\n")
  return issueUrl(`Claim: ${c.title}`, body, repo, "conjecture")
}

export function growthLatest() {
  const series = SITE.growth
  return series.length ? series[series.length - 1] : undefined
}

export function schemaV2Count(): number {
  return ENTRIES.filter((e) => e.semantic_audit?.audit_schema_version === 2).length
}

export function derivedStatusCounts(): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const e of ENTRIES) {
    const status = e.semantic_audit?.derived_status ?? "unknown"
    counts[status] = (counts[status] ?? 0) + 1
  }
  return counts
}

export function taskDomains(): string[] {
  const seen = new Set<string>()
  for (const task of SITE.open_tasks) seen.add(task.domain)
  return [...seen].sort()
}

const DOMAIN_SLUG_LABELS = new Set([
  "quantum-chemistry",
  "kinetics",
  "dynamics",
  "thermodynamics",
  "analytical-chemistry",
  "statistical-mechanics",
  "polymer-soft-matter",
  "surface-catalysis",
  "biochemistry",
  "electrochemistry",
  "organic-inorganic",
  "composition",
  "foundations",
  "structure",
  "environmental-geochemistry",
  "computational-chemistry",
  "materials-solid-state",
])

export function isDomainSlugLabel(label: string): boolean {
  return DOMAIN_SLUG_LABELS.has(label)
}

export function taskCategories(): string[] {
  const seen = new Set<string>()
  for (const task of SITE.open_tasks) {
    for (const label of task.labels) {
      if (label === "claimable" || DOMAIN_SLUG_LABELS.has(label)) continue
      seen.add(label)
    }
  }
  return [...seen].sort()
}

export function entryPermalink(lang: Lang, id: string): string {
  const site = "https://formalchem.github.io"
  return lang === "zh"
    ? `${site}/zh/library/entry/${encodeURIComponent(id)}/`
    : `${site}/library/entry/${encodeURIComponent(id)}/`
}
