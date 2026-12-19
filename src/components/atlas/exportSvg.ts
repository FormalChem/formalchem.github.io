import {
  nodeWorldRadius,
  planetHostIndex,
  planetRadius,
  planetScreenLayout,
  prStarPositions,
  taskTitleFor,
  worldToScreen,
  zoomLevel,
} from "./model"
import type { AtlasModel } from "./model"
import type { Camera, PrInfo, Selection } from "./types"

export type SvgExportOptions = {
  model: AtlasModel
  camera: Camera
  width: number
  height: number
  theme: "dark" | "light"
  lang: "en" | "zh"
  selection: Selection | null
  showAllEdges: boolean
  showPrs: boolean
  prs: PrInfo[]
}

function esc(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
}

function num(v: number): string {
  if (!Number.isFinite(v)) return "0"
  return (Math.round(v * 10) / 10).toString()
}

function truncate(text: string, max: number): string {
  if (text.length <= max) return text
  return `${text.slice(0, Math.max(1, max - 1)).trimEnd()}…`
}

function textWidth(text: string): number {
  let w = 0
  for (const ch of text) w += ch.charCodeAt(0) > 255 ? 10 : 5.7
  return w
}

function galaxyLabel(lang: "en" | "zh", label: string, labelZh: string): string {
  return lang === "zh" ? labelZh || label : label
}

function arrow(
  x1: number,
  y1: number,
  r1: number,
  x2: number,
  y2: number,
  r2: number,
  color: string,
  width: number,
  zoom: number,
): string {
  const dx = x2 - x1
  const dy = y2 - y1
  const dist = Math.hypot(dx, dy)
  if (dist < 2) return ""
  const ux = dx / dist
  const uy = dy / dist
  const startGap = Math.max(r1 + 2, 4)
  const endGap = Math.max(r2 + 6, 8)
  if (dist <= startGap + endGap + 2) return ""
  const sx = x1 + ux * startGap
  const sy = y1 + uy * startGap
  const ex = x2 - ux * endGap
  const ey = y2 - uy * endGap
  const angle = Math.atan2(uy, ux)
  const head = Math.max(6, Math.min(9, 5.5 + zoom * 0.5))
  const tipX = ex + ux * 5
  const tipY = ey + uy * 5
  const bx = tipX - Math.cos(angle) * head
  const by = tipY - Math.sin(angle) * head
  const px = -Math.sin(angle) * head * 0.46
  const py = Math.cos(angle) * head * 0.46
  const parts = [
    `<line x1="${num(sx)}" y1="${num(sy)}" x2="${num(ex)}" y2="${num(ey)}" stroke="${color}" stroke-width="${num(width)}" stroke-linecap="round" opacity="0.95"/>`,
    `<polygon points="${num(tipX)},${num(tipY)} ${num(bx + px)},${num(by + py)} ${num(bx - px)},${num(by - py)}" fill="${color}"/>`,
  ]
  if (dist > 110) {
    const mx = sx + (ex - sx) * 0.58
    const my = sy + (ey - sy) * 0.58
    const mh = head * 0.78
    const mbx = mx - Math.cos(angle) * mh
    const mby = my - Math.sin(angle) * mh
    const mpx = -Math.sin(angle) * mh * 0.46
    const mpy = Math.cos(angle) * mh * 0.46
    parts.push(
      `<polygon points="${num(mx)},${num(my)} ${num(mbx + mpx)},${num(mby + mpy)} ${num(mbx - mpx)},${num(mby - mpy)}" fill="${color}" opacity="0.9"/>`,
    )
  }
  return parts.join("")
}

export function buildAtlasSvg(opts: SvgExportOptions): string {
  const { model, camera, width, height, theme, lang, selection } = opts
  const data = model.data
  const nodes = data.nodes
  const galaxies = data.galaxies
  const z = camera.zoom
  const level = zoomLevel(z)
  const dark = theme === "dark"
  const bg = dark ? "#0B1016" : "#FAF9F5"
  const ink = dark ? "#E9F1F3" : "#1D272B"
  const muted = dark ? "#93A4AD" : "#5E625B"
  const chemlib = dark ? "#4FD1B5" : "#0E7C6B"
  const formalchem = dark ? "#E5B869" : "#B57A1E"
  const caveat = dark ? "#F2B85A" : "#C98A1B"
  const upstream = dark ? "#63C7F5" : "#1F7FB8"
  const downstream = dark ? "#F0B45A" : "#C47E12"
  const edgeCol = dark ? "#9AB6C4" : "#6F7F89"
  const crossCol = dark ? "#9AA7FF" : "#5E6DB8"
  const paperCol = dark ? "#CBB8FF" : "#7C63C9"
  const conjCol = dark ? "#E8B25E" : "#B57A1E"
  const taskCol = dark ? "#5FE0A0" : "#1F9A63"
  const prCol = dark ? "#FF8FC7" : "#D64B92"
  const sectorCols: Record<string, string> = dark
    ? {
        foundations: "#2E8C82",
        physical: "#3A6EA8",
        subdisciplines: "#7B5EA7",
        applied: "#7A8F4A",
      }
    : {
        foundations: "#2A8A7E",
        physical: "#3D72B0",
        subdisciplines: "#7A5CB0",
        applied: "#6E8A3C",
      }
  const planetColors = dark
    ? ["#4FD1B5", "#E5B869", "#63C7F5", "#CBB8FF", "#5FE0A0", "#F2B85A", "#FF8FC7"]
    : ["#0E7C6B", "#B57A1E", "#1F7FB8", "#7C63C9", "#1F9A63", "#C98A1B", "#D64B92"]
  const fontFamily =
    "Inter, ui-sans-serif, -apple-system, 'Segoe UI', 'PingFang SC', 'Noto Sans SC', sans-serif"

  const out: string[] = []
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${num(width)}" height="${num(height)}" viewBox="0 0 ${num(width)} ${num(height)}" font-family="${fontFamily}">`,
  )
  out.push("<defs>")
  for (const sector of data.sectors) {
    const col = sectorCols[sector.id] ?? edgeCol
    out.push(
      `<radialGradient id="neb-${esc(sector.id)}"><stop offset="0" stop-color="${col}" stop-opacity="${dark ? 0.22 : 0.13}"/><stop offset="0.5" stop-color="${col}" stop-opacity="${dark ? 0.09 : 0.055}"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></radialGradient>`,
    )
  }
  out.push("</defs>")
  out.push(`<rect width="${num(width)}" height="${num(height)}" fill="${bg}"/>`)

  for (const sector of data.sectors) {
    const p = worldToScreen(sector.cx, sector.cy, camera, width, height)
    const radius = sector.r * z * 1.55
    if (radius < 8) continue
    out.push(
      `<circle cx="${num(p.x)}" cy="${num(p.y)}" r="${num(radius)}" fill="url(#neb-${esc(sector.id)})"/>`,
    )
  }

  const selectionNodeIdx =
    selection && (selection.type === "node" || selection.type === "planet")
      ? model.nodeById.get(selection.id) ?? null
      : null
  const neighborSet = new Set<number>()
  const upstreamSet = new Set<number>()
  const downstreamSet = new Set<number>()
  if (selectionNodeIdx !== null) {
    neighborSet.add(selectionNodeIdx)
    for (const a of model.nodeUpstream[selectionNodeIdx] ?? []) {
      neighborSet.add(a)
      upstreamSet.add(a)
    }
    for (const b of model.nodeDownstream[selectionNodeIdx] ?? []) {
      neighborSet.add(b)
      downstreamSet.add(b)
    }
  }
  const selectedPaperIdx =
    selection?.type === "paper" ? model.paperById.get(selection.id) ?? null : null
  const selectedGalaxyIdx =
    selection?.type === "galaxy" ? model.galaxyByName.get(selection.id) ?? null : null

  // Galaxy discs.
  for (let gi = 0; gi < galaxies.length; gi += 1) {
    const g = galaxies[gi]
    const p = worldToScreen(g.x, g.y, camera, width, height)
    const radius = Math.max(g.r * z, 7)
    if (p.x + radius * 1.6 + 120 < 0 || p.x - radius * 1.6 - 120 > width) continue
    if (p.y + radius * 1.6 + 60 < 0 || p.y - radius * 1.6 - 60 > height) continue
    const col =
      g.entries === 0 ? (dark ? "#7D8E9A" : "#7D8A8C") : g.chemlib_entries >= g.formalchem_entries ? chemlib : formalchem
    out.push(
      `<circle cx="${num(p.x)}" cy="${num(p.y)}" r="${num(radius * 1.5)}" fill="${col}" opacity="${dark ? 0.13 : 0.1}"/>`,
    )
    out.push(
      `<circle cx="${num(p.x)}" cy="${num(p.y)}" r="${num(radius)}" fill="none" stroke="${col}" stroke-opacity="0.45" stroke-width="1"/>`,
    )
    if (selectedGalaxyIdx === gi) {
      out.push(
        `<circle cx="${num(p.x)}" cy="${num(p.y)}" r="${num(radius + 5)}" fill="none" stroke="${ink}" stroke-width="1.7" opacity="0.85"/>`,
      )
    }
  }

  // Macro flows.
  if (z < 0.8) {
    const fade = z < 0.55 ? 1 : Math.max(0, 1 - (z - 0.55) / 0.25)
    for (const flow of model.flowPairs) {
      const gFrom = galaxies[flow.from]
      const gTo = galaxies[flow.to]
      if (!gFrom || !gTo) continue
      const a = worldToScreen(gFrom.x, gFrom.y, camera, width, height)
      const b = worldToScreen(gTo.x, gTo.y, camera, width, height)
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
      const alpha = (0.11 + Math.min(0.22, flow.count * 0.008)) * fade
      const w = Math.max(0.6, Math.min(2, 0.5 + Math.log2(1 + flow.count) * 0.45))
      out.push(
        `<line x1="${num(sx)}" y1="${num(sy)}" x2="${num(ex)}" y2="${num(ey)}" stroke="${edgeCol}" stroke-width="${num(w)}" stroke-dasharray="4 5" opacity="${num(alpha)}"/>`,
      )
      const angle = Math.atan2(uy, ux)
      const tipX = ex
      const tipY = ey
      const bx = tipX - Math.cos(angle) * 4.5
      const by = tipY - Math.sin(angle) * 4.5
      const px = -Math.sin(angle) * 2.1
      const py = Math.cos(angle) * 2.1
      out.push(
        `<polygon points="${num(tipX)},${num(tipY)} ${num(bx + px)},${num(by + py)} ${num(bx - px)},${num(by - py)}" fill="${edgeCol}" opacity="${num(Math.min(0.45, alpha * 2.2))}"/>`,
      )
    }
  }

  // Background edges.
  if (level >= 2 && opts.showAllEdges) {
    const fade = Math.max(0, Math.min(1, (z - 0.55) / 0.25))
    for (const edge of data.edges) {
      const a = edge[0]
      const b = edge[1]
      const cross = edge[2] === 1
      if (selectionNodeIdx !== null && (a === selectionNodeIdx || b === selectionNodeIdx)) continue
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
      let alpha = (cross ? 0.16 : 0.09) * fade
      if (selectionNodeIdx !== null) alpha *= 0.35
      if (level === 4) alpha *= 0.5
      out.push(
        `<line x1="${num(pa.x)}" y1="${num(pa.y)}" x2="${num(pb.x)}" y2="${num(pb.y)}" stroke="${cross ? crossCol : edgeCol}" stroke-width="${cross ? 0.85 : 0.65}"${cross ? ' stroke-dasharray="3 4"' : ""} opacity="${num(alpha)}"/>`,
      )
    }
  }

  // Nodes.
  for (let i = 0; i < nodes.length; i += 1) {
    const n = nodes[i]
    const p = worldToScreen(n.x, n.y, camera, width, height)
    const r = nodeWorldRadius(n) * z
    if (level === 1) {
      if (p.x < -8 || p.x > width + 8 || p.y < -8 || p.y > height + 8) continue
      const col = n.repo === "chemlib" ? chemlib : formalchem
      const radius = Math.max(1, Math.min(3.2, r * 0.9))
      out.push(
        `<circle cx="${num(p.x)}" cy="${num(p.y)}" r="${num(radius)}" fill="${col}" opacity="0.8"/>`,
      )
      continue
    }
    if (p.x < -r - 60 || p.x > width + r + 60 || p.y < -r - 60 || p.y > height + r + 60) continue
    let alpha = 1
    if (selectionNodeIdx !== null) {
      const related = neighborSet.has(i)
      if (!related) alpha = level === 3 ? 0.16 : level === 4 ? 0.08 : 0.42
      else if (level === 4 && i !== selectionNodeIdx) alpha = 0.45
    }
    const col = n.repo === "chemlib" ? chemlib : formalchem
    const coreR = Math.max(r, 1.4)
    if (r > 1.2) {
      out.push(
        `<circle cx="${num(p.x)}" cy="${num(p.y)}" r="${num(r * 2.2)}" fill="${col}" opacity="${num(0.1 * alpha)}"/>`,
      )
      out.push(
        `<circle cx="${num(p.x)}" cy="${num(p.y)}" r="${num(r * 1.45)}" fill="${col}" opacity="${num(0.16 * alpha)}"/>`,
      )
    }
    out.push(
      `<circle cx="${num(p.x)}" cy="${num(p.y)}" r="${num(coreR)}" fill="${col}" opacity="${num(alpha)}"/>`,
    )
    if (n.caveats_count > 0) {
      out.push(
        `<circle cx="${num(p.x)}" cy="${num(p.y)}" r="${num(coreR + Math.max(2.4, r * 0.22))}" fill="none" stroke="${caveat}" stroke-width="${num(Math.max(0.9, Math.min(1.8, r * 0.18)))}" opacity="${num(alpha)}"/>`,
      )
    }
    if (selectionNodeIdx !== null && i !== selectionNodeIdx) {
      if (upstreamSet.has(i)) {
        out.push(
          `<circle cx="${num(p.x)}" cy="${num(p.y)}" r="${num(coreR + 3.4)}" fill="none" stroke="${upstream}" stroke-width="1.35" opacity="${num(alpha)}"/>`,
        )
      } else if (downstreamSet.has(i)) {
        out.push(
          `<circle cx="${num(p.x)}" cy="${num(p.y)}" r="${num(coreR + 3.4)}" fill="none" stroke="${downstream}" stroke-width="1.35" opacity="${num(alpha)}"/>`,
        )
      }
    }
    if (selectionNodeIdx === i) {
      out.push(
        `<circle cx="${num(p.x)}" cy="${num(p.y)}" r="${num(coreR + 6)}" fill="none" stroke="${col}" stroke-width="5" opacity="0.35"/>`,
      )
      out.push(
        `<circle cx="${num(p.x)}" cy="${num(p.y)}" r="${num(coreR + 6)}" fill="none" stroke="${ink}" stroke-width="1.8"/>`,
      )
    }
  }

  // Highlighted edges.
  if (selectionNodeIdx !== null && level >= 2) {
    const focus = nodes[selectionNodeIdx]
    const pf = worldToScreen(focus.x, focus.y, camera, width, height)
    const rf = nodeWorldRadius(focus) * z
    for (const a of model.nodeUpstream[selectionNodeIdx] ?? []) {
      const na = nodes[a]
      if (!na) continue
      const pa = worldToScreen(na.x, na.y, camera, width, height)
      out.push(
        arrow(pa.x, pa.y, nodeWorldRadius(na) * z, pf.x, pf.y, rf, upstream, Math.max(1.8, Math.min(2.8, 1.6 + z * 0.22)), z),
      )
    }
    for (const b of model.nodeDownstream[selectionNodeIdx] ?? []) {
      const nb = nodes[b]
      if (!nb) continue
      const pb = worldToScreen(nb.x, nb.y, camera, width, height)
      out.push(
        arrow(pf.x, pf.y, rf, pb.x, pb.y, nodeWorldRadius(nb) * z, downstream, Math.max(1.8, Math.min(2.8, 1.6 + z * 0.22)), z),
      )
    }
  }

  // Papers.
  for (let pi = 0; pi < data.papers.length; pi += 1) {
    const paper = data.papers[pi]
    const p = worldToScreen(paper.x, paper.y, camera, width, height)
    const highlighted = selectedPaperIdx === pi
    const size = Math.max(6, Math.min(11, 5 + z * 2)) + (highlighted ? 1.5 : 0)
    if (p.x < -size - 80 || p.x > width + size + 80) continue
    if (p.y < -size - 80 || p.y > height + size + 80) continue
    if (highlighted) {
      for (const hi of model.paperHubTargets[pi] ?? []) {
        const hn = nodes[hi]
        if (!hn) continue
        const hp = worldToScreen(hn.x, hn.y, camera, width, height)
        out.push(
          `<line x1="${num(p.x)}" y1="${num(p.y)}" x2="${num(hp.x)}" y2="${num(hp.y)}" stroke="${paperCol}" stroke-width="1.4" stroke-dasharray="4 3" opacity="0.8"/>`,
        )
        out.push(
          `<circle cx="${num(hp.x)}" cy="${num(hp.y)}" r="${num(nodeWorldRadius(hn) * z + 4.5)}" fill="none" stroke="${paperCol}" stroke-width="1.2" opacity="0.85"/>`,
        )
      }
    }
    if (highlighted) {
      out.push(
        `<circle cx="${num(p.x)}" cy="${num(p.y)}" r="${num(size * 2.4)}" fill="${paperCol}" opacity="0.18"/>`,
      )
    }
    out.push(
      `<polygon points="${num(p.x)},${num(p.y - size)} ${num(p.x + size)},${num(p.y)} ${num(p.x)},${num(p.y + size)} ${num(p.x - size)},${num(p.y)}" fill="${paperCol}" stroke="${highlighted ? ink : bg}" stroke-width="${highlighted ? 1.6 : 1.1}"/>`,
    )
  }

  // Conjectures & tasks.
  for (let ci = 0; ci < data.conjectures.length; ci += 1) {
    const c = data.conjectures[ci]
    const p = worldToScreen(c.x, c.y, camera, width, height)
    const r = 8.5 + Math.min(2.5, z * 0.9)
    if (p.x < -r - 50 || p.x > width + r + 50 || p.y < -r - 50 || p.y > height + r + 50) continue
    out.push(
      `<circle cx="${num(p.x)}" cy="${num(p.y)}" r="${num(r)}" fill="none" stroke="${conjCol}" stroke-width="1.3" stroke-dasharray="3 3"/>`,
    )
    out.push(
      `<circle cx="${num(p.x)}" cy="${num(p.y)}" r="2.4" fill="${conjCol}"/>`,
    )
    void c
  }
  for (let ti = 0; ti < data.tasks.length; ti += 1) {
    const task = data.tasks[ti]
    const p = worldToScreen(task.x, task.y, camera, width, height)
    const r = 9.2 + Math.min(2.5, z * 0.9)
    if (p.x < -r - 50 || p.x > width + r + 50 || p.y < -r - 50 || p.y > height + r + 50) continue
    out.push(
      `<circle cx="${num(p.x)}" cy="${num(p.y)}" r="${num(r)}" fill="none" stroke="${taskCol}" stroke-width="1.3" stroke-dasharray="2 3"/>`,
    )
    out.push(
      `<circle cx="${num(p.x)}" cy="${num(p.y)}" r="2.6" fill="${taskCol}"/>`,
    )
  }

  // Planets (Level 4).
  const hostIdx = level === 4 ? planetHostIndex(model, selection, camera, width, height) : null
  if (hostIdx !== null) {
    const host = nodes[hostIdx]
    const hp = worldToScreen(host.x, host.y, camera, width, height)
    const hostR = nodeWorldRadius(host) * z
    const layout = planetScreenLayout(host, hostR)
    if (layout.length > 0) {
      const radii = Array.from(new Set(layout.map((item) => item.ringRadius))).sort((a, b) => a - b)
      for (const rr of radii) {
        out.push(
          `<circle cx="${num(hp.x)}" cy="${num(hp.y)}" r="${num(rr)}" fill="none" stroke="${edgeCol}" stroke-width="0.8" opacity="0.22"/>`,
        )
      }
      const pr = planetRadius(layout.length)
      for (const item of layout) {
        const x = hp.x + Math.cos(item.angle) * item.ringRadius
        const y = hp.y + Math.sin(item.angle) * item.ringRadius
        const color = planetColors[item.moduleIndex % planetColors.length]
        const selected =
          selection?.type === "planet" && selection.id === host.id && selection.fqn === item.fqn
        out.push(
          `<circle cx="${num(x)}" cy="${num(y)}" r="${num(pr + (selected ? 1 : 0))}" fill="${color}" stroke="${selected ? ink : bg}" stroke-width="${selected ? 1.6 : 0.9}"/>`,
        )
      }
    }
  }

  // Node labels (greedy collision avoidance, same rules as canvas).
  if (level >= 2 && !(level === 4 && hostIdx !== null)) {
    const cands: { i: number; x: number; y: number; r: number; priority: number; alpha: number }[] = []
    for (let i = 0; i < nodes.length; i += 1) {
      const n = nodes[i]
      const p = worldToScreen(n.x, n.y, camera, width, height)
      const r = nodeWorldRadius(n) * z
      if (p.x < -20 || p.x > width + 20 || p.y < -20 || p.y > height + 20) continue
      const isSelected = selectionNodeIdx === i
      const related = selectionNodeIdx === null ? true : neighborSet.has(i)
      let include = false
      if (isSelected) include = true
      else if (level === 2) include = selectionNodeIdx !== null ? related : r >= 3.2 && z >= 0.72
      else if (level === 3) include = selectionNodeIdx !== null ? related : r >= 4
      else include = r >= 5
      if (!include) continue
      if (selectionNodeIdx !== null && !related && level >= 3) continue
      const alpha = selectionNodeIdx !== null && !related ? (level === 3 ? 0.2 : 0.12) : 1
      const priority = isSelected
        ? 1e9
        : selectionNodeIdx !== null && related
          ? 1e6 - i
          : n.out_deg * 1000 + n.theorems
      cands.push({ i, x: p.x, y: p.y, r, priority, alpha })
    }
    cands.sort((a, b) => b.priority - a.priority)
    const placed: { x1: number; y1: number; x2: number; y2: number }[] = []
    let drawn = 0
    for (const c of cands) {
      if (drawn >= 120) break
      const n = nodes[c.i]
      const text = truncate(lang === "zh" ? n.title_zh || n.title : n.title, 38)
      const tw = textWidth(text)
      let x = c.x + c.r + 6
      let anchor = "start"
      if (x + tw > width - 6) {
        x = c.x - c.r - 6
        anchor = "end"
      }
      const y = c.y + 4
      const box = {
        x1: anchor === "start" ? x - 4 : x - tw - 4,
        x2: anchor === "start" ? x + tw + 4 : x + 4,
        y1: y - 9,
        y2: y + 4,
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
      out.push(
        `<text x="${num(x)}" y="${num(y)}" font-size="10" font-weight="${selectionNodeIdx === c.i ? 700 : 500}" fill="${selectionNodeIdx === c.i ? ink : muted}" text-anchor="${anchor}" opacity="${num(c.alpha)}" paint-order="stroke" stroke="${bg}" stroke-width="3" stroke-linejoin="round">${esc(text)}</text>`,
      )
    }
  }

  // Galaxy labels.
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
    const label = galaxyLabel(lang, g.label, g.label_zh)
    out.push(
      `<text x="${num(p.x)}" y="${num(mainY)}" font-size="${level === 1 ? 12.5 : 11.5}" font-weight="700" fill="${ink}" text-anchor="middle" opacity="${num(alpha)}" paint-order="stroke" stroke="${bg}" stroke-width="3" stroke-linejoin="round">${esc(label)}</text>`,
    )
    if (level === 1) {
      const sub =
        lang === "zh"
          ? `${g.entries} 条目 · ${g.theorems} 定理`
          : `${g.entries} entries · ${g.theorems} theorems`
      out.push(
        `<text x="${num(p.x)}" y="${num(mainY + 14)}" font-size="9.5" fill="${muted}" text-anchor="middle" opacity="${num(alpha * 0.9)}" paint-order="stroke" stroke="${bg}" stroke-width="3" stroke-linejoin="round">${esc(sub)}</text>`,
      )
    }
  }

  // Planet labels & host label.
  if (hostIdx !== null) {
    const host = nodes[hostIdx]
    const hp = worldToScreen(host.x, host.y, camera, width, height)
    const hostR = nodeWorldRadius(host) * z
    const layout = planetScreenLayout(host, hostR)
    if (layout.length > 0) {
      const pr = planetRadius(layout.length)
      const labelAll = layout.length <= 70
      const step = Math.max(1, Math.ceil(layout.length / 70))
      for (const item of layout) {
        const x = hp.x + Math.cos(item.angle) * item.ringRadius
        const y = hp.y + Math.sin(item.angle) * item.ringRadius
        if (x < -10 || x > width + 10 || y < -10 || y > height + 10) continue
        const selected =
          selection?.type === "planet" && selection.id === host.id && selection.fqn === item.fqn
        if (!labelAll && !selected && item.index % step !== 0) continue
        const cos = Math.cos(item.angle)
        const sin = Math.sin(item.angle)
        const lx = x + cos * (pr + 4)
        const ly = y + sin * (pr + 4)
        out.push(
          `<text x="${num(lx)}" y="${num(ly)}" font-size="9.5" font-weight="${selected ? 700 : 500}" fill="${selected ? ink : muted}" text-anchor="${cos >= 0 ? "start" : "end"}" dominant-baseline="middle" paint-order="stroke" stroke="${bg}" stroke-width="3" stroke-linejoin="round">${esc(truncate(item.name, 24))}</text>`,
        )
      }
      out.push(
        `<text x="${num(hp.x)}" y="${num(hp.y - hostR - 20)}" font-size="13" font-weight="700" fill="${ink}" text-anchor="middle" paint-order="stroke" stroke="${bg}" stroke-width="3" stroke-linejoin="round">${esc(truncate(lang === "zh" ? host.title_zh || host.title : host.title, 48))}</text>`,
      )
    }
  }

  // PR sparkles.
  if (opts.showPrs && opts.prs.length > 0) {
    const positions = prStarPositions(opts.prs.length, width, height)
    for (let i = 0; i < positions.length; i += 1) {
      const pos = positions[i]
      const r = 7.5
      const k = r * 0.2
      out.push(
        `<circle cx="${num(pos.x)}" cy="${num(pos.y)}" r="${num(r * 2.4)}" fill="${prCol}" opacity="0.14"/>`,
      )
      out.push(
        `<path d="M ${num(pos.x)} ${num(pos.y - r)} Q ${num(pos.x + k)} ${num(pos.y - k)} ${num(pos.x + r)} ${num(pos.y)} Q ${num(pos.x + k)} ${num(pos.y + k)} ${num(pos.x)} ${num(pos.y + r)} Q ${num(pos.x - k)} ${num(pos.y + k)} ${num(pos.x - r)} ${num(pos.y)} Q ${num(pos.x - k)} ${num(pos.y - k)} ${num(pos.x)} ${num(pos.y - r)} Z" fill="${prCol}"/>`,
      )
    }
  }

  // Legend and header.
  const context =
    selection?.type === "galaxy"
      ? galaxyLabel(lang, data.galaxies[model.galaxyByName.get(selection.id) ?? 0]?.label ?? selection.id, data.galaxies[model.galaxyByName.get(selection.id) ?? 0]?.label_zh ?? "")
      : selection?.type === "node" || selection?.type === "planet"
        ? (() => {
            const n = nodes[model.nodeById.get(selection.id) ?? 0]
            return n ? (lang === "zh" ? n.title_zh || n.title : n.title) : selection.id
          })()
        : selection?.type === "paper"
          ? (() => {
              const p = data.papers[model.paperById.get(selection.id) ?? 0]
              return p ? (lang === "zh" ? p.title_zh || p.title : p.title) : selection.id
            })()
          : selection?.type === "conjecture"
            ? (() => {
                const c = data.conjectures[model.conjectureById.get(selection.id) ?? 0]
                return c ? (lang === "zh" ? c.title_zh || c.title : c.title) : selection.id
              })()
            : selection?.type === "task"
              ? (() => {
                  const task = data.tasks[model.taskById.get(selection.id) ?? 0]
                  return task ? taskTitleFor(lang, task) : selection.id
                })()
              : lang === "zh"
                ? "化学宇宙"
                : "Chemical Universe"
  const headerTitle = lang === "zh" ? "FormalChem 化学知识宇宙星图" : "FormalChem Chemical Knowledge Universe"
  out.push(
    `<text x="20" y="30" font-size="14" font-weight="700" fill="${ink}" paint-order="stroke" stroke="${bg}" stroke-width="4" stroke-linejoin="round">${esc(headerTitle)}</text>`,
  )
  out.push(
    `<text x="20" y="48" font-size="10.5" fill="${muted}" paint-order="stroke" stroke="${bg}" stroke-width="3" stroke-linejoin="round">${esc(truncate(context, 70))} · ${esc(data.stats.nodes.toString())} ${esc(lang === "zh" ? "主题" : "topics")} · ${esc(data.stats.theorems.toLocaleString("en-US"))} ${esc(lang === "zh" ? "定理" : "theorems")}</text>`,
  )

  const legendItems: { kind: string; label: string }[] = [
    { kind: "chemlib", label: lang === "zh" ? "chemlib 核星体" : "chemlib core star" },
    { kind: "formalchem", label: lang === "zh" ? "FormalChem 星体" : "FormalChem star" },
    { kind: "caveats", label: lang === "zh" ? "附 caveats 外环" : "caveats ring" },
    { kind: "paper", label: lang === "zh" ? "伴随论文菱形" : "companion paper" },
    { kind: "conjecture", label: lang === "zh" ? "开放猜想光环" : "open conjecture" },
    { kind: "task", label: lang === "zh" ? "开放任务光环" : "open task" },
    { kind: "upstream", label: lang === "zh" ? "上游依赖（青蓝箭头）" : "upstream dependency" },
    { kind: "downstream", label: lang === "zh" ? "下游衍生（金琥珀箭头）" : "downstream derivative" },
    { kind: "cross", label: lang === "zh" ? "跨学科边" : "cross-domain edge" },
    { kind: "paperLink", label: lang === "zh" ? "论文依赖线" : "paper dependency link" },
  ]
  if (opts.showPrs && opts.prs.length > 0) {
    legendItems.push({ kind: "pr", label: lang === "zh" ? "开放 PR 闪烁星" : "open PR sparkle" })
  }
  const rowH = 17
  const legendW = 232
  const legendH = 30 + legendItems.length * rowH + 8
  const lx = 16
  const ly = Math.max(60, height - legendH - 16)
  out.push(
    `<rect x="${num(lx)}" y="${num(ly)}" width="${legendW}" height="${num(legendH)}" rx="8" fill="${dark ? "rgba(12,19,27,0.9)" : "rgba(250,249,245,0.94)"}" stroke="${dark ? "rgba(255,255,255,0.18)" : "rgba(18,20,23,0.2)"}" stroke-width="1"/>`,
  )
  out.push(
    `<text x="${num(lx + 12)}" y="${num(ly + 18)}" font-size="10.5" font-weight="700" fill="${ink}" letter-spacing="0.06em">${esc(lang === "zh" ? "图例" : "LEGEND")}</text>`,
  )
  legendItems.forEach((item, idx) => {
    const y = ly + 28 + idx * rowH + 6
    const cx = lx + 20
    if (item.kind === "chemlib" || item.kind === "formalchem") {
      const col = item.kind === "chemlib" ? chemlib : formalchem
      out.push(`<circle cx="${num(cx)}" cy="${num(y)}" r="4.5" fill="${col}"/>`)
    } else if (item.kind === "caveats") {
      out.push(`<circle cx="${num(cx)}" cy="${num(y)}" r="4.5" fill="${chemlib}"/>`)
      out.push(
        `<circle cx="${num(cx)}" cy="${num(y)}" r="7" fill="none" stroke="${caveat}" stroke-width="1.2"/>`,
      )
    } else if (item.kind === "paper") {
      out.push(
        `<polygon points="${num(cx)},${num(y - 5)} ${num(cx + 5)},${num(y)} ${num(cx)},${num(y + 5)} ${num(cx - 5)},${num(y)}" fill="${paperCol}"/>`,
      )
    } else if (item.kind === "conjecture") {
      out.push(
        `<circle cx="${num(cx)}" cy="${num(y)}" r="5" fill="none" stroke="${conjCol}" stroke-width="1.2" stroke-dasharray="2 2"/>`,
      )
    } else if (item.kind === "task") {
      out.push(
        `<circle cx="${num(cx)}" cy="${num(y)}" r="5" fill="none" stroke="${taskCol}" stroke-width="1.2" stroke-dasharray="2 2"/>`,
      )
    } else if (item.kind === "pr") {
      out.push(`<circle cx="${num(cx)}" cy="${num(y)}" r="4" fill="${prCol}"/>`)
    } else if (item.kind === "upstream" || item.kind === "downstream") {
      const col = item.kind === "upstream" ? upstream : downstream
      out.push(
        `<line x1="${num(cx - 8)}" y1="${num(y)}" x2="${num(cx + 4)}" y2="${num(y)}" stroke="${col}" stroke-width="2"/>`,
      )
      out.push(
        `<polygon points="${num(cx + 8)},${num(y)} ${num(cx + 2)},${num(y - 3)} ${num(cx + 2)},${num(y + 3)}" fill="${col}"/>`,
      )
    } else if (item.kind === "cross") {
      out.push(
        `<line x1="${num(cx - 8)}" y1="${num(y)}" x2="${num(cx + 8)}" y2="${num(y)}" stroke="${crossCol}" stroke-width="1.2" stroke-dasharray="3 3"/>`,
      )
    } else {
      out.push(
        `<line x1="${num(cx - 8)}" y1="${num(y)}" x2="${num(cx + 8)}" y2="${num(y)}" stroke="${paperCol}" stroke-width="1.4" stroke-dasharray="4 3"/>`,
      )
    }
    out.push(
      `<text x="${num(lx + 38)}" y="${num(y + 3.5)}" font-size="10" fill="${ink}">${esc(item.label)}</text>`,
    )
  })

  out.push("</svg>")
  return out.join("\n")
}
