import { useMemo, useState } from "react"
import type { Lang } from "../lib/types"

export type GrowthSeriesPoint = {
  date: string
  commit: string
  entries: number
  theorems: number
  domains: number
}

interface Props {
  lang: Lang
  series: GrowthSeriesPoint[]
}

type MetricKey = "theorems" | "entries" | "domains"

const WIDTH = 820
const HEIGHT = 340
const PAD_LEFT = 56
const PAD_RIGHT = 22
const PAD_TOP = 24
const PAD_BOTTOM = 42
const PLOT_W = WIDTH - PAD_LEFT - PAD_RIGHT
const PLOT_H = HEIGHT - PAD_TOP - PAD_BOTTOM

const COPY = {
  en: {
    metrics: {
      theorems: { label: "Kernel-verified theorems", short: "Theorems" },
      entries: { label: "Proved chemistry entries", short: "Entries" },
      domains: { label: "Scientific domains covered", short: "Domains" },
    },
    date: "Date",
    commit: "Commit",
    delta: "Change",
    firstSnapshot: "First snapshot",
    noChange: "No change",
    caption:
      "Hover, tap, or focus the chart and use ← / → to inspect any of the historical snapshots. Values are replayed from git history.",
    aria: "Growth chart of FormalChem",
    points: "historical snapshots",
  },
  zh: {
    metrics: {
      theorems: { label: "已验算定理总数", short: "定理" },
      entries: { label: "已证化学主题条目", short: "条目" },
      domains: { label: "覆盖科学域", short: "科学域" },
    },
    date: "日期",
    commit: "Commit",
    delta: "增量",
    firstSnapshot: "首个快照",
    noChange: "无变化",
    caption:
      "悬停、点按图表或使用 ← / → 键查看任意历史快照。数据由 git 历史回放得到。",
    aria: "FormalChem 增长曲线",
    points: "个历史快照",
  },
} as const

function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-US").format(value)
}

function niceStep(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 0) return 1
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const normalized = raw / magnitude
  const candidates = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]
  const chosen = candidates.find((c) => c >= normalized) ?? 10
  return chosen * magnitude
}

export default function GrowthChart({ lang, series }: Props) {
  const c = COPY[lang]
  const [metric, setMetric] = useState<MetricKey>("theorems")
  const [activeIndex, setActiveIndex] = useState<number | null>(null)

  const safeSeries = series.length ? series : []
  const n = safeSeries.length

  const { yMax, ticks } = useMemo(() => {
    if (!n) return { yMax: 1, ticks: [0, 1] }
    const max = Math.max(...safeSeries.map((point) => point[metric]))
    const s = niceStep(Math.max(max, 1) / 4)
    const top = Math.max(s * Math.ceil(Math.max(max, 1) / s), s)
    const list: number[] = []
    for (let value = 0; value <= top + s * 0.001; value += s) list.push(value)
    return { yMax: top, ticks: list }
  }, [safeSeries, metric, n])

  const coords = useMemo(() => {
    if (!n) return [] as { x: number; y: number }[]
    return safeSeries.map((point, index) => {
      const x = n === 1 ? PAD_LEFT + PLOT_W / 2 : PAD_LEFT + (index / (n - 1)) * PLOT_W
      const value = point[metric]
      const y = PAD_TOP + PLOT_H - (value / yMax) * PLOT_H
      return { x, y }
    })
  }, [safeSeries, metric, yMax, n])

  const linePath = useMemo(() => {
    if (!coords.length) return ""
    return coords.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(" ")
  }, [coords])

  const areaPath = useMemo(() => {
    if (!coords.length) return ""
    const bottom = PAD_TOP + PLOT_H
    const first = coords[0]
    const last = coords[coords.length - 1]
    return `${linePath} L${last.x.toFixed(2)},${bottom.toFixed(2)} L${first.x.toFixed(2)},${bottom.toFixed(2)} Z`
  }, [coords, linePath])

  const xLabels = useMemo(() => {
    if (!n) return [] as { index: number; label: string }[]
    const indices = new Set<number>([0, Math.round((n - 1) * 0.25), Math.round((n - 1) * 0.5), Math.round((n - 1) * 0.75), n - 1])
    return [...indices]
      .sort((a, b) => a - b)
      .map((index) => ({ index, label: safeSeries[index].date.slice(5) }))
  }, [safeSeries, n])

  if (!n) {
    return (
      <div className="growth-chart">
        <p className="muted small">—</p>
      </div>
    )
  }

  const latest = safeSeries[n - 1]
  const active = activeIndex === null ? null : safeSeries[activeIndex]
  const activeCoord = activeIndex === null ? null : coords[activeIndex]
  const previous = activeIndex !== null && activeIndex > 0 ? safeSeries[activeIndex - 1] : null

  const metricKeys: MetricKey[] = ["theorems", "entries", "domains"]

  function indexFromClientX(svg: SVGSVGElement, clientX: number): number {
    const rect = svg.getBoundingClientRect()
    if (!rect.width) return 0
    const svgX = ((clientX - rect.left) / rect.width) * WIDTH
    const ratio = (svgX - PAD_LEFT) / PLOT_W
    const clamped = Math.min(1, Math.max(0, ratio))
    return Math.round(clamped * (n - 1))
  }

  const ariaText =
    active && activeIndex !== null
      ? `${c.aria}: ${active.date} ${active.commit}, ${c.metrics[metric].short} ${formatNumber(active[metric])}`
      : `${c.aria}: ${n} ${c.points}, ${c.metrics[metric].short} ${formatNumber(latest[metric])}`

  return (
    <div className="growth-chart">
      <div className="growth-metrics" role="group" aria-label={c.aria}>
        {metricKeys.map((key) => (
          <button
            key={key}
            type="button"
            className={`growth-metric-btn${metric === key ? " is-active" : ""}`}
            aria-pressed={metric === key}
            onClick={() => setMetric(key)}
          >
            <span>{c.metrics[key].label}</span>
            <span className="growth-metric-value">{formatNumber(latest[key])}</span>
          </button>
        ))}
      </div>

      <div className="growth-svg-wrap">
        <svg
          className="growth-svg"
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label={ariaText}
          tabIndex={0}
          onPointerMove={(event) => {
            setActiveIndex(indexFromClientX(event.currentTarget, event.clientX))
          }}
          onPointerDown={(event) => {
            setActiveIndex(indexFromClientX(event.currentTarget, event.clientX))
          }}
          onPointerLeave={(event) => {
            if (event.pointerType !== "touch") setActiveIndex(null)
          }}
          onFocus={() => {
            if (activeIndex === null) setActiveIndex(n - 1)
          }}
          onBlur={() => setActiveIndex(null)}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") {
              event.preventDefault()
              setActiveIndex((current) => Math.max(0, (current ?? n - 1) - 1))
            } else if (event.key === "ArrowRight") {
              event.preventDefault()
              setActiveIndex((current) => Math.min(n - 1, (current ?? n - 1) + 1))
            } else if (event.key === "Home") {
              event.preventDefault()
              setActiveIndex(0)
            } else if (event.key === "End") {
              event.preventDefault()
              setActiveIndex(n - 1)
            }
          }}
        >
          <defs>
            <linearGradient id="growth-area-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.22" />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {ticks.map((tick) => {
            const y = PAD_TOP + PLOT_H - (tick / yMax) * PLOT_H
            return (
              <g key={tick}>
                <line
                  className="growth-grid-line"
                  x1={PAD_LEFT}
                  x2={PAD_LEFT + PLOT_W}
                  y1={y}
                  y2={y}
                />
                <text className="growth-axis-text" x={PAD_LEFT - 8} y={y + 3} textAnchor="end">
                  {formatNumber(tick)}
                </text>
              </g>
            )
          })}

          <line
            className="growth-axis-line"
            x1={PAD_LEFT}
            x2={PAD_LEFT + PLOT_W}
            y1={PAD_TOP + PLOT_H}
            y2={PAD_TOP + PLOT_H}
          />

          {xLabels.map((item) => {
            const coord = coords[item.index]
            if (!coord) return null
            return (
              <text
                key={item.index}
                className="growth-axis-text"
                x={coord.x}
                y={PAD_TOP + PLOT_H + 20}
                textAnchor={item.index === 0 ? "start" : item.index === n - 1 ? "end" : "middle"}
              >
                {item.label}
              </text>
            )
          })}

          {areaPath && <path className="growth-area" d={areaPath} fill="url(#growth-area-fill)" />}
          {linePath && <path className="growth-line" d={linePath} />}

          {activeCoord && (
            <line
              className="growth-crosshair"
              x1={activeCoord.x}
              x2={activeCoord.x}
              y1={PAD_TOP}
              y2={PAD_TOP + PLOT_H}
            />
          )}

          {coords.map((coord, index) => (
            <circle
              key={`${safeSeries[index].commit}-${index}`}
              className={`growth-point${activeIndex === index ? " is-active" : ""}`}
              cx={coord.x}
              cy={coord.y}
              r={activeIndex === index ? 5 : 2.6}
            />
          ))}
        </svg>

        {active && activeCoord && activeIndex !== null && (
          <div
            className={`growth-tooltip${
              activeCoord.x > PAD_LEFT + PLOT_W * 0.82
                ? " is-right"
                : activeCoord.x < PAD_LEFT + PLOT_W * 0.18
                  ? " is-left"
                  : ""
            }`}
            style={{
              left: `${(activeCoord.x / WIDTH) * 100}%`,
              top: `${(activeCoord.y / HEIGHT) * 100}%`,
            }}
          >
            <div className="growth-tooltip-date">{active.date}</div>
            <div className="growth-tooltip-commit">#{active.commit}</div>
            <div className="growth-tooltip-row">
              <span>{c.metrics.theorems.short}</span>
              <strong>{formatNumber(active.theorems)}</strong>
            </div>
            <div className="growth-tooltip-row">
              <span>{c.metrics.entries.short}</span>
              <strong>{formatNumber(active.entries)}</strong>
            </div>
            <div className="growth-tooltip-row">
              <span>{c.metrics.domains.short}</span>
              <strong>{formatNumber(active.domains)}</strong>
            </div>
            <div className="growth-tooltip-row">
              <span>{c.delta}</span>
              {previous ? (
                (() => {
                  const diff = active[metric] - previous[metric]
                  const sign = diff > 0 ? "+" : ""
                  return (
                    <span className={`growth-tooltip-delta${diff < 0 ? " is-down" : ""}`}>
                      {diff === 0 ? c.noChange : `${sign}${formatNumber(diff)}`}
                    </span>
                  )
                })()
              ) : (
                <span className="growth-tooltip-delta">{c.firstSnapshot}</span>
              )}
            </div>
          </div>
        )}
      </div>

      <p className="growth-caption">
        {c.caption} ({n} {c.points} · {safeSeries[0].date} → {latest.date})
      </p>
    </div>
  )
}
