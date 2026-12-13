import { useLang } from "../components/LangContext"
import { DATA, SHOW_OPEN_CONJECTURES } from "../lib/data"
import type { RoadmapTier } from "../lib/types"
import { fmt } from "../lib/utils"

function rangeText(pair: [number, number] | null | undefined): string {
  if (!pair) return "—"
  return `${fmt(pair[0])}–${fmt(pair[1])}`
}

export function Roadmap() {
  const { t } = useLang()
  const s = DATA.stats
  const auditedOpenConjectures = (DATA.entries || []).filter(
    (e) => e.board === "conjectures",
  ).length
  const provedConjectures = (DATA.entries || []).filter(
    (e) => e.kind === "conjecture" && e.proved,
  ).length
  const openProblems = (DATA.conjectures || []).length + auditedOpenConjectures

  // Only two of the three tiers can be measured against today's numbers: the
  // open-problem tier is a count, not a floor to climb.
  const measured: Record<string, { theorems?: number; modules?: number; conjectures?: number }> = {
    tier1: { theorems: s.theorems, modules: s.entries },
    tier2: { theorems: s.theorems, modules: s.entries },
    tier3: { conjectures: openProblems },
  }

  return (
    <section className="wrap section" id="roadmap">
      <div className="section-head">
        <h2>{t("road.h2")}</h2>
        <p>{t("road.p")}</p>
      </div>

      <div className="roadmap-grid">
        {DATA.roadmap.map((tier: RoadmapTier) => {
          const facts: React.ReactNode[] = []
          if (tier.modules) {
            facts.push(
              <span key="modules">
                <b>{rangeText(tier.modules)}</b> {t("road.modules")}
              </span>,
            )
          }
          if (tier.theorems) {
            facts.push(
              <span key="theorems">
                <b>{rangeText(tier.theorems)}</b> {t("road.theorems")}
              </span>,
            )
          }
          if (tier.conjectures) {
            facts.push(
              <span key="conjectures">
                <b>{rangeText(tier.conjectures)}</b> {t("road.conjectures")}
              </span>,
            )
          }
          if (tier.per_domain) {
            facts.push(
              <span key="perdomain">
                <b>{rangeText(tier.per_domain)}</b> {t("road.perDomain")}
              </span>,
            )
          }

          const now = measured[tier.id] || {}
          const currentLine = tier.conjectures
            ? SHOW_OPEN_CONJECTURES
              ? t("road.nowConjectures", { n: fmt(now.conjectures || 0) })
              : t("road.nowConjecturesTracked", {
                  proved: fmt(provedConjectures),
                  open: fmt(auditedOpenConjectures),
                })
            : t("road.nowTheorems", {
                theorems: fmt(now.theorems || 0),
                modules: fmt(now.modules || 0),
              })

          const pct =
            tier.theorems && now.theorems
              ? Math.min(100, (now.theorems / tier.theorems[0]) * 100)
              : null

          return (
            <article className="tier-card" key={tier.id}>
              <span className="tier-idx">{t(`road.${tier.id}.tag`)}</span>
              <h3>{t(`road.${tier.id}.h`)}</h3>
              <p className="tier-desc">{t(`road.${tier.id}.p`)}</p>
              <p className="tier-facts">{facts}</p>
              {pct !== null && (
                <div
                  className="bar"
                  role="img"
                  aria-label={t("road.bar", { pct: pct.toFixed(1) })}
                >
                  <i style={{ width: `${pct.toFixed(1)}%` }} />
                </div>
              )}
              <p className="tier-now">{currentLine}</p>
            </article>
          )
        })}
      </div>

      <p className="road-note">{t("road.note", { commit: DATA.source_commit })}</p>
    </section>
  )
}
