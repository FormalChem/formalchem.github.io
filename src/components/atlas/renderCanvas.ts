import type { Lang } from "../../lib/types"
import { at, type StringKey } from "./i18n"
import { getPalette, rgba, repoColor, sectorColor, type Palette } from "./palette"
import {
  LEVEL_2_ZOOM,
  nodeTitle,
  nodeWorldRadius,
  paperTitle,
  conjectureTitle,
  taskTitleFor,
  planetHostIndex,
  planetRadius,
  planetScreenLayout,
  prStarPositions,
  worldToScreen,
  zoomLevel,
} from "./model"
import type { AtlasModel } from "./model"
import type {
  AtlasConjecture,
  AtlasGalaxy,
  AtlasPaper,
  AtlasTask,
  AtlasTheme,
  Camera,
  Hover,
  PlanetPos,
  PrInfo,
  Selection,
} from "./types"

const TAU = Math.PI * 2

export type RenderOptions = {
  model: AtlasModel
  camera: Camera
  width: number
  height: number
  theme: AtlasTheme
  lang: Lang
  selection: Selection | null
  hover: Hover | null
  showAllEdges: boolean
  showPrs: boolean
  prs: PrInfo[]
  time: number
  reducedMotion: boolean
  pins: Set<string>
}

type BgStar = {
  x: number
  y: number
  r: number
  phase: number
  speed: number
  bright: number
}

const BG_STARS: BgStar[] = (() => {
  let seed = 20261219
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  return Array.from({ length: 180 }, () => ({
    x: rand(),
    y: rand(),
    r: 0.4 + rand() * 1.1,
    phase: rand() * TAU,
    speed: 0.4 + rand() * 1.2,
    bright: 0.25 + rand() * 0.55,
  }))
})()

function uiFont(size: number, weight = 500): string {
  return `${weight} ${size}px Inter, ui-sans-serif, -apple-system, "Segoe UI", "PingFang SC", "Noto Sans SC", sans-serif`
}

function monoFont(size: number, weight = 500): string {
  return `${weight} ${size}px ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace`
}

function truncate(text: string, max: number): string {
  if (text.length <= max) return text
  return `${text.slice(0, Math.max(1, max - 1)).trimEnd()}…`
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.arcTo(x + w, y, x + w, y + h, rr)
  ctx.arcTo(x + w, y + h, x, y + h, rr)
  ctx.arcTo(x, y + h, x, y, rr)
  ctx.arcTo(x, y, x + w, y, rr)
  ctx.closePath()
}

function drawLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  opts: {
    font: string
    color: string
    halo: string
    align?: CanvasTextAlign
    baseline?: CanvasTextBaseline
    alpha?: number
  },
): void {
  ctx.save()
  ctx.font = opts.font
  ctx.textAlign = opts.align ?? "left"
  ctx.textBaseline = opts.baseline ?? "middle"
  ctx.globalAlpha = opts.alpha ?? 1
  ctx.lineJoin = "round"
  ctx.strokeStyle = opts.halo
  ctx.lineWidth = 3
  ctx.strokeText(text, x, y)
  ctx.fillStyle = opts.color
  ctx.fillText(text, x, y)
  ctx.restore()
}

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  size: number,
  color: string,
): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(-size, -size * 0.46)
  ctx.lineTo(-size, size * 0.46)
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
  ctx.restore()
}

function drawHighlightEdge(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  r1: number,
  x2: number,
  y2: number,
  r2: number,
  color: string,
  zoom: number,
): void {
  const dx = x2 - x1
  const dy = y2 - y1
  const dist = Math.hypot(dx, dy)
  if (dist < 2) return
  const ux = dx / dist
  const uy = dy / dist
  const startGap = Math.max(r1 + 2, 4)
  const endGap = Math.max(r2 + 6, 8)
  if (dist <= startGap + endGap + 2) return
  const sx = x1 + ux * startGap
  const sy = y1 + uy * startGap
  const ex = x2 - ux * endGap
  const ey = y2 - uy * endGap
  const angle = Math.atan2(uy, ux)
  ctx.save()
  ctx.lineCap = "round"
  ctx.strokeStyle = rgba(color, 0.22)
  ctx.lineWidth = Math.max(5, 4.5 + zoom * 0.35)
  ctx.beginPath()
  ctx.moveTo(sx, sy)
  ctx.lineTo(ex, ey)
  ctx.stroke()
  ctx.strokeStyle = rgba(color, 0.95)
  ctx.lineWidth = Math.max(1.8, Math.min(2.8, 1.6 + zoom * 0.22))
  ctx.beginPath()
  ctx.moveTo(sx, sy)
  ctx.lineTo(ex, ey)
  ctx.stroke()
  const head = Math.max(6, Math.min(9, 5.5 + zoom * 0.5))
  drawArrowHead(ctx, ex + ux * 5, ey + uy * 5, angle, head, color)
  if (dist > 110) {
    const mx = sx + (ex - sx) * 0.58
    const my = sy + (ey - sy) * 0.58
    drawArrowHead(ctx, mx, my, angle, head * 0.78, rgba(color, 0.9))
  }
  ctx.restore()
}

function drawSparkle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  alpha: number,
): void {
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.fillStyle = color
  const k = r * 0.2
  ctx.beginPath()
  ctx.moveTo(x, y - r)
  ctx.quadraticCurveTo(x + k, y - k, x + r, y)
  ctx.quadraticCurveTo(x + k, y + k, x, y + r)
  ctx.quadraticCurveTo(x - k, y + k, x - r, y)
  ctx.quadraticCurveTo(x - k, y - k, x, y - r)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const hasSpace = /\s/.test(text)
  const units = hasSpace ? text.split(/\s+/).filter(Boolean) : Array.from(text)
  const sep = hasSpace ? " " : ""
  const lines: string[] = []
  let line = ""
  const flush = () => {
    if (line) {
      lines.push(line)
      line = ""
    }
  }
  for (const unit of units) {
    const candidate = line ? `${line}${sep}${unit}` : unit
    if (ctx.measureText(candidate).width <= maxWidth) {
      line = candidate
      continue
    }
    flush()
    if (ctx.measureText(unit).width <= maxWidth) {
      line = unit
    } else {
      let chunk = ""
      for (const ch of Array.from(unit)) {
        if (chunk && ctx.measureText(chunk + ch).width > maxWidth) {
          lines.push(chunk)
          chunk = ch
        } else {
          chunk += ch
        }
      }
      line = chunk
    }
  }
  flush()
  if (lines.length > maxLines) {
    const trimmed = lines.slice(0, maxLines)
    trimmed[maxLines - 1] = `${trimmed[maxLines - 1].slice(0, -1)}…`
    return trimmed
  }
  return lines
}

function galaxyColor(pal: Palette, g: AtlasGalaxy): string {
  if (g.entries === 0) return pal.galaxyNeutral
  return g.chemlib_entries >= g.formalchem_entries ? pal.chemlib : pal.formalchem
}

function domainLabel(model: AtlasModel, lang: Lang, domain: string): string {
  const gi = model.galaxyByName.get(domain)
  if (gi === undefined) return domain
  const g = model.data.galaxies[gi]
  return lang === "zh" ? g.label_zh || g.label : g.label
}

function verdictText(lang: Lang, verdict: string): string {
  return verdict === "verified_faithful"
    ? at(lang, "verdict.faithful")
    : at(lang, "verdict.caveats")
}

function repoText(lang: Lang, repo: string): string {
  return repo === "chemlib" ? at(lang, "repo.chemlib") : at(lang, "repo.formalchem")
}

function difficultyText(lang: Lang, difficulty: string): string {
  const key = `difficulty.${difficulty}` as StringKey
  if (difficulty === "starter" || difficulty === "intermediate" || difficulty === "advanced") {
    return at(lang, key)
  }
  return difficulty
}

export function drawAtlas(ctx: CanvasRenderingContext2D, opts: RenderOptions): void {
  const { model, camera, width, height, theme, lang, selection, hover, showAllEdges } = opts
  if (width <= 0 || height <= 0) return
  const pal = getPalette(theme)
  const data = model.data
  const nodes = data.nodes
  const galaxies = data.galaxies
  const papers = data.papers
  const conjectures = data.conjectures
  const tasks = data.tasks
  const z = camera.zoom
  const level = zoomLevel(z)
  const t = opts.reducedMotion ? 0 : opts.time
  const haloColor = rgba(pal.bg, theme === "dark" ? 0.82 : 0.88)

  const selectionNodeIdx =
    selection && (selection.type === "node" || selection.type === "planet")
      ? model.nodeById.get(selection.id) ?? null
      : null
  const hoverNodeIdx = hover?.type === "node" ? hover.index : null
  const focusIdx = hoverNodeIdx ?? selectionNodeIdx
  const neighborSet = new Set<number>()
  const upstreamSet = new Set<number>()
  const downstreamSet = new Set<number>()
  if (focusIdx !== null) {
    neighborSet.add(focusIdx)
    for (const a of model.nodeUpstream[focusIdx] ?? []) {
      neighborSet.add(a)
      upstreamSet.add(a)
    }
    for (const b of model.nodeDownstream[focusIdx] ?? []) {
      neighborSet.add(b)
      downstreamSet.add(b)
    }
  }

  const selectedPaperIdx =
    selection?.type === "paper" ? model.paperById.get(selection.id) ?? null : null
  const selectedConjIdx =
    selection?.type === "conjecture" ? model.conjectureById.get(selection.id) ?? null : null
  const selectedTaskIdx =
    selection?.type === "task" ? model.taskById.get(selection.id) ?? null : null
  const selectedGalaxyIdx =
    selection?.type === "galaxy" ? model.galaxyByName.get(selection.id) ?? null : null
  const planetHost =
    level === 4 ? planetHostIndex(model, selection, camera, width, height) : null

  // ------------------------------------------------------------------
  // 1. Background
  // ------------------------------------------------------------------
  ctx.fillStyle = pal.bg
  ctx.fillRect(0, 0, width, height)
  if (theme === "dark") {
    const vg = ctx.createRadialGradient(
      width * 0.5,
      height * 0.46,
      0,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.72,
    )
    vg.addColorStop(0, "rgba(26, 42, 56, 0.38)")
    vg.addColorStop(1, "rgba(7, 11, 16, 0)")
    ctx.fillStyle = vg
    ctx.fillRect(0, 0, width, height)
  } else {
    const vg = ctx.createRadialGradient(
      width * 0.5,
      height * 0.45,
      0,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.75,
    )
    vg.addColorStop(0, "rgba(255, 255, 255, 0.55)")
    vg.addColorStop(1, "rgba(241, 239, 231, 0.25)")
    ctx.fillStyle = vg
    ctx.fillRect(0, 0, width, height)
  }

  for (const star of BG_STARS) {
    const tw = opts.reducedMotion
      ? 0.85
      : 0.65 + 0.35 * Math.sin(t * 0.001 * star.speed + star.phase)
    ctx.fillStyle =
      theme === "dark"
        ? rgba("#DCE8EE", star.bright * tw)
        : rgba("#1D272B", 0.07 * star.bright)
    ctx.beginPath()
    ctx.arc(star.x * width, star.y * height, star.r, 0, TAU)
    ctx.fill()
  }

  // Sector nebula glows.
  for (const sector of data.sectors) {
    const p = worldToScreen(sector.cx, sector.cy, camera, width, height)
    const radius = sector.r * z * 1.55
    if (radius < 8) continue
    if (p.x + radius < -30 || p.x - radius > width + 30) continue
    if (p.y + radius < -30 || p.y - radius > height + 30) continue
    const col = sectorColor(pal, sector.id)
    const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, radius)
    grad.addColorStop(0, rgba(col, theme === "dark" ? 0.22 : 0.13))
    grad.addColorStop(0.5, rgba(col, theme === "dark" ? 0.09 : 0.055))
    grad.addColorStop(1, rgba(col, 0))
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(p.x, p.y, radius, 0, TAU)
    ctx.fill()
  }

  if (level === 1) {
    const fade = Math.max(0, Math.min(1, (LEVEL_2_ZOOM - z) / 0.22))
    for (const sector of data.sectors) {
      const p = worldToScreen(sector.cx, sector.cy, camera, width, height)
      if (p.x < -140 || p.x > width + 140 || p.y < -40 || p.y > height + 40) continue
      const key = `group.${sector.id}` as StringKey
      if (sector.id === "foundations" || sector.id === "physical" || sector.id === "subdisciplines" || sector.id === "applied") {
        drawLabel(ctx, at(lang, key).toUpperCase(), p.x, p.y - 8, {
          font: monoFont(10.5, 600),
          color: pal.textMuted,
          halo: rgba(pal.bg, 0.65),
          align: "center",
          alpha: 0.62 * fade,
        })
      }
    }
  }

  // ------------------------------------------------------------------
  // 2. Galaxy discs
  // ------------------------------------------------------------------
  for (let gi = 0; gi < galaxies.length; gi += 1) {
    const g = galaxies[gi]
    const p = worldToScreen(g.x, g.y, camera, width, height)
    const radius = Math.max(g.r * z, 7)
    if (p.x + radius * 1.6 + 120 < 0 || p.x - radius * 1.6 - 120 > width) continue
    if (p.y + radius * 1.6 + 60 < 0 || p.y - radius * 1.6 - 60 > height) continue
    const col = galaxyColor(pal, g)
    const glowR = radius * 1.5
    const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, glowR)
    grad.addColorStop(0, rgba(col, theme === "dark" ? 0.18 : 0.14))
    grad.addColorStop(0.55, rgba(col, theme === "dark" ? 0.07 : 0.05))
    grad.addColorStop(1, rgba(col, 0))
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(p.x, p.y, glowR, 0, TAU)
    ctx.fill()
    ctx.strokeStyle = rgba(col, 0.34)
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(p.x, p.y, radius, 0, TAU)
    ctx.stroke()
    if (z < 1.8) {
      ctx.save()
      ctx.setLineDash([2, 5])
      ctx.strokeStyle = rgba(col, 0.18)
      ctx.beginPath()
      ctx.arc(p.x, p.y, radius * 0.82, 0, TAU)
      ctx.stroke()
      ctx.restore()
    }
    const isHover = hover?.type === "galaxy" && hover.index === gi
    const isSelected = selectedGalaxyIdx === gi
    if (isHover || isSelected) {
      ctx.save()
      ctx.strokeStyle = rgba(pal.selection, isSelected ? 0.85 : 0.5)
      ctx.lineWidth = isSelected ? 1.7 : 1.3
      ctx.beginPath()
      ctx.arc(p.x, p.y, radius + 5, 0, TAU)
      ctx.stroke()
      if (isSelected) {
        ctx.strokeStyle = rgba(col, 0.35)
        ctx.lineWidth = 5
        ctx.beginPath()
        ctx.arc(p.x, p.y, radius + 5, 0, TAU)
        ctx.stroke()
      }
      ctx.restore()
    }
  }

  // ------------------------------------------------------------------
  // 3. Macro dependency flows between galaxies (Level 1)
  // ------------------------------------------------------------------
  const flowFade =
    z < LEVEL_2_ZOOM
      ? 1
      : Math.max(0, 1 - (z - LEVEL_2_ZOOM) / 0.35)
  if (flowFade > 0.01) {
    for (const flow of model.flowPairs) {
      const gFrom = galaxies[flow.from]
      const gTo = galaxies[flow.to]
      if (!gFrom || !gTo) continue
      const a = worldToScreen(gFrom.x, gFrom.y, camera, width, height)
      const b = worldToScreen(gTo.x, gTo.y, camera, width, height)
      if (
        (a.x < -220 && b.x < -220) ||
        (a.x > width + 220 && b.x > width + 220) ||
        (a.y < -220 && b.y < -220) ||
        (a.y > height + 220 && b.y > height + 220)
      ) {
        continue
      }
      const dx = b.x - a.x
      const dy = b.y - a.y
      const dist = Math.hypot(dx, dy)
      const fromR = Math.max(gFrom.r * z, 7)
      const toR = Math.max(gTo.r * z, 7)
      if (dist <= fromR + toR + 10) continue
      const ux = dx / dist
      const uy = dy / dist
      const sx = a.x + ux * (fromR + 3)
      const sy = a.y + uy * (fromR + 3)
      const ex = b.x - ux * (toR + 6)
      const ey = b.y - uy * (toR + 6)
      const alpha = (0.11 + Math.min(0.22, flow.count * 0.008)) * flowFade
      ctx.save()
      ctx.strokeStyle = rgba(pal.edge, alpha)
      ctx.lineWidth = Math.max(0.6, Math.min(2, 0.5 + Math.log2(1 + flow.count) * 0.45))
      ctx.setLineDash([4, 5])
      ctx.lineDashOffset = opts.reducedMotion ? 0 : -t * 0.012
      ctx.beginPath()
      ctx.moveTo(sx, sy)
      ctx.lineTo(ex, ey)
      ctx.stroke()
      ctx.setLineDash([])
      drawArrowHead(
        ctx,
        ex,
        ey,
        Math.atan2(uy, ux),
        4.5,
        rgba(pal.edge, Math.min(0.45, alpha * 2.2)),
      )
      ctx.restore()
    }
  }

  // ------------------------------------------------------------------
  // 4. Background edges (Level 2+)
  // ------------------------------------------------------------------
  if (level >= 2 && showAllEdges) {
    const edgeFade = Math.max(0, Math.min(1, (z - LEVEL_2_ZOOM) / 0.25))
    ctx.save()
    for (const edge of data.edges) {
      const a = edge[0]
      const b = edge[1]
      const cross = edge[2] === 1
      if (focusIdx !== null && (a === focusIdx || b === focusIdx)) continue
      const na = nodes[a]
      const nb = nodes[b]
      if (!na || !nb) continue
      const pa = worldToScreen(na.x, na.y, camera, width, height)
      const pb = worldToScreen(nb.x, nb.y, camera, width, height)
      if (
        (pa.x < -24 && pb.x < -24) ||
        (pa.x > width + 24 && pb.x > width + 24) ||
        (pa.y < -24 && pb.y < -24) ||
        (pa.y > height + 24 && pb.y > height + 24)
      ) {
        continue
      }
      let alpha = (cross ? 0.16 : 0.09) * edgeFade
      if (focusIdx !== null) alpha *= 0.35
      if (level === 4) alpha *= 0.5
      ctx.strokeStyle = rgba(cross ? pal.crossEdge : pal.edge, alpha)
      ctx.lineWidth = cross ? 0.85 : 0.65
      if (cross) ctx.setLineDash([3, 4])
      ctx.beginPath()
      ctx.moveTo(pa.x, pa.y)
      ctx.lineTo(pb.x, pb.y)
      ctx.stroke()
      if (cross) ctx.setLineDash([])
    }
    ctx.restore()
  }

  // ------------------------------------------------------------------
  // 5. Topic stars (nodes)
  // ------------------------------------------------------------------
  if (level === 1) {
    for (let i = 0; i < nodes.length; i += 1) {
      const n = nodes[i]
      const p = worldToScreen(n.x, n.y, camera, width, height)
      if (p.x < -8 || p.x > width + 8 || p.y < -8 || p.y > height + 8) continue
      const col = repoColor(pal, n.repo)
      const r = Math.max(1, Math.min(3.2, nodeWorldRadius(n) * z * 0.9))
      const tw = opts.reducedMotion ? 0.85 : 0.55 + 0.35 * Math.sin(t * 0.002 + i * 1.37)
      ctx.fillStyle = rgba(col, 0.3 + 0.58 * tw)
      ctx.beginPath()
      ctx.arc(p.x, p.y, r, 0, TAU)
      ctx.fill()
    }
  } else {
    for (let i = 0; i < nodes.length; i += 1) {
      const n = nodes[i]
      const p = worldToScreen(n.x, n.y, camera, width, height)
      const r = nodeWorldRadius(n) * z
      const pad = r + 60
      if (p.x < -pad || p.x > width + pad || p.y < -pad || p.y > height + pad) continue
      let alpha = 1
      if (focusIdx !== null) {
        const related = neighborSet.has(i)
        if (!related) {
          if (level === 3) alpha = 0.16
          else if (level === 4) alpha = 0.08
          else alpha = 0.42
        } else if (level === 4 && i !== focusIdx) {
          alpha = 0.45
        }
      }
      const col = repoColor(pal, n.repo)
      ctx.save()
      ctx.globalAlpha = alpha
      if (r > 1.2) {
        ctx.fillStyle = rgba(col, 0.1)
        ctx.beginPath()
        ctx.arc(p.x, p.y, r * 2.2, 0, TAU)
        ctx.fill()
        ctx.fillStyle = rgba(col, 0.16)
        ctx.beginPath()
        ctx.arc(p.x, p.y, r * 1.45, 0, TAU)
        ctx.fill()
      }
      const coreR = Math.max(r, 1.4)
      ctx.fillStyle = col
      ctx.beginPath()
      ctx.arc(p.x, p.y, coreR, 0, TAU)
      ctx.fill()
      if (r > 4) {
        ctx.fillStyle = rgba("#FFFFFF", theme === "dark" ? 0.32 : 0.24)
        ctx.beginPath()
        ctx.arc(p.x - coreR * 0.28, p.y - coreR * 0.28, coreR * 0.28, 0, TAU)
        ctx.fill()
      }
      if (n.caveats_count > 0) {
        ctx.strokeStyle = pal.caveat
        ctx.lineWidth = Math.max(0.9, Math.min(1.8, r * 0.18))
        ctx.beginPath()
        ctx.arc(p.x, p.y, coreR + Math.max(2.4, r * 0.22), 0, TAU)
        ctx.stroke()
      }
      if (focusIdx !== null && i !== focusIdx) {
        if (upstreamSet.has(i)) {
          ctx.strokeStyle = pal.upstream
          ctx.lineWidth = 1.35
          ctx.beginPath()
          ctx.arc(p.x, p.y, coreR + 3.4, 0, TAU)
          ctx.stroke()
        } else if (downstreamSet.has(i)) {
          ctx.strokeStyle = pal.downstream
          ctx.lineWidth = 1.35
          ctx.beginPath()
          ctx.arc(p.x, p.y, coreR + 3.4, 0, TAU)
          ctx.stroke()
        }
      }
      if (opts.pins.has(`node:${n.id}`)) {
        drawSparkle(ctx, p.x + coreR + 5, p.y - coreR - 5, 3.4, pal.caveat, 0.95)
      }
      if (hover?.type === "node" && hover.index === i) {
        ctx.strokeStyle = rgba(pal.selection, 0.55)
        ctx.lineWidth = 1.4
        ctx.beginPath()
        ctx.arc(p.x, p.y, coreR + 4.6, 0, TAU)
        ctx.stroke()
      }
      if (selectionNodeIdx === i && (selection?.type === "node" || selection?.type === "planet")) {
        const pulse = opts.reducedMotion ? 0 : Math.sin(t * 0.004) * 1.4
        const ringR = coreR + 6 + pulse * 0.5
        ctx.strokeStyle = rgba(col, 0.35)
        ctx.lineWidth = 5
        ctx.beginPath()
        ctx.arc(p.x, p.y, ringR, 0, TAU)
        ctx.stroke()
        ctx.strokeStyle = pal.selection
        ctx.lineWidth = 1.8
        ctx.beginPath()
        ctx.arc(p.x, p.y, ringR, 0, TAU)
        ctx.stroke()
      }
      ctx.restore()
    }
  }

  // ------------------------------------------------------------------
  // 6. Highlighted dependency edges
  // ------------------------------------------------------------------
  if (focusIdx !== null && level >= 2) {
    const focus = nodes[focusIdx]
    const pf = worldToScreen(focus.x, focus.y, camera, width, height)
    const rf = nodeWorldRadius(focus) * z
    for (const a of model.nodeUpstream[focusIdx] ?? []) {
      const na = nodes[a]
      if (!na) continue
      const pa = worldToScreen(na.x, na.y, camera, width, height)
      if (pa.x < -200 && pf.x < -200) continue
      if (pa.x > width + 200 && pf.x > width + 200) continue
      drawHighlightEdge(
        ctx,
        pa.x,
        pa.y,
        nodeWorldRadius(na) * z,
        pf.x,
        pf.y,
        rf,
        pal.upstream,
        z,
      )
    }
    for (const b of model.nodeDownstream[focusIdx] ?? []) {
      const nb = nodes[b]
      if (!nb) continue
      const pb = worldToScreen(nb.x, nb.y, camera, width, height)
      if (pb.x < -200 && pf.x < -200) continue
      if (pb.x > width + 200 && pf.x > width + 200) continue
      drawHighlightEdge(
        ctx,
        pf.x,
        pf.y,
        rf,
        pb.x,
        pb.y,
        nodeWorldRadius(nb) * z,
        pal.downstream,
        z,
      )
    }
  }

  // ------------------------------------------------------------------
  // 7. Companion papers (diamonds)
  // ------------------------------------------------------------------
  for (let pi = 0; pi < papers.length; pi += 1) {
    const paper: AtlasPaper = papers[pi]
    const p = worldToScreen(paper.x, paper.y, camera, width, height)
    const highlighted = selectedPaperIdx === pi || (hover?.type === "paper" && hover.index === pi)
    const size = Math.max(6, Math.min(11, 5 + z * 2)) + (highlighted ? 1.5 : 0)
    if (p.x < -size - 80 || p.x > width + size + 80) continue
    if (p.y < -size - 80 || p.y > height + size + 80) continue
    if (highlighted) {
      for (const hi of model.paperHubTargets[pi] ?? []) {
        const hn = nodes[hi]
        if (!hn) continue
        const hp = worldToScreen(hn.x, hn.y, camera, width, height)
        ctx.save()
        ctx.strokeStyle = rgba(pal.paperLink, 0.8)
        ctx.lineWidth = 1.4
        ctx.setLineDash([4, 3])
        ctx.beginPath()
        ctx.moveTo(p.x, p.y)
        ctx.lineTo(hp.x, hp.y)
        ctx.stroke()
        ctx.setLineDash([])
        ctx.strokeStyle = rgba(pal.paperLink, 0.85)
        ctx.lineWidth = 1.2
        ctx.beginPath()
        ctx.arc(hp.x, hp.y, nodeWorldRadius(hn) * z + 4.5, 0, TAU)
        ctx.stroke()
        ctx.restore()
      }
    }
    ctx.save()
    if (highlighted) {
      ctx.fillStyle = rgba(pal.paper, 0.18)
      ctx.beginPath()
      ctx.arc(p.x, p.y, size * 2.4, 0, TAU)
      ctx.fill()
    }
    ctx.beginPath()
    ctx.moveTo(p.x, p.y - size)
    ctx.lineTo(p.x + size, p.y)
    ctx.lineTo(p.x, p.y + size)
    ctx.lineTo(p.x - size, p.y)
    ctx.closePath()
    ctx.fillStyle = pal.paper
    ctx.fill()
    ctx.strokeStyle = highlighted ? pal.selection : rgba(pal.bg, 0.9)
    ctx.lineWidth = highlighted ? 1.6 : 1.1
    ctx.stroke()
    ctx.restore()
    if (highlighted) {
      drawLabel(ctx, truncate(paperTitle(lang, paper), 44), p.x, p.y - size - 12, {
        font: uiFont(10.5, 700),
        color: pal.text,
        halo: haloColor,
        align: "center",
      })
    }
  }

  // ------------------------------------------------------------------
  // 8. Open conjectures and open tasks (dashed halos)
  // ------------------------------------------------------------------
  for (let ci = 0; ci < conjectures.length; ci += 1) {
    const c: AtlasConjecture = conjectures[ci]
    const p = worldToScreen(c.x, c.y, camera, width, height)
    const r = 8.5 + Math.min(2.5, z * 0.9)
    if (p.x < -r - 50 || p.x > width + r + 50 || p.y < -r - 50 || p.y > height + r + 50) continue
    const highlighted = selectedConjIdx === ci || (hover?.type === "conjecture" && hover.index === ci)
    ctx.save()
    if (highlighted) {
      ctx.fillStyle = rgba(pal.conjecture, 0.18)
      ctx.beginPath()
      ctx.arc(p.x, p.y, r * 2.1, 0, TAU)
      ctx.fill()
    }
    ctx.strokeStyle = pal.conjecture
    ctx.lineWidth = highlighted ? 1.9 : 1.3
    ctx.setLineDash([3, 3])
    ctx.lineDashOffset = opts.reducedMotion ? 0 : -t * 0.012
    ctx.beginPath()
    ctx.arc(p.x, p.y, r + (highlighted ? 2 : 0), 0, TAU)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.fillStyle = pal.conjecture
    ctx.beginPath()
    ctx.arc(p.x, p.y, 2.4, 0, TAU)
    ctx.fill()
    ctx.restore()
    if (highlighted) {
      drawLabel(ctx, truncate(conjectureTitle(lang, c), 44), p.x, p.y - r - 12, {
        font: uiFont(10.5, 700),
        color: pal.text,
        halo: haloColor,
        align: "center",
      })
    }
  }

  for (let ti = 0; ti < tasks.length; ti += 1) {
    const task: AtlasTask = tasks[ti]
    const p = worldToScreen(task.x, task.y, camera, width, height)
    const r = 9.2 + Math.min(2.5, z * 0.9)
    if (p.x < -r - 50 || p.x > width + r + 50 || p.y < -r - 50 || p.y > height + r + 50) continue
    const highlighted = selectedTaskIdx === ti || (hover?.type === "task" && hover.index === ti)
    ctx.save()
    if (highlighted) {
      ctx.fillStyle = rgba(pal.task, 0.18)
      ctx.beginPath()
      ctx.arc(p.x, p.y, r * 2.1, 0, TAU)
      ctx.fill()
    }
    ctx.strokeStyle = pal.task
    ctx.lineWidth = highlighted ? 1.9 : 1.3
    ctx.setLineDash([2, 3])
    ctx.lineDashOffset = opts.reducedMotion ? 0 : t * 0.012
    ctx.beginPath()
    ctx.arc(p.x, p.y, r + (highlighted ? 2 : 0), 0, TAU)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.fillStyle = pal.task
    ctx.beginPath()
    ctx.arc(p.x, p.y, 2.6, 0, TAU)
    ctx.fill()
    ctx.restore()
    if (highlighted) {
      drawLabel(ctx, truncate(taskTitleFor(lang, task), 44), p.x, p.y - r - 12, {
        font: uiFont(10.5, 700),
        color: pal.text,
        halo: haloColor,
        align: "center",
      })
    }
  }

  // ------------------------------------------------------------------
  // 9. Level 4: theorem planets orbiting the host star
  // ------------------------------------------------------------------
  if (planetHost !== null) {
    const host = nodes[planetHost]
    const hp = worldToScreen(host.x, host.y, camera, width, height)
    const hostR = nodeWorldRadius(host) * z
    const layout = planetScreenLayout(host, hostR)
    if (layout.length > 0) {
      const radii = Array.from(new Set(layout.map((item) => item.ringRadius))).sort(
        (a, b) => a - b,
      )
      ctx.save()
      for (const rr of radii) {
        ctx.strokeStyle = rgba(pal.orbit, 0.22)
        ctx.lineWidth = 0.8
        ctx.beginPath()
        ctx.arc(hp.x, hp.y, rr, 0, TAU)
        ctx.stroke()
      }
      ctx.restore()
      const pr = planetRadius(layout.length)
      const hoverFqn = hover?.type === "planet" ? hover.fqn : null
      const positioned: { pos: PlanetPos; x: number; y: number }[] = []
      for (const item of layout) {
        const x = hp.x + Math.cos(item.angle) * item.ringRadius
        const y = hp.y + Math.sin(item.angle) * item.ringRadius
        positioned.push({ pos: item, x, y })
        if (x < -20 || x > width + 20 || y < -20 || y > height + 20) continue
        const color = pal.planetColors[item.moduleIndex % pal.planetColors.length]
        const selectedPlanet =
          selection?.type === "planet" &&
          selection.id === host.id &&
          selection.fqn === item.fqn
        const hovered = hoverFqn === item.fqn
        if (selectedPlanet || hovered) {
          ctx.fillStyle = rgba(color, 0.22)
          ctx.beginPath()
          ctx.arc(x, y, pr * 3, 0, TAU)
          ctx.fill()
        }
        ctx.fillStyle = color
        ctx.beginPath()
        ctx.arc(x, y, pr + (selectedPlanet ? 1 : 0), 0, TAU)
        ctx.fill()
        ctx.strokeStyle =
          selectedPlanet || hovered ? pal.selection : rgba(pal.bg, 0.85)
        ctx.lineWidth = selectedPlanet ? 1.6 : 0.9
        ctx.stroke()
        if (selectedPlanet) {
          ctx.strokeStyle = rgba(pal.selection, 0.6)
          ctx.lineWidth = 1
          ctx.beginPath()
          ctx.arc(x, y, pr + 4.5, 0, TAU)
          ctx.stroke()
        }
      }
      const labelAll = layout.length <= 70
      const step = Math.max(1, Math.ceil(layout.length / 70))
      for (const item of positioned) {
        const { pos, x, y } = item
        const selectedPlanet =
          selection?.type === "planet" &&
          selection.id === host.id &&
          selection.fqn === pos.fqn
        const hovered = hoverFqn === pos.fqn
        if (!labelAll && !selectedPlanet && !hovered && pos.index % step !== 0) continue
        if (x < -10 || x > width + 10 || y < -10 || y > height + 10) continue
        const cos = Math.cos(pos.angle)
        const sin = Math.sin(pos.angle)
        const lx = x + cos * (pr + 4)
        const ly = y + sin * (pr + 4)
        drawLabel(ctx, truncate(pos.name, 24), lx, ly, {
          font: uiFont(9.5, selectedPlanet || hovered ? 700 : 500),
          color: selectedPlanet || hovered ? pal.text : pal.textMuted,
          halo: haloColor,
          align: cos >= 0 ? "left" : "right",
          alpha: selectedPlanet || hovered ? 1 : 0.84,
        })
      }
      drawLabel(ctx, truncate(nodeTitle(lang, host), 48), hp.x, hp.y - hostR - 20, {
        font: uiFont(13, 700),
        color: pal.text,
        halo: haloColor,
        align: "center",
      })
    }
  }

  // ------------------------------------------------------------------
  // 10. Node labels with greedy collision avoidance
  // ------------------------------------------------------------------
  if (level >= 2 && !(level === 4 && planetHost !== null)) {
    type Cand = { i: number; x: number; y: number; r: number; priority: number; alpha: number }
    const cands: Cand[] = []
    for (let i = 0; i < nodes.length; i += 1) {
      const n = nodes[i]
      const p = worldToScreen(n.x, n.y, camera, width, height)
      const r = nodeWorldRadius(n) * z
      if (p.x < -20 || p.x > width + 20 || p.y < -20 || p.y > height + 20) continue
      const isSelected = selectionNodeIdx === i
      const isHover = hover?.type === "node" && hover.index === i
      const related = focusIdx === null ? true : neighborSet.has(i)
      let include = false
      if (isSelected || isHover) include = true
      else if (level === 2) {
        include = focusIdx !== null ? related : r >= 3.2 && z >= 0.72
      } else if (level === 3) {
        include = focusIdx !== null ? related : r >= 4
      } else {
        include = r >= 5
      }
      if (!include) continue
      if (focusIdx !== null && !related && level >= 3) continue
      const alpha = focusIdx !== null && !related ? (level === 3 ? 0.2 : 0.12) : 1
      const priority = isSelected
        ? 1e9
        : isHover
          ? 9e8
          : focusIdx !== null && related
            ? 1e6 - i
            : n.out_deg * 1000 + n.theorems
      cands.push({ i, x: p.x, y: p.y, r, priority, alpha })
    }
    cands.sort((a, b) => b.priority - a.priority)
    const placed: { x1: number; y1: number; x2: number; y2: number }[] = []
    let drawn = 0
    ctx.save()
    for (const c of cands) {
      if (drawn >= 120) break
      const n = nodes[c.i]
      const text = truncate(nodeTitle(lang, n), 38)
      ctx.font = uiFont(10, 500)
      const tw = ctx.measureText(text).width
      const pad = 4
      let x = c.x + c.r + 6
      let align: CanvasTextAlign = "left"
      if (x + tw > width - 6) {
        x = c.x - c.r - 6
        align = "right"
      }
      const y = c.y + 1
      const box = {
        x1: align === "left" ? x - pad : x - tw - pad,
        x2: align === "left" ? x + tw + pad : x + pad,
        y1: y - 8,
        y2: y + 8,
      }
      if (box.x1 < -30 || box.x2 > width + 30) continue
      let overlap = false
      for (const b of placed) {
        if (box.x1 < b.x2 && box.x2 > b.x1 && box.y1 < b.y2 && box.y2 > b.y1) {
          overlap = true
          break
        }
      }
      if (overlap) continue
      placed.push(box)
      drawn += 1
      const isSelected = selectionNodeIdx === c.i
      const isHover = hover?.type === "node" && hover.index === c.i
      drawLabel(ctx, text, x, y, {
        font: uiFont(10, isSelected || isHover ? 700 : 500),
        color: isSelected || isHover ? pal.text : pal.textMuted,
        halo: haloColor,
        align,
        alpha: c.alpha * (isSelected || isHover ? 1 : 0.9),
      })
    }
    ctx.restore()
  }

  // ------------------------------------------------------------------
  // 11. Galaxy labels
  // ------------------------------------------------------------------
  for (let gi = 0; gi < galaxies.length; gi += 1) {
    const g = galaxies[gi]
    const p = worldToScreen(g.x, g.y, camera, width, height)
    const radius = Math.max(g.r * z, 7)
    if (p.x < -180 || p.x > width + 180 || p.y < -100 || p.y > height + 100) continue
    let alpha = 1
    let mainY = p.y + radius + 15
    if (level === 1) {
      mainY = Math.min(height - 30, p.y + radius + 15)
    } else if (level === 2) {
      alpha = Math.max(0.25, Math.min(0.95, (1.95 - z) / 0.7))
      mainY = p.y - radius - 13
      if (mainY < 26) mainY = p.y + radius + 14
    } else {
      alpha = 0.22
      mainY = p.y - radius - 11
    }
    if (alpha <= 0.02) continue
    const label = lang === "zh" ? g.label_zh || g.label : g.label
    drawLabel(ctx, label, p.x, mainY, {
      font: uiFont(level === 1 ? 12.5 : 11.5, 700),
      color: pal.text,
      halo: haloColor,
      align: "center",
      alpha,
    })
    if (level === 1) {
      const sub =
        lang === "zh"
          ? `${g.entries} 条目 · ${g.theorems} 定理`
          : `${g.entries} entries · ${g.theorems} theorems`
      drawLabel(ctx, sub, p.x, mainY + 14, {
        font: uiFont(9.5, 500),
        color: pal.textMuted,
        halo: haloColor,
        align: "center",
        alpha: alpha * 0.9,
      })
    }
  }

  // ------------------------------------------------------------------
  // 12. Live open PR sparkles along the right edge
  // ------------------------------------------------------------------
  if (opts.showPrs && opts.prs.length > 0) {
    const positions = prStarPositions(opts.prs.length, width, height)
    for (let i = 0; i < opts.prs.length; i += 1) {
      const pos = positions[i]
      if (!pos) continue
      const hovered = hover?.type === "pr" && hover.index === i
      const pulse = opts.reducedMotion
        ? 0.85
        : 0.72 + 0.28 * Math.sin(t * 0.003 + i * 1.1)
      const r = (hovered ? 10 : 7.5) * (0.86 + 0.14 * pulse)
      ctx.fillStyle = rgba(pal.pr, 0.14 * pulse)
      ctx.beginPath()
      ctx.arc(pos.x, pos.y, r * 2.6, 0, TAU)
      ctx.fill()
      drawSparkle(ctx, pos.x, pos.y, r, pal.pr, 0.82 + 0.18 * pulse)
      if (hovered) {
        ctx.strokeStyle = rgba(pal.selection, 0.6)
        ctx.lineWidth = 1.2
        ctx.beginPath()
        ctx.arc(pos.x, pos.y, r + 5, 0, TAU)
        ctx.stroke()
      }
    }
  }

  // ------------------------------------------------------------------
  // 13. Tooltip
  // ------------------------------------------------------------------
  if (hover) {
    drawTooltip(ctx, pal, hover, model, opts.prs, lang, width, height)
  }

}

function drawTooltip(
  ctx: CanvasRenderingContext2D,
  pal: Palette,
  hover: Hover,
  model: AtlasModel,
  prs: PrInfo[],
  lang: Lang,
  width: number,
  height: number,
): void {
  const data = model.data
  let title = ""
  let subtitle = ""
  if (hover.type === "galaxy") {
    const g = data.galaxies[hover.index]
    if (!g) return
    title = lang === "zh" ? g.label_zh || g.label : g.label
    subtitle =
      lang === "zh"
        ? `${g.entries} 条目 · ${g.theorems} 定理 · 无附加限定 ${g.faithful} / 附适用边界 ${g.caveats}`
        : `${g.entries} entries · ${g.theorems} theorems · ${g.faithful} faithful / ${g.caveats} caveats`
  } else if (hover.type === "node") {
    const n = data.nodes[hover.index]
    if (!n) return
    title = nodeTitle(lang, n)
    const parts = [
      domainLabel(model, lang, n.domain),
      repoText(lang, n.repo),
      `${n.theorems} ${at(lang, "hud.theorems")}`,
      verdictText(lang, n.verdict),
    ]
    if (n.caveats_count > 0) {
      parts.push(lang === "zh" ? `${n.caveats_count} 条适用边界` : `${n.caveats_count} caveats`)
    }
    subtitle = parts.join(" · ")
  } else if (hover.type === "planet") {
    const host = data.nodes[hover.nodeIndex]
    if (!host) return
    const short = hover.fqn.split(".").pop() ?? hover.fqn
    const mod = hover.fqn.slice(0, Math.max(0, hover.fqn.length - short.length - 1))
    title = short
    subtitle = `${mod} · ${nodeTitle(lang, host)}`
  } else if (hover.type === "paper") {
    const p = data.papers[hover.index]
    if (!p) return
    title = paperTitle(lang, p)
    const parts = [at(lang, "kind.paper"), domainLabel(model, lang, p.domain)]
    if (p.pages) parts.push(at(lang, "drawer.paperPages", { n: p.pages }))
    parts.push(`${p.theorems} ${at(lang, "hud.theorems")}`)
    subtitle = parts.join(" · ")
  } else if (hover.type === "conjecture") {
    const c = data.conjectures[hover.index]
    if (!c) return
    title = conjectureTitle(lang, c)
    subtitle = `${at(lang, "kind.conjecture")} · ${domainLabel(model, lang, c.domain)}`
  } else if (hover.type === "task") {
    const task = data.tasks[hover.index]
    if (!task) return
    title = taskTitleFor(lang, task)
    subtitle = `${at(lang, "kind.task")} · #${task.issue_number ?? "—"} · ${difficultyText(lang, task.difficulty)}`
  } else {
    const pr = prs[hover.index]
    if (!pr) return
    title = `#${pr.number} ${pr.title}`
    subtitle = `${pr.author}${pr.branch ? ` · ${pr.branch}` : ""} · ${at(lang, "pr.tooltip")}`
  }

  ctx.save()
  ctx.font = uiFont(11.5, 700)
  const maxW = 300
  const titleLines = wrapText(ctx, title, maxW - 22, 3)
  ctx.font = uiFont(10, 500)
  const subLines = subtitle ? wrapText(ctx, subtitle, maxW - 22, 2) : []
  const lineH = 15
  let contentW = 80
  ctx.font = uiFont(11.5, 700)
  for (const line of titleLines) contentW = Math.max(contentW, ctx.measureText(line).width)
  ctx.font = uiFont(10, 500)
  for (const line of subLines) contentW = Math.max(contentW, ctx.measureText(line).width)
  const boxW = Math.min(maxW, contentW + 24)
  const boxH =
    8 +
    titleLines.length * lineH +
    (subLines.length ? 4 + subLines.length * (lineH - 1) : 0) +
    8
  let x = hover.sx + 14
  let y = hover.sy + 14
  if (x + boxW > width - 8) x = hover.sx - boxW - 14
  if (x < 8) x = 8
  if (y + boxH > height - 8) y = hover.sy - boxH - 14
  if (y < 8) y = 8
  ctx.fillStyle = pal.panelBg
  ctx.strokeStyle = pal.panelBorder
  ctx.lineWidth = 1
  roundRectPath(ctx, x, y, boxW, boxH, 8)
  ctx.fill()
  ctx.stroke()
  ctx.textAlign = "left"
  ctx.textBaseline = "top"
  let ty = y + 8
  ctx.font = uiFont(11.5, 700)
  ctx.fillStyle = pal.text
  for (const line of titleLines) {
    ctx.fillText(line, x + 12, ty)
    ty += lineH
  }
  if (subLines.length) {
    ty += 4
    ctx.font = uiFont(10, 500)
    ctx.fillStyle = pal.textMuted
    for (const line of subLines) {
      ctx.fillText(line, x + 12, ty)
      ty += lineH - 1
    }
  }
  ctx.restore()
}

/** Export a small palette helper for the SVG exporter. */
export type { Palette }
