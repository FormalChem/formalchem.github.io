import { useEffect, useMemo, useRef, useState } from "react"
import {
  depthLabel,
  depthShort,
  groupLabel,
  repoLabel,
  t,
  verdictLabel,
  verdictShort,
} from "../lib/glossary"
import { entryPath, withBase } from "../lib/paths"
import type { Lang } from "../lib/types"

export type ExplorerDomain = {
  name: string
  label: string
  label_zh: string
  kind: string
}

export type ExplorerGroup = {
  id: string
  members: string[]
}

interface Props {
  lang: Lang
  base: string
  domains: ExplorerDomain[]
  groups: ExplorerGroup[]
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

type DeclIndex = Record<string, { names: string[]; lower: string[] }>

type FilteredRow = {
  entry: IndexEntry
  matchedDecl?: string
}

const DEPTH_VALUES = [
  "L0_mathematical_foundation",
  "L1_constitutive",
  "L2_reduced_derivation",
  "L3_first_principles",
] as const

const AUDIT_VALUES = ["verified_faithful", "verified_with_caveats"] as const

const PAGE_SIZE = 25

function pageItems(current: number, total: number): Array<number | "gap"> {
  if (total <= 9) return Array.from({ length: total }, (_, i) => i + 1)
  const items: Array<number | "gap"> = []
  const add = (n: number) => {
    if (!items.includes(n)) items.push(n)
  }
  add(1)
  if (current > 4) items.push("gap")
  for (let p = Math.max(2, current - 2); p <= Math.min(total - 1, current + 2); p += 1) add(p)
  if (current < total - 3) items.push("gap")
  add(total)
  return items
}

export default function LibraryExplorer({ lang, base, domains, groups }: Props) {
  const [entries, setEntries] = useState<IndexEntry[] | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [q, setQ] = useState("")
  const [repo, setRepo] = useState("all")
  const [group, setGroup] = useState("all")
  const [domain, setDomain] = useState("all")
  const [depth, setDepth] = useState("all")
  const [audit, setAudit] = useState("all")
  const [page, setPage] = useState(1)
  const [declIndex, setDeclIndex] = useState<DeclIndex | null>(null)
  const [declStatus, setDeclStatus] = useState<"idle" | "loading" | "ready" | "error">("idle")
  const [declCount, setDeclCount] = useState(0)
  const [initialized, setInitialized] = useState(false)

  const searchRef = useRef<HTMLInputElement | null>(null)
  const declLoadingRef = useRef(false)

  const domainMap = useMemo(() => {
    const map: Record<string, ExplorerDomain> = {}
    for (const d of domains) map[d.name] = d
    return map
  }, [domains])

  const groupMap = useMemo(() => {
    const map: Record<string, ExplorerGroup> = {}
    for (const g of groups) map[g.id] = g
    return map
  }, [groups])

  // Load the compact entry index on mount.
  useEffect(() => {
    let cancelled = false
    fetch(withBase("data/entries-index.json", base))
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json()
      })
      .then((data: IndexEntry[]) => {
        if (cancelled) return
        setEntries(Array.isArray(data) ? data : [])
      })
      .catch(() => {
        if (!cancelled) setLoadError(true)
      })
    return () => {
      cancelled = true
    }
  }, [base])

  // Lazily load the declaration-name index on the first non-empty query.
  useEffect(() => {
    if (!q.trim() || declIndex || declLoadingRef.current) return
    declLoadingRef.current = true
    setDeclStatus("loading")
    fetch(withBase("data/search-decls.json", base))
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json()
      })
      .then((data: { entries?: Record<string, string[]> }) => {
        const raw = data.entries ?? {}
        const built: DeclIndex = {}
        let total = 0
        for (const [id, names] of Object.entries(raw)) {
          const list = Array.isArray(names) ? names : []
          total += list.length
          built[id] = { names: list, lower: list.map((n) => n.toLowerCase()) }
        }
        setDeclIndex(built)
        setDeclCount(total)
        setDeclStatus("ready")
      })
      .catch(() => {
        setDeclStatus("error")
        declLoadingRef.current = false
      })
  }, [q, declIndex, base])

  // Initialise filters from the URL query once on mount.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const nextRepo = params.get("repo")
    const nextGroup = params.get("group")
    const nextDomain = params.get("domain")
    const nextDepth = params.get("depth")
    const nextAudit = params.get("audit")
    const nextQ = params.get("q") ?? ""
    const validGroup = nextGroup && groupMap[nextGroup] ? nextGroup : "all"
    const validDomain =
      nextDomain &&
      domainMap[nextDomain] &&
      (validGroup === "all" || groupMap[validGroup].members.includes(nextDomain))
        ? nextDomain
        : "all"
    if (nextRepo === "chemlib" || nextRepo === "formalchem") setRepo(nextRepo)
    if (validGroup !== "all") setGroup(validGroup)
    if (validDomain !== "all") setDomain(validDomain)
    if (nextDepth && (DEPTH_VALUES as readonly string[]).includes(nextDepth)) setDepth(nextDepth)
    if (nextAudit && (AUDIT_VALUES as readonly string[]).includes(nextAudit)) setAudit(nextAudit)
    if (nextQ) setQ(nextQ)
    setInitialized(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Keep filters in sync with browser history navigation.
  useEffect(() => {
    function onPopState() {
      const params = new URLSearchParams(window.location.search)
      const nextRepo = params.get("repo")
      const nextGroup = params.get("group")
      const nextDomain = params.get("domain")
      const nextDepth = params.get("depth")
      const nextAudit = params.get("audit")
      const validGroup = nextGroup && groupMap[nextGroup] ? nextGroup : "all"
      const validDomain =
        nextDomain &&
        domainMap[nextDomain] &&
        (validGroup === "all" || groupMap[validGroup].members.includes(nextDomain))
          ? nextDomain
          : "all"
      setRepo(nextRepo === "chemlib" || nextRepo === "formalchem" ? nextRepo : "all")
      setGroup(validGroup)
      setDomain(validDomain)
      setDepth(nextDepth && (DEPTH_VALUES as readonly string[]).includes(nextDepth) ? nextDepth : "all")
      setAudit(nextAudit && (AUDIT_VALUES as readonly string[]).includes(nextAudit) ? nextAudit : "all")
      setQ(params.get("q") ?? "")
    }
    window.addEventListener("popstate", onPopState)
    return () => window.removeEventListener("popstate", onPopState)
  }, [domainMap, groupMap])

  // Write filters back to the URL query (replaceState, no history spam).
  useEffect(() => {
    if (!initialized) return
    const params = new URLSearchParams()
    if (repo !== "all") params.set("repo", repo)
    if (domain !== "all") params.set("domain", domain)
    if (group !== "all") params.set("group", group)
    if (depth !== "all") params.set("depth", depth)
    if (audit !== "all") params.set("audit", audit)
    if (q) params.set("q", q)
    const search = params.toString()
    const url = new URL(window.location.href)
    url.search = search ? `?${search}` : ""
    window.history.replaceState(null, "", url.toString())
  }, [initialized, repo, domain, group, depth, audit, q])

  // Reset pagination whenever a filter or query changes.
  useEffect(() => {
    setPage(1)
  }, [q, repo, group, domain, depth, audit])

  // "/" focuses the search box; Escape clears it while focused.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null
      const tag = target?.tagName?.toLowerCase()
      const typing =
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        Boolean(target?.isContentEditable)
      if (event.key === "/" && !typing && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault()
        searchRef.current?.focus()
      } else if (event.key === "Escape" && document.activeElement === searchRef.current) {
        setQ("")
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  const domainOptions = useMemo(() => {
    if (group === "all") return domains
    const g = groupMap[group]
    if (!g) return domains
    const members = new Set(g.members)
    return domains.filter((d) => members.has(d.name))
  }, [group, domains, groupMap])

  function handleGroupChange(nextGroup: string) {
    setGroup(nextGroup)
    if (nextGroup !== "all" && domain !== "all") {
      const g = groupMap[nextGroup]
      if (g && !g.members.includes(domain)) setDomain("all")
    }
  }

  function resetFilters() {
    setQ("")
    setRepo("all")
    setGroup("all")
    setDomain("all")
    setDepth("all")
    setAudit("all")
    setPage(1)
    searchRef.current?.focus()
  }

  const hasActiveFilter =
    q !== "" ||
    repo !== "all" ||
    group !== "all" ||
    domain !== "all" ||
    depth !== "all" ||
    audit !== "all"

  const filtered = useMemo<FilteredRow[]>(() => {
    if (!entries) return []
    const qLower = q.trim().toLowerCase()
    const groupMembers = group === "all" ? null : new Set(groupMap[group]?.members ?? [])
    const rows: FilteredRow[] = []
    for (const entry of entries) {
      if (repo !== "all" && entry.source_repo !== repo) continue
      if (groupMembers && !groupMembers.has(entry.domain)) continue
      if (domain !== "all" && entry.domain !== domain) continue
      if (depth !== "all" && entry.derivation_depth !== depth) continue
      if (audit !== "all" && entry.audit_verdict !== audit) continue
      let matchedDecl: string | undefined
      if (qLower) {
        const fields = [
          entry.id,
          entry.canonical_id ?? "",
          entry.title,
          entry.title_zh ?? "",
          entry.path,
          entry.notes ?? "",
          entry.notes_zh ?? "",
          entry.domain,
          entry.source_repo,
          ...(entry.modules ?? []),
        ]
        let hit = fields.some((value) => value && value.toLowerCase().includes(qLower))
        if (!hit && declIndex) {
          const block = declIndex[entry.id]
          if (block) {
            const idx = block.lower.findIndex((name) => name.includes(qLower))
            if (idx >= 0) {
              hit = true
              matchedDecl = block.names[idx]
            }
          }
        }
        if (!hit) continue
      }
      rows.push(matchedDecl ? { entry, matchedDecl } : { entry })
    }
    return rows
  }, [entries, q, repo, group, domain, depth, audit, declIndex, groupMap])

  const total = filtered.length
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const currentPage = Math.min(page, pages)
  const start = (currentPage - 1) * PAGE_SIZE
  const visible = filtered.slice(start, start + PAGE_SIZE)
  const shownTheorems = filtered.reduce((sum, row) => sum + row.entry.theorems, 0)

  const selectClass = "field"
  const repoOptions = ["all", "chemlib", "formalchem"] as const

  return (
    <section className="explorer" aria-label={t(lang, "library.h1")}>
      <div className="explorer-controls">
        <div className={`${selectClass} explorer-search`}>
          <label htmlFor="explorer-search">{t(lang, "library.explorer.searchLabel")}</label>
          <input
            id="explorer-search"
            ref={searchRef}
            type="search"
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder={t(lang, "library.explorer.searchPlaceholder")}
            autoComplete="off"
            spellCheck={false}
            aria-describedby="explorer-search-hint"
          />
          <span id="explorer-search-hint" className="explorer-search-hint">
            {t(lang, "library.explorer.shortcut")}
          </span>
        </div>

        <div className={selectClass}>
          <label htmlFor="explorer-repo">{t(lang, "library.explorer.repo")}</label>
          <select id="explorer-repo" value={repo} onChange={(event) => setRepo(event.target.value)}>
            <option value="all">{t(lang, "library.explorer.allRepos")}</option>
            {repoOptions
              .filter((r) => r !== "all")
              .map((r) => (
                <option key={r} value={r}>
                  {repoLabel(r)}
                </option>
              ))}
          </select>
        </div>

        <div className={selectClass}>
          <label htmlFor="explorer-group">{t(lang, "library.explorer.group")}</label>
          <select
            id="explorer-group"
            value={group}
            onChange={(event) => handleGroupChange(event.target.value)}
          >
            <option value="all">{t(lang, "library.explorer.allGroups")}</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {groupLabel(lang, g.id)}
              </option>
            ))}
          </select>
        </div>

        <div className={selectClass}>
          <label htmlFor="explorer-domain">{t(lang, "library.explorer.domain")}</label>
          <select id="explorer-domain" value={domain} onChange={(event) => setDomain(event.target.value)}>
            <option value="all">{t(lang, "library.explorer.allDomains")}</option>
            {domainOptions.map((d) => (
              <option key={d.name} value={d.name}>
                {lang === "zh" ? d.label_zh : d.label}
              </option>
            ))}
          </select>
        </div>

        <div className={selectClass}>
          <label htmlFor="explorer-depth">{t(lang, "library.explorer.depth")}</label>
          <select id="explorer-depth" value={depth} onChange={(event) => setDepth(event.target.value)}>
            <option value="all">{t(lang, "library.explorer.allDepths")}</option>
            {DEPTH_VALUES.map((d) => (
              <option key={d} value={d}>
                {depthLabel(lang, d)}
              </option>
            ))}
          </select>
        </div>

        <div className={selectClass}>
          <label htmlFor="explorer-audit">{t(lang, "library.explorer.audit")}</label>
          <select id="explorer-audit" value={audit} onChange={(event) => setAudit(event.target.value)}>
            <option value="all">{t(lang, "library.explorer.allAudits")}</option>
            {AUDIT_VALUES.map((v) => (
              <option key={v} value={v}>
                {verdictLabel(lang, v)}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="explorer-status">
        <div aria-live="polite">
          {loadError ? (
            <span>{t(lang, "library.explorer.error")}</span>
          ) : !entries ? (
            <span>{t(lang, "library.explorer.loading")}</span>
          ) : total === 0 && declStatus === "loading" ? (
            <span>{t(lang, "library.explorer.declsLoading")}</span>
          ) : total === 0 ? (
            <span>{t(lang, "library.explorer.resultZero")}</span>
          ) : (
            <span>
              {t(lang, "library.explorer.result", {
                from: start + 1,
                to: Math.min(start + PAGE_SIZE, total),
                total,
                theorems: shownTheorems.toLocaleString("en-US"),
              })}
            </span>
          )}
        </div>
        <div>
          {declStatus === "loading" && <span>{t(lang, "library.explorer.declsLoading")}</span>}
          {declStatus === "ready" && (
            <span>{t(lang, "library.explorer.declsReady", { n: declCount.toLocaleString("en-US") })}</span>
          )}
          {declStatus === "error" && <span>{t(lang, "library.explorer.declsError")}</span>}
          {hasActiveFilter && (
            <button type="button" className="btn btn-copy" onClick={resetFilters}>
              {t(lang, "library.explorer.reset")}
            </button>
          )}
        </div>
      </div>

      {entries && total === 0 && !loadError && declStatus !== "loading" && (
        <div className="card">
          <p className="muted">{t(lang, "library.explorer.empty")}</p>
          <button type="button" className="btn" onClick={resetFilters}>
            {t(lang, "library.explorer.clear")}
          </button>
        </div>
      )}

      {visible.length > 0 && (
        <>
          <div className="table-scroll">
            <table className="data-table explorer-table">
              <caption className="visually-hidden">{t(lang, "library.explorer.caption")}</caption>
              <thead>
                <tr>
                  <th scope="col">{t(lang, "library.explorer.col.id")}</th>
                  <th scope="col">{t(lang, "library.explorer.col.title")}</th>
                  <th scope="col">{t(lang, "library.explorer.col.repo")}</th>
                  <th scope="col">{t(lang, "library.explorer.col.domain")}</th>
                  <th scope="col" className="num">{t(lang, "library.explorer.col.theorems")}</th>
                  <th scope="col">{t(lang, "library.explorer.col.depth")}</th>
                  <th scope="col">{t(lang, "library.explorer.col.audit")}</th>
                </tr>
              </thead>
              <tbody>
                {visible.map(({ entry, matchedDecl }) => {
                  const href = withBase(entryPath(lang, entry.id), base)
                  const title = lang === "zh" ? (entry.title_zh || entry.title) : entry.title
                  const domainLabelText =
                    lang === "zh"
                      ? (domainMap[entry.domain]?.label_zh ?? entry.domain)
                      : (domainMap[entry.domain]?.label ?? entry.domain)
                  const faithful = entry.audit_verdict === "verified_faithful"
                  return (
                    <tr key={entry.id}>
                      <td className="id-cell">
                        <a href={href}>{entry.id}</a>
                      </td>
                      <td className="title-cell">
                        <a href={href}>{title}</a>
                        {matchedDecl && (
                          <span className="decl-match">
                            {t(lang, "library.explorer.matchedDecl", { name: matchedDecl })}
                          </span>
                        )}
                      </td>
                      <td>
                        <span className={entry.source_repo === "chemlib" ? "badge badge-accent" : "badge"}>
                          {repoLabel(entry.source_repo)}
                        </span>
                      </td>
                      <td>{domainLabelText}</td>
                      <td className="num">{entry.theorems}</td>
                      <td title={entry.derivation_depth ? depthLabel(lang, entry.derivation_depth) : undefined}>
                        {entry.derivation_depth ? depthShort(entry.derivation_depth) : "—"}
                      </td>
                      <td>
                        <span
                          className={faithful ? "badge badge-accent" : "badge badge-amber"}
                          title={verdictLabel(lang, entry.audit_verdict ?? "")}
                        >
                          {verdictShort(lang, entry.audit_verdict ?? "")}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {pages > 1 && (
            <div className="explorer-pagination">
              <span className="muted small">
                {t(lang, "library.explorer.page", { page: currentPage, pages })}
              </span>
              <div className="explorer-pages">
                <button
                  type="button"
                  className="page-btn"
                  onClick={() => setPage(Math.max(1, currentPage - 1))}
                  disabled={currentPage <= 1}
                >
                  {t(lang, "library.explorer.prev")}
                </button>
                {pageItems(currentPage, pages).map((item, idx) =>
                  item === "gap" ? (
                    <span key={`gap-${idx}`} className="page-btn" aria-hidden="true">
                      …
                    </span>
                  ) : (
                    <button
                      key={item}
                      type="button"
                      className="page-btn"
                      aria-current={item === currentPage ? "page" : undefined}
                      onClick={() => setPage(item)}
                    >
                      {item}
                    </button>
                  ),
                )}
                <button
                  type="button"
                  className="page-btn"
                  onClick={() => setPage(Math.min(pages, currentPage + 1))}
                  disabled={currentPage >= pages}
                >
                  {t(lang, "library.explorer.next")}
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  )
}
