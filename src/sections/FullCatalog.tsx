import * as React from "react"
import { useLang, labelOf } from "../components/LangContext"
import { Chip } from "../components/ui/chip"
import { DATA } from "../lib/data"
import { DEPTH_KEY, DEPTH_ORDER, type DepthCode } from "../lib/depth"
import { claimURL } from "../lib/issue"
import { MathText } from "../lib/mathText"
import type { CatalogRow, DerivationDepth, TargetStatements } from "../lib/types"
import { fmt } from "../lib/utils"

/* Layer numbers are a property of the library's own catalog files. The portal
   only decides which presentation group each layer reads as. */
const LAYER_GROUP: Record<number, string> = {
  1: "foundations",
  2: "physical",
  3: "subdisciplines",
  4: "applied",
}

// The library grades each target Starter / Intermediate / Hard; Chinese readers
// get the same three grades in Chinese rather than the raw English token.
const DIFFICULTY_ZH: Record<string, string> = {
  Starter: "入门",
  Intermediate: "进阶",
  Hard: "困难",
}
function difficultyLabel(difficulty: string, lang: "en" | "zh"): string {
  return lang === "zh" ? (DIFFICULTY_ZH[difficulty] ?? difficulty) : difficulty
}

function depthKeyOf(depth: DerivationDepth | undefined): DepthCode | null {
  return depth && depth in DEPTH_KEY ? DEPTH_KEY[depth] : null
}

// The statements are a third of a megabyte most readers never open, and they
// exist per language. Each file is fetched the first time it is needed and kept
// so a reader downloads one tongue, not both: an English reader never pulls the
// Chinese file, and a Chinese reader pulls English only on asking for an
// original.
const chunks: Record<"en" | "zh", Promise<Record<string, TargetStatements>> | null> = {
  en: null,
  zh: null,
}
function loadStatements(which: "en" | "zh") {
  chunks[which] ??= (
    which === "zh" ? import("../data/statements.zh.json") : import("../data/statements.en.json")
  ).then((mod) => mod.default as unknown as Record<string, TargetStatements>)
  return chunks[which]
}

function TargetRow({ row, depth }: { row: CatalogRow; depth: DepthCode | null }) {
  const { lang, t } = useLang()
  const [open, setOpen] = React.useState(false)
  const [entry, setEntry] = React.useState<TargetStatements | null>(null)
  const [translated, setTranslated] = React.useState(false)
  const [failed, setFailed] = React.useState(false)
  const [original, setOriginal] = React.useState(false)

  // Load the statements in the reader's language, falling back to English when
  // a target is untranslated or the reader asked for the original. Reloads when
  // the language or the original toggle changes.
  React.useEffect(() => {
    if (!open) return
    let alive = true
    ;(async () => {
      if (lang === "zh") {
        const zh = await loadStatements("zh")
        const zhEntry = zh[row.id] ?? null
        if (alive) setTranslated(Boolean(zhEntry))
        if (zhEntry && !original) {
          if (alive) setEntry(zhEntry)
          return
        }
      } else if (alive) {
        setTranslated(false)
      }
      const en = await loadStatements("en")
      if (alive) setEntry(en[row.id] ?? null)
    })().catch(() => {
      if (alive) setFailed(true)
    })
    return () => {
      alive = false
    }
  }, [open, lang, original, row.id])

  const statements = entry?.key_theorems ?? []
  const scope = entry?.scope_notes ?? ""

  return (
    <li className={open ? "is-open" : undefined}>
      <button className="full-row" type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className="full-title">
          {lang === "zh" && row.title_zh ? row.title_zh : row.title}
        </span>
        <span className="full-meta">
          {depth && (
            <span className="entry-tag is-depth" title={t(`depth.${depth}.full`)}>
              {depth}
            </span>
          )}
          <span className={`diff ${row.difficulty.toLowerCase()}`}>{difficultyLabel(row.difficulty, lang)}</span>
          <span>
            {row.statements} {t("full.statements")}
          </span>
        </span>
      </button>

      {open && (
        <div className="full-body">
          {failed && <p className="full-scope">{t("full.loadFailed")}</p>}
          {!failed && !entry && <p className="full-scope">{t("full.loading")}</p>}
          {entry && (
            <>
              <ol className="full-theorems">
                {statements.map((statement, i) => (
                  <li key={i}>
                    <MathText text={statement} />
                  </li>
                ))}
              </ol>
              {scope && (
                <p className="full-scope">
                  <b>{t("full.scope")}</b> <MathText text={scope} />
                </p>
              )}
              {translated && (
                <button
                  className="full-orig-toggle"
                  type="button"
                  aria-pressed={original}
                  onClick={() => setOriginal((v) => !v)}
                >
                  {original ? t("full.showZh") : t("full.showOriginal")}
                </button>
              )}
              {entry.prerequisites.length > 0 && (
                <p className="full-prereq">
                  <b>{t("full.prereq")}</b>{" "}
                  {entry.prerequisites.map((name, i) => (
                    <span key={name}>
                      {i > 0 && " · "}
                      {/* These are Lean module names, not concepts a reader is
                          expected to hold in mind. The package prefix is the
                          same on every one of them, so it is dropped the way
                          a declaration name's owning module already is. */}
                      {name === "Mathlib" ? (
                        name
                      ) : (
                        <code className="prereq-mod">
                          {name.replace(/^(?:ChemPaperLib|Chemlib|FormalChem|ChemlibAlpha)\./, "")}
                        </code>
                      )}
                    </span>
                  ))}
                </p>
              )}
            </>
          )}
          {row.reference && (
            <p className="full-prereq">
              <b>{t("full.reference")}</b> {row.reference}
            </p>
          )}
          <a
            className="claim-inline"
            href={claimURL({
              id: row.id,
              title: row.title,
              kind: "core_library",
              status: "planned",
              domain: row.domain,
              path: row.target_path,
            })}
            target="_blank"
            rel="noopener"
          >
            {t("full.claim")} ↗
          </a>
        </div>
      )}
    </li>
  )
}

export function FullCatalog() {
  const { lang, t } = useLang()
  const catalog = DATA.catalog
  const [layer, setLayer] = React.useState("all")
  const [depthFilter, setDepthFilter] = React.useState<"all" | DepthCode>("all")

  if (!catalog.available) return null

  const proofDepth = new Map<string, DerivationDepth>()
  for (const entry of DATA.entries) {
    if (entry.derivation_depth) proofDepth.set(entry.id, entry.derivation_depth)
  }
  const rowDepth = (row: CatalogRow): DepthCode | null =>
    depthKeyOf(row.derivation_depth ?? proofDepth.get(row.id))

  const layerRows = catalog.entries.filter((e) => layer === "all" || String(e.layer) === layer)
  const depthCounts: Record<DepthCode, number> = { L0: 0, L1: 0, L2: 0, L3: 0 }
  for (const row of layerRows) {
    const key = rowDepth(row)
    if (key) depthCounts[key] += 1
  }
  const hasDepth = DEPTH_ORDER.some((d) => depthCounts[DEPTH_KEY[d]] > 0)
  const rows =
    depthFilter === "all" ? layerRows : layerRows.filter((row) => rowDepth(row) === depthFilter)

  const byLayer = new Map<number | null, CatalogRow[]>()
  for (const row of rows) {
    const bucket = byLayer.get(row.layer) ?? []
    bucket.push(row)
    byLayer.set(row.layer, bucket)
  }

  const ordered = [...byLayer.entries()].sort((a, b) => Number(a[0]) - Number(b[0]))
  const domainCount = new Set(rows.map((r) => r.domain)).size

  return (
    <section className="band" id="full-catalog">
      <div className="wrap">
        <div className="section-head">
          <h2>{t("full.h2")}</h2>
          <p>{t("full.p")}</p>
        </div>

        {catalog.layers.length >= 2 && (
          <div className="tiers" role="group" aria-label={t("aria.filterLayer")}>
            <Chip active={layer === "all"} count={catalog.entries.length} onClick={() => setLayer("all")}>
              {t("full.all")}
            </Chip>
            {catalog.layers.map((l) => (
              <Chip
                key={l.layer}
                active={layer === String(l.layer)}
                count={l.entries}
                onClick={() => setLayer(String(l.layer))}
              >
                {t(`group.${LAYER_GROUP[l.layer] ?? "foundations"}`)}
              </Chip>
            ))}
          </div>
        )}

        {hasDepth && (
          <div className="tiers" role="group" aria-label={t("aria.filterDepth")}>
            <Chip
              active={depthFilter === "all"}
              count={layerRows.length}
              onClick={() => setDepthFilter("all")}
            >
              {t("full.depthAll")}
            </Chip>
            {DEPTH_ORDER.map((depth) => {
              const key = DEPTH_KEY[depth]
              return (
                <Chip
                  key={depth}
                  active={depthFilter === key}
                  count={depthCounts[key]}
                  title={t(`depth.${key}.full`)}
                  onClick={() => setDepthFilter(key)}
                >
                  {key}
                </Chip>
              )
            })}
          </div>
        )}

        <p className="result-line" aria-live="polite">
          {t("full.result", { n: fmt(rows.length), domains: domainCount })}
        </p>

        <p className="diff-legend">
          {(["starter", "intermediate", "hard"] as const).map((level) => (
            <span key={level}>
              <i className={`diff ${level}`}>{t(`diff.${level}.tag`)}</i>
              {t(`diff.${level}.note`)}
            </span>
          ))}
        </p>

        <div className="full-list">
          {ordered.map(([layerKey, group]) => {
            const byDomain = new Map<string, CatalogRow[]>()
            for (const row of group) {
              const bucket = byDomain.get(row.domain) ?? []
              bucket.push(row)
              byDomain.set(row.domain, bucket)
            }
            // A layer is open unless the reader asked for all of them, in which
            // case only a single-layer catalog opens by default.
            const open = layer !== "all" || ordered.length === 1

            return (
              <details className="full-layer" key={String(layerKey)} open={open}>
                <summary>
                  <span className="layer-name">
                    {t(`group.${LAYER_GROUP[layerKey as number] ?? "foundations"}`)}
                  </span>
                  <span className="layer-counts">
                    {group.length} {t("full.modules")} · {byDomain.size} {t("full.domains")}
                  </span>
                </summary>

                <div className="full-domain-list">
                  {[...byDomain.entries()].map(([domain, domainRows]) => {
                    const source = catalog.domains.find((d) => d.name === domain)
                    return (
                      <div className="full-domain" key={domain}>
                        <h3>
                          {labelOf(source, lang) || domain}
                          <span className="n">{domainRows.length}</span>
                          {source?.url && (
                            <a className="full-src" href={source.url} target="_blank" rel="noopener">
                              {t("full.source")} ↗
                            </a>
                          )}
                        </h3>
                        <ul>
                          {domainRows.map((r) => (
                            <TargetRow key={r.id} row={r} depth={rowDepth(r)} />
                          ))}
                        </ul>
                      </div>
                    )
                  })}
                </div>
              </details>
            )
          })}
        </div>
      </div>
    </section>
  )
}
