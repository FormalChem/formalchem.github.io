import * as React from "react"
import { Rich } from "../components/Rich"
import { useLang, labelOf } from "../components/LangContext"
import { Chip } from "../components/ui/chip"
import { Button } from "../components/ui/button"
import { DATA, SHOW_COMPANION_PAPERS } from "../lib/data"
import { DEPTH_KEY, DEPTH_ORDER, shortSha, type DepthCode } from "../lib/depth"
import { claimURL } from "../lib/issue"
import type { DerivationDepth, Entry, Lang } from "../lib/types"
import { fmt } from "../lib/utils"

const PAGE = 12

// A declaration name says nothing to a reader outside the project, so each one
// carries a sentence in plain language. Those sentences live in their own
// per-language chunk and are fetched when an entry first opens.
const declChunks: Record<"en" | "zh", Promise<Record<string, string>> | null> = {
  en: null,
  zh: null,
}
function loadDeclSentences(which: "en" | "zh") {
  declChunks[which] ??= (
    which === "zh"
      ? import("../data/declaration-text.zh.json")
      : import("../data/declaration-text.en.json")
  ).then((mod) => mod.default as unknown as Record<string, string>)
  return declChunks[which]
}

// The status and axiom tags are raw library values. English shows them as the
// library writes them; Chinese gets a reading, falling back to the raw value
// for anything unmapped so a new status never renders blank.
const STATUS_ZH: Record<string, string> = {
  proved: "已证明",
  statement_audited: "陈述已审计",
  planned: "规划中",
  in_progress: "进行中",
}
const AXIOMS_ZH: Record<string, string> = {
  standard_only: "仅标准公理",
}
function statusLabel(status: string, lang: Lang): string {
  return lang === "zh" ? (STATUS_ZH[status] ?? status) : status
}
function axiomsLabel(axioms: string, lang: Lang): string {
  return lang === "zh" ? (AXIOMS_ZH[axioms] ?? axioms) : axioms
}
function depthKey(depth: DerivationDepth | undefined): DepthCode | null {
  return depth && depth in DEPTH_KEY ? DEPTH_KEY[depth] : null
}

export type Filters = {
  tier: string
  group: string
  domain: string
  depth: "all" | DepthCode
  query: string
  page: number
}

export const INITIAL_FILTERS: Filters = {
  tier: "proved",
  group: "all",
  domain: "all",
  depth: "all",
  query: "",
  page: 1,
}

/** Locate the record a domain name refers to, in either data source. */
function domainRecord(name: string) {
  return (
    DATA.domains.find((d) => d.name === name) ??
    (DATA.catalog.domains || []).find((d) => d.name === name) ??
    null
  )
}

function Highlight({ text, query }: { text: string; query: string }) {
  if (!query) return <>{text}</>
  const lower = text.toLowerCase()
  const index = lower.indexOf(query)
  if (index < 0) return <>{text}</>
  return (
    <>
      {text.slice(0, index)}
      <mark>{text.slice(index, index + query.length)}</mark>
      {text.slice(index + query.length)}
    </>
  )
}

function EntryRow({ entry, query }: { entry: Entry; query: string }) {
  const { lang, t } = useLang()
  const [open, setOpen] = React.useState(false)
  const [sentences, setSentences] = React.useState<Record<string, string> | null>(null)
  const domain = domainRecord(entry.domain)
  const depth = depthKey(entry.derivation_depth)
  const audit = entry.semantic_audit
  const isSchemaV2 = audit?.audit_schema_version === 2
  const reviewSha = shortSha(audit?.provenance?.review_commit)
  const caveats = [...(entry.caveats ?? []), ...(audit?.caveats ?? [])].filter(
    (item, index, all) => Boolean(item) && all.indexOf(item) === index,
  )

  // The sentences are a separate chunk, fetched the first time this entry opens
  // and refetched only if the reader switches language.
  React.useEffect(() => {
    if (!open) return
    let alive = true
    loadDeclSentences(lang)
      .then((all) => {
        if (alive) setSentences(all)
      })
      .catch(() => {
        /* the name alone still renders; nothing else on the page depends on it */
      })
    return () => {
      alive = false
    }
  }, [open, lang])

  return (
    <article className="entry" data-open={String(open)}>
      <button
        className="entry-head"
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span>
          <span className="entry-title">
            <Highlight text={lang === "zh" && entry.title_zh ? entry.title_zh : entry.title} query={query} />
          </span>
          <span className="entry-meta">
            <span>{entry.id}</span>
            <span className="sep">/</span>
            <span>{labelOf(domain, lang) || entry.domain}</span>
            <span className="sep">/</span>
            <span>{t(`kind.${entry.kind}`)}</span>
            <span className="sep">/</span>
            <span>
              {statusLabel(entry.status, lang)}
              {entry.axioms ? ` · ${axiomsLabel(entry.axioms, lang)}` : ""}
            </span>
            {SHOW_COMPANION_PAPERS && entry.paper_pdf_url && (
              <span className="entry-tag is-pdf">{t("cat.pdfTag")}</span>
            )}
            {SHOW_COMPANION_PAPERS && entry.paper_doi_url && (
              <span className="entry-tag is-doi">{t("cat.doiTag")}</span>
            )}
            {entry.derivation_url && (
              <span className="entry-tag is-derivation">{t("cat.derivationTag")}</span>
            )}
            {depth && (
              <span className="entry-tag is-depth" title={t(`depth.${depth}.full`)}>
                {depth}
              </span>
            )}
          </span>
        </span>
        {entry.proved ? (
          <span className="entry-count">
            <b>{fmt(entry.theorems)}</b>
            {t(entry.theorems === 1 ? "cat.theorem" : "cat.theorems")}
          </span>
        ) : (
          <span className="entry-count is-claimable">{t(`state.${entry.board}`)}</span>
        )}
      </button>

      {open && (
        <div className="entry-body">
          {(lang === "zh" && entry.notes_zh ? entry.notes_zh : entry.notes) && (
            <p className="entry-notes">
              {lang === "zh" && entry.notes_zh ? entry.notes_zh : entry.notes}
            </p>
          )}
          {(isSchemaV2 || entry.rationale || caveats.length > 0) && (
            <div className="entry-evidence">
              {isSchemaV2 && (
                <p className="entry-audit-line">
                  <span className="entry-tag is-audit-v2">{t("cat.auditV2")}</span>
                  {reviewSha && (
                    <span className="entry-audit-commit">
                      {t("cat.auditV2Commit", { commit: reviewSha })}
                    </span>
                  )}
                </p>
              )}
              {entry.rationale && (
                <div className="entry-evidence-item">
                  <p className="entry-evidence-label">{t("cat.rationale")}</p>
                  <p className="entry-rationale">{entry.rationale}</p>
                </div>
              )}
              {caveats.length > 0 && (
                <div className="entry-evidence-item">
                  <p className="entry-evidence-label">{t("cat.caveats")}</p>
                  <ul className="entry-caveats">
                    {caveats.map((caveat) => (
                      <li key={caveat}>{caveat}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
          {((SHOW_COMPANION_PAPERS &&
            (entry.paper_pdf_url || entry.paper_doi_url || entry.paper_tex_url)) ||
            entry.derivation_url) && (
            <div className="entry-resources">
              {SHOW_COMPANION_PAPERS && entry.paper_pdf_url && (
                <a
                  className="resource-link is-primary"
                  href={entry.paper_pdf_url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {entry.paper_pages
                    ? t("cat.readPdf", { pages: entry.paper_pages })
                    : t("cat.readPdfNoPages")}{" "}
                  ↗
                </a>
              )}
              {SHOW_COMPANION_PAPERS && entry.paper_doi_url && (
                <a
                  className={entry.paper_pdf_url ? "resource-link" : "resource-link is-primary"}
                  href={entry.paper_doi_url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t("cat.doiLink", { doi: entry.paper_doi ?? "" })} ↗
                </a>
              )}
              {SHOW_COMPANION_PAPERS && entry.paper_tex_url && (
                <a
                  className="resource-link"
                  href={entry.paper_tex_url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t("cat.readTex")} ↗
                </a>
              )}
              {entry.derivation_url && (
                <a
                  className={
                    SHOW_COMPANION_PAPERS && (entry.paper_pdf_url || entry.paper_doi_url)
                      ? "resource-link"
                      : "resource-link is-primary"
                  }
                  href={entry.derivation_url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t("cat.readDerivation")} ↗
                </a>
              )}
            </div>
          )}
          <p className="entry-links">
            <span className="entry-src-label">{t("cat.sourceLabel")}</span>{" "}
            {entry.url ? (
              <a href={entry.url} target="_blank" rel="noopener">
                {entry.path} ↗
              </a>
            ) : (
              <code>{entry.path}</code>
            )}
          </p>
          {!entry.proved && (
            <p className="entry-links">
              <a className="claim-inline" href={claimURL(entry)} target="_blank" rel="noopener">
                {t(`claim.${entry.board}`)} ↗
              </a>
            </p>
          )}
          {entry.declarations.map((block) => (
            <div className="decl-block" key={block.module}>
              <p className="decl-label">{t("cat.declLabel")}</p>
              <p className="decl-module">{block.module}</p>
              <ul className="decl-list">
                {block.declarations.map((name) => {
                  // The module is already printed above, so the row shows the
                  // short name; the full name is what the sentence map keys on.
                  const short = name.startsWith(block.module + ".")
                    ? name.slice(block.module.length + 1)
                    : name
                  const says = sentences?.[name]
                  return (
                    <li key={name}>
                      <code className="decl-name">
                        <Highlight text={short} query={query} />
                      </code>
                      {says && <span className="decl-say">{says}</span>}
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </article>
  )
}

function matches(entry: Entry, query: string): boolean {
  if (!query) return true
  const hay = [
    entry.id,
    entry.title,
    entry.title_zh ?? "",
    entry.domain,
    entry.path,
    entry.notes,
    entry.notes_zh ?? "",
    SHOW_COMPANION_PAPERS && entry.paper_pdf_url ? "pdf 论文" : "",
    SHOW_COMPANION_PAPERS ? (entry.paper_doi ?? "") : "",
    SHOW_COMPANION_PAPERS && entry.paper_doi_url ? "doi zenodo" : "",
    entry.derivation_url ? "derivation 推导 推导稿" : "",
    ...entry.declarations.flatMap((b) => [b.module, ...b.declarations]),
  ]
    .join(" ")
    .toLowerCase()
  return hay.includes(query)
}

export function Catalog({
  filters,
  setFilters,
}: {
  filters: Filters
  setFilters: React.Dispatch<React.SetStateAction<Filters>>
}) {
  const { lang, t } = useLang()

  const query = filters.query.trim().toLowerCase()
  const members =
    filters.group === "all"
      ? null
      : new Set(DATA.groups.find((g) => g.id === filters.group)?.members ?? [])

  const baseEntries = DATA.entries.filter(
    (e) =>
      (e.board || "proved") === filters.tier &&
      (filters.domain === "all" || e.domain === filters.domain) &&
      (!members || members.has(e.domain)) &&
      matches(e, query),
  )
  const depthFilter = filters.depth ?? "all"
  const entries =
    depthFilter === "all"
      ? baseEntries
      : baseEntries.filter((e) => depthKey(e.derivation_depth) === depthFilter)
  const entryDepthCounts: Record<DepthCode, number> = { L0: 0, L1: 0, L2: 0, L3: 0 }
  for (const e of baseEntries) {
    const key = depthKey(e.derivation_depth)
    if (key) entryDepthCounts[key] += 1
  }
  const hasEntryDepth =
    depthFilter !== "all" ||
    DATA.entries.some((e) => depthKey(e.derivation_depth) !== null) ||
    DEPTH_ORDER.some((d) => entryDepthCounts[DEPTH_KEY[d]] > 0)
  const shown = entries.slice(0, filters.page * PAGE)
  const scope =
    filters.domain !== "all"
      ? labelOf(domainRecord(filters.domain), lang) || filters.domain
      : filters.group === "all"
        ? t("cat.scopeAll")
        : t(`group.${filters.group}`)
  const theoremCount = entries.reduce((sum, e) => sum + e.theorems, 0)

  // The tier row only appears once the catalog actually holds more than one
  // board; a single board is no choice at all.
  const tiers = DATA.boards.filter((b) => b.entries > 0 && b.group === "foundation")

  const setTier = (tier: string) =>
    setFilters({ tier, group: "all", domain: "all", depth: "all", query: filters.query, page: 1 })
  const setDepth = (depth: "all" | DepthCode) =>
    setFilters((f) => ({ ...f, depth, page: 1 }))
  const setGroup = (group: string) =>
    setFilters((f) => ({ ...f, group, domain: "all", page: 1 }))
  const reset = () => setFilters(INITIAL_FILTERS)

  const clearButton = (
    <button className="body-more" type="button" onClick={reset}>
      {t("cat.clear")}
    </button>
  )

  return (
    <section className="band" id="catalog">
      <div className="wrap">
        <div className="section-head">
          <h2>{t("cat.h2")}</h2>
          <p>
            <Rich text={t("cat.p")} />
          </p>
        </div>

        {tiers.length >= 2 && (
          <div className="tiers" role="group" aria-label={t("aria.taskBoard")}>
            {tiers.map((b) => (
              <Chip
                key={b.id}
                className="tier"
                active={filters.tier === b.id}
                count={b.entries}
                onClick={() => setTier(b.id)}
              >
                {t(`tier.${b.id}`)}
              </Chip>
            ))}
          </div>
        )}

        <div className="catalog-controls">
          <label className="search">
            <span className="visually-hidden">{t("cat.searchLabel")}</span>
            <input
              type="search"
              autoComplete="off"
              value={filters.query}
              placeholder={t("cat.search", { n: fmt(DATA.stats.theorems) })}
              onChange={(e) =>
                setFilters((f) => ({ ...f, query: e.target.value, page: 1 }))
              }
            />
          </label>

          <div className="chips" role="group" aria-label={t("aria.filterDomain")}>
            <Chip
              active={filters.group === "all" && filters.domain === "all"}
              count={DATA.stats.entries}
              onClick={() => setGroup("all")}
            >
              {t("cat.all")}
            </Chip>
            {DATA.groups.map((g) => (
              <Chip
                key={g.id}
                active={filters.group === g.id && filters.domain === "all"}
                count={g.entries}
                onClick={() => setGroup(g.id)}
              >
                {t(`group.${g.id}`)}
              </Chip>
            ))}
          </div>
        </div>

        {hasEntryDepth && (
          <div className="tiers" role="group" aria-label={t("aria.filterDepth")}>
            <Chip
              active={depthFilter === "all"}
              count={baseEntries.length}
              onClick={() => setDepth("all")}
            >
              {t("full.depthAll")}
            </Chip>
            {DEPTH_ORDER.map((depth) => {
              const key = DEPTH_KEY[depth]
              return (
                <Chip
                  key={depth}
                  active={depthFilter === key}
                  count={entryDepthCounts[key]}
                  title={t(`depth.${key}.full`)}
                  onClick={() => setDepth(key)}
                >
                  {key}
                </Chip>
              )
            })}
          </div>
        )}

        <p className="result-line" aria-live="polite">
          {entries.length ? (
            <Rich
              text={t("cat.result", {
                shown: fmt(shown.length),
                total: fmt(entries.length),
                theorems: fmt(theoremCount),
                scope,
                query: query ? ` · “${filters.query}”` : "",
              })}
            />
          ) : (
            t("cat.resultNone", { scope })
          )}
        </p>

        <div className="catalog-list">
          {shown.map((entry) => (
            <EntryRow key={entry.id} entry={entry} query={query} />
          ))}

          {!entries.length && (
            <p className="empty">
              {query ? (
                <Rich
                  text={t("cat.empty", {
                    query: filters.query,
                    scope:
                      filters.domain === "all" ? "" : t("cat.emptyScope", { domain: scope }),
                    clear: "",
                  })}
                />
              ) : (
                <Rich text={t("cat.emptyDomain", { domain: scope, clear: "" })} />
              )}
              {clearButton}
            </p>
          )}
        </div>

        {shown.length < entries.length && (
          <Button
            variant="outline"
            className="more"
            type="button"
            onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}
          >
            {t("cat.more")}
          </Button>
        )}
      </div>
    </section>
  )
}
