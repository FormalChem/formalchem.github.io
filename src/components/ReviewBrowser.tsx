import { useCallback, useEffect, useMemo, useState } from "react"
import { entryPath, withBase } from "../lib/paths"
import type { Lang } from "../lib/types"

export type ReviewDomain = {
  name: string
  label: string
  label_zh: string
}

interface Props {
  lang: Lang
  base: string
  domains: ReviewDomain[]
}

type ReviewEntry = {
  id: string
  title: string
  title_zh: string | null
  domain: string
  path: string
  url: string
  theorems: number
  repo: string
  depth: string | null
  verdict: string
  schema_version: number | null
  audited_commit: string | null
  audit_url: string | null
  audit_zh_url: string | null
  caveats: string[]
  expert_queued: boolean
  expert_status: string | null
}

type ReviewIndex = {
  summary: Record<string, unknown>
  entries: ReviewEntry[]
}

type TabKey = "all" | "expert" | "caveats" | "faithful"

const PAGE_SIZE = 25

const COPY = {
  en: {
    loading: "Loading the semantic audit index…",
    error: "Could not load data/review-index.json. Check your connection and try again.",
    retry: "Retry",
    tabAll: "All",
    tabExpert: "Human expert queue",
    tabCaveats: "With caveats",
    tabFaithful: "Faithful",
    repoFilter: "Repository",
    repoAll: "All repositories",
    domainFilter: "Domain",
    domainAll: "All domains",
    searchLabel: "Search audit records",
    searchPlaceholder: "Search title, ID, module path, or caveat text…",
    showing: "Showing {shown} of {total} matching records",
    pageInfo: "Page {page} of {pages}",
    prev: "Previous",
    next: "Next",
    empty: "No audit records match these filters.",
    expand: "Show caveats and audit metadata",
    collapse: "Hide details",
    caveatsNone: "No caveats recorded — verified faithful.",
    caveatsInRegistry:
      "Verdict is verified with caveats; detailed applicability notes are recorded in the upstream semantic audit ledger.",
    caveatsRegistryLink: "Open semantic audit ledger",
    caveatsTitle: "Recorded caveats and applicability boundaries (original wording)",
    expertBadge: "Expert queue",
    expertTip: "One of the 30 high-impact entries queued for independent human domain-expert sign-off.",
    verdictFaithful: "Verified faithful",
    verdictCaveats: "Verified with caveats",
    verdictTipFaithful: "Independent dual-blind semantic review confirmed the formal statement matches the intended chemistry or physics, with no extra caveats.",
    verdictTipCaveats: "Independent review confirmed the statement is faithful within the recorded physical regime; read the caveats for the boundary conditions.",
    caveatBadge: "{n} caveats",
    caveatBadgeOne: "1 caveat",
    caveatBadgeZero: "0 caveats",
    metaTitle: "Audit metadata",
    metaSchema: "Audit schema",
    metaCommit: "Audited commit",
    metaEntryId: "Entry ID",
    metaPath: "Source path",
    metaRepo: "Repository",
    metaVerdict: "Audit verdict",
    metaExpert: "Expert queue status",
    metaAudit: "Audit registry",
    openEntry: "Open permanent entry page",
    submitReview: "Submit expert review (GitHub Issue template)",
    expertIssueTitle: "Expert review: {id}",
    expertIssueBody:
      "## Entry\n\n- ID: `{id}`\n- Title: {title}\n- Domain: `{domain}`\n- Repository: `{repo}`\n- Path: `{path}`\n- Audited commit: `{commit}`\n- Audit registry: {audit}\n\n## Review scope\n\n- [ ] Statement fidelity to the intended chemistry or physics\n- [ ] `ModelAssumptions` boundary and validity regime\n- [ ] Recorded caveats and applicability limits\n\n## Verdict\n\n- Expert verdict: `verified_faithful` / `verified_with_caveats` / `needs_revision`\n- Reviewer and affiliation:\n- Reviewed commit:\n- Notes:\n",
    status: "entries",
    loadingShort: "Loading…",
  },
  zh: {
    loading: "正在加载语义审计索引…",
    error: "无法加载 data/review-index.json，请检查网络连接后重试。",
    retry: "重试",
    tabAll: "全部",
    tabExpert: "人类专家待审队列",
    tabCaveats: "附适用边界",
    tabFaithful: "无附加限定",
    repoFilter: "来源仓库",
    repoAll: "全部仓库",
    domainFilter: "学科领域",
    domainAll: "全部学科",
    searchLabel: "搜索审计记录",
    searchPlaceholder: "搜索标题、ID、模块路径或适用边界文本…",
    showing: "显示 {shown} / {total} 条匹配记录",
    pageInfo: "第 {page} / {pages} 页",
    prev: "上一页",
    next: "下一页",
    empty: "没有符合当前筛选条件的审计记录。",
    expand: "展开适用边界与审计元信息",
    collapse: "收起详情",
    caveatsNone: "语义审计通过，无额外适用边界限定。",
    caveatsInRegistry:
      "审计结论为「附适用边界」；具体适用边界请查阅上游语义审计台账。",
    caveatsRegistryLink: "查看语义审计台账",
    caveatsTitle: "已记录的模型前提与适用边界（原文）",
    expertBadge: "专家待审",
    expertTip: "30 条高影响力条目之一，等待独立的人类领域专家复核并签署结论。",
    verdictFaithful: "无附加限定",
    verdictCaveats: "附适用边界",
    verdictTipFaithful: "独立双盲语义复核通过：形式化陈述与目标化学或物理原意直接对应，无额外适用范围限定。",
    verdictTipCaveats: "独立双盲语义复核通过：陈述在标明的模型前提下成立，并附有简化假设或覆盖范围说明。",
    caveatBadge: "{n} 条适用边界",
    caveatBadgeOne: "1 条适用边界",
    caveatBadgeZero: "无额外限定",
    metaTitle: "审计元信息",
    metaSchema: "审计 schema",
    metaCommit: "审计 commit",
    metaEntryId: "条目 ID",
    metaPath: "源码路径",
    metaRepo: "来源仓库",
    metaVerdict: "审计结论",
    metaExpert: "专家队列状态",
    metaAudit: "审计台账",
    openEntry: "打开永久条目页",
    submitReview: "提交专家复核意见（GitHub Issue 预填模板）",
    expertIssueTitle: "专家复核：{id}",
    expertIssueBody:
      "## 条目\n\n- ID：`{id}`\n- 标题：{title}\n- 领域：`{domain}`\n- 仓库：`{repo}`\n- 路径：`{path}`\n- 审计 commit：`{commit}`\n- 审计台账：{audit}\n\n## 复核范围\n\n- [ ] 形式化陈述与目标化学/物理含义的一致性\n- [ ] `ModelAssumptions` 边界与适用区间\n- [ ] 已记录的模型前提与适用边界说明\n\n## 结论\n\n- 专家结论：`verified_faithful` / `verified_with_caveats` / `needs_revision`\n- 复核人与单位：\n- 复核 commit：\n- 说明：\n",
    status: "条记录",
    loadingShort: "加载中…",
  },
} as const

function fill(template: string, vars: Record<string, string | number>): string {
  let out = template
  for (const [key, value] of Object.entries(vars)) {
    out = out.split(`{${key}}`).join(String(value))
  }
  return out
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-US").format(value)
}

function expertIssueUrl(entry: ReviewEntry, title: string, c: typeof COPY["en"] | typeof COPY["zh"]): string {
  const body = fill(c.expertIssueBody, {
    id: entry.id,
    title,
    domain: entry.domain,
    repo: entry.repo === "chemlib" ? "FormalChem/chemlib" : "FormalChem/FormalChem",
    path: entry.path,
    commit: entry.audited_commit ?? "—",
    audit: entry.audit_url ?? "https://github.com/FormalChem/FormalChem/blob/main/docs/SEMANTIC_AUDIT.md",
  })
  const params = new URLSearchParams({
    title: fill(c.expertIssueTitle, { id: entry.id }),
    body,
  })
  return `https://github.com/FormalChem/FormalChem/issues/new?${params.toString()}`
}

export default function ReviewBrowser({ lang, base, domains }: Props) {
  const c = COPY[lang]
  const [entries, setEntries] = useState<ReviewEntry[]>([])
  const [state, setState] = useState<"loading" | "ready" | "error">("loading")
  const [reloadKey, setReloadKey] = useState(0)
  const [tab, setTab] = useState<TabKey>("all")
  const [repo, setRepo] = useState("all")
  const [domain, setDomain] = useState("all")
  const [query, setQuery] = useState("")
  const [page, setPage] = useState(1)
  const [expandedId, setExpandedId] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    setState("loading")
    fetch(withBase("data/review-index.json", base), { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json() as Promise<ReviewIndex>
      })
      .then((data) => {
        setEntries(Array.isArray(data.entries) ? data.entries : [])
        setState("ready")
      })
      .catch((err: unknown) => {
        if (err && typeof err === "object" && "name" in err && (err as { name?: string }).name === "AbortError") {
          return
        }
        setState("error")
      })
    return () => controller.abort()
  }, [base, reloadKey])

  const counts = useMemo(() => {
    let expert = 0
    let caveats = 0
    let faithful = 0
    for (const entry of entries) {
      if (entry.expert_queued) expert += 1
      if (entry.verdict === "verified_with_caveats") caveats += 1
      if (entry.verdict === "verified_faithful") faithful += 1
    }
    return { all: entries.length, expert, caveats, faithful }
  }, [entries])

  const domainLabels = useMemo(() => {
    const map = new Map<string, string>()
    for (const d of domains) map.set(d.name, lang === "zh" ? d.label_zh : d.label)
    return map
  }, [domains, lang])

  const filtered = useMemo(() => {
    const needles = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
    return entries.filter((entry) => {
      if (tab === "expert" && !entry.expert_queued) return false
      if (tab === "caveats" && entry.verdict !== "verified_with_caveats") return false
      if (tab === "faithful" && entry.verdict !== "verified_faithful") return false
      if (repo !== "all" && entry.repo !== repo) return false
      if (domain !== "all" && entry.domain !== domain) return false
      if (needles.length) {
        const hay = [
          entry.id,
          entry.title,
          entry.title_zh ?? "",
          entry.path,
          entry.domain,
          domainLabels.get(entry.domain) ?? "",
          entry.repo,
          entry.verdict,
          ...entry.caveats,
        ]
          .join(" ")
          .toLowerCase()
        for (const needle of needles) {
          if (!hay.includes(needle)) return false
        }
      }
      return true
    })
  }, [entries, tab, repo, domain, query, domainLabels])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pageRows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  const updateFilter = useCallback((apply: () => void) => {
    apply()
    setPage(1)
    setExpandedId(null)
  }, [])

  if (state === "loading") {
    return (
      <div className="review-browser" aria-busy="true">
        <p className="muted small">{c.loading}</p>
      </div>
    )
  }

  if (state === "error") {
    return (
      <div className="review-browser">
        <div className="review-empty" role="alert">
          <p>{c.error}</p>
          <button type="button" className="btn" onClick={() => setReloadKey((key) => key + 1)}>
            {c.retry}
          </button>
        </div>
      </div>
    )
  }

  const tabs: { key: TabKey; label: string; count: number }[] = [
    { key: "all", label: c.tabAll, count: counts.all },
    { key: "expert", label: c.tabExpert, count: counts.expert },
    { key: "caveats", label: c.tabCaveats, count: counts.caveats },
    { key: "faithful", label: c.tabFaithful, count: counts.faithful },
  ]

  return (
    <div className="review-browser">
      <div className="review-toolbar">
        <div className="review-tabs" role="group" aria-label={c.tabAll}>
          {tabs.map((item) => (
            <button
              key={item.key}
              type="button"
              className={`pill${tab === item.key ? " is-active" : ""}`}
              aria-pressed={tab === item.key}
              onClick={() => updateFilter(() => setTab(item.key))}
            >
              {item.label} ({formatNumber(item.count)})
            </button>
          ))}
        </div>

        <div className="review-search-row">
          <div className="field">
            <label htmlFor="review-search">{c.searchLabel}</label>
            <input
              id="review-search"
              type="search"
              value={query}
              placeholder={c.searchPlaceholder}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => updateFilter(() => setQuery(event.target.value))}
            />
          </div>
          <div className="field">
            <label htmlFor="review-repo">{c.repoFilter}</label>
            <select
              id="review-repo"
              value={repo}
              onChange={(event) => updateFilter(() => setRepo(event.target.value))}
            >
              <option value="all">{c.repoAll}</option>
              <option value="chemlib">chemlib</option>
              <option value="formalchem">FormalChem</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="review-domain">{c.domainFilter}</label>
            <select
              id="review-domain"
              value={domain}
              onChange={(event) => updateFilter(() => setDomain(event.target.value))}
            >
              <option value="all">{c.domainAll}</option>
              {domains.map((d) => (
                <option key={d.name} value={d.name}>
                  {lang === "zh" ? d.label_zh : d.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <p className="review-status" role="status" aria-live="polite">
        <span>
          {fill(c.showing, { shown: formatNumber(filtered.length), total: formatNumber(entries.length) })}
        </span>
        <span>{fill(c.pageInfo, { page: safePage, pages: totalPages })}</span>
      </p>

      {pageRows.length === 0 ? (
        <p className="review-empty">{c.empty}</p>
      ) : (
        <div className="review-list">
          {pageRows.map((entry) => {
            const title = lang === "zh" ? (entry.title_zh || entry.title) : entry.title
            const faithful = entry.verdict === "verified_faithful"
            const expanded = expandedId === entry.id
            const entryHref = withBase(entryPath(lang, entry.id), base)
            const auditHref =
              lang === "zh"
                ? (entry.audit_zh_url ?? entry.audit_url)
                : (entry.audit_url ?? entry.audit_zh_url)
            const caveatCount = entry.caveats.length
            const caveatLabel =
              caveatCount === 0
                ? c.caveatBadgeZero
                : caveatCount === 1
                  ? c.caveatBadgeOne
                  : fill(c.caveatBadge, { n: caveatCount })
            return (
              <article key={entry.id} className="review-row">
                <div className="review-row-head">
                  <span className="review-row-id">{entry.id}</span>
                  <span className="badge">{domainLabels.get(entry.domain) ?? entry.domain}</span>
                  <span className={entry.repo === "chemlib" ? "badge badge-accent" : "badge"}>
                    {entry.repo === "chemlib" ? "chemlib" : "FormalChem"}
                  </span>
                  <span
                    className={`term badge ${faithful ? "badge-accent" : "badge-amber"}`}
                    tabIndex={0}
                    data-term
                    title={faithful ? c.verdictTipFaithful : c.verdictTipCaveats}
                  >
                    <span className="term-label">{faithful ? c.verdictFaithful : c.verdictCaveats}</span>
                    <span className="term-tip" role="tooltip">
                      {faithful ? c.verdictTipFaithful : c.verdictTipCaveats}
                    </span>
                  </span>
                  {entry.expert_queued && (
                    <span
                      className="term badge badge-amber"
                      tabIndex={0}
                      data-term
                      title={c.expertTip}
                    >
                      <span className="term-label">{c.expertBadge}</span>
                      <span className="term-tip" role="tooltip">{c.expertTip}</span>
                    </span>
                  )}
                  <span className={caveatCount > 0 ? "badge badge-amber" : "badge"}>
                    {caveatLabel}
                  </span>
                </div>

                <h3 className="review-row-title">
                  <a href={entryHref}>{title}</a>
                </h3>

                <div className="review-row-actions">
                  <span className="review-row-path">
                    {entry.path} · {formatNumber(entry.theorems)}{" "}
                    {lang === "zh" ? "条定理" : "theorems"}
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    aria-expanded={expanded}
                    aria-controls={`review-details-${entry.id}`}
                    onClick={() => setExpandedId(expanded ? null : entry.id)}
                  >
                    {expanded ? c.collapse : c.expand}
                  </button>
                  <a className="btn btn-primary btn-sm" href={entryHref}>
                    {c.openEntry} →
                  </a>
                </div>

                {expanded && (
                  <div className="review-details" id={`review-details-${entry.id}`}>
                    <div>
                      <div className="mono-label">{c.caveatsTitle}</div>
                      {entry.caveats.length > 0 ? (
                        <ul className="review-caveats">
                          {entry.caveats.map((caveat, index) => (
                            <li key={index}>{caveat}</li>
                          ))}
                        </ul>
                      ) : faithful ? (
                        <p className="small muted">{c.caveatsNone}</p>
                      ) : (
                        <p className="small muted">
                          {c.caveatsInRegistry}
                          {auditHref ? (
                            <>
                              {" "}
                              <a href={auditHref} target="_blank" rel="noopener noreferrer">
                                {c.caveatsRegistryLink} ↗
                              </a>
                            </>
                          ) : null}
                        </p>
                      )}
                    </div>

                    <div>
                      <div className="mono-label">{c.metaTitle}</div>
                      <dl className="review-meta-grid">
                        <div>
                          <dt>{c.metaSchema}</dt>
                          <dd>{entry.schema_version ? `v${entry.schema_version}` : "—"}</dd>
                        </div>
                        <div>
                          <dt>{c.metaCommit}</dt>
                          <dd>
                            <code title={entry.audited_commit ?? undefined}>
                              {entry.audited_commit ?? "—"}
                            </code>
                          </dd>
                        </div>
                        <div>
                          <dt>{c.metaEntryId}</dt>
                          <dd>
                            <code>{entry.id}</code>
                          </dd>
                        </div>
                        <div>
                          <dt>{c.metaRepo}</dt>
                          <dd>{entry.repo === "chemlib" ? "FormalChem/chemlib" : "FormalChem/FormalChem"}</dd>
                        </div>
                        <div>
                          <dt>{c.metaPath}</dt>
                          <dd>
                            <code>{entry.path}</code>
                          </dd>
                        </div>
                        <div>
                          <dt>{c.metaVerdict}</dt>
                          <dd>{faithful ? c.verdictFaithful : c.verdictCaveats}</dd>
                        </div>
                        <div>
                          <dt>{c.metaExpert}</dt>
                          <dd>{entry.expert_queued ? (entry.expert_status ?? "queued") : "—"}</dd>
                        </div>
                        <div>
                          <dt>{c.metaAudit}</dt>
                          <dd>
                            {auditHref ? (
                              <a href={auditHref} target="_blank" rel="noopener noreferrer">
                                SEMANTIC_AUDIT.md ↗
                              </a>
                            ) : (
                              "—"
                            )}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    <div className="review-row-actions">
                      <a
                        className="btn btn-sm"
                        href={expertIssueUrl(entry, title, c)}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {c.submitReview} ↗
                      </a>
                      {entry.url && (
                        <a
                          className="btn btn-sm"
                          href={entry.url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {entry.path} ↗
                        </a>
                      )}
                    </div>
                  </div>
                )}
              </article>
            )
          })}
        </div>
      )}

      {filtered.length > PAGE_SIZE && (
        <div className="review-pagination">
          <button
            type="button"
            className="btn btn-sm"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            ← {c.prev}
          </button>
          <span className="small muted">{fill(c.pageInfo, { page: safePage, pages: totalPages })}</span>
          <button
            type="button"
            className="btn btn-sm"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            {c.next} →
          </button>
        </div>
      )}
    </div>
  )
}
