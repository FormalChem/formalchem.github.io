import * as React from "react"
import { Rich } from "../components/Rich"
import { useLang } from "../components/LangContext"
import { Chip } from "../components/ui/chip"
import { DATA } from "../lib/data"
import { fmt } from "../lib/utils"

type Metric = "theorems" | "entries"

const CHART_W = 760
const CHART_H = 260
const PAD = { top: 20, right: 24, bottom: 38, left: 54 } as const
const PLOT_W = CHART_W - PAD.left - PAD.right
const PLOT_H = CHART_H - PAD.top - PAD.bottom
const BASELINE_Y = PAD.top + PLOT_H
const MIN_X_TICK_GAP = 96

const NICE_STEPS = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10] as const

/** Pick a clean even ceiling so the 0%, 50%, and 100% Y-axis ticks are whole numbers. */
function niceCeiling(maxVal: number): number {
  if (maxVal <= 0) return 2
  const pow = 10 ** Math.floor(Math.log10(maxVal))
  const norm = maxVal / pow
  const step = NICE_STEPS.find((s) => s >= norm) ?? 10
  const raw = Math.ceil(step * pow)
  return raw % 2 === 0 ? raw : raw + 1
}

/** Deduplicate identical dates and enforce minimum horizontal spacing in viewBox coordinates. */
function pickXTickIndices(dates: readonly string[], xs: readonly number[]): number[] {
  const n = dates.length
  if (n === 0) return []
  const last = n - 1
  const indices: number[] = [0]
  const seen = new Set<string>([dates[0]])
  let lastPlacedX = xs[0]
  const hasDistinctEnd = dates[last] !== dates[0]

  for (let i = 1; i < last; i++) {
    const d = dates[i]
    if (seen.has(d)) continue
    if (hasDistinctEnd && d === dates[last]) continue
    if (xs[i] - lastPlacedX < MIN_X_TICK_GAP) continue
    if (hasDistinctEnd && xs[last] - xs[i] < MIN_X_TICK_GAP) continue
    indices.push(i)
    seen.add(d)
    lastPlacedX = xs[i]
  }

  if (hasDistinctEnd) {
    indices.push(last)
  }
  return indices
}

export function Growth() {
  const { t } = useLang()
  const series = DATA.growth ?? []
  const [metric, setMetric] = React.useState<Metric>("theorems")
  const [activeIndex, setActiveIndex] = React.useState<number>(() => Math.max(series.length - 1, 0))

  if (series.length < 2) return null

  const first = series[0]
  const latest = series[series.length - 1]
  const safeIndex = Math.min(Math.max(activeIndex, 0), series.length - 1)
  const active = series[safeIndex]

  const values = series.map((pt) => (metric === "theorems" ? pt.theorems : pt.entries))
  const maxVal = Math.max(...values)
  const yMax = niceCeiling(maxVal)
  const yTicks = [0, yMax / 2, yMax]

  const coords = series.map((pt, i) => {
    const x = PAD.left + (i / (series.length - 1)) * PLOT_W
    const val = values[i]
    const y = PAD.top + PLOT_H - (val / yMax) * PLOT_H
    return { x, y, val, pt }
  })

  const xTickIndices = pickXTickIndices(
    series.map((pt) => pt.date),
    coords.map((c) => c.x),
  )

  const linePoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ")
  const areaPoints = `${coords[0].x.toFixed(1)},${BASELINE_Y.toFixed(1)} ${linePoints} ${coords[coords.length - 1].x.toFixed(1)},${BASELINE_Y.toFixed(1)}`
  const activeCoord = coords[safeIndex]

  const metricLabel = t(metric === "theorems" ? "growth.metric.theorems" : "growth.metric.entries")
  const latestMetricValue = metric === "theorems" ? latest.theorems : latest.entries
  const activeReadout = t("growth.readout", {
    date: active.date,
    commit: active.commit,
    theorems: fmt(active.theorems),
    entries: fmt(active.entries),
    domains: fmt(active.domains),
  })
  const baseUrl = import.meta.env.BASE_URL

  return (
    <section className="band" id="growth">
      <div className="wrap">
        <div className="section-head">
          <h2>{t("growth.h2")}</h2>
          <p>
            <Rich text={t("growth.p")} />
          </p>
        </div>

        <dl className="growth-kpis">
          <div className="growth-kpi">
            <dt>{t("growth.kpi.theorems")}</dt>
            <dd>
              <strong>{fmt(latest.theorems)}</strong>
              <span className="growth-kpi-sub">
                {first.date} → {latest.date}
              </span>
            </dd>
          </div>
          <div className="growth-kpi">
            <dt>{t("growth.kpi.entries")}</dt>
            <dd>
              <strong>{fmt(latest.entries)}</strong>
            </dd>
          </div>
          <div className="growth-kpi">
            <dt>{t("growth.kpi.milestones")}</dt>
            <dd>
              <strong>{fmt(series.length)}</strong>
              <span className="growth-kpi-sub">
                <code>{latest.commit}</code>
              </span>
            </dd>
          </div>
        </dl>

        <div className="growth-chart-wrap">
          <div className="growth-chart-head">
            <div className="growth-toggle" role="group" aria-label={t("aria.growthMetric")}>
              <Chip active={metric === "theorems"} onClick={() => setMetric("theorems")}>
                {t("growth.metric.theorems")}
              </Chip>
              <Chip active={metric === "entries"} onClick={() => setMetric("entries")}>
                {t("growth.metric.entries")}
              </Chip>
            </div>

            <p className="growth-readout" aria-live="polite">
              <Rich text={activeReadout} />
            </p>
          </div>

          <div className="growth-svg-scroll">
            <svg
              className="growth-svg"
              viewBox={`0 0 ${CHART_W} ${CHART_H}`}
              role="img"
              aria-label={t("growth.chartLabel", {
                metric: metricLabel,
                start: first.date,
                end: latest.date,
                value: fmt(latestMetricValue),
              })}
            >
              {yTicks.map((tick) => {
                const y = PAD.top + PLOT_H - (tick / yMax) * PLOT_H
                return (
                  <g key={tick}>
                    <line
                      className="growth-gridline"
                      x1={PAD.left}
                      x2={CHART_W - PAD.right}
                      y1={y}
                      y2={y}
                      stroke="var(--line-soft)"
                      strokeWidth={1}
                      strokeDasharray={tick === 0 ? undefined : "3 3"}
                    />
                    <text
                      className="growth-axis-label"
                      x={PAD.left - 10}
                      y={y + 4}
                      textAnchor="end"
                      fill="var(--muted)"
                      fontSize="11"
                    >
                      {fmt(tick)}
                    </text>
                  </g>
                )
              })}

              {xTickIndices.map((idx) => {
                const c = coords[idx]
                const anchor = idx === 0 ? "start" : idx === series.length - 1 ? "end" : "middle"
                return (
                  <text
                    key={`${c.pt.date}-${idx}`}
                    className="growth-axis-label"
                    x={c.x}
                    y={CHART_H - 12}
                    textAnchor={anchor}
                    fill="var(--muted)"
                    fontSize="11"
                  >
                    {c.pt.date}
                  </text>
                )
              })}

              <polygon className="growth-area" points={areaPoints} fill="var(--accent-wash)" />
              <polyline
                className="growth-line"
                points={linePoints}
                fill="none"
                stroke="var(--accent)"
                strokeWidth={2.25}
                strokeLinejoin="round"
                strokeLinecap="round"
              />

              <line
                className="growth-cursor"
                x1={activeCoord.x}
                x2={activeCoord.x}
                y1={PAD.top}
                y2={BASELINE_Y}
                stroke="var(--line)"
                strokeWidth={1}
                strokeDasharray="2 3"
              />

              {coords.map((c, i) => {
                const isActive = i === safeIndex
                return (
                  <g
                    key={`${c.pt.commit}-${i}`}
                    className={isActive ? "growth-point is-active" : "growth-point"}
                    onMouseEnter={() => setActiveIndex(i)}
                    onClick={() => setActiveIndex(i)}
                  >
                    <circle cx={c.x} cy={c.y} r={10} fill="transparent" />
                    <circle
                      className="growth-dot"
                      cx={c.x}
                      cy={c.y}
                      r={isActive ? 5.5 : 3.5}
                      fill={isActive ? "var(--accent)" : "var(--sheet)"}
                      stroke="var(--accent)"
                      strokeWidth={2}
                    />
                  </g>
                )
              })}
            </svg>
          </div>

          <div className="growth-scrubber">
            <button
              type="button"
              className="growth-step-btn"
              aria-label={t("growth.prev")}
              disabled={safeIndex <= 0}
              onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
            >
              <span aria-hidden="true">←</span>
            </button>
            <input
              type="range"
              className="growth-range"
              min={0}
              max={series.length - 1}
              step={1}
              value={safeIndex}
              aria-label={t("growth.scrubberLabel")}
              aria-valuetext={activeReadout}
              onChange={(e) => setActiveIndex(Number(e.target.value))}
            />
            <button
              type="button"
              className="growth-step-btn"
              aria-label={t("growth.next")}
              disabled={safeIndex >= series.length - 1}
              onClick={() => setActiveIndex((i) => Math.min(series.length - 1, i + 1))}
            >
              <span aria-hidden="true">→</span>
            </button>
          </div>
        </div>

        <div className="growth-downloads">
          <span className="growth-data-label">{t("growth.dataLabel")}</span>
          <div className="growth-data-links">
            <a
              className="resource-link"
              href={`${baseUrl}data/library-summary.json`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <code>library-summary.json</code> <span aria-hidden="true">↗</span>
            </a>
            <a
              className="resource-link"
              href={`${baseUrl}data/growth.json`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <code>growth.json</code> <span aria-hidden="true">↗</span>
            </a>
          </div>
        </div>
      </div>
    </section>
  )
}
