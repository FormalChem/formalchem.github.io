import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { entryPath, localePath, withBase } from "../lib/paths"
import { taskSummary } from "../lib/taskTranslations"
import type { Lang } from "../lib/types"
import { hitTestAt } from "./atlas/hitTest"
import { at, formatInt, type StringKey } from "./atlas/i18n"
import { buildAtlasSvg } from "./atlas/exportSvg"
import {
  NODE_ZOOM,
  PLANET_ZOOM,
  buildModel,
  cameraForSelection,
  clampZoom,
  conjectureTitle,
  fitCamera,
  nodeTitle,
  paperTitle,
  parseSelection,
  screenToWorld,
  serializeSelection,
  taskTitleFor,
  zoomLevel,
  type AtlasModel,
  type ZoomLevel,
} from "./atlas/model"
import { drawAtlas } from "./atlas/renderCanvas"
import type {
  AtlasConjecture,
  AtlasData,
  AtlasGalaxy,
  AtlasNode,
  AtlasPaper,
  AtlasTask,
  AtlasTheme,
  Camera,
  DeclMap,
  Hover,
  PrInfo,
  Selection,
} from "./atlas/types"

type DialogKind = "overview" | "progress" | "reader" | "help"

type ListItem =
  | { key: string; kind: "galaxy"; galaxy: AtlasGalaxy }
  | { key: string; kind: "node"; node: AtlasNode }
  | { key: string; kind: "paper"; paper: AtlasPaper }
  | { key: string; kind: "conjecture"; conjecture: AtlasConjecture }
  | { key: string; kind: "task"; task: AtlasTask }
  | { key: string; kind: "planet"; node: AtlasNode; fqn: string }

type CollectionFilter = "all" | "chemlib" | "formalchem" | "papers" | "conjectures" | "tasks"
type ShowFilter = "all" | "faithful" | "caveats" | "pdf" | "l3" | "pinned"
type ViewMode = "subjects" | "all"

const PINS_KEY = "formalchem-atlas-pins"
const THEME_KEY = "formalchem-atlas-theme"
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)"
const MOBILE_QUERY = "(max-width: 900px)"

function galaxyName(lang: Lang, g: AtlasGalaxy): string {
  return lang === "zh" ? g.label_zh || g.label : g.label
}

function domainName(model: AtlasModel, lang: Lang, domain: string): string {
  const gi = model.galaxyByName.get(domain)
  return gi === undefined ? domain : galaxyName(lang, model.data.galaxies[gi])
}

function verdictText(lang: Lang, verdict: string): string {
  return verdict === "verified_faithful"
    ? at(lang, "verdict.faithful")
    : at(lang, "verdict.caveats")
}

function repoText(lang: Lang, repo: string): string {
  return repo === "chemlib" ? at(lang, "repo.chemlib") : at(lang, "repo.formalchem")
}

function depthText(lang: Lang, depth: string | null): string {
  if (!depth) return ""
  const code = depth.slice(0, 2)
  if (code === "L0" || code === "L1" || code === "L2" || code === "L3") {
    return at(lang, `depth.${code}` as StringKey)
  }
  return depth
}

function difficultyText(lang: Lang, difficulty: string): string {
  if (difficulty === "starter" || difficulty === "intermediate" || difficulty === "advanced") {
    return at(lang, `difficulty.${difficulty}` as StringKey)
  }
  return difficulty
}

function percent(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0
}

function flattenDecls(node: AtlasNode): { fqn: string; name: string; module: string }[] {
  const out: { fqn: string; name: string; module: string }[] = []
  for (const block of node.decls) {
    for (const name of block.n) out.push({ fqn: `${block.m}.${name}`, name, module: block.m })
  }
  return out
}

function buildEntryBibtex(model: AtlasModel, node: AtlasNode, lang: Lang, base: string): string {
  const year = (model.data.stats.generated || "2026").slice(0, 4)
  const origin = typeof window !== "undefined" ? window.location.origin : "https://formalchem.github.io"
  const permalink = `${origin}${withBase(entryPath(lang, node.id), base)}`
  const key = `formalchem_${node.id.replace(/[^A-Za-z0-9]+/g, "_")}`
  const title = node.title.replace(/[{}]/g, "")
  return `@misc{${key},
  author       = {{FormalChem Contributors}},
  title        = {${title}},
  year         = {${year}},
  howpublished = {\\url{${permalink}}},
  note         = {Kernel-verified entry ${node.id} in FormalChem, catalog commit ${model.data.stats.source_commit}}
}`
}

function resolvePinKey(
  key: string,
  model: AtlasModel,
  lang: Lang,
): { selection: Selection; title: string; kind: string } | null {
  const sep = key.indexOf(":")
  if (sep < 0) return null
  const type = key.slice(0, sep)
  const rest = key.slice(sep + 1)
  if (type === "node") {
    const ni = model.nodeById.get(rest)
    if (ni === undefined) return null
    const n = model.data.nodes[ni]
    return { selection: { type: "node", id: n.id }, title: nodeTitle(lang, n), kind: at(lang, "kind.node") }
  }
  if (type === "galaxy") {
    const gi = model.galaxyByName.get(rest)
    if (gi === undefined) return null
    const g = model.data.galaxies[gi]
    return { selection: { type: "galaxy", id: g.name }, title: galaxyName(lang, g), kind: at(lang, "kind.galaxy") }
  }
  if (type === "paper") {
    const pi = model.paperById.get(rest)
    if (pi === undefined) return null
    const p = model.data.papers[pi]
    return { selection: { type: "paper", id: p.id }, title: paperTitle(lang, p), kind: at(lang, "kind.paper") }
  }
  if (type === "conjecture") {
    const ci = model.conjectureById.get(rest)
    if (ci === undefined) return null
    const c = model.data.conjectures[ci]
    return { selection: { type: "conjecture", id: c.id }, title: conjectureTitle(lang, c), kind: at(lang, "kind.conjecture") }
  }
  if (type === "task") {
    const ti = model.taskById.get(rest)
    if (ti === undefined) return null
    const t = model.data.tasks[ti]
    return { selection: { type: "task", id: t.id }, title: taskTitleFor(lang, t), kind: at(lang, "kind.task") }
  }
  if (type === "planet") {
    const idx = rest.indexOf(":")
    if (idx < 0) return null
    const nodeId = rest.slice(0, idx)
    const fqn = rest.slice(idx + 1)
    if (!model.nodeById.has(nodeId)) return null
    return {
      selection: { type: "planet", id: nodeId, fqn },
      title: fqn.split(".").pop() ?? fqn,
      kind: at(lang, "kind.planet"),
    }
  }
  return null
}

export default function AtlasApp({ lang, base }: { lang: Lang; base: string }) {
  // ------------------------------------------------------------------
  // Core data and UI state
  // ------------------------------------------------------------------
  const [data, setData] = useState<AtlasData | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const model = useMemo(() => (data ? buildModel(data) : null), [data])
  const modelRef = useRef<AtlasModel | null>(null)

  const [theme, setTheme] = useState<AtlasTheme>("dark")
  const [selected, setSelected] = useState<Selection | null>(null)
  const [lastSelected, setLastSelected] = useState<Selection | null>(null)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [isMobile, setIsMobile] = useState(false)
  const [query, setQuery] = useState("")
  const [viewMode, setViewMode] = useState<ViewMode>("subjects")
  const [collection, setCollection] = useState<CollectionFilter>("all")
  const [showFilter, setShowFilter] = useState<ShowFilter>("all")
  const [listLimit, setListLimit] = useState(200)
  const [pins, setPins] = useState<string[]>([])
  const [pinsReady, setPinsReady] = useState(false)
  const [showAllEdges, setShowAllEdges] = useState(true)
  const [showPrs, setShowPrs] = useState(true)
  const [prs, setPrs] = useState<PrInfo[]>([])
  const [dialog, setDialog] = useState<DialogKind | null>(null)
  const [copiedField, setCopiedField] = useState<string | null>(null)
  const [viewContext, setViewContext] = useState<{ level: ZoomLevel; galaxyName: string | null }>({
    level: 1,
    galaxyName: null,
  })
  const [stageSize, setStageSize] = useState({ w: 0, h: 0 })
  const [showAllDecls, setShowAllDecls] = useState(false)
  const [declMaps, setDeclMaps] = useState<Record<string, DeclMap>>({})
  const [declStatus, setDeclStatus] = useState<Record<string, "loading" | "ready" | "error">>({})
  const [caveatMap, setCaveatMap] = useState<Record<string, string[]> | null>(null)
  const [caveatStatus, setCaveatStatus] = useState<"idle" | "loading" | "ready" | "error">("idle")

  // ------------------------------------------------------------------
  // Refs
  // ------------------------------------------------------------------
  const appRef = useRef<HTMLDivElement | null>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const searchInputRef = useRef<HTMLInputElement | null>(null)
  const overviewDialogRef = useRef<HTMLDialogElement | null>(null)
  const progressDialogRef = useRef<HTMLDialogElement | null>(null)
  const readerDialogRef = useRef<HTMLDialogElement | null>(null)
  const helpDialogRef = useRef<HTMLDialogElement | null>(null)

  const cameraRef = useRef<Camera>({ cx: 0, cy: 0, zoom: 0.45 })
  const animRef = useRef<number | null>(null)
  const initializedRef = useRef(false)
  const sizeRef = useRef({ w: 0, h: 0 })
  const dprRef = useRef(1)
  const reducedMotionRef = useRef(false)
  const selectedRef = useRef<Selection | null>(null)
  const hoverRef = useRef<Hover | null>(null)
  const themeRef = useRef<AtlasTheme>("dark")
  const showAllEdgesRef = useRef(true)
  const showPrsRef = useRef(true)
  const prsRef = useRef<PrInfo[]>([])
  const pinsRef = useRef<Set<string>>(new Set())
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map())
  const dragRef = useRef<{
    startX: number
    startY: number
    cam: Camera
    moved: boolean
    pointerId: number
  } | null>(null)
  const pinchRef = useRef<{
    dist: number
    midX: number
    midY: number
    cam: Camera
    worldX: number
    worldY: number
  } | null>(null)
  const declStatusRef = useRef<Record<string, "loading" | "ready" | "error">>({})
  const declMapsRef = useRef<Record<string, DeclMap>>({})
  const caveatRef = useRef<"idle" | "loading" | "ready" | "error">("idle")
  const copyTimerRef = useRef<number | null>(null)

  useEffect(() => {
    modelRef.current = model
  }, [model])

  // ------------------------------------------------------------------
  // Data loading
  // ------------------------------------------------------------------
  useEffect(() => {
    let cancelled = false
    setLoadError(false)
    fetch(withBase("data/atlas.json", base))
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json()
      })
      .then((json: unknown) => {
        if (cancelled) return
        const parsed = json as AtlasData
        if (!parsed || !Array.isArray(parsed.nodes) || !Array.isArray(parsed.galaxies)) {
          throw new Error("Invalid atlas payload")
        }
        setData(parsed)
      })
      .catch(() => {
        if (!cancelled) setLoadError(true)
      })
    return () => {
      cancelled = true
    }
  }, [base, reloadKey])

  // Live open PRs: optional, read-only, silently degrades when unavailable.
  useEffect(() => {
    let cancelled = false
    fetch("https://api.github.com/repos/FormalChem/FormalChem/pulls?state=open&per_page=20", {
      headers: { Accept: "application/vnd.github+json" },
    })
      .then((res) => (res.ok ? res.json() : []))
      .then((raw: unknown) => {
        if (cancelled || !Array.isArray(raw)) return
        const parsed: PrInfo[] = []
        for (const item of raw.slice(0, 20)) {
          if (!item || typeof item !== "object") continue
          const rec = item as Record<string, unknown>
          const number = typeof rec.number === "number" ? rec.number : null
          const title = typeof rec.title === "string" ? rec.title : ""
          const url = typeof rec.html_url === "string" ? rec.html_url : ""
          if (number === null || !url) continue
          const user =
            rec.user && typeof rec.user === "object"
              ? (rec.user as Record<string, unknown>)
              : null
          const author = user && typeof user.login === "string" ? user.login : ""
          const head =
            rec.head && typeof rec.head === "object"
              ? (rec.head as Record<string, unknown>)
              : null
          const branch = head && typeof head.ref === "string" ? head.ref : ""
          parsed.push({ number, title, url, author, branch })
        }
        prsRef.current = parsed
        setPrs(parsed)
      })
      .catch(() => {
        // Silent degradation: no stars, no blocking.
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Persisted atlas theme.
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(THEME_KEY)
      if (stored === "light" || stored === "dark") {
        themeRef.current = stored
        setTheme(stored)
      }
    } catch {
      // ignore storage failures
    }
  }, [])

  // Persisted pins.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(PINS_KEY)
      if (raw) {
        const arr: unknown = JSON.parse(raw)
        if (Array.isArray(arr)) {
          setPins(arr.filter((item): item is string => typeof item === "string"))
        }
      }
    } catch {
      // ignore storage failures
    }
    setPinsReady(true)
  }, [])

  // Reduced motion preference.
  useEffect(() => {
    const mq = window.matchMedia(REDUCED_MOTION)
    const update = () => {
      reducedMotionRef.current = mq.matches
    }
    update()
    mq.addEventListener?.("change", update)
    return () => mq.removeEventListener?.("change", update)
  }, [])

  // Mobile viewport tracking (sidebar defaults collapsed, mutually exclusive with drawer).
  useEffect(() => {
    const mq = window.matchMedia(MOBILE_QUERY)
    const update = () => setIsMobile(mq.matches)
    update()
    if (mq.matches) setSidebarOpen(false)
    mq.addEventListener?.("change", update)
    return () => mq.removeEventListener?.("change", update)
  }, [])

  // Header height so the atlas fills the viewport below the shared site header.
  useEffect(() => {
    const header = document.querySelector(".site-header")
    const update = () => {
      const h = header ? header.getBoundingClientRect().height : 56
      appRef.current?.style.setProperty("--atlas-header-h", `${Math.round(h)}px`)
    }
    update()
    window.addEventListener("resize", update)
    let ro: ResizeObserver | null = null
    if (header && typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(update)
      ro.observe(header)
    }
    return () => {
      window.removeEventListener("resize", update)
      ro?.disconnect()
    }
  }, [model])

  // ------------------------------------------------------------------
  // Camera and selection helpers
  // ------------------------------------------------------------------
  const syncContext = useCallback(() => {
    const cam = cameraRef.current
    const m = modelRef.current
    if (!m) return
    const level = zoomLevel(cam.zoom)
    let galaxy: string | null = null
    if (cam.zoom >= 0.55) {
      let best = -1
      let bestD = Infinity
      for (let i = 0; i < m.data.galaxies.length; i += 1) {
        const g = m.data.galaxies[i]
        const d = Math.hypot(g.x - cam.cx, g.y - cam.cy)
        if (d < bestD) {
          bestD = d
          best = i
        }
      }
      if (best >= 0) {
        const g = m.data.galaxies[best]
        const { w, h } = sizeRef.current
        const viewMin = Math.min(w / cam.zoom, h / cam.zoom)
        if (bestD <= Math.max(g.r * 1.8, viewMin * 0.5)) galaxy = g.name
      }
    }
    setViewContext((prev) =>
      prev.level === level && prev.galaxyName === galaxy ? prev : { level, galaxyName: galaxy },
    )
  }, [])

  const cancelAnim = useCallback(() => {
    if (animRef.current !== null) {
      cancelAnimationFrame(animRef.current)
      animRef.current = null
    }
  }, [])

  const flyTo = useCallback(
    (target: Camera, duration = 420) => {
      cancelAnim()
      const start = { ...cameraRef.current }
      const end = { cx: target.cx, cy: target.cy, zoom: clampZoom(target.zoom) }
      if (reducedMotionRef.current || duration <= 0) {
        cameraRef.current = end
        syncContext()
        return
      }
      const t0 = performance.now()
      const step = (now: number) => {
        const t = Math.min(1, (now - t0) / duration)
        const e = 1 - Math.pow(1 - t, 3)
        cameraRef.current = {
          cx: start.cx + (end.cx - start.cx) * e,
          cy: start.cy + (end.cy - start.cy) * e,
          zoom: start.zoom * Math.pow(end.zoom / start.zoom, e),
        }
        syncContext()
        if (t < 1) {
          animRef.current = requestAnimationFrame(step)
        } else {
          animRef.current = null
        }
      }
      animRef.current = requestAnimationFrame(step)
    },
    [cancelAnim, syncContext],
  )

  useEffect(() => () => cancelAnim(), [cancelAnim])

  const writeHash = useCallback((sel: Selection | null, push: boolean) => {
    if (typeof window === "undefined") return
    const hash = sel ? serializeSelection(sel) : ""
    const url = `${window.location.pathname}${window.location.search}${hash ? `#${hash}` : ""}`
    if (push) window.history.pushState(null, "", url)
    else window.history.replaceState(null, "", url)
  }, [])

  const applySelection = useCallback(
    (
      sel: Selection | null,
      opts: { push?: boolean; fly?: boolean; keepZoom?: boolean } = {},
    ) => {
      const { push = true, fly = true, keepZoom = false } = opts
      hoverRef.current = null
      selectedRef.current = sel
      setSelected(sel)
      if (sel) {
        setLastSelected(sel)
        if (typeof window !== "undefined" && window.matchMedia(MOBILE_QUERY).matches) {
          setSidebarOpen(false)
        }
      }
      writeHash(sel, push)
      const m = modelRef.current
      if (!m || !fly) return
      if (sel) {
        const target = cameraForSelection(m, sel)
        if (!target) return
        if (keepZoom && sel.type === "node") {
          const cur = cameraRef.current.zoom
          target.zoom = Math.max(NODE_ZOOM, Math.min(cur, 3.6))
        } else if (keepZoom && sel.type === "planet") {
          target.zoom = Math.max(PLANET_ZOOM, cameraRef.current.zoom)
        }
        flyTo(target, 420)
      } else {
        const { w, h } = sizeRef.current
        flyTo(fitCamera(m, w, h), 420)
      }
    },
    [flyTo, writeHash],
  )

  const goUniverse = useCallback(() => {
    const m = modelRef.current
    if (!m) return
    selectedRef.current = null
    setSelected(null)
    writeHash(null, true)
    const { w, h } = sizeRef.current
    flyTo(fitCamera(m, w, h), 420)
  }, [flyTo, writeHash])

  const goUp = useCallback(() => {
    const m = modelRef.current
    if (!m) return
    const sel = selectedRef.current
    if (!sel) {
      goUniverse()
      return
    }
    if (sel.type === "planet") {
      applySelection({ type: "node", id: sel.id })
      return
    }
    if (sel.type === "node") {
      const ni = m.nodeById.get(sel.id)
      if (ni !== undefined) applySelection({ type: "galaxy", id: m.data.nodes[ni].domain })
      else goUniverse()
      return
    }
    if (sel.type === "galaxy") {
      goUniverse()
      return
    }
    if (sel.type === "paper") {
      const pi = m.paperById.get(sel.id)
      if (pi !== undefined) applySelection({ type: "galaxy", id: m.data.papers[pi].domain })
      else goUniverse()
      return
    }
    if (sel.type === "conjecture") {
      const ci = m.conjectureById.get(sel.id)
      if (ci !== undefined) applySelection({ type: "galaxy", id: m.data.conjectures[ci].domain })
      else goUniverse()
      return
    }
    const ti = m.taskById.get(sel.id)
    if (ti !== undefined) applySelection({ type: "galaxy", id: m.data.tasks[ti].mapped_domain })
    else goUniverse()
  }, [applySelection, goUniverse])

  const viewPlanets = useCallback(
    (nodeId: string) => {
      const m = modelRef.current
      if (!m) return
      const ni = m.nodeById.get(nodeId)
      if (ni === undefined) return
      const n = m.data.nodes[ni]
      const sel: Selection = { type: "node", id: nodeId }
      selectedRef.current = sel
      setSelected(sel)
      setLastSelected(sel)
      writeHash(sel, true)
      flyTo({ cx: n.x, cy: n.y, zoom: PLANET_ZOOM }, 420)
    },
    [flyTo, writeHash],
  )

  const zoomBy = useCallback(
    (factor: number) => {
      cancelAnim()
      const cam = cameraRef.current
      cameraRef.current = { ...cam, zoom: clampZoom(cam.zoom * factor) }
      syncContext()
    },
    [cancelAnim, syncContext],
  )

  const fitAll = useCallback(() => {
    const m = modelRef.current
    if (!m) return
    cancelAnim()
    const { w, h } = sizeRef.current
    cameraRef.current = fitCamera(m, w, h)
    syncContext()
  }, [cancelAnim, syncContext])

  const updateHoverAt = useCallback((x: number, y: number) => {
    const m = modelRef.current
    const canvas = canvasRef.current
    if (!m || !canvas) return
    const { w, h } = sizeRef.current
    const next = hitTestAt({
      model: m,
      camera: cameraRef.current,
      width: w,
      height: h,
      selection: selectedRef.current,
      showPrs: showPrsRef.current,
      prs: prsRef.current,
      sx: x,
      sy: y,
    })
    hoverRef.current = next
    canvas.style.cursor = next ? "pointer" : "grab"
  }, [])

  // ------------------------------------------------------------------
  // Clipboard
  // ------------------------------------------------------------------
  const copyText = useCallback(async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text)
        return true
      }
    } catch {
      // fall through to legacy copy
    }
    try {
      const area = document.createElement("textarea")
      area.value = text
      area.setAttribute("readonly", "")
      area.style.position = "fixed"
      area.style.opacity = "0"
      document.body.appendChild(area)
      area.select()
      const ok = document.execCommand("copy")
      document.body.removeChild(area)
      return ok
    } catch {
      return false
    }
  }, [])

  const copyWithFeedback = useCallback(
    (text: string, field: string) => {
      copyText(text).then((ok) => {
        if (!ok) return
        setCopiedField(field)
        if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current)
        copyTimerRef.current = window.setTimeout(() => setCopiedField(null), 1600)
      })
    },
    [copyText],
  )

  useEffect(
    () => () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current)
    },
    [],
  )

  const copyLink = useCallback(() => {
    if (typeof window === "undefined") return
    copyWithFeedback(window.location.href, "link")
  }, [copyWithFeedback])

  const toggleTheme = useCallback(() => {
    const next: AtlasTheme = themeRef.current === "dark" ? "light" : "dark"
    themeRef.current = next
    setTheme(next)
    try {
      window.localStorage.setItem(THEME_KEY, next)
    } catch {
      // ignore storage failures
    }
  }, [])

  const togglePin = useCallback((key: string) => {
    setPins((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [key, ...prev]))
  }, [])

  // ------------------------------------------------------------------
  // Declarations and caveats lazy loading
  // ------------------------------------------------------------------
  const ensureDecls = useCallback(
    (domain: string) => {
      const key = `${lang}:${domain}`
      if (declStatusRef.current[key]) return
      declStatusRef.current = { ...declStatusRef.current, [key]: "loading" }
      setDeclStatus((prev) => ({ ...prev, [key]: "loading" }))
      fetch(
        withBase(
          `data/declarations/${encodeURIComponent(lang)}/${encodeURIComponent(domain)}.json`,
          base,
        ),
      )
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`)
          return res.json()
        })
        .then((json: unknown) => {
          const map: DeclMap = {}
          if (json && typeof json === "object") {
            for (const [k, v] of Object.entries(json as Record<string, unknown>)) {
              if (typeof v === "string") map[k] = v
            }
          }
          declMapsRef.current = { ...declMapsRef.current, [key]: map }
          setDeclMaps((prev) => ({ ...prev, [key]: map }))
          declStatusRef.current = { ...declStatusRef.current, [key]: "ready" }
          setDeclStatus((prev) => ({ ...prev, [key]: "ready" }))
        })
        .catch(() => {
          declStatusRef.current = { ...declStatusRef.current, [key]: "error" }
          setDeclStatus((prev) => ({ ...prev, [key]: "error" }))
        })
    },
    [lang, base],
  )

  const ensureCaveats = useCallback(() => {
    if (caveatRef.current === "loading" || caveatRef.current === "ready") return
    caveatRef.current = "loading"
    setCaveatStatus("loading")
    fetch(withBase("data/review-index.json", base))
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json()
      })
      .then((json: unknown) => {
        const map: Record<string, string[]> = {}
        const entries = (json as { entries?: unknown } | null)?.entries
        if (Array.isArray(entries)) {
          for (const item of entries) {
            if (!item || typeof item !== "object") continue
            const rec = item as { id?: unknown; caveats?: unknown }
            if (typeof rec.id === "string" && Array.isArray(rec.caveats)) {
              map[rec.id] = rec.caveats.filter((c): c is string => typeof c === "string")
            }
          }
        }
        setCaveatMap(map)
        caveatRef.current = "ready"
        setCaveatStatus("ready")
      })
      .catch(() => {
        caveatRef.current = "error"
        setCaveatStatus("error")
      })
  }, [base])

  // ------------------------------------------------------------------
  // Refs mirrored from state for the canvas loop
  // ------------------------------------------------------------------
  useEffect(() => {
    themeRef.current = theme
  }, [theme])
  useEffect(() => {
    selectedRef.current = selected
    if (selected) setLastSelected(selected)
  }, [selected])
  useEffect(() => {
    showAllEdgesRef.current = showAllEdges
  }, [showAllEdges])
  useEffect(() => {
    showPrsRef.current = showPrs
  }, [showPrs])
  useEffect(() => {
    prsRef.current = prs
  }, [prs])
  useEffect(() => {
    pinsRef.current = new Set(pins)
    if (!pinsReady) return
    try {
      window.localStorage.setItem(PINS_KEY, JSON.stringify(pins))
    } catch {
      // ignore storage failures
    }
  }, [pins, pinsReady])

  useEffect(() => {
    if (model && selected && (selected.type === "node" || selected.type === "planet")) {
      const ni = model.nodeById.get(selected.id)
      if (ni !== undefined) ensureDecls(model.data.nodes[ni].domain)
    }
  }, [model, selected, ensureDecls])

  useEffect(() => {
    if (dialog === "reader") ensureCaveats()
  }, [dialog, ensureCaveats])

  useEffect(() => {
    if (model && selected && (selected.type === "node" || selected.type === "planet")) {
      const ni = model.nodeById.get(selected.id)
      if (ni !== undefined && model.data.nodes[ni].caveats_count > 0) ensureCaveats()
    }
  }, [model, selected, ensureCaveats])

  const selectedKey =
    selected === null
      ? ""
      : selected.type === "planet"
        ? `planet:${selected.id}:${selected.fqn}`
        : `${selected.type}:${selected.id}`
  useEffect(() => {
    setShowAllDecls(false)
  }, [selectedKey])

  // ------------------------------------------------------------------
  // Canvas sizing and camera initialisation
  // ------------------------------------------------------------------
  useEffect(() => {
    const stage = stageRef.current
    const canvas = canvasRef.current
    if (!stage || !canvas) return
    const applySize = () => {
      const rect = stage.getBoundingClientRect()
      const w = Math.max(1, Math.floor(rect.width))
      const h = Math.max(1, Math.floor(rect.height))
      const dpr = Math.min(2.5, window.devicePixelRatio || 1)
      sizeRef.current = { w, h }
      dprRef.current = dpr
      canvas.width = Math.floor(w * dpr)
      canvas.height = Math.floor(h * dpr)
      setStageSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }))
      syncContext()
    }
    applySize()
    const ro = new ResizeObserver(applySize)
    ro.observe(stage)
    window.addEventListener("resize", applySize)
    return () => {
      ro.disconnect()
      window.removeEventListener("resize", applySize)
    }
  }, [model, syncContext])

  useEffect(() => {
    if (!model || initializedRef.current) return
    const { w, h } = sizeRef.current
    if (w <= 1 || h <= 1) return
    const parsed = typeof window !== "undefined" ? parseSelection(window.location.hash, model) : null
    if (parsed) {
      selectedRef.current = parsed
      setSelected(parsed)
      setLastSelected(parsed)
      cameraRef.current = cameraForSelection(model, parsed) ?? fitCamera(model, w, h)
    } else {
      cameraRef.current = fitCamera(model, w, h)
    }
    initializedRef.current = true
    syncContext()
  }, [model, stageSize.w, stageSize.h, syncContext])

  // Continuous 60fps canvas loop (paused while hidden).
  useEffect(() => {
    if (!model) return
    let raf = 0
    const render = (now: number) => {
      raf = requestAnimationFrame(render)
      if (document.hidden) return
      const canvas = canvasRef.current
      if (!canvas) return
      const ctx = canvas.getContext("2d")
      if (!ctx) return
      const { w, h } = sizeRef.current
      if (w <= 1 || h <= 1) return
      const dpr = dprRef.current
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      drawAtlas(ctx, {
        model,
        camera: cameraRef.current,
        width: w,
        height: h,
        theme: themeRef.current,
        lang,
        selection: selectedRef.current,
        hover: hoverRef.current,
        showAllEdges: showAllEdgesRef.current,
        showPrs: showPrsRef.current,
        prs: prsRef.current,
        time: now,
        reducedMotion: reducedMotionRef.current,
        pins: pinsRef.current,
      })
    }
    raf = requestAnimationFrame(render)
    return () => cancelAnimationFrame(raf)
  }, [model, lang])

  // Wheel zoom centred on the pointer.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !model) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      cancelAnim()
      const rect = canvas.getBoundingClientRect()
      const px = e.clientX - rect.left
      const py = e.clientY - rect.top
      const { w, h } = sizeRef.current
      const cam = cameraRef.current
      const rawDelta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY
      const factor = Math.exp(-rawDelta * (e.ctrlKey ? 0.012 : 0.0016))
      const zoom = clampZoom(cam.zoom * factor)
      const world = screenToWorld(px, py, cam, w, h)
      cameraRef.current = {
        zoom,
        cx: world.x - (px - w / 2) / zoom,
        cy: world.y - (py - h / 2) / zoom,
      }
      syncContext()
      updateHoverAt(px, py)
    }
    canvas.addEventListener("wheel", onWheel, { passive: false })
    return () => canvas.removeEventListener("wheel", onWheel)
  }, [model, cancelAnim, syncContext, updateHoverAt])

  // Browser back / forward and manual hash edits.
  useEffect(() => {
    if (!model) return
    const applyFromHash = () => {
      const sel = parseSelection(window.location.hash, model)
      selectedRef.current = sel
      setSelected(sel)
      if (sel) {
        setLastSelected(sel)
        const target = cameraForSelection(model, sel)
        if (target) flyTo(target, 420)
      } else {
        const { w, h } = sizeRef.current
        flyTo(fitCamera(model, w, h), 420)
      }
    }
    const onPop = () => applyFromHash()
    const onHash = () => applyFromHash()
    window.addEventListener("popstate", onPop)
    window.addEventListener("hashchange", onHash)
    return () => {
      window.removeEventListener("popstate", onPop)
      window.removeEventListener("hashchange", onHash)
    }
  }, [model, flyTo])

  // Keyboard shortcuts: ⌘K / Ctrl+K / "/" focus the atlas search; Esc closes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return
      const anyDialogOpen = document.querySelector("dialog[open]")
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        if (anyDialogOpen) return
        e.preventDefault()
        e.stopImmediatePropagation()
        setSidebarOpen(true)
        window.setTimeout(() => {
          searchInputRef.current?.focus()
          searchInputRef.current?.select()
        }, 0)
        return
      }
      const target = e.target as HTMLElement | null
      const tag = target?.tagName?.toLowerCase()
      const typing =
        tag === "input" || tag === "textarea" || tag === "select" || Boolean(target?.isContentEditable)
      if (!typing && e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (anyDialogOpen) return
        e.preventDefault()
        e.stopImmediatePropagation()
        setSidebarOpen(true)
        window.setTimeout(() => {
          searchInputRef.current?.focus()
          searchInputRef.current?.select()
        }, 0)
        return
      }
      if (e.key === "Escape" && !anyDialogOpen && !typing) {
        if (selectedRef.current) {
          selectedRef.current = null
          setSelected(null)
          writeHash(null, true)
        }
      }
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [writeHash])

  // Native dialog open/close synchronisation.
  useEffect(() => {
    const map: Record<DialogKind, HTMLDialogElement | null> = {
      overview: overviewDialogRef.current,
      progress: progressDialogRef.current,
      reader: readerDialogRef.current,
      help: helpDialogRef.current,
    }
    const kinds: DialogKind[] = ["overview", "progress", "reader", "help"]
    for (const kind of kinds) {
      const el = map[kind]
      if (!el) continue
      const shouldOpen = dialog === kind
      if (shouldOpen && !el.open) {
        try {
          el.showModal()
        } catch {
          el.setAttribute("open", "")
        }
      }
      if (!shouldOpen && el.open) el.close()
    }
  }, [dialog])

  // ------------------------------------------------------------------
  // Derived lists and labels (all hooks before the loading early return)
  // ------------------------------------------------------------------
  const pinnedItems = useMemo(() => {
    if (!model) return []
    const out: { key: string; selection: Selection; title: string; kind: string }[] = []
    for (const key of pins) {
      const resolved = resolvePinKey(key, model, lang)
      if (resolved) out.push({ key, ...resolved })
    }
    return out
  }, [pins, model, lang])

  const searchItems = useMemo<ListItem[]>(() => {
    if (!model) return []
    const q = query.trim().toLowerCase()
    if (!q) return []
    const tokens = q.split(/\s+/).filter(Boolean)
    const match = (blob: string) => tokens.every((token) => blob.includes(token))
    const scoreOf = (primary: string) => {
      const p = primary.toLowerCase()
      if (p === q) return 0
      if (p.startsWith(q)) return 1
      if (p.includes(q)) return 2
      return 3
    }
    const scored: { item: ListItem; score: number; order: number; rank: number }[] = []
    model.data.galaxies.forEach((g, i) => {
      if (!match(model.galaxySearch[i])) return
      scored.push({
        item: { key: `galaxy:${g.name}`, kind: "galaxy", galaxy: g },
        score: scoreOf(`${g.name} ${g.label} ${g.label_zh}`),
        order: 0,
        rank: 0,
      })
    })
    model.data.nodes.forEach((n, i) => {
      if (!match(model.nodeSearch[i])) return
      scored.push({
        item: { key: `node:${n.id}`, kind: "node", node: n },
        score: scoreOf(`${n.id} ${n.title} ${n.title_zh ?? ""}`),
        order: 1,
        rank: -n.out_deg,
      })
    })
    model.data.papers.forEach((p, i) => {
      if (!match(model.paperSearch[i])) return
      scored.push({
        item: { key: `paper:${p.id}`, kind: "paper", paper: p },
        score: scoreOf(`${p.id} ${p.title} ${p.title_zh ?? ""}`),
        order: 2,
        rank: 0,
      })
    })
    model.data.conjectures.forEach((c, i) => {
      if (!match(model.conjectureSearch[i])) return
      scored.push({
        item: { key: `conjecture:${c.id}`, kind: "conjecture", conjecture: c },
        score: scoreOf(`${c.id} ${c.title} ${c.title_zh ?? ""}`),
        order: 3,
        rank: 0,
      })
    })
    model.data.tasks.forEach((t, i) => {
      if (!match(model.taskSearch[i])) return
      scored.push({
        item: { key: `task:${t.id}`, kind: "task", task: t },
        score: scoreOf(`${t.id} ${t.title} ${taskTitleFor(lang, t)}`),
        order: 4,
        rank: 0,
      })
    })
    scored.sort((a, b) => a.score - b.score || a.order - b.order || a.rank - b.rank)
    return scored.slice(0, 120).map((entry) => entry.item)
  }, [model, query, lang])

  const defaultItems = useMemo<ListItem[]>(() => {
    if (!model) return []
    const nodes = model.data.nodes
    if (showFilter === "pinned") {
      const out: ListItem[] = []
      for (const key of pins) {
        if (key.startsWith("node:")) {
          const n = nodes[model.nodeById.get(key.slice(5)) ?? -1]
          if (n) out.push({ key, kind: "node", node: n })
        } else if (key.startsWith("galaxy:")) {
          const gi = model.galaxyByName.get(key.slice(7))
          if (gi !== undefined) out.push({ key, kind: "galaxy", galaxy: model.data.galaxies[gi] })
        } else if (key.startsWith("paper:")) {
          const pi = model.paperById.get(key.slice(6))
          if (pi !== undefined) out.push({ key, kind: "paper", paper: model.data.papers[pi] })
        } else if (key.startsWith("conjecture:")) {
          const ci = model.conjectureById.get(key.slice(11))
          if (ci !== undefined)
            out.push({ key, kind: "conjecture", conjecture: model.data.conjectures[ci] })
        } else if (key.startsWith("task:")) {
          const ti = model.taskById.get(key.slice(5))
          if (ti !== undefined) out.push({ key, kind: "task", task: model.data.tasks[ti] })
        } else if (key.startsWith("planet:")) {
          const rest = key.slice(7)
          const colon = rest.indexOf(":")
          if (colon > 0) {
            const nodeId = rest.slice(0, colon)
            const fqn = rest.slice(colon + 1)
            const n = nodes[model.nodeById.get(nodeId) ?? -1]
            if (n && fqn) out.push({ key, kind: "planet", node: n, fqn })
          }
        }
      }
      return out
    }
    const passesNode = (n: AtlasNode) => {
      if (collection === "chemlib" && n.repo !== "chemlib") return false
      if (collection === "formalchem" && n.repo !== "formalchem") return false
      if (showFilter === "faithful" && n.verdict !== "verified_faithful") return false
      if (showFilter === "caveats" && n.verdict !== "verified_with_caveats") return false
      if (showFilter === "l3" && n.depth !== "L3") return false
      return true
    }
    if (collection === "papers") {
      if (showFilter !== "all" && showFilter !== "pdf") return []
      return model.data.papers.map((p) => ({ key: `paper:${p.id}`, kind: "paper", paper: p }))
    }
    if (collection === "conjectures") {
      if (showFilter !== "all") return []
      return model.data.conjectures.map((c) => ({
        key: `conjecture:${c.id}`,
        kind: "conjecture",
        conjecture: c,
      }))
    }
    if (collection === "tasks") {
      if (showFilter !== "all") return []
      return model.data.tasks.map((t) => ({ key: `task:${t.id}`, kind: "task", task: t }))
    }
    if (showFilter === "pdf") {
      if (collection !== "all") return []
      return model.data.papers.map((p) => ({ key: `paper:${p.id}`, kind: "paper", paper: p }))
    }
    if (viewMode === "subjects") {
      const items: ListItem[] = []
      model.data.galaxies.forEach((g, gi) => {
        const needsMemberCheck =
          collection === "chemlib" ||
          collection === "formalchem" ||
          showFilter === "faithful" ||
          showFilter === "caveats" ||
          showFilter === "l3"
        if (needsMemberCheck) {
          const members = model.members[gi] ?? []
          if (!members.some((i) => passesNode(nodes[i]))) return
        }
        items.push({ key: `galaxy:${g.name}`, kind: "galaxy", galaxy: g })
      })
      return items
    }
    const filtered = nodes.filter(passesNode)
    filtered.sort(
      (a, b) => b.out_deg - a.out_deg || b.theorems - a.theorems || a.id.localeCompare(b.id),
    )
    return filtered.map((n) => ({ key: `node:${n.id}`, kind: "node", node: n }))
  }, [model, collection, showFilter, viewMode, pins])

  const hudStat = useMemo(() => {
    if (!model) return ""
    const totals = model.totals
    const auditPct = percent(totals.faithful + totals.caveats, totals.nodes)
    if (selected && (selected.type === "node" || selected.type === "planet")) {
      const ni = model.nodeById.get(selected.id)
      if (ni !== undefined) {
        const n = model.data.nodes[ni]
        const up = (model.nodeUpstream[ni] ?? []).length
        const down = (model.nodeDownstream[ni] ?? []).length
        if (lang === "zh") {
          return `${nodeTitle(lang, n)} · ${n.theorems} 定理 · 上游 ${up} · 下游 ${down} · ${verdictText(lang, n.verdict)}`
        }
        return `${nodeTitle(lang, n)} · ${n.theorems} theorems · ${up} upstream · ${down} downstream · ${verdictText(lang, n.verdict)}`
      }
    }
    const galaxyKey =
      selected && selected.type === "galaxy" ? selected.id : viewContext.galaxyName
    if (galaxyKey) {
      const gi = model.galaxyByName.get(galaxyKey)
      if (gi !== undefined) {
        const g = model.data.galaxies[gi]
        if (lang === "zh") {
          return `${galaxyName(lang, g)} · ${g.entries} 条目 · ${formatInt(g.theorems)} 定理 · 无附加限定 ${g.faithful} / 附适用边界 ${g.caveats}`
        }
        return `${galaxyName(lang, g)} · ${g.entries} entries · ${formatInt(g.theorems)} theorems · ${g.faithful} faithful / ${g.caveats} caveats`
      }
    }
    if (lang === "zh") {
      return `${formatInt(totals.nodes)} 条目 · ${formatInt(totals.theorems)} 定理 · ${formatInt(totals.edges)} 条依赖 · ${auditPct}% 审计`
    }
    return `${formatInt(totals.nodes)} entries · ${formatInt(totals.theorems)} theorems · ${formatInt(totals.edges)} dependency edges · ${auditPct}% audited`
  }, [model, selected, viewContext.galaxyName, lang])

  const crumbs = useMemo(() => {
    if (!model) return []
    const list: { key: string; label: string; onClick: () => void; current: boolean }[] = []
    list.push({ key: "universe", label: at(lang, "universe"), onClick: goUniverse, current: false })
    if (!selected) {
      if (viewContext.galaxyName) {
        const gi = model.galaxyByName.get(viewContext.galaxyName)
        if (gi !== undefined) {
          const g = model.data.galaxies[gi]
          list.push({
            key: `galaxy:${g.name}`,
            label: galaxyName(lang, g),
            onClick: () => applySelection({ type: "galaxy", id: g.name }),
            current: true,
          })
        }
      }
      if (!list.some((c) => c.current)) list[0].current = true
      return list
    }
    if (selected.type === "galaxy") {
      const gi = model.galaxyByName.get(selected.id)
      if (gi !== undefined) {
        const g = model.data.galaxies[gi]
        list.push({
          key: `galaxy:${g.name}`,
          label: galaxyName(lang, g),
          onClick: () => applySelection({ type: "galaxy", id: g.name }),
          current: true,
        })
      }
      return list
    }
    if (selected.type === "node" || selected.type === "planet") {
      const ni = model.nodeById.get(selected.id)
      if (ni === undefined) return list
      const n = model.data.nodes[ni]
      list.push({
        key: `galaxy:${n.domain}`,
        label: domainName(model, lang, n.domain),
        onClick: () => applySelection({ type: "galaxy", id: n.domain }),
        current: false,
      })
      list.push({
        key: `node:${n.id}`,
        label: nodeTitle(lang, n),
        onClick: () => applySelection({ type: "node", id: n.id }),
        current: selected.type === "node",
      })
      if (selected.type === "planet") {
        list.push({
          key: `planet:${selected.fqn}`,
          label: selected.fqn.split(".").pop() ?? selected.fqn,
          onClick: () => applySelection({ type: "planet", id: selected.id, fqn: selected.fqn }),
          current: true,
        })
      }
      return list
    }
    if (selected.type === "paper") {
      const pi = model.paperById.get(selected.id)
      if (pi === undefined) return list
      const p = model.data.papers[pi]
      list.push({
        key: `galaxy:${p.domain}`,
        label: domainName(model, lang, p.domain),
        onClick: () => applySelection({ type: "galaxy", id: p.domain }),
        current: false,
      })
      list.push({
        key: `paper:${p.id}`,
        label: paperTitle(lang, p),
        onClick: () => applySelection({ type: "paper", id: p.id }),
        current: true,
      })
      return list
    }
    if (selected.type === "conjecture") {
      const ci = model.conjectureById.get(selected.id)
      if (ci === undefined) return list
      const c = model.data.conjectures[ci]
      list.push({
        key: `galaxy:${c.domain}`,
        label: domainName(model, lang, c.domain),
        onClick: () => applySelection({ type: "galaxy", id: c.domain }),
        current: false,
      })
      list.push({
        key: `conjecture:${c.id}`,
        label: conjectureTitle(lang, c),
        onClick: () => applySelection({ type: "conjecture", id: c.id }),
        current: true,
      })
      return list
    }
    const ti = model.taskById.get(selected.id)
    if (ti === undefined) return list
    const task = model.data.tasks[ti]
    list.push({
      key: `galaxy:${task.mapped_domain}`,
      label: domainName(model, lang, task.mapped_domain),
      onClick: () => applySelection({ type: "galaxy", id: task.mapped_domain }),
      current: false,
    })
    list.push({
      key: `task:${task.id}`,
      label: taskTitleFor(lang, task),
      onClick: () => applySelection({ type: "task", id: task.id }),
      current: true,
    })
    return list
  }, [model, selected, viewContext.galaxyName, lang, applySelection, goUniverse])

  // ------------------------------------------------------------------
  // Loading / error state
  // ------------------------------------------------------------------
  if (!model) {
    return (
      <div className="atlas-app" data-atlas-theme={theme} ref={appRef}>
        <div className="atlas-loading" role="status">
          {loadError ? (
            <>
              <p>{at(lang, "loadError")}</p>
              <button
                type="button"
                className="atlas-action-btn"
                onClick={() => {
                  setLoadError(false)
                  setReloadKey((k) => k + 1)
                }}
              >
                {at(lang, "retry")}
              </button>
            </>
          ) : (
            <p>{at(lang, "loading")}</p>
          )}
        </div>
      </div>
    )
  }

  // ------------------------------------------------------------------
  // Handlers (safe to reference model below)
  // ------------------------------------------------------------------
  const selectPlanet = (nodeId: string, fqn: string) => {
    applySelection({ type: "planet", id: nodeId, fqn })
  }

  const handleHit = (hit: Hover) => {
    if (hit.type === "galaxy") {
      const g = model.data.galaxies[hit.index]
      if (g) applySelection({ type: "galaxy", id: g.name })
    } else if (hit.type === "node") {
      const n = model.data.nodes[hit.index]
      if (n) applySelection({ type: "node", id: n.id }, { push: true, keepZoom: true })
    } else if (hit.type === "planet") {
      const n = model.data.nodes[hit.nodeIndex]
      if (n) applySelection({ type: "planet", id: n.id, fqn: hit.fqn })
    } else if (hit.type === "paper") {
      const p = model.data.papers[hit.index]
      if (p) applySelection({ type: "paper", id: p.id })
    } else if (hit.type === "conjecture") {
      const c = model.data.conjectures[hit.index]
      if (c) applySelection({ type: "conjecture", id: c.id })
    } else if (hit.type === "task") {
      const t = model.data.tasks[hit.index]
      if (t) applySelection({ type: "task", id: t.id })
    } else {
      const pr = prsRef.current[hit.index]
      if (pr) window.open(pr.url, "_blank", "noopener,noreferrer")
    }
  }

  const localPoint = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current
    if (!canvas) return { x: 0, y: 0 }
    const rect = canvas.getBoundingClientRect()
    return { x: clientX - rect.left, y: clientY - rect.top }
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return
    const canvas = canvasRef.current
    if (!canvas) return
    try {
      canvas.setPointerCapture(e.pointerId)
    } catch {
      // ignore capture failures
    }
    const pt = localPoint(e.clientX, e.clientY)
    pointersRef.current.set(e.pointerId, pt)
    cancelAnim()
    if (pointersRef.current.size === 1) {
      dragRef.current = {
        startX: pt.x,
        startY: pt.y,
        cam: { ...cameraRef.current },
        moved: false,
        pointerId: e.pointerId,
      }
      pinchRef.current = null
      canvas.style.cursor = "grabbing"
    } else if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values())
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
      const midX = (pts[0].x + pts[1].x) / 2
      const midY = (pts[0].y + pts[1].y) / 2
      const cam = { ...cameraRef.current }
      const { w, h } = sizeRef.current
      const world = screenToWorld(midX, midY, cam, w, h)
      pinchRef.current = {
        dist: Math.max(1, dist),
        midX,
        midY,
        cam,
        worldX: world.x,
        worldY: world.y,
      }
      dragRef.current = null
      hoverRef.current = null
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const pt = localPoint(e.clientX, e.clientY)
    const pointers = pointersRef.current
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, pt)
    if (pointers.size >= 2 && pinchRef.current) {
      const pts = Array.from(pointers.values())
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
      const midX = (pts[0].x + pts[1].x) / 2
      const midY = (pts[0].y + pts[1].y) / 2
      const pinch = pinchRef.current
      const { w, h } = sizeRef.current
      const zoom = clampZoom(pinch.cam.zoom * (dist / pinch.dist))
      cameraRef.current = {
        zoom,
        cx: pinch.worldX - (midX - w / 2) / zoom,
        cy: pinch.worldY - (midY - h / 2) / zoom,
      }
      hoverRef.current = null
      syncContext()
      return
    }
    const drag = dragRef.current
    if (drag && pointers.size === 1) {
      const dx = pt.x - drag.startX
      const dy = pt.y - drag.startY
      if (!drag.moved && Math.hypot(dx, dy) > 4) drag.moved = true
      if (drag.moved) {
        cameraRef.current = {
          cx: drag.cam.cx - dx / drag.cam.zoom,
          cy: drag.cam.cy - dy / drag.cam.zoom,
          zoom: drag.cam.zoom,
        }
        hoverRef.current = null
        canvas.style.cursor = "grabbing"
        syncContext()
      }
      return
    }
    if (e.pointerType === "mouse" || pointers.size === 0) {
      updateHoverAt(pt.x, pt.y)
    }
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const pt = localPoint(e.clientX, e.clientY)
    const had = pointersRef.current.delete(e.pointerId)
    try {
      canvas.releasePointerCapture(e.pointerId)
    } catch {
      // ignore capture failures
    }
    if (pointersRef.current.size < 2) pinchRef.current = null
    if (pointersRef.current.size === 0) {
      const drag = dragRef.current
      dragRef.current = null
      canvas.style.cursor = "grab"
      if (had && drag && drag.pointerId === e.pointerId && !drag.moved) {
        const { w, h } = sizeRef.current
        const hit = hitTestAt({
          model,
          camera: cameraRef.current,
          width: w,
          height: h,
          selection: selectedRef.current,
          showPrs: showPrsRef.current,
          prs: prsRef.current,
          sx: pt.x,
          sy: pt.y,
        })
        if (hit) {
          handleHit(hit)
        } else if (selectedRef.current) {
          selectedRef.current = null
          setSelected(null)
          writeHash(null, true)
        }
      }
      updateHoverAt(pt.x, pt.y)
    } else if (pointersRef.current.size === 1) {
      const remaining = Array.from(pointersRef.current.entries())[0]
      dragRef.current = {
        startX: remaining[1].x,
        startY: remaining[1].y,
        cam: { ...cameraRef.current },
        moved: true,
        pointerId: remaining[0],
      }
    }
  }

  const handlePointerLeave = () => {
    if (pointersRef.current.size === 0) {
      hoverRef.current = null
      const canvas = canvasRef.current
      if (canvas) canvas.style.cursor = "grab"
    }
  }

  const exportSvg = () => {
    const { w, h } = sizeRef.current
    if (w <= 1 || h <= 1) return
    const svg = buildAtlasSvg({
      model,
      camera: cameraRef.current,
      width: w,
      height: h,
      theme: themeRef.current,
      lang,
      selection: selectedRef.current,
      showAllEdges: showAllEdgesRef.current,
      showPrs: showPrsRef.current,
      prs: prsRef.current,
    })
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const sel = selectedRef.current
    const tag = sel ? `${sel.type}-${sel.id}` : "universe"
    const a = document.createElement("a")
    a.href = url
    a.download = `formalchem-atlas-${tag.replace(/[^a-zA-Z0-9._-]+/g, "_")}.svg`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const describeItem = (item: ListItem) => {
    if (item.kind === "galaxy") {
      const g = item.galaxy
      return {
        title: galaxyName(lang, g),
        sub: `${g.monogram} · ${g.entries} ${at(lang, "hud.entries")} · ${formatInt(g.theorems)} ${at(lang, "hud.theorems")}`,
        selection: { type: "galaxy", id: g.name } as Selection,
        pinKey: `galaxy:${g.name}`,
      }
    }
    if (item.kind === "node") {
      const n = item.node
      return {
        title: nodeTitle(lang, n),
        sub: `${domainName(model, lang, n.domain)} · ${n.id} · ${n.theorems} ${at(lang, "hud.theorems")}`,
        selection: { type: "node", id: n.id } as Selection,
        pinKey: `node:${n.id}`,
      }
    }
    if (item.kind === "paper") {
      const p = item.paper
      return {
        title: paperTitle(lang, p),
        sub: `${at(lang, "kind.paper")} · ${domainName(model, lang, p.domain)}${p.pages ? ` · ${at(lang, "drawer.paperPages", { n: p.pages })}` : ""}`,
        selection: { type: "paper", id: p.id } as Selection,
        pinKey: `paper:${p.id}`,
      }
    }
    if (item.kind === "conjecture") {
      const c = item.conjecture
      return {
        title: conjectureTitle(lang, c),
        sub: `${at(lang, "kind.conjecture")} · ${domainName(model, lang, c.domain)}`,
        selection: { type: "conjecture", id: c.id } as Selection,
        pinKey: `conjecture:${c.id}`,
      }
    }
    if (item.kind === "planet") {
      const n = item.node
      const shortName = item.fqn.split(".").pop() ?? item.fqn
      return {
        title: shortName,
        sub: `${at(lang, "kind.planet")} · ${nodeTitle(lang, n)} · ${domainName(model, lang, n.domain)}`,
        selection: { type: "planet", id: n.id, fqn: item.fqn } as Selection,
        pinKey: `planet:${n.id}:${item.fqn}`,
      }
    }
    const t = item.task
    return {
      title: taskTitleFor(lang, t),
      sub: `${at(lang, "kind.task")} · #${t.issue_number ?? "—"} · ${difficultyText(lang, t.difficulty)} · ${domainName(model, lang, t.mapped_domain)}`,
      selection: { type: "task", id: t.id } as Selection,
      pinKey: `task:${t.id}`,
    }
  }

  const jumpToSelection = (sel: Selection) => {
    applySelection(sel)
    if (typeof window !== "undefined" && window.matchMedia(MOBILE_QUERY).matches) {
      setSidebarOpen(false)
    }
  }

  const jumpToItem = (item: ListItem) => {
    jumpToSelection(describeItem(item).selection)
  }

  const onSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault()
      const first = (query.trim() ? searchItems : defaultItems)[0]
      if (first) jumpToItem(first)
    } else if (e.key === "Escape") {
      if (query) {
        e.stopPropagation()
        setQuery("")
      } else {
        searchInputRef.current?.blur()
      }
    }
  }

  // ------------------------------------------------------------------
  // Drawer content
  // ------------------------------------------------------------------
  const drawerSel = selected ?? lastSelected
  const drawerOpen = selected !== null && !(isMobile && sidebarOpen)

  const renderNeighborChips = (indices: number[], dir: "up" | "down") => {
    if (indices.length === 0) {
      return <p className="atlas-muted small">{at(lang, "drawer.noNeighbors")}</p>
    }
    return (
      <div className="atlas-chip-list">
        {indices.map((idx) => {
          const nb = model.data.nodes[idx]
          if (!nb) return null
          return (
            <button
              key={`${dir}:${nb.id}`}
              type="button"
              className={`atlas-chip atlas-chip-${dir}`}
              onClick={() => jumpToSelection({ type: "node", id: nb.id })}
              title={`${nodeTitle(lang, nb)} · ${nb.id}`}
            >
              <span className="atlas-chip-title">{nodeTitle(lang, nb)}</span>
              <span className="atlas-chip-meta">{nb.id}</span>
            </button>
          )
        })}
      </div>
    )
  }

  const renderDrawerContent = () => {
    if (!drawerSel) return null
    if (drawerSel.type === "galaxy") {
      const gi = model.galaxyByName.get(drawerSel.id)
      if (gi === undefined) return null
      const g = model.data.galaxies[gi]
      const members = model.members[gi] ?? []
      const stats = model.domainEdgeStats.get(g.name) ?? { internal: 0, cross: 0 }
      const total = g.faithful + g.caveats
      const passRate = total > 0 ? percent(g.faithful, total) : null
      const chemlibPct = g.entries > 0 ? percent(g.chemlib_entries, g.entries) : 0
      const hubs = (model.domainHubs.get(g.name) ?? []).slice(0, 10)
      const pinKey = `galaxy:${g.name}`
      const pinned = pins.includes(pinKey)
      const summary =
        g.entries === 0
          ? lang === "zh"
            ? `「${galaxyName(lang, g)}」是预留的基础设施星系，目前尚未登记正式条目。`
            : `${galaxyName(lang, g)} is a reserved infrastructure galaxy with no registered entries yet.`
          : lang === "zh"
            ? `「${galaxyName(lang, g)}」星系包含 ${g.entries} 个化学主题与 ${formatInt(g.theorems)} 条已登记定理，其中 chemlib 上游稳定核 ${g.chemlib_entries} 个、FormalChem 领域平台 ${g.formalchem_entries} 个；双盲语义审计全部通过（无附加限定 ${g.faithful} 个、附适用边界 ${g.caveats} 个）；内部依赖 ${stats.internal} 条、跨学科依赖 ${stats.cross} 条。`
            : `${galaxyName(lang, g)} holds ${g.entries} topics and ${formatInt(g.theorems)} registered theorems: ${g.chemlib_entries} chemlib core modules and ${g.formalchem_entries} FormalChem modules; ${g.faithful} faithful and ${g.caveats} with caveats under double-blind semantic audit; ${stats.internal} internal and ${stats.cross} cross-domain dependency edges.`
      return (
        <>
          <div className="atlas-drawer-head">
            <div>
              <p className="atlas-kicker">{at(lang, "kind.galaxy")} · {at(lang, `group.${g.group}` as StringKey)}</p>
              <h2 className="atlas-drawer-title">{galaxyName(lang, g)}</h2>
              <p className="atlas-drawer-alt">{g.label} · {g.monogram}</p>
            </div>
            <button
              type="button"
              className="atlas-drawer-close"
              onClick={() => applySelection(null, { fly: false })}
              aria-label={at(lang, "drawer.close")}
            >
              ×
            </button>
          </div>
          <div className="atlas-action-row">
            <button
              type="button"
              className={`atlas-action-btn${pinned ? " is-pinned" : ""}`}
              onClick={() => togglePin(pinKey)}
              aria-pressed={pinned}
            >
              ★ {pinned ? at(lang, "drawer.pinned") : at(lang, "drawer.pin")}
            </button>
            <button
              type="button"
              className="atlas-action-btn"
              onClick={() => flyTo({ cx: g.x, cy: g.y, zoom: 1.15 }, 420)}
            >
              {at(lang, "drawer.focusGalaxy")}
            </button>
          </div>
          <div className="atlas-drawer-section">
            <h3>{at(lang, "drawer.galaxySummary")}</h3>
            <p className="atlas-summary-text">{summary}</p>
          </div>
          <div className="atlas-stat-grid">
            <div className="atlas-stat-card">
              <span className="atlas-stat-value">{formatInt(g.entries)}</span>
              <span className="atlas-stat-label">{at(lang, "hud.entries")}</span>
            </div>
            <div className="atlas-stat-card">
              <span className="atlas-stat-value">{formatInt(g.theorems)}</span>
              <span className="atlas-stat-label">{at(lang, "hud.theorems")}</span>
            </div>
            <div className="atlas-stat-card">
              <span className="atlas-stat-value">{passRate === null ? "—" : `${passRate}%`}</span>
              <span className="atlas-stat-label">{at(lang, "drawer.auditRate")}</span>
            </div>
            <div className="atlas-stat-card">
              <span className="atlas-stat-value">{stats.internal} / {stats.cross}</span>
              <span className="atlas-stat-label">{lang === "zh" ? "内部 / 跨域连接" : "internal / cross"}</span>
            </div>
          </div>
          <div className="atlas-drawer-section">
            <h3>{at(lang, "drawer.chemlibShare")}</h3>
            <div className="atlas-share-bar" aria-hidden="true">
              <span className="atlas-share-chemlib" style={{ width: `${chemlibPct}%` }} />
              <span className="atlas-share-formalchem" style={{ width: `${100 - chemlibPct}%` }} />
            </div>
            <p className="atlas-muted small">
              {at(lang, "repo.chemlib")} {g.chemlib_entries} · {at(lang, "repo.formalchem")} {g.formalchem_entries}
            </p>
          </div>
          <div className="atlas-drawer-section">
            <h3>{at(lang, "drawer.hubs")}</h3>
            <div className="atlas-chip-list">
              {hubs.map((ni) => {
                const n = model.data.nodes[ni]
                if (!n) return null
                return (
                  <button
                    key={n.id}
                    type="button"
                    className="atlas-chip atlas-chip-hub"
                    onClick={() => jumpToSelection({ type: "node", id: n.id })}
                    title={`${nodeTitle(lang, n)} · out ${n.out_deg}`}
                  >
                    <span className="atlas-chip-title">{nodeTitle(lang, n)}</span>
                    <span className="atlas-chip-meta">
                      {n.id} · ↓ {n.out_deg} · {n.theorems} {at(lang, "hud.theorems")}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
          <div className="atlas-drawer-section">
            <h3>{at(lang, "drawer.modules")} ({members.length})</h3>
            <div className="atlas-chip-list">
              {(model.domainHubs.get(g.name) ?? members).map((ni) => {
                const n = model.data.nodes[ni]
                if (!n) return null
                return (
                  <button
                    key={`all:${n.id}`}
                    type="button"
                    className={`atlas-chip atlas-chip-module repo-${n.repo}`}
                    onClick={() => jumpToSelection({ type: "node", id: n.id })}
                    title={`${nodeTitle(lang, n)} · ${n.id}`}
                  >
                    <span className="atlas-chip-title">{nodeTitle(lang, n)}</span>
                    <span className="atlas-chip-meta">
                      {n.id} · {n.theorems} {at(lang, "hud.theorems")} · {verdictText(lang, n.verdict)}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </>
      )
    }

    if (drawerSel.type === "paper") {
      const pi = model.paperById.get(drawerSel.id)
      if (pi === undefined) return null
      const p = model.data.papers[pi]
      const pinKey = `paper:${p.id}`
      const pinned = pins.includes(pinKey)
      return (
        <>
          <div className="atlas-drawer-head">
            <div>
              <p className="atlas-kicker">{at(lang, "kind.paper")} · {domainName(model, lang, p.domain)}</p>
              <h2 className="atlas-drawer-title">{paperTitle(lang, p)}</h2>
              {lang === "zh" && p.title && p.title !== p.title_zh && (
                <p className="atlas-drawer-alt">{p.title}</p>
              )}
            </div>
            <button
              type="button"
              className="atlas-drawer-close"
              onClick={() => applySelection(null, { fly: false })}
              aria-label={at(lang, "drawer.close")}
            >
              ×
            </button>
          </div>
          <div className="atlas-badge-row">
            <span className="atlas-badge">{p.pages ? at(lang, "drawer.paperPages", { n: p.pages }) : at(lang, "kind.paper")}</span>
            <span className="atlas-badge">{p.theorems} {at(lang, "hud.theorems")}</span>
            <span className="atlas-badge">{p.id}</span>
          </div>
          <div className="atlas-action-row">
            <button
              type="button"
              className={`atlas-action-btn${pinned ? " is-pinned" : ""}`}
              onClick={() => togglePin(pinKey)}
              aria-pressed={pinned}
            >
              ★ {pinned ? at(lang, "drawer.pinned") : at(lang, "drawer.pin")}
            </button>
            <button
              type="button"
              className="atlas-action-btn"
              onClick={() => jumpToSelection({ type: "galaxy", id: p.domain })}
            >
              {domainName(model, lang, p.domain)}
            </button>
          </div>
          <div className="atlas-drawer-section">
            <h3>{at(lang, "kind.paper")}</h3>
            <div className="atlas-link-row">
              {p.pdf_url && (
                <a href={p.pdf_url} target="_blank" rel="noopener noreferrer">
                  {at(lang, "drawer.paperPdf")} ↗
                </a>
              )}
              {p.doi_url && (
                <a href={p.doi_url} target="_blank" rel="noopener noreferrer">
                  {at(lang, "drawer.paperDoi")} ↗
                </a>
              )}
              {p.derivation_url && (
                <a href={p.derivation_url} target="_blank" rel="noopener noreferrer">
                  {at(lang, "drawer.paperDerivation")} ↗
                </a>
              )}
              {model.nodeById.has(p.entry_id) ? (
                <a href={withBase(entryPath(lang, p.entry_id), base)}>
                  {at(lang, "drawer.entryPage")} ↗
                </a>
              ) : (
                <a
                  href={withBase(
                    `${localePath(lang, "research/")}#paper-${encodeURIComponent(p.entry_id)}`,
                    base,
                  )}
                >
                  {at(lang, "drawer.researchArchive")} ↗
                </a>
              )}
            </div>
          </div>
          <div className="atlas-drawer-section">
            <h3>{at(lang, "drawer.hubs")}</h3>
            <div className="atlas-chip-list">
              {(model.paperHubTargets[pi] ?? []).map((ni) => {
                const n = model.data.nodes[ni]
                if (!n) return null
                return (
                  <button
                    key={`paper-hub:${n.id}`}
                    type="button"
                    className="atlas-chip atlas-chip-hub"
                    onClick={() => jumpToSelection({ type: "node", id: n.id })}
                  >
                    <span className="atlas-chip-title">{nodeTitle(lang, n)}</span>
                    <span className="atlas-chip-meta">{n.id} · ↓ {n.out_deg}</span>
                  </button>
                )
              })}
            </div>
          </div>
        </>
      )
    }

    if (drawerSel.type === "conjecture") {
      const ci = model.conjectureById.get(drawerSel.id)
      if (ci === undefined) return null
      const c = model.data.conjectures[ci]
      const pinKey = `conjecture:${c.id}`
      const pinned = pins.includes(pinKey)
      const body = lang === "zh" ? c.body_zh || c.body : c.body
      return (
        <>
          <div className="atlas-drawer-head">
            <div>
              <p className="atlas-kicker">{at(lang, "kind.conjecture")} · {domainName(model, lang, c.domain)}</p>
              <h2 className="atlas-drawer-title">{conjectureTitle(lang, c)}</h2>
            </div>
            <button
              type="button"
              className="atlas-drawer-close"
              onClick={() => applySelection(null, { fly: false })}
              aria-label={at(lang, "drawer.close")}
            >
              ×
            </button>
          </div>
          <div className="atlas-badge-row">
            <span className="atlas-badge">{c.id}</span>
            <span className="atlas-badge">{domainName(model, lang, c.domain)}</span>
          </div>
          <div className="atlas-action-row">
            <button
              type="button"
              className={`atlas-action-btn${pinned ? " is-pinned" : ""}`}
              onClick={() => togglePin(pinKey)}
              aria-pressed={pinned}
            >
              ★ {pinned ? at(lang, "drawer.pinned") : at(lang, "drawer.pin")}
            </button>
          </div>
          <div className="atlas-drawer-section">
            <p className="atlas-summary-text">{body}</p>
          </div>
          <div className="atlas-link-row">
            <a href={c.repo_url} target="_blank" rel="noopener noreferrer">
              {at(lang, "drawer.conjectureLink")} ↗
            </a>
            <a href="https://github.com/FormalChem/FormalChem-Research" target="_blank" rel="noopener noreferrer">
              {at(lang, "drawer.claim")} ↗
            </a>
          </div>
        </>
      )
    }

    if (drawerSel.type === "task") {
      const ti = model.taskById.get(drawerSel.id)
      if (ti === undefined) return null
      const task = model.data.tasks[ti]
      const pinKey = `task:${task.id}`
      const pinned = pins.includes(pinKey)
      return (
        <>
          <div className="atlas-drawer-head">
            <div>
              <p className="atlas-kicker">{at(lang, "kind.task")} · {domainName(model, lang, task.mapped_domain)}</p>
              <h2 className="atlas-drawer-title">{taskTitleFor(lang, task)}</h2>
            </div>
            <button
              type="button"
              className="atlas-drawer-close"
              onClick={() => applySelection(null, { fly: false })}
              aria-label={at(lang, "drawer.close")}
            >
              ×
            </button>
          </div>
          <div className="atlas-badge-row">
            <span className="atlas-badge">{task.id}</span>
            <span className="atlas-badge">{difficultyText(lang, task.difficulty)}</span>
            {task.issue_number !== null && (
              <span className="atlas-badge">Issue #{task.issue_number}</span>
            )}
            <span className="atlas-badge">{domainName(model, lang, task.mapped_domain)}</span>
          </div>
          <div className="atlas-action-row">
            <button
              type="button"
              className={`atlas-action-btn${pinned ? " is-pinned" : ""}`}
              onClick={() => togglePin(pinKey)}
              aria-pressed={pinned}
            >
              ★ {pinned ? at(lang, "drawer.pinned") : at(lang, "drawer.pin")}
            </button>
          </div>
          <div className="atlas-drawer-section">
            <p className="atlas-summary-text">{taskSummary(lang, task)}</p>
          </div>
          <div className="atlas-link-row">
            {task.issue_url && (
              <a href={task.issue_url} target="_blank" rel="noopener noreferrer">
                {at(lang, "drawer.claimTask", { n: task.issue_number ?? "" })} ↗
              </a>
            )}
            <button
              type="button"
              className="atlas-action-btn"
              onClick={() => copyWithFeedback(`formalchem claim acquire ${task.id}`, `claim:${task.id}`)}
            >
              {copiedField === `claim:${task.id}`
                ? at(lang, "dialog.reader.copied")
                : `${at(lang, "drawer.copyClaimCmd")}: formalchem claim acquire ${task.id}`}
            </button>
            <a href={withBase(localePath(lang, "tasks/"), base)}>
              {at(lang, "drawer.taskBoard")} ↗
            </a>
          </div>
        </>
      )
    }

    if (drawerSel.type === "planet") {
      const ni = model.nodeById.get(drawerSel.id)
      if (ni === undefined) return null
      const node = model.data.nodes[ni]
      const shortName = drawerSel.fqn.split(".").pop() ?? drawerSel.fqn
      const declKey = `${lang}:${node.domain}`
      const declMap = declMaps[declKey]
      const declStat = declStatus[declKey]
      const def = declMap?.[drawerSel.fqn]
      const pinKey = `planet:${node.id}:${drawerSel.fqn}`
      const pinned = pins.includes(pinKey)
      return (
        <>
          <div className="atlas-drawer-head">
            <div>
              <p className="atlas-kicker">{at(lang, "kind.planet")} · {domainName(model, lang, node.domain)}</p>
              <h2 className="atlas-drawer-title">{shortName}</h2>
            </div>
            <button
              type="button"
              className="atlas-drawer-close"
              onClick={() => applySelection(null, { fly: false })}
              aria-label={at(lang, "drawer.close")}
            >
              ×
            </button>
          </div>
          <div className="atlas-fqn-box">
            <span className="atlas-fqn-label">{at(lang, "drawer.fqn")}</span>
            <code>{drawerSel.fqn}</code>
            <button
              type="button"
              className="atlas-mini-btn"
              onClick={() => copyWithFeedback(drawerSel.fqn, "fqn")}
            >
              {copiedField === "fqn" ? at(lang, "context.copied") : at(lang, "drawer.copyFqn")}
            </button>
          </div>
          <div className="atlas-action-row">
            <button
              type="button"
              className={`atlas-action-btn${pinned ? " is-pinned" : ""}`}
              onClick={() => togglePin(pinKey)}
              aria-pressed={pinned}
            >
              ★ {pinned ? at(lang, "drawer.pinned") : at(lang, "drawer.pin")}
            </button>
          </div>
          <div className="atlas-drawer-section">
            <h3>{at(lang, "dialog.reader.definitions")}</h3>
            {declStat === "loading" && !declMap ? (
              <p className="atlas-muted small">{at(lang, "drawer.definitionsLoading")}</p>
            ) : def ? (
              <p className="atlas-def-text">{def}</p>
            ) : (
              <p className="atlas-muted small">
                {declStat === "error"
                  ? at(lang, "drawer.definitionsError")
                  : at(lang, "drawer.noDefinition")}
              </p>
            )}
          </div>
          <div className="atlas-drawer-section">
            <p className="atlas-muted small">
              {at(lang, "drawer.planetOf")}: {nodeTitle(lang, node)} · {node.id}
            </p>
            <div className="atlas-link-row">
              <button
                type="button"
                className="atlas-link-btn"
                onClick={() => jumpToSelection({ type: "node", id: node.id })}
              >
                {at(lang, "drawer.backToTopic")}
              </button>
              <button
                type="button"
                className="atlas-link-btn"
                onClick={() => setDialog("reader")}
              >
                {at(lang, "drawer.readFull")}
              </button>
              <a href={withBase(entryPath(lang, node.id), base)}>
                {at(lang, "drawer.entryPage")} ↗
              </a>
              <a href={node.url} target="_blank" rel="noopener noreferrer">
                {at(lang, "drawer.source")} ↗
              </a>
            </div>
          </div>
        </>
      )
    }

    // Node
    const ni = model.nodeById.get(drawerSel.id)
    if (ni === undefined) return null
    const node = model.data.nodes[ni]
    const upstream = model.nodeUpstream[ni] ?? []
    const downstream = model.nodeDownstream[ni] ?? []
    const pinKey = `node:${node.id}`
    const pinned = pins.includes(pinKey)
    const otherTitle =
      lang === "zh"
        ? node.title !== (node.title_zh || node.title)
          ? node.title
          : ""
        : node.title_zh && node.title_zh !== node.title
          ? node.title_zh
          : ""
    const declKey = `${lang}:${node.domain}`
    const declMap = declMaps[declKey]
    const declStat = declStatus[declKey]
    const decls = flattenDecls(node)
    const shown = showAllDecls ? decls : decls.slice(0, 24)
    return (
      <>
        <div className="atlas-drawer-head">
          <div>
            <p className="atlas-kicker">{at(lang, "kind.node")} · {domainName(model, lang, node.domain)}</p>
            <h2 className="atlas-drawer-title">{nodeTitle(lang, node)}</h2>
            {otherTitle && <p className="atlas-drawer-alt">{otherTitle}</p>}
          </div>
          <button
            type="button"
            className="atlas-drawer-close"
            onClick={() => applySelection(null, { fly: false })}
            aria-label={at(lang, "drawer.close")}
          >
            ×
          </button>
        </div>
        <div className="atlas-badge-row">
          <span className={`atlas-badge repo-${node.repo}`}>{repoText(lang, node.repo)}</span>
          <button
            type="button"
            className="atlas-badge atlas-badge-btn"
            onClick={() => jumpToSelection({ type: "galaxy", id: node.domain })}
          >
            {domainName(model, lang, node.domain)}
          </button>
          {node.depth && <span className="atlas-badge">{depthText(lang, node.depth)}</span>}
          <span
            className={`atlas-badge verdict-${node.verdict === "verified_faithful" ? "faithful" : "caveats"}`}
          >
            {verdictText(lang, node.verdict)}
          </span>
          <span className="atlas-badge">{node.theorems} {at(lang, "hud.theorems")}</span>
          {node.caveats_count > 0 && (
            <span className="atlas-badge verdict-caveats">{node.caveats_count} caveats</span>
          )}
        </div>
        <div className="atlas-action-row">
          <button
            type="button"
            className={`atlas-action-btn${pinned ? " is-pinned" : ""}`}
            onClick={() => togglePin(pinKey)}
            aria-pressed={pinned}
          >
            ★ {pinned ? at(lang, "drawer.pinned") : at(lang, "drawer.pin")}
          </button>
          <button type="button" className="atlas-action-btn" onClick={() => viewPlanets(node.id)}>
            {at(lang, "drawer.viewPlanets")}
          </button>
          <button type="button" className="atlas-action-btn" onClick={() => setDialog("reader")}>
            {at(lang, "drawer.readFull")}
          </button>
        </div>
        <div className="atlas-drawer-section">
          <h3>{at(lang, "drawer.upstream")} ({upstream.length})</h3>
          {renderNeighborChips(upstream, "up")}
        </div>
        <div className="atlas-drawer-section">
          <h3>{at(lang, "drawer.downstream")} ({downstream.length})</h3>
          {renderNeighborChips(downstream, "down")}
        </div>
        <div className="atlas-drawer-section">
          <h3>{at(lang, "drawer.planets")} ({decls.length})</h3>
          <div className="atlas-decl-list">
            {shown.map((d) => {
              const def = declMap?.[d.fqn]
              return (
                <button
                  key={d.fqn}
                  type="button"
                  className="atlas-decl-row"
                  onClick={() => selectPlanet(node.id, d.fqn)}
                >
                  <code className="atlas-decl-name">{d.name}</code>
                  <span className="atlas-decl-def">
                    {def
                      ? def
                      : declStat === "loading"
                        ? at(lang, "drawer.definitionsLoading")
                        : declStat === "error"
                          ? at(lang, "drawer.definitionsError")
                          : at(lang, "drawer.noDefinition")}
                  </span>
                </button>
              )
            })}
          </div>
          {decls.length > 24 && (
            <button
              type="button"
              className="atlas-more-btn"
              onClick={() => setShowAllDecls((v) => !v)}
            >
              {showAllDecls
                ? at(lang, "drawer.showFewer")
                : at(lang, "drawer.showAllDecls", { n: decls.length })}
            </button>
          )}
        </div>
        <div className="atlas-link-row">
          <a href={withBase(entryPath(lang, node.id), base)}>
            {at(lang, "drawer.entryPage")} ↗
          </a>
          <a href={node.url} target="_blank" rel="noopener noreferrer">
            {at(lang, "drawer.source")} ↗
          </a>
          {node.pdf_url && (
            <a href={node.pdf_url} target="_blank" rel="noopener noreferrer">
              {at(lang, "drawer.paperPdf")} ↗
            </a>
          )}
          {node.doi_url && (
            <a href={node.doi_url} target="_blank" rel="noopener noreferrer">
              DOI ↗
            </a>
          )}
        </div>
      </>
    )
  }

  // ------------------------------------------------------------------
  // Dialog content
  // ------------------------------------------------------------------
  const readerNode =
    selected && (selected.type === "node" || selected.type === "planet")
      ? model.data.nodes[model.nodeById.get(selected.id) ?? -1] ?? null
      : null
  const readerFocusedFqn = selected?.type === "planet" ? selected.fqn : null
  const readerBibtex = readerNode ? buildEntryBibtex(model, readerNode, lang, base) : ""

  const overviewRows = model.data.galaxies.map((g, gi) => {
    const stat = model.domainEdgeStats.get(g.name) ?? { internal: 0, cross: 0 }
    const total = g.faithful + g.caveats
    return {
      g,
      index: gi,
      rate: total > 0 ? percent(g.faithful, total) : null,
      internal: stat.internal,
      cross: stat.cross,
    }
  })

  const totals = model.totals
  const auditedTotal = totals.faithful + totals.caveats
  const auditPct = percent(auditedTotal, totals.nodes)
  const listItems = query.trim() ? searchItems : defaultItems
  const visibleItems = listItems.slice(0, listLimit)

  const sidebarRow = (item: ListItem) => {
    const info = describeItem(item)
    return (
      <li key={item.key} className="atlas-list-row-wrap">
        <button
          type="button"
          className="atlas-list-row"
          onClick={() => jumpToItem(item)}
          title={info.title}
        >
          <span className={`atlas-row-dot dot-${item.kind}`} aria-hidden="true" />
          <span className="atlas-row-main">
            <span className="atlas-row-title">{info.title}</span>
            <span className="atlas-row-sub">{info.sub}</span>
          </span>
        </button>
      </li>
    )
  }

  return (
    <div className="atlas-app" data-atlas-theme={theme} ref={appRef}>
      <div className="atlas-contextbar" role="toolbar" aria-label={at(lang, "title")}>
        <div className="atlas-context-left">
          <button
            type="button"
            className="atlas-icon-btn"
            onClick={() => setSidebarOpen((v) => !v)}
            aria-label={at(lang, sidebarOpen ? "sidebar.collapse" : "sidebar.expand")}
            title={at(lang, sidebarOpen ? "sidebar.collapse" : "sidebar.expand")}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
          <button
            type="button"
            className="atlas-text-btn"
            onClick={goUp}
            title={at(lang, "context.back")}
          >
            {at(lang, "context.back")}
          </button>
          <nav className="atlas-breadcrumb" aria-label={at(lang, "title")}>
            {crumbs.map((crumb, idx) => (
              <span key={crumb.key} className="atlas-crumb">
                {idx > 0 && <span className="atlas-crumb-sep" aria-hidden="true">›</span>}
                <button
                  type="button"
                  className={`atlas-crumb-btn${crumb.current ? " is-current" : ""}`}
                  onClick={crumb.onClick}
                  aria-current={crumb.current ? "page" : undefined}
                  title={crumb.label}
                >
                  {crumb.label}
                </button>
              </span>
            ))}
          </nav>
        </div>
        <div className="atlas-context-right">
          <button
            type="button"
            className={`atlas-pill-btn${showPrs ? " is-active" : ""}`}
            onClick={() => setShowPrs((v) => !v)}
            aria-pressed={showPrs}
            title={at(lang, showPrs ? "context.prs.off" : "context.prs")}
          >
            <span className="atlas-pr-dot" aria-hidden="true" />
            {at(lang, "context.prs")} <span className="atlas-count">{prs.length}</span>
          </button>
          <button
            type="button"
            className="atlas-text-btn"
            onClick={toggleTheme}
            title={at(lang, theme === "dark" ? "context.theme.toLight" : "context.theme.toDark")}
          >
            {theme === "dark" ? "☀" : "☾"}{" "}
            {at(lang, theme === "dark" ? "context.theme.toLight" : "context.theme.toDark")}
          </button>
          <button type="button" className="atlas-text-btn" onClick={copyLink}>
            {copiedField === "link" ? at(lang, "context.copied") : at(lang, "context.copy")}
          </button>
          <button type="button" className="atlas-text-btn" onClick={() => setDialog("overview")}>
            {at(lang, "context.overview")}
          </button>
          <button type="button" className="atlas-text-btn" onClick={() => setDialog("progress")}>
            {at(lang, "context.progress")}
          </button>
          <button type="button" className="atlas-text-btn" onClick={() => setDialog("reader")}>
            {at(lang, "context.reader")}
          </button>
          <button type="button" className="atlas-text-btn" onClick={() => setDialog("help")}>
            {at(lang, "context.help")}
          </button>
        </div>
      </div>

      <div className="atlas-workspace">
        <aside
          className={`atlas-sidebar${sidebarOpen ? " is-open" : ""}`}
          data-open={sidebarOpen ? "true" : "false"}
          aria-label={at(lang, "sidebar.list")}
          inert={!sidebarOpen}
        >
          <div className="atlas-sidebar-inner">
            <div className="atlas-sidebar-head">
              <span className="atlas-sidebar-title">{at(lang, "sidebar.list")}</span>
              <button
                type="button"
                className="atlas-icon-btn"
                onClick={() => setSidebarOpen(false)}
                aria-label={at(lang, "sidebar.collapse")}
                title={at(lang, "sidebar.collapse")}
              >
                ‹
              </button>
            </div>
            <div className="atlas-search-wrap">
              <input
                ref={searchInputRef}
                className="atlas-search-input"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={onSearchKeyDown}
                placeholder={at(lang, "search.placeholder")}
                aria-label={at(lang, "search.placeholder")}
              />
              {query && (
                <button
                  type="button"
                  className="atlas-search-clear"
                  onClick={() => {
                    setQuery("")
                    searchInputRef.current?.focus()
                  }}
                  aria-label={at(lang, "search.clear")}
                >
                  ×
                </button>
              )}
            </div>
            <p className="atlas-search-hint">{at(lang, "search.hint")}</p>

            {pinnedItems.length > 0 && (
              <section className="atlas-sidebar-section">
                <h3 className="atlas-sidebar-heading">
                  ★ {at(lang, "pinned.title")} <span className="atlas-count">{pinnedItems.length}</span>
                </h3>
                <ul className="atlas-list">
                  {pinnedItems.map((item) => (
                    <li key={item.key} className="atlas-list-row-wrap">
                      <button
                        type="button"
                        className="atlas-list-row is-pinned"
                        onClick={() => jumpToSelection(item.selection)}
                        title={item.title}
                      >
                        <span className={`atlas-row-dot dot-${item.selection.type}`} aria-hidden="true" />
                        <span className="atlas-row-main">
                          <span className="atlas-row-title">{item.title}</span>
                          <span className="atlas-row-sub">{item.kind}</span>
                        </span>
                      </button>
                      <button
                        type="button"
                        className="atlas-row-remove"
                        onClick={() => setPins((prev) => prev.filter((k) => k !== item.key))}
                        aria-label={at(lang, "pinned.remove")}
                        title={at(lang, "pinned.remove")}
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {!query.trim() && (
              <>
                <div className="atlas-seg" role="group" aria-label={at(lang, "view.label")}>
                  <button
                    type="button"
                    className={viewMode === "subjects" ? "is-active" : ""}
                    aria-pressed={viewMode === "subjects"}
                    onClick={() => setViewMode("subjects")}
                  >
                    {at(lang, "view.subjects")}
                  </button>
                  <button
                    type="button"
                    className={viewMode === "all" ? "is-active" : ""}
                    aria-pressed={viewMode === "all"}
                    onClick={() => setViewMode("all")}
                  >
                    {at(lang, "view.all", { n: formatInt(model.data.stats.nodes) })}
                  </button>
                </div>
                <div className="atlas-filters">
                  <label className="atlas-filter">
                    <span>{at(lang, "collection.label")}</span>
                    <select
                      value={collection}
                      onChange={(e) => setCollection(e.target.value as CollectionFilter)}
                    >
                      <option value="all">{at(lang, "collection.all")}</option>
                      <option value="chemlib">{at(lang, "collection.chemlib")}</option>
                      <option value="formalchem">{at(lang, "collection.formalchem")}</option>
                      <option value="papers">{at(lang, "collection.papers")}</option>
                      <option value="conjectures">{at(lang, "collection.conjectures")}</option>
                      <option value="tasks">{at(lang, "collection.tasks")}</option>
                    </select>
                  </label>
                  <label className="atlas-filter">
                    <span>{at(lang, "show.label")}</span>
                    <select
                      value={showFilter}
                      onChange={(e) => setShowFilter(e.target.value as ShowFilter)}
                    >
                      <option value="all">{at(lang, "show.all")}</option>
                      <option value="faithful">{at(lang, "show.faithful")}</option>
                      <option value="caveats">{at(lang, "show.caveats")}</option>
                      <option value="pdf">{at(lang, "show.pdf")}</option>
                      <option value="l3">{at(lang, "show.l3")}</option>
                      <option value="pinned">{at(lang, "show.pinned")}</option>
                    </select>
                  </label>
                </div>
              </>
            )}

            <section className="atlas-sidebar-section">
              {query.trim() && (
                <h3 className="atlas-sidebar-heading">
                  {at(lang, "search.results")} <span className="atlas-count">{searchItems.length}</span>
                </h3>
              )}
              {visibleItems.length === 0 ? (
                <p className="atlas-empty">
                  {showFilter === "pinned" && !query.trim()
                    ? at(lang, "pinned.empty")
                    : at(lang, "search.noResults")}
                </p>
              ) : (
                <ul className="atlas-list">{visibleItems.map((item) => sidebarRow(item))}</ul>
              )}
              {listItems.length > visibleItems.length && (
                <button
                  type="button"
                  className="atlas-more-btn"
                  onClick={() => setListLimit((n) => n + 200)}
                >
                  {at(lang, "sidebar.more")} ({visibleItems.length}/{listItems.length})
                </button>
              )}
            </section>
          </div>
        </aside>

        <div className="atlas-stage" ref={stageRef}>
          <canvas
            ref={canvasRef}
            className="atlas-canvas"
            role="img"
            aria-label={at(lang, "title")}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onPointerLeave={handlePointerLeave}
          />
          {!sidebarOpen && (
            <button
              type="button"
              className="atlas-sidebar-expand"
              onClick={() => setSidebarOpen(true)}
              aria-label={at(lang, "sidebar.expand")}
              title={at(lang, "sidebar.expand")}
            >
              ☰
            </button>
          )}

          <div className="atlas-hud" aria-live="polite">
            <div className="atlas-hud-head">
              <span className="atlas-level-badge">L{viewContext.level}</span>
              <span className="atlas-hud-stats">{hudStat}</span>
            </div>
            <div className="atlas-hud-legend" aria-label={at(lang, "legend.title")}>
              <span className="atlas-legend-item">
                <i className="atlas-swatch swatch-chemlib" aria-hidden="true" />
                {at(lang, "legend.chemlib")}
              </span>
              <span className="atlas-legend-item">
                <i className="atlas-swatch swatch-formalchem" aria-hidden="true" />
                {at(lang, "legend.formalchem")}
              </span>
              <span className="atlas-legend-item">
                <i className="atlas-swatch swatch-caveats" aria-hidden="true" />
                {at(lang, "legend.caveats")}
              </span>
              <span className="atlas-legend-item">
                <i className="atlas-swatch swatch-paper" aria-hidden="true" />
                {at(lang, "legend.paper")}
              </span>
              <span className="atlas-legend-item">
                <i className="atlas-swatch swatch-conjecture" aria-hidden="true" />
                {at(lang, "legend.conjecture")}
              </span>
              <span className="atlas-legend-item">
                <i className="atlas-swatch swatch-task" aria-hidden="true" />
                {at(lang, "legend.task")}
              </span>
              <span className="atlas-legend-item">
                <i className="atlas-swatch swatch-pr" aria-hidden="true" />
                {at(lang, "legend.pr")}
              </span>
            </div>
          </div>

          <div className="atlas-edge-legend">
            <div className="atlas-edge-items">
              <span className="atlas-edge-item">
                <i className="atlas-edge-line edge-up" aria-hidden="true" />
                {at(lang, "legend.upstream")}
              </span>
              <span className="atlas-edge-item">
                <i className="atlas-edge-line edge-down" aria-hidden="true" />
                {at(lang, "legend.downstream")}
              </span>
              <span className="atlas-edge-item">
                <i className="atlas-edge-line edge-cross" aria-hidden="true" />
                {at(lang, "legend.cross")}
              </span>
              <span className="atlas-edge-item">
                <i className="atlas-edge-line edge-paper" aria-hidden="true" />
                {at(lang, "legend.paperLink")}
              </span>
            </div>
            <button
              type="button"
              className="atlas-edge-toggle"
              onClick={() => setShowAllEdges((v) => !v)}
              aria-pressed={showAllEdges}
            >
              {at(lang, showAllEdges ? "legend.edgesAll" : "legend.edgesSelected")}
            </button>
          </div>

          <div className="atlas-tools" role="group" aria-label={at(lang, "tools.zoomIn")}>
            <button type="button" onClick={() => zoomBy(1.35)} title={at(lang, "tools.zoomIn")} aria-label={at(lang, "tools.zoomIn")}>
              +
            </button>
            <button type="button" onClick={() => zoomBy(1 / 1.35)} title={at(lang, "tools.zoomOut")} aria-label={at(lang, "tools.zoomOut")}>
              −
            </button>
            <button type="button" onClick={fitAll} title={at(lang, "tools.fit")} aria-label={at(lang, "tools.fit")}>
              ⤢
            </button>
            <button type="button" onClick={exportSvg} title={at(lang, "tools.exportSvg")} aria-label={at(lang, "tools.exportSvg")}>
              ↓
            </button>
          </div>
        </div>

        <aside
          className={`atlas-drawer${drawerOpen ? " is-open" : ""}`}
          data-open={drawerOpen ? "true" : "false"}
          aria-hidden={!drawerOpen}
          aria-label={at(lang, "drawer.close")}
          inert={!drawerOpen}
        >
          <div className="atlas-drawer-inner">{renderDrawerContent()}</div>
        </aside>
      </div>

      {/* ---------------- Native dialogs ---------------- */}
      <dialog
        ref={overviewDialogRef}
        className="atlas-dialog"
        aria-label={at(lang, "dialog.overview.title")}
        onClose={() => setDialog((d) => (d === "overview" ? null : d))}
        onClick={(e) => {
          if (e.target === e.currentTarget) setDialog(null)
        }}
      >
        <div className="atlas-dialog-inner">
          <div className="atlas-dialog-head">
            <div>
              <p className="atlas-kicker">{at(lang, "title")}</p>
              <h2>{at(lang, "dialog.overview.title")}</h2>
            </div>
            <button
              type="button"
              className="atlas-dialog-close"
              onClick={() => setDialog(null)}
              aria-label={at(lang, "dialog.close")}
            >
              ×
            </button>
          </div>
          <p className="atlas-dialog-lede">{at(lang, "dialog.overview.lede", {
            nodes: formatInt(model.data.stats.nodes),
            theorems: formatInt(model.data.stats.theorems),
            edges: formatInt(model.data.stats.edges),
            galaxies: model.data.galaxies.length,
          })}</p>
          <div className="atlas-stat-grid atlas-stat-grid-wide">
            <div className="atlas-stat-card">
              <span className="atlas-stat-value">{formatInt(totals.nodes)}</span>
              <span className="atlas-stat-label">{at(lang, "dialog.overview.nodes")}</span>
            </div>
            <div className="atlas-stat-card">
              <span className="atlas-stat-value">{formatInt(totals.theorems)}</span>
              <span className="atlas-stat-label">{at(lang, "dialog.overview.theorems")}</span>
            </div>
            <div className="atlas-stat-card">
              <span className="atlas-stat-value">{formatInt(totals.edges)}</span>
              <span className="atlas-stat-label">{at(lang, "dialog.overview.edges")}</span>
            </div>
            <div className="atlas-stat-card">
              <span className="atlas-stat-value">{formatInt(model.data.stats.cross_domain_edges)}</span>
              <span className="atlas-stat-label">{at(lang, "dialog.overview.cross")}</span>
            </div>
            <div className="atlas-stat-card">
              <span className="atlas-stat-value">{formatInt(totals.papers)}</span>
              <span className="atlas-stat-label">{at(lang, "dialog.overview.papers")}</span>
            </div>
            <div className="atlas-stat-card">
              <span className="atlas-stat-value">{formatInt(totals.conjectures + totals.tasks)}</span>
              <span className="atlas-stat-label">{at(lang, "dialog.overview.open")}</span>
            </div>
            <div className="atlas-stat-card">
              <span className="atlas-stat-value">{auditPct}%</span>
              <span className="atlas-stat-label">{at(lang, "dialog.overview.audit")}</span>
            </div>
            <div className="atlas-stat-card">
              <span className="atlas-stat-value">{model.data.stats.chemlib_rev ?? "—"}</span>
              <span className="atlas-stat-label">{at(lang, "dialog.overview.rev")}</span>
            </div>
          </div>
          <p className="atlas-muted small">{at(lang, "dialog.overview.rowHint")}</p>
          <div className="atlas-table-scroll">
            <table className="atlas-overview-table">
              <thead>
                <tr>
                  <th scope="col">{at(lang, "dialog.overview.col.subject")}</th>
                  <th scope="col" className="num">{at(lang, "dialog.overview.col.entries")}</th>
                  <th scope="col" className="num">{at(lang, "dialog.overview.col.theorems")}</th>
                  <th scope="col" className="num">{at(lang, "dialog.overview.col.repos")}</th>
                  <th scope="col" className="num">{at(lang, "dialog.overview.col.audit")}</th>
                  <th scope="col" className="num">{at(lang, "dialog.overview.col.links")}</th>
                </tr>
              </thead>
              <tbody>
                {overviewRows.map((row) => (
                  <tr key={row.g.name}>
                    <td>
                      <button
                        type="button"
                        className="atlas-table-link"
                        onClick={() => {
                          setDialog(null)
                          jumpToSelection({ type: "galaxy", id: row.g.name })
                        }}
                      >
                        {galaxyName(lang, row.g)}
                      </button>
                      <span className="atlas-table-id">{row.g.monogram}</span>
                    </td>
                    <td className="num">{formatInt(row.g.entries)}</td>
                    <td className="num">{formatInt(row.g.theorems)}</td>
                    <td className="num">{row.g.chemlib_entries} / {row.g.formalchem_entries}</td>
                    <td className="num">{row.rate === null ? "—" : `${row.rate}%`}</td>
                    <td className="num">{row.internal} / {row.cross}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </dialog>

      <dialog
        ref={progressDialogRef}
        className="atlas-dialog"
        aria-label={at(lang, "dialog.progress.title")}
        onClose={() => setDialog((d) => (d === "progress" ? null : d))}
        onClick={(e) => {
          if (e.target === e.currentTarget) setDialog(null)
        }}
      >
        <div className="atlas-dialog-inner">
          <div className="atlas-dialog-head">
            <div>
              <p className="atlas-kicker">{at(lang, "title")}</p>
              <h2>{at(lang, "dialog.progress.title")}</h2>
            </div>
            <button
              type="button"
              className="atlas-dialog-close"
              onClick={() => setDialog(null)}
              aria-label={at(lang, "dialog.close")}
            >
              ×
            </button>
          </div>
          <section className="atlas-dialog-section">
            <h3>{at(lang, "dialog.progress.audit")}</h3>
            <p className="atlas-progress-label">
              {at(lang, "dialog.progress.audited", {
                audited: formatInt(auditedTotal),
                total: formatInt(totals.nodes),
              })}{" "}
              · {auditPct}%
            </p>
            <div className="atlas-audit-bar" aria-hidden="true">
              <span
                className="atlas-audit-faithful"
                style={{ width: `${percent(totals.faithful, totals.nodes)}%` }}
              />
              <span
                className="atlas-audit-caveats"
                style={{ width: `${percent(totals.caveats, totals.nodes)}%` }}
              />
            </div>
            <div className="atlas-audit-legend">
              <span>
                <i className="atlas-swatch swatch-faithful" aria-hidden="true" />
                {at(lang, "dialog.progress.faithful")} {formatInt(totals.faithful)}
              </span>
              <span>
                <i className="atlas-swatch swatch-caveats" aria-hidden="true" />
                {at(lang, "dialog.progress.caveats")} {formatInt(totals.caveats)}
              </span>
            </div>
          </section>
          <div className="atlas-stat-grid atlas-stat-grid-wide">
            <div className="atlas-stat-card">
              <span className="atlas-stat-value">{formatInt(totals.papers)}</span>
              <span className="atlas-stat-label">{at(lang, "dialog.progress.papers")}</span>
            </div>
            <div className="atlas-stat-card">
              <span className="atlas-stat-value">{formatInt(totals.conjectures)}</span>
              <span className="atlas-stat-label">{at(lang, "dialog.progress.conjectures")}</span>
            </div>
            <div className="atlas-stat-card">
              <span className="atlas-stat-value">{formatInt(totals.tasks)}</span>
              <span className="atlas-stat-label">{at(lang, "dialog.progress.tasks")}</span>
            </div>
            <div className="atlas-stat-card">
              <span className="atlas-stat-value">{formatInt(totals.conjectures + totals.tasks)}</span>
              <span className="atlas-stat-label">{at(lang, "dialog.overview.open")}</span>
            </div>
          </div>
          <section className="atlas-dialog-section">
            <h3>{at(lang, "dialog.progress.pinned")} ({pinnedItems.length})</h3>
            <p className="atlas-muted small">{at(lang, "dialog.progress.pinnedHint")}</p>
            {pinnedItems.length === 0 ? (
              <p className="atlas-muted">{at(lang, "pinned.empty")}</p>
            ) : (
              <ul className="atlas-list atlas-pin-list">
                {pinnedItems.map((item) => (
                  <li key={item.key} className="atlas-list-row-wrap">
                    <button
                      type="button"
                      className="atlas-list-row"
                      onClick={() => {
                        setDialog(null)
                        jumpToSelection(item.selection)
                      }}
                    >
                      <span className={`atlas-row-dot dot-${item.selection.type}`} aria-hidden="true" />
                      <span className="atlas-row-main">
                        <span className="atlas-row-title">{item.title}</span>
                        <span className="atlas-row-sub">{item.kind}</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="atlas-row-remove"
                      onClick={() => setPins((prev) => prev.filter((k) => k !== item.key))}
                      aria-label={at(lang, "pinned.remove")}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </dialog>

      <dialog
        ref={readerDialogRef}
        className="atlas-dialog atlas-dialog-wide"
        aria-label={at(lang, "dialog.reader.title")}
        onClose={() => setDialog((d) => (d === "reader" ? null : d))}
        onClick={(e) => {
          if (e.target === e.currentTarget) setDialog(null)
        }}
      >
        <div className="atlas-dialog-inner">
          <div className="atlas-dialog-head">
            <div>
              <p className="atlas-kicker">{at(lang, "dialog.reader.title")}</p>
              <h2>{readerNode ? nodeTitle(lang, readerNode) : at(lang, "dialog.reader.title")}</h2>
            </div>
            <button
              type="button"
              className="atlas-dialog-close"
              onClick={() => setDialog(null)}
              aria-label={at(lang, "dialog.close")}
            >
              ×
            </button>
          </div>
          {!readerNode ? (
            <p className="atlas-muted">{at(lang, "dialog.reader.empty")}</p>
          ) : (
            (() => {
              const node = readerNode
              const declKey = `${lang}:${node.domain}`
              const declMap = declMaps[declKey]
              const declStat = declStatus[declKey]
              const caveats = caveatMap?.[node.id] ?? []
              const declCount = flattenDecls(node).length
              return (
                <>
                  <div className="atlas-badge-row">
                    <span className="atlas-badge">{node.id}</span>
                    <span className={`atlas-badge repo-${node.repo}`}>{repoText(lang, node.repo)}</span>
                    <span className="atlas-badge">{domainName(model, lang, node.domain)}</span>
                    {node.depth && <span className="atlas-badge">{depthText(lang, node.depth)}</span>}
                    <span
                      className={`atlas-badge verdict-${node.verdict === "verified_faithful" ? "faithful" : "caveats"}`}
                    >
                      {verdictText(lang, node.verdict)}
                    </span>
                    <span className="atlas-badge">{declCount} {at(lang, "hud.theorems")}</span>
                  </div>
                  {readerFocusedFqn && (
                    <p className="atlas-reader-focus">
                      {at(lang, "dialog.reader.focusPlanet", {
                        name: readerFocusedFqn.split(".").pop() ?? readerFocusedFqn,
                      })}
                    </p>
                  )}
                  <div className="atlas-action-row">
                    <button
                      type="button"
                      className="atlas-action-btn"
                      onClick={() => copyWithFeedback(readerBibtex, "bibtex")}
                    >
                      {copiedField === "bibtex"
                        ? at(lang, "dialog.reader.copied")
                        : at(lang, "dialog.reader.copyBibtex")}
                    </button>
                    <a
                      className="atlas-action-btn"
                      href={withBase(entryPath(lang, node.id), base)}
                    >
                      {at(lang, "dialog.reader.entryPage")} ↗
                    </a>
                    <a
                      className="atlas-action-btn"
                      href={node.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {at(lang, "dialog.reader.source")} ↗
                    </a>
                  </div>
                  <section className="atlas-dialog-section">
                    <h3>{at(lang, "dialog.reader.declarations", { n: declCount })}</h3>
                    {node.decls.map((block) => (
                      <div key={block.m} className="atlas-reader-module">
                        <h4>{block.m}</h4>
                        <ul className="atlas-reader-decls">
                          {block.n.map((name) => {
                            const fqn = `${block.m}.${name}`
                            const def = declMap?.[fqn]
                            const focused = readerFocusedFqn === fqn
                            return (
                              <li key={fqn} className={focused ? "is-focused" : undefined}>
                                <code>{name}</code>
                                <p>
                                  {def
                                    ? def
                                    : declStat === "loading"
                                      ? at(lang, "drawer.definitionsLoading")
                                      : declStat === "error"
                                        ? at(lang, "drawer.definitionsError")
                                        : at(lang, "drawer.noDefinition")}
                                </p>
                              </li>
                            )
                          })}
                        </ul>
                      </div>
                    ))}
                  </section>
                  <section className="atlas-dialog-section">
                    <h3>{at(lang, "dialog.reader.caveats", { n: node.caveats_count })}</h3>
                    {node.caveats_count === 0 ? (
                      <p className="atlas-muted small">
                        {node.verdict === "verified_faithful"
                          ? at(lang, "dialog.reader.noCaveats")
                          : at(lang, "dialog.reader.caveatsInRegistry")}
                      </p>
                    ) : caveatStatus === "loading" || caveatStatus === "idle" ? (
                      <p className="atlas-muted small">{at(lang, "dialog.reader.caveatsLoading")}</p>
                    ) : caveatStatus === "error" ? (
                      <p className="atlas-muted small">{at(lang, "dialog.reader.caveatsError")}</p>
                    ) : caveats.length === 0 ? (
                      <p className="atlas-muted small">
                        {node.verdict === "verified_faithful"
                          ? at(lang, "dialog.reader.noCaveats")
                          : at(lang, "dialog.reader.caveatsInRegistry")}
                      </p>
                    ) : (
                      <ul className="atlas-caveat-list">
                        {caveats.map((c, idx) => (
                          <li key={idx}>{c}</li>
                        ))}
                      </ul>
                    )}
                  </section>
                  <section className="atlas-dialog-section">
                    <h3>{at(lang, "dialog.reader.bibtex")}</h3>
                    <pre className="atlas-bibtex">{readerBibtex}</pre>
                  </section>
                </>
              )
            })()
          )}
        </div>
      </dialog>

      <dialog
        ref={helpDialogRef}
        className="atlas-dialog"
        aria-label={at(lang, "dialog.help.title")}
        onClose={() => setDialog((d) => (d === "help" ? null : d))}
        onClick={(e) => {
          if (e.target === e.currentTarget) setDialog(null)
        }}
      >
        <div className="atlas-dialog-inner">
          <div className="atlas-dialog-head">
            <div>
              <p className="atlas-kicker">{at(lang, "title")}</p>
              <h2>{at(lang, "dialog.help.title")}</h2>
            </div>
            <button
              type="button"
              className="atlas-dialog-close"
              onClick={() => setDialog(null)}
              aria-label={at(lang, "dialog.close")}
            >
              ×
            </button>
          </div>
          <section className="atlas-dialog-section">
            <h3>{at(lang, "dialog.help.levels")}</h3>
            <ol className="atlas-help-levels">
              <li>{at(lang, "dialog.help.l1")}</li>
              <li>{at(lang, "dialog.help.l2", { nodes: formatInt(model.data.stats.nodes) })}</li>
              <li>{at(lang, "dialog.help.l3")}</li>
              <li>{at(lang, "dialog.help.l4")}</li>
            </ol>
          </section>
          <section className="atlas-dialog-section">
            <h3>{at(lang, "dialog.help.colors")}</h3>
            <div className="atlas-help-legend">
              <span className="atlas-legend-item"><i className="atlas-swatch swatch-chemlib" aria-hidden="true" />{at(lang, "legend.chemlib")}</span>
              <span className="atlas-legend-item"><i className="atlas-swatch swatch-formalchem" aria-hidden="true" />{at(lang, "legend.formalchem")}</span>
              <span className="atlas-legend-item"><i className="atlas-swatch swatch-caveats" aria-hidden="true" />{at(lang, "legend.caveats")}</span>
              <span className="atlas-legend-item"><i className="atlas-swatch swatch-paper" aria-hidden="true" />{at(lang, "legend.paper")}</span>
              <span className="atlas-legend-item"><i className="atlas-swatch swatch-conjecture" aria-hidden="true" />{at(lang, "legend.conjecture")}</span>
              <span className="atlas-legend-item"><i className="atlas-swatch swatch-task" aria-hidden="true" />{at(lang, "legend.task")}</span>
              <span className="atlas-legend-item"><i className="atlas-swatch swatch-pr" aria-hidden="true" />{at(lang, "legend.pr")}</span>
            </div>
          </section>
          <section className="atlas-dialog-section">
            <h3>{at(lang, "dialog.help.edges")}</h3>
            <p className="atlas-summary-text">{at(lang, "dialog.help.edgesText")}</p>
          </section>
          <section className="atlas-dialog-section">
            <h3>{at(lang, "dialog.help.gestures")}</h3>
            <p className="atlas-summary-text">{at(lang, "dialog.help.gesturesText")}</p>
          </section>
          <p className="atlas-muted small">{at(lang, "dialog.help.offline")}</p>
        </div>
      </dialog>
    </div>
  )
}
