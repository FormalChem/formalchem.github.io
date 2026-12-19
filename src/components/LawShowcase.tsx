import { useState } from "react"
import { t } from "../lib/glossary"
import type { Lang } from "../lib/types"

export type LawShowcaseItem = {
  id: string
  tabLabel: string
  entryId: string
  entryHref: string
  entryTitle: string
  sourceHref: string
  theoremCount: number
  formulaHtml: string
  whatProvedHtml: string[]
  premisesHtml: string[]
  boundaryHtml: string
  naturalSummaryHtml: string
  naturalPoints: { name: string; statementHtml: string }[]
  declarations: string[]
  leanCode: string
}

interface Props {
  lang: Lang
  items: LawShowcaseItem[]
}

type ViewMode = "natural" | "lean"

export default function LawShowcase({ lang, items }: Props) {
  const [activeIndex, setActiveIndex] = useState(0)
  const [mode, setMode] = useState<ViewMode>("natural")
  if (items.length === 0) return null
  const law = items[Math.min(activeIndex, items.length - 1)]

  return (
    <div className="law-showcase">
      <div className="law-tabs" role="tablist" aria-label={t(lang, "home.laws.h2")}>
        {items.map((item, index) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={index === activeIndex}
            className={`law-tab${index === activeIndex ? " is-active" : ""}`}
            onClick={() => setActiveIndex(index)}
          >
            {item.tabLabel}
          </button>
        ))}
      </div>

      <div className="law-grid">
        <article className="law-panel law-chemist">
          <div className="formula-box" dangerouslySetInnerHTML={{ __html: law.formulaHtml }} />
          <h3 className="law-section-title">{t(lang, "home.laws.whatProved")}</h3>
          <ul className="law-points">
            {law.whatProvedHtml.map((html, index) => (
              <li key={index} dangerouslySetInnerHTML={{ __html: html }} />
            ))}
          </ul>
          <h3 className="law-section-title">{t(lang, "home.laws.premises")}</h3>
          <div className="law-premises">
            {law.premisesHtml.map((html, index) => (
              <span
                key={index}
                className="law-chip"
                dangerouslySetInnerHTML={{ __html: html }}
              />
            ))}
          </div>
          <div className="law-boundary">
            <h3 className="law-section-title">{t(lang, "home.laws.boundary")}</h3>
            <p dangerouslySetInnerHTML={{ __html: law.boundaryHtml }} />
          </div>
        </article>

        <article className="law-panel law-proof">
          <div className="law-proof-head">
            <div className="law-switch" role="tablist" aria-label={t(lang, "home.laws.natural")}>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "natural"}
                className={`law-switch-btn${mode === "natural" ? " is-active" : ""}`}
                onClick={() => setMode("natural")}
              >
                {t(lang, "home.laws.natural")}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "lean"}
                className={`law-switch-btn${mode === "lean" ? " is-active" : ""}`}
                onClick={() => setMode("lean")}
              >
                {t(lang, "home.laws.lean")}
              </button>
            </div>
            <span className="badge badge-accent">
              {t(lang, "home.laws.theorems", { n: law.theoremCount })}
            </span>
          </div>

          {mode === "natural" ? (
            <div className="law-natural">
              <p
                className="law-natural-summary"
                dangerouslySetInnerHTML={{ __html: law.naturalSummaryHtml }}
              />
              <ul className="law-decl-list">
                {law.naturalPoints.map((point) => (
                  <li key={point.name}>
                    <code className="law-decl-name">{point.name}</code>
                    <span dangerouslySetInnerHTML={{ __html: point.statementHtml }} />
                  </li>
                ))}
              </ul>
              <p className="small muted">{t(lang, "home.laws.naturalNote")}</p>
            </div>
          ) : (
            <pre className="code-block law-code">
              <code>{law.leanCode}</code>
            </pre>
          )}

          <div className="law-proof-foot">
            <a className="btn btn-primary" href={law.entryHref}>
              {t(lang, "home.laws.viewEntry")} →
            </a>
            <a href={law.sourceHref} target="_blank" rel="noopener noreferrer">
              {t(lang, "home.laws.source")} ↗
            </a>
          </div>
        </article>
      </div>
    </div>
  )
}
