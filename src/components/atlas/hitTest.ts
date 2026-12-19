import {
  LEVEL_4_ZOOM,
  nodeWorldRadius,
  planetHostIndex,
  planetRadius,
  planetScreenLayout,
  prStarPositions,
  worldToScreen,
} from "./model"
import type { AtlasModel } from "./model"
import type { Camera, Hover, PrInfo, Selection } from "./types"

export type HitTestArgs = {
  model: AtlasModel
  camera: Camera
  width: number
  height: number
  selection: Selection | null
  showPrs: boolean
  prs: PrInfo[]
  sx: number
  sy: number
}

export function hitTestAt(args: HitTestArgs): Hover | null {
  const { model, camera, width, height, selection, showPrs, prs, sx, sy } = args
  const z = camera.zoom
  const data = model.data
  const nodes = data.nodes

  // 1. Theorem planets (Level 4) take priority over the host star.
  if (z >= LEVEL_4_ZOOM) {
    const hostIdx = planetHostIndex(model, selection, camera, width, height)
    if (hostIdx !== null) {
      const host = nodes[hostIdx]
      const hp = worldToScreen(host.x, host.y, camera, width, height)
      const hostR = nodeWorldRadius(host) * z
      const layout = planetScreenLayout(host, hostR)
      const pr = planetRadius(layout.length)
      const hitR = pr + 7
      let bestFqn: string | null = null
      let bestX = 0
      let bestY = 0
      let bestD = hitR
      for (const item of layout) {
        const x = hp.x + Math.cos(item.angle) * item.ringRadius
        const y = hp.y + Math.sin(item.angle) * item.ringRadius
        const d = Math.hypot(sx - x, sy - y)
        if (d <= bestD) {
          bestD = d
          bestFqn = item.fqn
          bestX = x
          bestY = y
        }
      }
      if (bestFqn) {
        return { type: "planet", nodeIndex: hostIdx, fqn: bestFqn, sx: bestX, sy: bestY }
      }
    }
  }

  // 2. Satellites: papers, conjectures, tasks.
  let sat: Hover | null = null
  let satD = Infinity
  const paperHit = Math.max(6, Math.min(11, 5 + z * 2)) + 6
  for (let i = 0; i < data.papers.length; i += 1) {
    const p = data.papers[i]
    const sp = worldToScreen(p.x, p.y, camera, width, height)
    const d = Math.abs(sx - sp.x) + Math.abs(sy - sp.y)
    if (d <= paperHit && d < satD) {
      satD = d
      sat = { type: "paper", index: i, sx: sp.x, sy: sp.y }
    }
  }
  for (let i = 0; i < data.conjectures.length; i += 1) {
    const c = data.conjectures[i]
    const sp = worldToScreen(c.x, c.y, camera, width, height)
    const d = Math.hypot(sx - sp.x, sy - sp.y)
    if (d <= 14 && d < satD) {
      satD = d
      sat = { type: "conjecture", index: i, sx: sp.x, sy: sp.y }
    }
  }
  for (let i = 0; i < data.tasks.length; i += 1) {
    const t = data.tasks[i]
    const sp = worldToScreen(t.x, t.y, camera, width, height)
    const d = Math.hypot(sx - sp.x, sy - sp.y)
    if (d <= 15 && d < satD) {
      satD = d
      sat = { type: "task", index: i, sx: sp.x, sy: sp.y }
    }
  }
  if (sat) return sat

  // 3. Open PR sparkles.
  if (showPrs && prs.length > 0) {
    const positions = prStarPositions(prs.length, width, height)
    for (let i = 0; i < positions.length; i += 1) {
      const pos = positions[i]
      if (Math.hypot(sx - pos.x, sy - pos.y) <= 14) {
        return { type: "pr", index: i, sx: pos.x, sy: pos.y }
      }
    }
  }

  // 4. Topic stars.
  let nodeHit: Hover | null = null
  let nodeD = Infinity
  for (let i = 0; i < nodes.length; i += 1) {
    const n = nodes[i]
    const sp = worldToScreen(n.x, n.y, camera, width, height)
    const r = Math.max(nodeWorldRadius(n) * z, z < 0.55 ? 4 : 5)
    const hitR = Math.max(r + 4, 7)
    const dx = sx - sp.x
    const dy = sy - sp.y
    if (Math.abs(dx) > hitR || Math.abs(dy) > hitR) continue
    const d = Math.hypot(dx, dy)
    if (d <= hitR && d < nodeD) {
      nodeD = d
      nodeHit = { type: "node", index: i, sx: sp.x, sy: sp.y }
    }
  }
  if (nodeHit) return nodeHit

  // 5. Galaxies.
  let galHit: Hover | null = null
  let galScore = Infinity
  for (let gi = 0; gi < data.galaxies.length; gi += 1) {
    const g = data.galaxies[gi]
    const sp = worldToScreen(g.x, g.y, camera, width, height)
    const r = Math.max(g.r * z, 12)
    const d = Math.hypot(sx - sp.x, sy - sp.y)
    if (d <= r + 4) {
      const score = d / r
      if (score < galScore) {
        galScore = score
        galHit = { type: "galaxy", index: gi, sx: sp.x, sy: sp.y }
      }
    }
  }
  return galHit
}
