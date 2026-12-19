import { taskTitle } from "../../lib/taskTranslations"
import type { Lang } from "../../lib/types"
import type {
  AtlasData,
  AtlasNode,
  AtlasPaper,
  AtlasConjecture,
  AtlasTask,
  Camera,
  PlanetPos,
  Selection,
} from "./types"

export const LEVEL_2_ZOOM = 0.55
export const LEVEL_3_ZOOM = 1.8
export const LEVEL_4_ZOOM = 4.5
export const MIN_ZOOM = 0.1
export const MAX_ZOOM = 16
export const GALAXY_ZOOM = 1.15
export const NODE_ZOOM = 2.6
export const PLANET_ZOOM = 5.4
export const SATELLITE_ZOOM = 2.0
const UNIVERSE_MAX_ZOOM = 0.52

export type ZoomLevel = 1 | 2 | 3 | 4

export function zoomLevel(zoom: number): ZoomLevel {
  if (zoom < LEVEL_2_ZOOM) return 1
  if (zoom < LEVEL_3_ZOOM) return 2
  if (zoom < LEVEL_4_ZOOM) return 3
  return 4
}

export function clampZoom(zoom: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom))
}

export function nodeWorldRadius(node: AtlasNode): number {
  return 3.4 + 1.9 * Math.log2(1 + node.theorems) + 1.15 * Math.log2(1 + node.out_deg)
}

export function planetRadius(count: number): number {
  if (count > 120) return 3.4
  if (count > 60) return 3.8
  return 4.6
}

export function planetLayout(node: AtlasNode, baseRadius: number): PlanetPos[] {
  const items: { fqn: string; name: string; module: string; moduleIndex: number }[] = []
  const moduleIndex = new Map<string, number>()
  for (const block of node.decls) {
    let mi = moduleIndex.get(block.m)
    if (mi === undefined) {
      mi = moduleIndex.size
      moduleIndex.set(block.m, mi)
    }
    for (const name of block.n) {
      items.push({ fqn: `${block.m}.${name}`, name, module: block.m, moduleIndex: mi })
    }
  }
  const count = items.length
  if (count === 0) return []
  const multi = count > 40
  const ringCount = multi ? Math.ceil(count / 30) : 1
  const perRing = multi ? Math.ceil(count / ringCount) : count
  const singleRadius = baseRadius + (count > 18 ? (count - 18) * 1.5 : 0)
  const ringGap = 34
  return items.map((item, index) => {
    const ring = multi ? Math.floor(index / perRing) : 0
    const j = multi ? index % perRing : index
    const start = ring * perRing
    const inRing = multi ? Math.min(perRing, count - start) : count
    const ringRadius = multi ? baseRadius + ring * ringGap : singleRadius
    const step = Math.PI * 2 / Math.max(1, inRing)
    const angle = -Math.PI / 2 + j * step + (ring % 2 === 1 ? step / 2 : 0)
    return { ...item, angle, ring, ringRadius, index }
  })
}

export function planetScreenLayout(node: AtlasNode, hostScreenRadius: number): PlanetPos[] {
  const baseRadius = Math.max(88, hostScreenRadius + 40)
  return planetLayout(node, baseRadius)
}

export function worldToScreen(
  wx: number,
  wy: number,
  cam: Camera,
  width: number,
  height: number,
): { x: number; y: number } {
  return {
    x: (wx - cam.cx) * cam.zoom + width / 2,
    y: (wy - cam.cy) * cam.zoom + height / 2,
  }
}

export function screenToWorld(
  sx: number,
  sy: number,
  cam: Camera,
  width: number,
  height: number,
): { x: number; y: number } {
  return {
    x: (sx - width / 2) / cam.zoom + cam.cx,
    y: (sy - height / 2) / cam.zoom + cam.cy,
  }
}

export type DomainEdgeStats = { internal: number; cross: number }
export type FlowPair = { from: number; to: number; count: number }

export type AtlasModel = {
  data: AtlasData
  nodeById: Map<string, number>
  galaxyByName: Map<string, number>
  nodeUpstream: number[][]
  nodeDownstream: number[][]
  members: number[][]
  domainHubs: Map<string, number[]>
  domainEdgeStats: Map<string, DomainEdgeStats>
  flowPairs: FlowPair[]
  paperHubTargets: number[][]
  paperById: Map<string, number>
  conjectureById: Map<string, number>
  taskById: Map<string, number>
  nodeSearch: string[]
  galaxySearch: string[]
  paperSearch: string[]
  conjectureSearch: string[]
  taskSearch: string[]
  bounds: { minX: number; maxX: number; minY: number; maxY: number }
  totals: {
    nodes: number
    edges: number
    theorems: number
    faithful: number
    caveats: number
    papers: number
    conjectures: number
    tasks: number
    chemlib: number
    formalchem: number
  }
}

function searchBlob(parts: Array<string | number | null | undefined>): string {
  return parts
    .filter((p): p is string | number => p !== null && p !== undefined && p !== "")
    .join(" ")
    .toLowerCase()
}

export function buildModel(data: AtlasData): AtlasModel {
  const nodes = data.nodes
  const galaxies = data.galaxies
  const nodeById = new Map<string, number>()
  nodes.forEach((n, i) => nodeById.set(n.id, i))
  const galaxyByName = new Map<string, number>()
  galaxies.forEach((g, i) => galaxyByName.set(g.name, i))

  const nodeUpstream: number[][] = nodes.map(() => [])
  const nodeDownstream: number[][] = nodes.map(() => [])
  const domainEdgeStats = new Map<string, DomainEdgeStats>()
  for (const g of galaxies) domainEdgeStats.set(g.name, { internal: 0, cross: 0 })

  const flowCounts = new Map<string, number>()
  let validEdges = 0
  for (const edge of data.edges) {
    const a = edge[0]
    const b = edge[1]
    if (a < 0 || b < 0 || a >= nodes.length || b >= nodes.length) continue
    validEdges += 1
    nodeDownstream[a].push(b)
    nodeUpstream[b].push(a)
    const da = nodes[a].domain
    const db = nodes[b].domain
    if (da === db) {
      const stat = domainEdgeStats.get(da)
      if (stat) stat.internal += 1
    } else {
      const sa = domainEdgeStats.get(da)
      if (sa) sa.cross += 1
      const sb = domainEdgeStats.get(db)
      if (sb) sb.cross += 1
      const key = `${da}|${db}`
      flowCounts.set(key, (flowCounts.get(key) ?? 0) + 1)
    }
  }

  const flowPairs: FlowPair[] = []
  for (const [key, count] of flowCounts) {
    const [fromName, toName] = key.split("|")
    const from = galaxyByName.get(fromName)
    const to = galaxyByName.get(toName)
    if (from !== undefined && to !== undefined) flowPairs.push({ from, to, count })
  }
  flowPairs.sort((a, b) => b.count - a.count)

  const members: number[][] = galaxies.map(() => [])
  nodes.forEach((n, i) => {
    const gi = galaxyByName.get(n.domain)
    if (gi !== undefined) members[gi].push(i)
  })

  const domainHubs = new Map<string, number[]>()
  for (const g of galaxies) {
    const list = members[galaxyByName.get(g.name) ?? 0] ?? []
    domainHubs.set(
      g.name,
      list
        .slice()
        .sort(
          (a, b) =>
            nodes[b].out_deg - nodes[a].out_deg ||
            nodes[b].theorems - nodes[a].theorems ||
            nodes[a].id.localeCompare(nodes[b].id),
        ),
    )
  }

  const paperHubTargets = data.papers.map((p) => (domainHubs.get(p.domain) ?? []).slice(0, 3))

  const paperById = new Map<string, number>()
  data.papers.forEach((p, i) => paperById.set(p.id, i))
  const conjectureById = new Map<string, number>()
  data.conjectures.forEach((c, i) => conjectureById.set(c.id, i))
  const taskById = new Map<string, number>()
  data.tasks.forEach((t, i) => taskById.set(t.id, i))

  const nodeSearch = nodes.map((n) => {
    const g = galaxies[galaxyByName.get(n.domain) ?? -1]
    const declNames = n.decls.flatMap((b) => b.n)
    return searchBlob([
      n.id,
      n.title,
      n.title_zh,
      n.domain,
      g?.label,
      g?.label_zh,
      n.path,
      ...declNames,
    ])
  })
  const galaxySearch = galaxies.map((g) =>
    searchBlob([g.name, g.label, g.label_zh, g.monogram, g.group]),
  )
  const paperSearch = data.papers.map((p) =>
    searchBlob([p.id, p.title, p.title_zh, p.domain, p.entry_id]),
  )
  const conjectureSearch = data.conjectures.map((c) =>
    searchBlob([c.id, c.title, c.title_zh, c.domain, c.body, c.body_zh]),
  )
  const taskSearch = data.tasks.map((t) =>
    searchBlob([
      t.id,
      t.title,
      t.domain,
      t.mapped_domain,
      t.difficulty,
      t.issue_number,
      taskTitle("zh", t),
    ]),
  )

  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  const include = (x: number, y: number, pad: number) => {
    minX = Math.min(minX, x - pad)
    maxX = Math.max(maxX, x + pad)
    minY = Math.min(minY, y - pad)
    maxY = Math.max(maxY, y + pad)
  }
  for (const s of data.sectors) include(s.cx, s.cy, s.r * 0.85)
  for (const g of galaxies) include(g.x, g.y, g.r + 26)
  for (const n of nodes) include(n.x, n.y, nodeWorldRadius(n) + 14)
  for (const p of data.papers) include(p.x, p.y, 18)
  for (const c of data.conjectures) include(c.x, c.y, 18)
  for (const t of data.tasks) include(t.x, t.y, 18)
  if (!Number.isFinite(minX)) {
    minX = -950
    maxX = 950
    minY = -825
    maxY = 825
  }
  const bounds = { minX, maxX, minY, maxY }

  const totals = {
    nodes: nodes.length,
    edges: validEdges,
    theorems: nodes.reduce((sum, n) => sum + n.theorems, 0),
    faithful: nodes.filter((n) => n.verdict === "verified_faithful").length,
    caveats: nodes.filter((n) => n.verdict === "verified_with_caveats").length,
    papers: data.papers.length,
    conjectures: data.conjectures.length,
    tasks: data.tasks.length,
    chemlib: nodes.filter((n) => n.repo === "chemlib").length,
    formalchem: nodes.filter((n) => n.repo === "formalchem").length,
  }

  return {
    data,
    nodeById,
    galaxyByName,
    nodeUpstream,
    nodeDownstream,
    members,
    domainHubs,
    domainEdgeStats,
    flowPairs,
    paperHubTargets,
    paperById,
    conjectureById,
    taskById,
    nodeSearch,
    galaxySearch,
    paperSearch,
    conjectureSearch,
    taskSearch,
    bounds,
    totals,
  }
}

export function fitCamera(model: AtlasModel, width: number, height: number): Camera {
  const { minX, maxX, minY, maxY } = model.bounds
  const spanX = Math.max(1, maxX - minX)
  const spanY = Math.max(1, maxY - minY)
  const safeW = Math.max(200, width)
  const safeH = Math.max(200, height)
  const zoom = Math.min(safeW / (spanX * 1.08), safeH / (spanY * 1.1), UNIVERSE_MAX_ZOOM)
  return {
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    zoom: Math.max(MIN_ZOOM, zoom),
  }
}

export function cameraForSelection(model: AtlasModel, sel: Selection): Camera | null {
  if (sel.type === "galaxy") {
    const gi = model.galaxyByName.get(sel.id)
    if (gi === undefined) return null
    const g = model.data.galaxies[gi]
    return { cx: g.x, cy: g.y, zoom: GALAXY_ZOOM }
  }
  if (sel.type === "node" || sel.type === "planet") {
    const ni = model.nodeById.get(sel.id)
    if (ni === undefined) return null
    const n = model.data.nodes[ni]
    return { cx: n.x, cy: n.y, zoom: sel.type === "planet" ? PLANET_ZOOM : NODE_ZOOM }
  }
  if (sel.type === "paper") {
    const pi = model.paperById.get(sel.id)
    if (pi === undefined) return null
    const p = model.data.papers[pi]
    return { cx: p.x, cy: p.y, zoom: SATELLITE_ZOOM }
  }
  if (sel.type === "conjecture") {
    const ci = model.conjectureById.get(sel.id)
    if (ci === undefined) return null
    const c = model.data.conjectures[ci]
    return { cx: c.x, cy: c.y, zoom: SATELLITE_ZOOM }
  }
  const ti = model.taskById.get(sel.id)
  if (ti === undefined) return null
  const t = model.data.tasks[ti]
  return { cx: t.x, cy: t.y, zoom: SATELLITE_ZOOM }
}

export function serializeSelection(sel: Selection | null): string {
  if (!sel) return ""
  const params = new URLSearchParams()
  params.set("view", sel.type)
  params.set("id", sel.id)
  if (sel.type === "planet") params.set("fqn", sel.fqn)
  return params.toString()
}

export function parseSelection(hash: string, model: AtlasModel): Selection | null {
  const raw = hash.startsWith("#") ? hash.slice(1) : hash
  if (!raw) return null
  const params = new URLSearchParams(raw)
  const view = params.get("view")
  const id = params.get("id")
  if (!view || !id) return null
  if (view === "galaxy") return model.galaxyByName.has(id) ? { type: "galaxy", id } : null
  if (view === "node") return model.nodeById.has(id) ? { type: "node", id } : null
  if (view === "paper") return model.paperById.has(id) ? { type: "paper", id } : null
  if (view === "conjecture")
    return model.conjectureById.has(id) ? { type: "conjecture", id } : null
  if (view === "task") return model.taskById.has(id) ? { type: "task", id } : null
  if (view === "planet") {
    const fqn = params.get("fqn")
    const ni = model.nodeById.get(id)
    if (!fqn || ni === undefined) return null
    const node = model.data.nodes[ni]
    const exists = node.decls.some((block) =>
      block.n.some((name) => `${block.m}.${name}` === fqn),
    )
    return exists ? { type: "planet", id, fqn } : null
  }
  return null
}

export function planetHostIndex(
  model: AtlasModel,
  selection: Selection | null,
  camera: Camera,
  width: number,
  height: number,
): number | null {
  if (selection && (selection.type === "planet" || selection.type === "node")) {
    const idx = model.nodeById.get(selection.id)
    if (idx !== undefined && model.data.nodes[idx].decls.length > 0) return idx
  }
  if (camera.zoom < LEVEL_4_ZOOM) return null
  let best = -1
  let bestD = Infinity
  const nodes = model.data.nodes
  for (let i = 0; i < nodes.length; i += 1) {
    const n = nodes[i]
    const d = Math.hypot(n.x - camera.cx, n.y - camera.cy)
    if (d < bestD) {
      bestD = d
      best = i
    }
  }
  if (best < 0) return null
  const maxDist = (Math.max(width, height) / (2 * camera.zoom)) * 0.85
  return bestD <= maxDist ? best : null
}

export function prStarPositions(
  count: number,
  width: number,
  height: number,
): { x: number; y: number }[] {
  if (count <= 0) return []
  const top = 84
  const bottom = Math.min(210, Math.max(120, height * 0.3))
  const usable = Math.max(120, height - top - bottom)
  const perCol = Math.max(1, Math.min(8, Math.floor(usable / 36)))
  const positions: { x: number; y: number }[] = []
  for (let i = 0; i < count; i += 1) {
    const col = Math.floor(i / perCol)
    const row = i % perCol
    const rowsInCol = Math.min(perCol, count - col * perCol)
    const y = top + (usable * (row + 0.5)) / Math.max(1, rowsInCol)
    const x = Math.max(18, width - 24 - col * 26)
    positions.push({ x, y })
  }
  return positions
}

export function nodeTitle(lang: Lang, node: AtlasNode): string {
  if (lang === "zh") return node.title_zh || node.title
  return node.title
}

export function paperTitle(lang: Lang, paper: AtlasPaper): string {
  if (lang === "zh") return paper.title_zh || paper.title
  return paper.title
}

export function conjectureTitle(lang: Lang, conj: AtlasConjecture): string {
  if (lang === "zh") return conj.title_zh || conj.title
  return conj.title
}

export function taskTitleFor(lang: Lang, task: AtlasTask): string {
  return taskTitle(lang, task)
}

export function matchesQuery(blob: string, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const tokens = q.split(/\s+/).filter(Boolean)
  return tokens.every((token) => blob.includes(token))
}
