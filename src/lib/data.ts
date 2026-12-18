import raw from "../data/catalog.json"
import type { Lang, Payload } from "./types"

/* The payload is generated at build time by build_catalog.py straight from
   formalization.yaml, so the page cannot drift from the catalog. */
export const DATA = raw as unknown as Payload

/* Companion papers and formalized paper showcases stay hidden from the public
   portal until flagship manuscripts are ready for prominent display. Flip to
   true to re-enable #papers, nav/footer links, and inline PDF/DOI badges. */
export const SHOW_COMPANION_PAPERS = true

/* Open-conjecture showcase stays hidden until a strong set of Lean-stated,
   audited flagship open problems is ready. Flip to true (alongside
   --include-open-conjectures if desired) to re-enable #conjectures and nav. */
export const SHOW_OPEN_CONJECTURES = true

export function repoBlobUrl(relPath: string): string | undefined {
  const sha = DATA.source_commit_full
  if (!sha) return undefined
  return `${DATA.repo}/blob/${sha}/${relPath.replace(/^\/+/, "")}`
}

export function assumptionLedgerUrl(lang: Lang): string | undefined {
  return lang === "zh"
    ? (DATA.assumption_ledger_zh_url ?? DATA.assumption_ledger_url)
    : (DATA.assumption_ledger_url ?? DATA.assumption_ledger_zh_url)
}

export function semanticAuditUrl(lang: Lang): string | undefined {
  const audit = DATA.semantic_audit
  if (!audit) return undefined
  return lang === "zh" ? (audit.zh_url ?? audit.url) : (audit.url ?? audit.zh_url)
}

export function gettingStartedUrl(lang: Lang): string | undefined {
  const docs = DATA.community_docs
  if (!docs) return undefined
  return lang === "zh"
    ? (docs.getting_started_zh_url ?? docs.getting_started_url)
    : (docs.getting_started_url ?? docs.getting_started_zh_url)
}

export function papersIndexUrl(lang: Lang): string | undefined {
  const docs = DATA.community_docs
  if (!docs) return undefined
  return lang === "zh"
    ? (docs.papers_index_zh_url ?? docs.papers_index_url)
    : (docs.papers_index_url ?? docs.papers_index_zh_url)
}

function paperEntries() {
  return DATA.research_entries ?? DATA.entries
}

export function featuredPaperEntries() {
  return paperEntries()
    .filter((e) => e.proved && Boolean(e.paper_pdf_url || e.paper_doi_url || e.derivation_url))
    .slice()
    .sort((a, b) => {
      const aPdf = a.paper_pdf_url ? 1 : 0
      const bPdf = b.paper_pdf_url ? 1 : 0
      if (aPdf !== bPdf) return bPdf - aPdf
      if (a.theorems !== b.theorems) return b.theorems - a.theorems
      return a.id.localeCompare(b.id)
    })
}

export function paperSuiteEntries() {
  return paperEntries()
    .filter((e) => e.proved && e.kind === "paper")
    .slice()
    .sort((a, b) => {
      if (a.theorems !== b.theorems) return b.theorems - a.theorems
      return a.id.localeCompare(b.id)
    })
}

export function hasPapersContent(): boolean {
  if (!SHOW_COMPANION_PAPERS) return false
  return featuredPaperEntries().length > 0 || paperSuiteEntries().length > 0
}

export function hasOpenConjecturesContent(): boolean {
  if (!SHOW_OPEN_CONJECTURES) return false
  return (
    DATA.entries.some((e) => e.board === "conjectures") ||
    (DATA.research_entries ?? []).some((e) => e.board === "conjectures") ||
    (DATA.conjectures?.length ?? 0) > 0
  )
}
