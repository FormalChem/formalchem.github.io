import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  difficultyLabel,
  kindLabel,
  t,
} from "../lib/glossary"
import { entryPath, localePath, withBase } from "../lib/paths"
import {
  SEARCH_SUGGESTIONS,
  expandQuery,
  isSingleCharQuery,
  matchesSingleCharSymbol,
  normalizeFormulaText,
} from "../lib/searchConfig"
import { taskSummary, taskTitle } from "../lib/taskTranslations"
import {
  TYPE_SEARCH_EXAMPLES,
  decodeTypeIndex,
  hasTurnstile,
  searchTypeIndex,
  type TypeIndex,
} from "../lib/typeSearch"
import type { Lang } from "../lib/types"

export type SearchDomain = {
  name: string
  label: string
  label_zh: string
}

export type SearchConjecture = {
  title: string
  title_zh?: string
  domain: string
  domains?: string[]
  body: string
  body_zh?: string
}

interface Props {
  lang: Lang
  base: string
  domains: SearchDomain[]
  conjectures: SearchConjecture[]
}

type IndexEntry = {
  id: string
  canonical_id?: string | null
  title: string
  title_zh: string | null
  domain: string
  kind: string
  source_repo: string
  path: string
  status: string
  proved: boolean
  board: string
  theorems: number
  derivation_depth: string | null
  url: string
  notes: string
  notes_zh: string | null
  audit_verdict: string | null
  audit_caveats_count: number
  audit_schema_version: number | null
  audit_commit: string | null
  paper_pdf: string | null
  zenodo_doi: string | null
  modules: string[]
}

type ResearchEntry = {
  id: string
  title: string
  title_zh?: string | null
  domain: string
  kind: string
  status: string
  notes?: string
  notes_zh?: string | null
  theorems?: number
}

type TaskItem = {
  id: string
  title: string
  domain: string
  difficulty: string
  labels: string[]
  issue_number?: number
  issue_url?: string
  target_files: string[]
  acceptance_command: string
  suggested_body: string
}

type DeclBlock = {
  id: string
  names: string[]
  lower: string[]
}

type FormulaEntry = {
  formulaIndex: number
  decl: string
  kind: string
  label: string
  label_zh: string
  latex: string
  conditions?: string
  conditions_zh?: string
}

type SymbolEntry = {
  sym: string
  meaning: string
  meaning_zh: string
}

type FormulaUnit = {
  id: string
  title: string
  title_zh?: string
  domain: string
  formulas: FormulaEntry[]
  symbols: SymbolEntry[]
  brief?: Record<string, string | string[] | undefined>
}

type ResultTypeInfo = {
  repoId: string
  repoLabel: string
  kind: string
  module: string
  fullName: string
  head: string | null
  hyps: string[]
  classes: string[]
  entryId: string | null
  sourceUrl: string
}

type ResultItem = {
  key: string
  title: string
  subtitle: string
  href: string
  typeInfo?: ResultTypeInfo
}

type ResultGroup = {
  id: "types" | "proofs" | "formulas" | "research" | "tasks"
  label: string
  items: ResultItem[]
  total: number
  moreHref?: string
  onShowMore?: () => void
}

type SearchScope = "all" | "types"

const GROUP_LIMIT = 8
const TYPE_PAGE_SIZE = 20
const TYPE_RESULT_LIMIT = 200

export default function GlobalSearch({ lang, base, domains, conjectures }: Props) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [scope, setScope] = useState<SearchScope>("all")
  const [activeIndex, setActiveIndex] = useState(0)

  const [entries, setEntries] = useState<IndexEntry[] | null>(null)
  const [research, setResearch] = useState<ResearchEntry[] | null>(null)
  const [tasks, setTasks] = useState<TaskItem[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)
  const [decls, setDecls] = useState<DeclBlock[] | null>(null)
  const [declStatus, setDeclStatus] = useState<"idle" | "loading" | "ready" | "error">("idle")
  const [formulaUnits, setFormulaUnits] = useState<FormulaUnit[] | null>(null)
  const [formulaStatus, setFormulaStatus] = useState<"idle" | "loading" | "ready" | "error">("idle")
  const [typeIndex, setTypeIndex] = useState<TypeIndex | null>(null)
  const [typeStatus, setTypeStatus] = useState<"idle" | "loading" | "ready" | "error">("idle")
  const [typeVisible, setTypeVisible] = useState(GROUP_LIMIT)

  const inputRef = useRef<HTMLInputElement | null>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)
  const dataStartedRef = useRef(false)
  const allTabRef = useRef<HTMLButtonElement | null>(null)
  const typesTabRef = useRef<HTMLButtonElement | null>(null)

  const domainMap = useMemo(() => {
    const map: Record<string, SearchDomain> = {}
    for (const d of domains) map[d.name] = d
    return map
  }, [domains])

  const domainLabel = useCallback(
    (name: string) => {
      const d = domainMap[name]
      if (!d) return name
      return lang === "zh" ? d.label_zh : d.label
    },
    [domainMap, lang],
  )

  const libraryHref = withBase(localePath(lang, "library/"), base)
  const researchHref = withBase(localePath(lang, "research/"), base)
  const tasksHref = withBase(localePath(lang, "tasks/"), base)
  const expertReviewHref = withBase(localePath(lang, "expert-review/"), base)

  const ensureData = useCallback(() => {
    if (dataStartedRef.current) return
    dataStartedRef.current = true
    setLoading(true)
    setError(false)
    Promise.all([
      fetch(withBase("data/entries-index.json", base)).then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json()
      }),
      fetch(withBase("data/research-catalog.json", base))
        .then((res) => (res.ok ? res.json() : { entries: [] }))
        .catch(() => ({ entries: [] })),
      fetch(withBase("data/open-tasks.json", base)).then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json()
      }),
    ])
      .then(([entryData, researchData, taskData]) => {
        setEntries(Array.isArray(entryData) ? (entryData as IndexEntry[]) : [])
        setResearch(
          Array.isArray((researchData as { entries?: ResearchEntry[] })?.entries)
            ? ((researchData as { entries: ResearchEntry[] }).entries ?? [])
            : [],
        )
        setTasks(
          Array.isArray((taskData as { tasks?: TaskItem[] })?.tasks)
            ? ((taskData as { tasks: TaskItem[] }).tasks ?? [])
            : [],
        )
        setLoading(false)
      })
      .catch(() => {
        dataStartedRef.current = false
        setError(true)
        setLoading(false)
      })
  }, [base])

  const closeSearch = useCallback(() => {
    setOpen(false)
    setQuery("")
    setScope("all")
    setActiveIndex(0)
    setTypeStatus((status) => (status === "error" ? "idle" : status))
    const previous = previousFocusRef.current
    previousFocusRef.current = null
    if (previous && typeof previous.focus === "function") {
      window.setTimeout(() => previous.focus(), 0)
    }
  }, [])

  const openSearch = useCallback(
    (initial?: string) => {
      if (!open) {
        const active = document.activeElement
        if (active instanceof HTMLElement) previousFocusRef.current = active
      }
      setOpen(true)
      if (initial !== undefined) setQuery(initial)
      setActiveIndex(0)
      ensureData()
      window.setTimeout(() => {
        inputRef.current?.focus()
      }, 0)
    },
    [ensureData, open],
  )

  // Global keyboard shortcuts: ⌘K / Ctrl+K / "/" / printable character opens.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        if (open) closeSearch()
        else openSearch("")
        return
      }
      if (event.key === "Escape" && open) {
        event.preventDefault()
        closeSearch()
        return
      }
      if (open) return
      const target = event.target as HTMLElement | null
      const tag = target?.tagName?.toLowerCase()
      const typing =
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        Boolean(target?.isContentEditable)
      if (typing) return
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (event.key === "/") {
        event.preventDefault()
        openSearch("")
        return
      }
      if (event.key.length === 1 && event.key !== " ") {
        event.preventDefault()
        openSearch(event.key)
      }
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [open, openSearch, closeSearch])

  // Open from header trigger, hero search box, or suggestion pills.
  useEffect(() => {
    function onClick(event: MouseEvent) {
      const target = event.target as HTMLElement | null
      if (!target || !target.closest) return
      const suggest = target.closest("[data-search-suggest]") as HTMLElement | null
      if (suggest) {
        event.preventDefault()
        openSearch(suggest.getAttribute("data-search-suggest") || "")
        return
      }
      const trigger = target.closest("[data-global-search-open]") as HTMLElement | null
      if (trigger) {
        event.preventDefault()
        openSearch("")
      }
    }
    document.addEventListener("click", onClick)
    return () => document.removeEventListener("click", onClick)
  }, [openSearch])

  // Lock page scroll while the dialog is open.
  useEffect(() => {
    if (!open) return
    const previous = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      document.body.style.overflow = previous
    }
  }, [open])

  // Lazily fetch the declaration index once the query reaches 2 chars.
  useEffect(() => {
    if (!open) return
    if (query.trim().length < 2) return
    if (declStatus !== "idle") return
    setDeclStatus("loading")
    fetch(withBase("data/search-decls.json", base))
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json()
      })
      .then((data: { entries?: Record<string, string[]> }) => {
        const raw = data.entries ?? {}
        const blocks: DeclBlock[] = Object.entries(raw).map(([id, names]) => {
          const list = Array.isArray(names) ? names : []
          return { id, names: list, lower: list.map((name) => name.toLowerCase()) }
        })
        setDecls(blocks)
        setDeclStatus("ready")
      })
      .catch(() => setDeclStatus("error"))
  }, [open, query, declStatus, base])

  // Lazily fetch the formula & physical-symbol index from the first character.
  useEffect(() => {
    if (!open) return
    if (query.trim().length < 1) return
    if (formulaStatus !== "idle") return
    setFormulaStatus("loading")
    fetch(withBase("data/search-formulas.json", base))
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json()
      })
      .then((data: { units?: FormulaUnit[] }) => {
        const list = Array.isArray(data.units) ? data.units : []
        setFormulaUnits(
          list.map((unit) => ({
            ...unit,
            formulas: Array.isArray(unit.formulas) ? unit.formulas : [],
            symbols: Array.isArray(unit.symbols) ? unit.symbols : [],
          })),
        )
        setFormulaStatus("ready")
      })
      .catch(() => setFormulaStatus("error"))
  }, [open, query, formulaStatus, base])

  const q = query.trim()
  const needles = useMemo(() => expandQuery(q), [q])
  const qLower = q.toLowerCase()
  const singleCharQuery = isSingleCharQuery(q)
  const turnstileQuery = hasTurnstile(q)
  const wantsTypes = scope === "types" || turnstileQuery

  // Lazily fetch the Loogle-style type-signature index. This fetch is fully
  // isolated from the text, declaration, formula and symbol indexes so a
  // failed or slow response can never degrade those searches.
  useEffect(() => {
    if (!open) return
    if (!wantsTypes) return
    if (typeStatus !== "idle") return
    setTypeStatus("loading")
    fetch(withBase("data/search-types.json", base))
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json()
      })
      .then((data: unknown) => {
        const index = decodeTypeIndex(data)
        setTypeIndex(index)
        setTypeStatus("ready")
      })
      .catch(() => setTypeStatus("error"))
  }, [open, wantsTypes, typeStatus, base])

  const entryMap = useMemo(() => {
    const map = new Map<string, IndexEntry>()
    if (entries) for (const e of entries) map.set(e.id, e)
    return map
  }, [entries])

  const proofResults = useMemo<ResultItem[]>(() => {
    if (!q || !entries || singleCharQuery) return []
    const out: ResultItem[] = []
    const seen = new Set<string>()
    const makeItem = (entry: IndexEntry, matchedDecl?: string): ResultItem => {
      const title = lang === "zh" ? (entry.title_zh || entry.title) : entry.title
      const subtitleBase = `${entry.id} · ${domainLabel(entry.domain)} · ${entry.theorems} ${
        lang === "zh" ? "条定理" : entry.theorems === 1 ? "theorem" : "theorems"
      }`
      return {
        key: `proof-${entry.id}`,
        title,
        subtitle: matchedDecl
          ? `${subtitleBase} · ${t(lang, "search.matchedDecl", { name: matchedDecl })}`
          : subtitleBase,
        href: withBase(entryPath(lang, entry.id), base),
      }
    }
    for (const entry of entries) {
      const hay = [
        entry.id,
        entry.canonical_id ?? "",
        entry.title,
        entry.title_zh ?? "",
        entry.domain,
        domainLabel(entry.domain),
        entry.path,
        entry.notes ?? "",
        entry.notes_zh ?? "",
        ...(entry.modules ?? []),
      ]
        .join(" ")
        .toLowerCase()
      if (needles.some((needle) => hay.includes(needle))) {
        seen.add(entry.id)
        out.push(makeItem(entry))
        if (out.length >= 40) break
      }
    }
    if (decls && q.length >= 2 && out.length < 40) {
      const declNeedles = needles.filter((needle) => needle.length >= 2)
      let matched = 0
      for (const block of decls) {
        if (matched >= 40 || out.length >= 40) break
        if (seen.has(block.id)) continue
        const index = block.lower.findIndex(
          (name) => name.includes(qLower) || declNeedles.some((needle) => name.includes(needle)),
        )
        if (index < 0) continue
        const entry = entryMap.get(block.id)
        if (!entry) continue
        seen.add(block.id)
        out.push(makeItem(entry, block.names[index]))
        matched += 1
      }
    }
    return out
  }, [q, qLower, singleCharQuery, entries, decls, needles, entryMap, lang, base, domainLabel])

  const researchResults = useMemo<ResultItem[]>(() => {
    if (!q || singleCharQuery) return []
    const out: ResultItem[] = []
    conjectures.forEach((c, index) => {
      const domainsText = (c.domains?.length ? c.domains : [c.domain]).map(domainLabel).join(" ")
      const hay = [
        c.title,
        c.title_zh ?? "",
        c.domain,
        domainsText,
        c.body,
        c.body_zh ?? "",
      ]
        .join(" ")
        .toLowerCase()
      if (!needles.some((needle) => hay.includes(needle))) return
      out.push({
        key: `conj-${index}`,
        title: lang === "zh" ? (c.title_zh ?? c.title) : c.title,
        subtitle: `${domainLabel(c.domain)} · ${
          lang === "zh" ? "开放猜想" : "open conjecture"
        }`,
        href: `${researchHref}#conjectures`,
      })
    })
    if (research) {
      for (const entry of research) {
        const hay = [
          entry.id,
          entry.title,
          entry.title_zh ?? "",
          entry.domain,
          domainLabel(entry.domain),
          entry.kind,
          entry.status,
          entry.notes ?? "",
          entry.notes_zh ?? "",
        ]
          .join(" ")
          .toLowerCase()
        if (!needles.some((needle) => hay.includes(needle))) continue
        const anchor =
          entry.kind === "paper"
            ? `#paper-${encodeURIComponent(entry.id)}`
            : `#archive-${encodeURIComponent(entry.id)}`
        out.push({
          key: `research-${entry.id}`,
          title: lang === "zh" ? (entry.title_zh || entry.title) : entry.title,
          subtitle: `${kindLabel(lang, entry.kind)} · ${domainLabel(entry.domain)} · ${entry.id}`,
          href: `${researchHref}${anchor}`,
        })
      }
    }
    return out
  }, [q, singleCharQuery, conjectures, research, needles, lang, domainLabel, researchHref])

  const formulaResults = useMemo<{ items: ResultItem[]; total: number }>(() => {
    if (!q || !formulaUnits) return { items: [], total: 0 }
    const qNorm = normalizeFormulaText(q)
    const singleChar = singleCharQuery
    const rawNeedles = [...new Set(needles.map((n) => n.toLowerCase()).filter(Boolean))]
    const normNeedles = [...new Set(rawNeedles.map(normalizeFormulaText).filter(Boolean))]
    const rawHayMatches = (rawHay: string, normHay: string) =>
      rawNeedles.some((n) => rawHay.includes(n)) ||
      normNeedles.some((n) => normHay.includes(n)) ||
      rawHay.includes(qLower) ||
      normHay.includes(qNorm)
    type Candidate = { score: number; order: string; item: ResultItem }
    const candidates: Candidate[] = []
    for (const unit of formulaUnits) {
      const domainText = domainLabel(unit.domain)
      const unitTitle = lang === "zh" ? unit.title_zh || unit.title : unit.title
      for (const formula of unit.formulas ?? []) {
        const label = lang === "zh"
          ? formula.label_zh || formula.label || formula.decl
          : formula.label || formula.label_zh || formula.decl
        let score = 5
        if (singleChar) {
          // One-character queries match exact physical-symbol tokens only.
          if (matchesSingleCharSymbol(q, formula.latex)) score = 3
          else if (matchesSingleCharSymbol(q, formula.label, formula.label_zh)) score = 4
          else continue
        } else {
          const fields = [
            formula.label,
            formula.label_zh,
            formula.decl,
            formula.latex,
            formula.conditions ?? "",
            formula.conditions_zh ?? "",
          ]
          const rawHay = fields.join(" ").toLowerCase()
          const normHay = fields.map(normalizeFormulaText).join(" ")
          if (!rawHayMatches(rawHay, normHay)) continue
          const labelRaw = `${formula.label} ${formula.label_zh}`.toLowerCase()
          const labelNorm = normalizeFormulaText(`${formula.label} ${formula.label_zh}`)
          const declRaw = formula.decl.toLowerCase()
          const latexRaw = formula.latex.toLowerCase()
          const latexNorm = normalizeFormulaText(formula.latex)
          if (labelRaw.includes(qLower) || labelNorm.includes(qNorm)) score = 2
          else if (declRaw.includes(qLower)) score = 3
          else if (latexRaw.includes(qLower) || latexNorm.includes(qNorm)) score = 4
        }
        const formulaIndex = formula.formulaIndex
        candidates.push({
          score,
          order: `${unit.id}:${String(formulaIndex).padStart(3, "0")}`,
          item: {
            key: `formula-${unit.id}-${formulaIndex}`,
            title: label || formula.decl,
            subtitle: `${unit.id} · ${domainText} · ${t(lang, "search.formulaIndex", {
              n: formulaIndex + 1,
            })}`,
            href: `${expertReviewHref}?unit=${encodeURIComponent(unit.id)}#formula-${formulaIndex}`,
          },
        })
      }
      for (let symbolIndex = 0; symbolIndex < (unit.symbols ?? []).length; symbolIndex += 1) {
        const symbol = unit.symbols[symbolIndex]
        const sym = (symbol.sym ?? "").trim()
        if (!sym) continue
        let score: number
        if (singleChar) {
          const symExact = matchesSingleCharSymbol(q, sym)
          const meaningExact = matchesSingleCharSymbol(q, symbol.meaning, symbol.meaning_zh)
          if (!symExact && !meaningExact) continue
          score = symExact ? 0 : 2
        } else {
          const fields = [symbol.sym, symbol.meaning, symbol.meaning_zh]
          const rawHay = fields.join(" ").toLowerCase()
          const normHay = fields.map(normalizeFormulaText).join(" ")
          if (!rawHayMatches(rawHay, normHay)) continue
          const symNorm = normalizeFormulaText(sym)
          const exact = symNorm === qNorm || sym.toLowerCase() === qLower
          const prefix = symNorm.startsWith(qNorm)
          score = exact ? 0 : prefix ? 1 : 2
        }
        const meaning = lang === "zh"
          ? symbol.meaning_zh || symbol.meaning
          : symbol.meaning || symbol.meaning_zh
        candidates.push({
          score,
          order: `${unit.id}:s${String(symbolIndex).padStart(3, "0")}`,
          item: {
            key: `symbol-${unit.id}-${symbolIndex}`,
            title: meaning ? `${sym} — ${meaning}` : `${sym} — ${unitTitle}`,
            subtitle: `${unit.id} · ${domainText} · ${t(lang, "search.symbolKind")}`,
            href: `${expertReviewHref}?unit=${encodeURIComponent(unit.id)}`,
          },
        })
      }
      if (!singleChar && unit.brief) {
        const briefFields: string[] = []
        for (const value of Object.values(unit.brief)) {
          if (Array.isArray(value)) briefFields.push(...value)
          else if (typeof value === "string") briefFields.push(value)
        }
        const rawHay = briefFields.join(" ").toLowerCase()
        const normHay = briefFields.map(normalizeFormulaText).join(" ")
        if (rawHayMatches(rawHay, normHay)) {
          candidates.push({
            score: 6,
            order: `${unit.id}:brief`,
            item: {
              key: `brief-${unit.id}`,
              title: unitTitle || unit.id,
              subtitle: `${unit.id} · ${domainText} · ${t(lang, "search.unitKind")}`,
              href: `${expertReviewHref}?unit=${encodeURIComponent(unit.id)}`,
            },
          })
        }
      }
    }
    candidates.sort((a, b) => a.score - b.score || a.order.localeCompare(b.order))
    return {
      items: candidates.slice(0, 60).map((candidate) => candidate.item),
      total: candidates.length,
    }
  }, [q, qLower, singleCharQuery, formulaUnits, needles, lang, domainLabel, expertReviewHref])

  const taskResults = useMemo<ResultItem[]>(() => {
    if (!q || !tasks || singleCharQuery) return []
    const out: ResultItem[] = []
    for (const task of tasks) {
      const hay = [
        task.id,
        task.title,
        taskTitle("zh", task),
        taskSummary("zh", task),
        taskSummary("en", task),
        task.domain,
        domainLabel(task.domain),
        ...(task.labels ?? []),
      ]
        .join(" ")
        .toLowerCase()
      if (!needles.some((needle) => hay.includes(needle))) continue
      out.push({
        key: `task-${task.id}`,
        title: lang === "zh" ? taskTitle("zh", task) : task.title,
        subtitle: `${task.id} · ${domainLabel(task.domain)} · ${difficultyLabel(lang, task.difficulty)}`,
        href: `${tasksHref}#${task.id}`,
      })
    }
    return out
  }, [q, singleCharQuery, tasks, needles, lang, domainLabel, tasksHref])

  const typeResults = useMemo<{ items: ResultItem[]; total: number }>(() => {
    if (!q || !typeIndex) return { items: [], total: 0 }
    if (scope !== "types" && !turnstileQuery) return { items: [], total: 0 }
    const result = searchTypeIndex(typeIndex, q, TYPE_RESULT_LIMIT)
    const items: ResultItem[] = result.items.map((hit) => {
      const href = hit.entryId
        ? withBase(entryPath(lang, hit.entryId), base)
        : hit.sourceUrl
      return {
        key: hit.key,
        title: hit.shortName,
        subtitle: hit.fullName,
        href,
        typeInfo: {
          repoId: hit.repoId,
          repoLabel: hit.repoLabel,
          kind: hit.kind,
          module: hit.module,
          fullName: hit.fullName,
          head: hit.head,
          hyps: hit.hyps,
          classes: hit.classes,
          entryId: hit.entryId,
          sourceUrl: hit.sourceUrl,
        },
      }
    })
    return { items, total: result.total }
  }, [q, typeIndex, scope, turnstileQuery, lang, base])

  const groups = useMemo<ResultGroup[]>(() => {
    const typeItems =
      scope === "types"
        ? typeResults.items.slice(0, typeVisible)
        : typeResults.items.slice(0, GROUP_LIMIT)
    const typeGroup: ResultGroup | null =
      typeResults.items.length > 0
        ? {
            id: "types",
            label: t(lang, "search.group.types"),
            items: typeItems,
            total: typeResults.total,
            onShowMore:
              scope === "types" && typeVisible < typeResults.items.length
                ? () => setTypeVisible((visible) => visible + TYPE_PAGE_SIZE)
                : undefined,
          }
        : null
    if (scope === "types") return typeGroup ? [typeGroup] : []
    const list: ResultGroup[] = [
      ...(typeGroup ? [typeGroup] : []),
      {
        id: "formulas",
        label: t(lang, "search.group.formulas"),
        items: formulaResults.items.slice(0, GROUP_LIMIT),
        total: formulaResults.total,
        moreHref: `${expertReviewHref}?q=${encodeURIComponent(q)}`,
      },
      {
        id: "proofs",
        label: t(lang, "search.group.proofs"),
        items: proofResults.slice(0, GROUP_LIMIT),
        total: proofResults.length,
        moreHref: `${libraryHref}?q=${encodeURIComponent(q)}`,
      },
      {
        id: "research",
        label: t(lang, "search.group.research"),
        items: researchResults.slice(0, GROUP_LIMIT),
        total: researchResults.length,
        moreHref: `${researchHref}#conjectures`,
      },
      {
        id: "tasks",
        label: t(lang, "search.group.tasks"),
        items: taskResults.slice(0, GROUP_LIMIT),
        total: taskResults.length,
        moreHref: tasksHref,
      },
    ]
    return list.filter((group) => group.items.length > 0)
  }, [
    typeResults,
    typeVisible,
    scope,
    formulaResults,
    proofResults,
    researchResults,
    taskResults,
    lang,
    libraryHref,
    researchHref,
    tasksHref,
    expertReviewHref,
    q,
  ])

  const flat = useMemo(() => groups.flatMap((group) => group.items), [groups])

  useEffect(() => {
    setActiveIndex(0)
  }, [q, scope, groups.length])

  useEffect(() => {
    setTypeVisible(GROUP_LIMIT)
  }, [q, scope])

  useEffect(() => {
    if (!open) return
    const node = document.querySelector(".gs-item.is-active")
    if (node && typeof (node as HTMLElement).scrollIntoView === "function") {
      ;(node as HTMLElement).scrollIntoView({ block: "nearest" })
    }
  }, [activeIndex, open])

  function go(href: string) {
    closeSearch()
    window.location.href = href
  }

  function selectScope(next: SearchScope, focusTab = false) {
    setScope(next)
    setActiveIndex(0)
    setTypeVisible(GROUP_LIMIT)
    if (focusTab) {
      window.setTimeout(() => {
        ;(next === "types" ? typesTabRef.current : allTabRef.current)?.focus()
      }, 0)
    }
  }

  function onScopeKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (
      event.key !== "ArrowLeft" &&
      event.key !== "ArrowRight" &&
      event.key !== "Home" &&
      event.key !== "End"
    ) {
      return
    }
    event.preventDefault()
    const next: SearchScope =
      event.key === "Home"
        ? "all"
        : event.key === "End"
          ? "types"
          : scope === "all"
            ? "types"
            : "all"
    selectScope(next, true)
  }

  function onInputKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault()
      if (flat.length === 0) return
      setActiveIndex((index) => Math.min(flat.length - 1, index + 1))
    } else if (event.key === "ArrowUp") {
      event.preventDefault()
      if (flat.length === 0) return
      setActiveIndex((index) => Math.max(0, index - 1))
    } else if (event.key === "Enter") {
      if (flat[activeIndex]) {
        event.preventDefault()
        go(flat[activeIndex].href)
      }
    } else if (event.key === "Escape") {
      event.preventDefault()
      closeSearch()
    }
  }

  const hasQuery = q.length > 0
  const isTypesScope = scope === "types"
  const formulaPending = hasQuery && formulaStatus !== "ready" && formulaStatus !== "error"
  const typePending =
    wantsTypes && hasQuery && typeStatus !== "ready" && typeStatus !== "error"
  const busy = isTypesScope
    ? typePending
    : loading ||
      formulaPending ||
      (hasQuery && proofResults.length === 0 && declStatus === "loading")

  return (
    <div
      className={`gs-overlay${open ? " is-open" : ""}`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closeSearch()
      }}
    >
      <div
        className="gs-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={t(lang, "search.dialogLabel")}
      >
        <div className="gs-input-row">
          <svg
            className="gs-search-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7"></circle>
            <path d="m20 20-3.5-3.5"></path>
          </svg>
          <input
            ref={inputRef}
            className="gs-input"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onInputKeyDown}
            placeholder={
              isTypesScope ? t(lang, "search.typePlaceholder") : t(lang, "search.placeholder")
            }
            aria-label={t(lang, "search.dialogLabel")}
            autoComplete="off"
            spellCheck={false}
          />
          <button type="button" className="gs-close" onClick={closeSearch}>
            {t(lang, "search.close")} <kbd>Esc</kbd>
          </button>
        </div>

        <div
          className="gs-scope"
          role="tablist"
          aria-label={t(lang, "search.scope.label")}
          onKeyDown={onScopeKeyDown}
        >
          <button
            ref={allTabRef}
            id="gs-tab-all"
            type="button"
            role="tab"
            aria-selected={scope === "all"}
            aria-controls="gs-results"
            tabIndex={scope === "all" ? 0 : -1}
            className={`gs-scope-tab${scope === "all" ? " is-active" : ""}`}
            onClick={() => selectScope("all")}
          >
            {t(lang, "search.scope.all")}
          </button>
          <button
            ref={typesTabRef}
            id="gs-tab-types"
            type="button"
            role="tab"
            aria-selected={scope === "types"}
            aria-controls="gs-results"
            tabIndex={scope === "types" ? 0 : -1}
            className={`gs-scope-tab${scope === "types" ? " is-active" : ""}`}
            onClick={() => selectScope("types")}
          >
            {t(lang, "search.scope.types")}
          </button>
          {isTypesScope && typeStatus === "ready" && typeIndex ? (
            <span className="gs-scope-count">
              {t(lang, "search.typeScopeCount", {
                n: (typeIndex.counts?.declarations ?? typeIndex.rows.length).toLocaleString(
                  lang === "zh" ? "zh-CN" : "en-US",
                ),
              })}
            </span>
          ) : null}
        </div>

        <div className="gs-suggest">
          <span className="gs-suggest-label">
            {isTypesScope ? t(lang, "search.typeExamples") : t(lang, "search.suggestionLabel")}
          </span>
          {(isTypesScope ? TYPE_SEARCH_EXAMPLES : SEARCH_SUGGESTIONS[lang]).map((term) => (
            <button
              key={term}
              type="button"
              className="gs-pill"
              onClick={(event) => {
                event.stopPropagation()
                openSearch(term)
              }}
            >
              {term}
            </button>
          ))}
        </div>

        <div
          id="gs-results"
          className="gs-results"
          role="listbox"
          aria-label={t(lang, "search.dialogLabel")}
        >
          {error ? (
            <p className="gs-state is-error">{t(lang, "search.error")}</p>
          ) : !hasQuery ? (
            <p className="gs-state">
              {isTypesScope ? t(lang, "search.typeHint") : t(lang, "search.hint")}
            </p>
          ) : isTypesScope && typeStatus === "error" ? (
            <p className="gs-state is-error">{t(lang, "search.typeError")}</p>
          ) : (isTypesScope ? typePending : busy) && groups.length === 0 ? (
            <p className="gs-state">
              {typePending && (isTypesScope || turnstileQuery)
                ? t(lang, "search.loadingTypes")
                : loading
                  ? t(lang, "search.loading")
                  : formulaPending
                    ? t(lang, "search.loadingFormulas")
                    : t(lang, "search.loadingDecls")}
            </p>
          ) : turnstileQuery && typeStatus === "error" && groups.length === 0 ? (
            <p className="gs-state is-error">{t(lang, "search.typeError")}</p>
          ) : groups.length === 0 ? (
            <p className="gs-state">
              {isTypesScope ? t(lang, "search.typeEmpty") : t(lang, "search.empty")}
            </p>
          ) : (
            groups.map((group) => (
              <div key={group.id} className="gs-group">
                <div className="gs-group-head">
                  <span>{group.label}</span>
                  <span className="gs-group-count">
                    {group.items.length < group.total
                      ? t(lang, "search.showingCount", {
                          shown: group.items.length,
                          total: group.total,
                        })
                      : group.total}
                  </span>
                </div>
                {group.items.map((item) => {
                  const index = flat.indexOf(item)
                  return (
                    <a
                      key={item.key}
                      href={item.href}
                      className={`gs-item${item.typeInfo ? " is-type" : ""}${
                        index === activeIndex ? " is-active" : ""
                      }`}
                      role="option"
                      aria-selected={index === activeIndex}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={(event) => {
                        event.preventDefault()
                        go(item.href)
                      }}
                    >
                      {item.typeInfo ? (
                        <>
                          <span className="gs-item-title gs-type-title">
                            <span className="gs-type-name">{item.title}</span>
                            <span className="gs-type-badges">
                              <span
                                className={`gs-badge gs-badge-repo gs-repo-${item.typeInfo.repoId}`}
                              >
                                {item.typeInfo.repoLabel}
                              </span>
                              <span className="gs-badge gs-badge-kind">
                                {item.typeInfo.kind}
                              </span>
                              {item.typeInfo.entryId && (
                                <span className="gs-badge gs-badge-entry">
                                  {item.typeInfo.entryId}
                                </span>
                              )}
                              <span className="gs-badge gs-badge-module">
                                {item.typeInfo.module}
                              </span>
                            </span>
                          </span>
                          <span className="gs-item-sub gs-type-full">
                            {item.typeInfo.fullName}
                          </span>
                          <span className="gs-type-sig">
                            {item.typeInfo.head && (
                              <span className="gs-sig-badge gs-sig-head">
                                <span className="gs-sig-label">
                                  {t(lang, "search.typeHead")}
                                </span>
                                {item.typeInfo.head}
                              </span>
                            )}
                            {item.typeInfo.classes.map((name, i) => (
                              <span
                                key={`class-${i}`}
                                className="gs-sig-badge gs-sig-class"
                              >
                                <span className="gs-sig-label">
                                  {t(lang, "search.typeClasses")}
                                </span>
                                {name}
                              </span>
                            ))}
                            {item.typeInfo.hyps.slice(0, 6).map((name, i) => (
                              <span key={`hyp-${i}`} className="gs-sig-badge gs-sig-hyp">
                                <span className="gs-sig-label">
                                  {t(lang, "search.typeHyps")}
                                </span>
                                {name}
                              </span>
                            ))}
                            {item.typeInfo.hyps.length > 6 && (
                              <span className="gs-sig-more">
                                +{item.typeInfo.hyps.length - 6}
                              </span>
                            )}
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="gs-item-title">{item.title}</span>
                          <span className="gs-item-sub">{item.subtitle}</span>
                        </>
                      )}
                    </a>
                  )
                })}
                {group.total > group.items.length && group.moreHref && (
                  <a
                    className="gs-more"
                    href={group.moreHref}
                    onClick={(event) => {
                      event.preventDefault()
                      go(group.moreHref as string)
                    }}
                  >
                    {t(lang, "search.more", { n: group.total })} →
                  </a>
                )}
                {group.onShowMore && (
                  <button type="button" className="gs-more" onClick={group.onShowMore}>
                    {t(lang, "search.showMore")}
                  </button>
                )}
              </div>
            ))
          )}
        </div>

        <div className="gs-footer">
          <span>{t(lang, "search.footer")}</span>
          <span className="gs-footer-status">
            {declStatus === "loading" && <span>{t(lang, "search.loadingDecls")}</span>}
            {formulaStatus === "loading" && <span>{t(lang, "search.loadingFormulas")}</span>}
            {wantsTypes && hasQuery && typeStatus === "loading" && (
              <span>{t(lang, "search.loadingTypes")}</span>
            )}
            {(declStatus === "error" || formulaStatus === "error") && (
              <span>{t(lang, "search.error")}</span>
            )}
            {wantsTypes && hasQuery && typeStatus === "error" && (
              <span>{t(lang, "search.typeError")}</span>
            )}
          </span>
        </div>
      </div>
    </div>
  )
}
