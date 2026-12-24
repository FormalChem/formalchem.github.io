import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { withBase } from "../lib/paths"
import type { Lang } from "../lib/types"

type Tier = "T0" | "T1" | "T2" | "T3"
type TierFilter = "all" | Tier

type PremiseStructure = {
  name: string
  fields: string[]
  inherited: number
  witness: string | null
}

type Unit = {
  id: string
  title: string
  title_zh: string
  repo: "chemlib" | "formalchem" | string
  domain: string
  path: string
  module: string
  tier: Tier
  tier_reasons: string[]
  tier_reasons_zh?: string[]
  fan_in: number
  theorems: number
  depth: string | null
  verdict: string | null
  caveats: string[]
  caveats_zh?: string[]
  audited_commit: string | null
  primary_theorem: string | null
  declarations: string[]
  doc_summary: string
  doc_summary_zh?: string
  model_assumptions: string[]
  model_assumptions_zh?: string[]
  premise_structures: PremiseStructure[]
  source_url: string | null
  blueprint_url: string
  docgen_url: string
  entry_url: string | null
  expert_queued: boolean
  expert_status: string | null
  expert_priority: string | null
  expert_rationale: string | null
  expert_rationale_zh?: string | null
}

type TierMeta = {
  id: Tier
  label_en: string
  label_zh: string
  description_en: string
  description_zh: string
  count: number
}

type DomainMeta = {
  name: string
  label: string
  label_zh: string
  count: number
}

type PackSummary = {
  total_units: number
  by_tier: Record<Tier, number>
  by_repo: Record<string, number>
  by_verdict: Record<string, number>
  chemlib_commit: string | null
  chemlib_rev: string | null
  formalchem_commit: string | null
  formalchem_rev: string | null
  generated_date: string | null
}

type Pack = {
  schema_version: number
  generated: string
  summary: PackSummary
  tiers: TierMeta[]
  domains: DomainMeta[]
  units: Unit[]
}

type ExpertVerdict = "verified_faithful" | "verified_with_caveats" | "needs_revision" | "abstain"

type Checks = {
  definitions: boolean
  assumptions: boolean
  conclusion: boolean
  caveats: boolean
}

type ReviewerSnapshot = {
  name: string
  affiliation: string
  orcid: string
  specialty: string
}

type ReviewRecord = {
  verdict: ExpertVerdict | ""
  checks: Checks
  notes: string
  updated_at: string
  reviewed_commit: string | null
  reviewer: ReviewerSnapshot | null
}

type Profile = {
  name: string
  affiliation: string
  specialty: string
  contact: string
}

const PROFILE_KEY = "fc-expert-review-profile-v1"
const RECORDS_KEY = "fc-expert-review-records-v1"
const PAGE_SIZE = 25

const VERDICT_OPTIONS: ExpertVerdict[] = [
  "verified_faithful",
  "verified_with_caveats",
  "needs_revision",
  "abstain",
]

const COPY = {
  en: {
    loading: "Loading the complete expert review pack…",
    error: "Could not load data/expert-review-pack.json. Check your connection and try again.",
    retry: "Retry",
    profileTitle: "Reviewer profile",
    profileHint:
      "Enter once; your name and affiliation are attached to saved drafts, exports and GitHub issues. Stored only in this browser.",
    profileEdit: "Edit profile",
    profileHide: "Hide profile",
    profileEmpty:
      "No reviewer profile yet — add your name and affiliation so exports and issues are signed.",
    profileName: "Name",
    profileNamePh: "Prof. Ada Chemist",
    profileAffiliation: "Affiliation",
    profileAffiliationPh: "Department of Chemistry, …",
    profileSpecialty: "Specialty",
    profileSpecialtyPh: "Electrochemistry, kinetics, …",
    profileContact: "ORCID / Email",
    profileContactPh: "0000-0000-0000-0000 or name@uni.edu",
    roadmapTitle: "Four-tier foundation roadmap",
    roadmapHint:
      "Pick the tier that matches your review commitment. T0 is the foundation TCB and must be audited first.",
    allTiers: "All units",
    allTiersDesc:
      "Every proved entry in chemlib and FormalChem plus the three shared infrastructure modules.",
    reviewedLabel: "{n} locally reviewed",
    filterTitle: "Filter by discipline, repository, AI verdict and review status",
    domainAll: "All disciplines",
    searchLabel: "Search",
    searchPlaceholder: "Search ID, title, path, module, primary theorem or caveat…",
    repoLabel: "Repository",
    repoAll: "Both repositories",
    aiVerdictLabel: "AI dual-blind verdict",
    aiVerdictAll: "All verdicts",
    aiVerdictFaithful: "Verified faithful",
    aiVerdictCaveats: "Verified with caveats",
    aiVerdictNone: "Not audited",
    statusLabel: "My review status",
    statusAll: "All statuses",
    statusUnreviewed: "Not reviewed",
    statusDraft: "Draft in progress",
    statusReviewed: "Reviewed (any verdict)",
    statusNeedsRevision: "Needs revision",
    copyLink: "Copy shareable expert link",
    linkCopied: "Shareable link copied",
    showing: "Showing {shown} of {total} units",
    pageInfo: "Page {page} of {pages}",
    prev: "Previous",
    next: "Next",
    empty: "No units match these filters.",
    exportTitle: "Export, import and offline review",
    exportHint:
      "Everything is stored in this browser only. Export a signed Markdown report or JSON payload to send back — no GitHub account is required.",
    exportMd: "Download my reviews (.md)",
    exportJson: "Download my reviews (.json)",
    copyAll: "Copy my reviews",
    downloadChecklist: "Download filtered checklist (.md)",
    importJson: "Import JSON drafts",
    imported: "Imported {n} review(s).",
    importError: "Could not read that JSON file.",
    noReviews: "No reviews to export yet — open a unit and record a verdict first.",
    copiedAll: "Reviews copied to clipboard",
    copyFailed: "Copy failed — please select and copy manually.",
    badgeFanIn: "Fan-in {n}",
    badgeTheorems: "{n} thm",
    badgeDepth: "Depth {d}",
    badgeQueued: "Expert queue",
    auditBtn: "Open audit card",
    closeBtn: "Close audit card",
    sourceLink: "GitHub source",
    blueprintLink: "Blueprint",
    docgenLink: "doc-gen4 API",
    entryLink: "Entry page",
    statusUnreviewedShort: "Not reviewed",
    statusDraftShort: "Draft",
    statusReviewedShort: "Reviewed",
    aboutModule: "Module summary",
    primaryTheorem: "Primary theorem",
    tierRationale: "Why this tier",
    modelAssumptions: "Model assumptions & physical scope",
    premiseStructures: "Premise structures & witnesses",
    noneRecorded: "None recorded in the module docstring.",
    witnessLabel: "witness",
    inheritedLabel: "{n} inherited",
    fieldsLabel: "{n} fields",
    caveatsTitle: "AI dual-blind caveats",
    caveatsNone: "No caveats recorded — the dual-blind verdict is verified faithful.",
    declarationsTitle: "Verified declarations",
    auditFormTitle: "Your chemistry audit",
    check1: "Physical definitions, constants and units are faithful.",
    check2: "Assumptions and validity regime have no critical omission.",
    check3: "Theorem conclusions match physical meaning without overclaim.",
    check4: "Recorded caveats accurately reflect real limitations.",
    verdictLabel: "Expert verdict",
    verdictFaithful: "Verified faithful",
    verdictCaveats: "Verified with caveats",
    verdictNeedsRevision: "Needs revision",
    verdictAbstain: "Abstain / discuss",
    notesLabel: "Notes, additional caveats, literature references, unit/sign comments",
    notesPlaceholder:
      "e.g. sign convention matches Bard & Faulkner Ch. 3; requires T > 0 and a dilute ideal solution…",
    saveHint: "Drafts save automatically in this browser.",
    submitIssue: "Submit this review via GitHub issue",
    clearReview: "Clear review",
    cleared: "Review cleared.",
    issueHint: "Opens a pre-filled GitHub issue on {repo}.",
    updatedAt: "Saved {time}",
    tierLabel: "Tier",
    repoLabelShort: "Repo",
    domainLabel: "Domain",
    allLabel: "All",
    profileSummary: "{name} · {affiliation}",
    profileSummaryNoAff: "{name}",
    noProfile: "Unnamed reviewer",
    olderCommitBadge: "Reviewed on older commit {commit}",
    reviewerAttribution: "Reviewer",
    reviewedCommitLabel: "Reviewed commit",
    importedForeignReviewer:
      "Imported {n} review(s); kept your current reviewer profile — imported records keep their own reviewer attribution.",
    storageWarningTitle: "Browser storage unavailable — your drafts are not being saved.",
    storageWarningBody:
      "Local storage failed ({reason}). Your edits stay in memory only: export JSON or Markdown now to avoid losing work.",
    saveFailedHint: "Not saved to browser storage — export now.",
    copyIssueMd: "Copy issue Markdown",
    issueCopied: "Issue Markdown copied",
    issueTruncated:
      "Notes exceed the GitHub URL limit; the link is truncated. Use “Copy issue Markdown” to paste the full text.",
    storageUnknownError: "unknown error",
    showEnglish: "Show English original",
    hideEnglish: "Hide English original",
    englishOriginal: "Original English text",
    expertRationale: "Expert queue rationale",
  },
  zh: {
    loading: "正在加载完整专家审稿数据包…",
    error: "无法加载 data/expert-review-pack.json，请检查网络连接后重试。",
    retry: "重试",
    profileTitle: "审稿人信息",
    profileHint:
      "填写一次即可；姓名与单位会自动附加到本地草稿、导出文件与 GitHub 议题。仅保存在当前浏览器。",
    profileEdit: "编辑信息",
    profileHide: "收起信息",
    profileEmpty: "尚未填写审稿人信息——请填写姓名与单位，便于导出报告与议题署名。",
    profileName: "姓名",
    profileNamePh: "张化学 教授",
    profileAffiliation: "单位 / 院系",
    profileAffiliationPh: "……大学化学系",
    profileSpecialty: "专长领域",
    profileSpecialtyPh: "电化学、反应动力学……",
    profileContact: "ORCID / 邮箱",
    profileContactPh: "0000-0000-0000-0000 或 name@uni.edu",
    roadmapTitle: "四层地基审稿路线",
    roadmapHint: "按您愿意投入的审稿范围选择层级。T0 是地基可信计算基，建议最先审阅。",
    allTiers: "全部单元",
    allTiersDesc: "chemlib 与 FormalChem 的全部已证条目，加上 3 个共享基础设施模块。",
    reviewedLabel: "本地已审 {n} 项",
    filterTitle: "按学科、仓库、AI 判定与审阅状态筛选",
    domainAll: "全部学科",
    searchLabel: "搜索",
    searchPlaceholder: "搜索 ID、标题、路径、模块、主定理或适用边界…",
    repoLabel: "来源仓库",
    repoAll: "两个仓库",
    aiVerdictLabel: "AI 双盲判定",
    aiVerdictAll: "全部判定",
    aiVerdictFaithful: "忠实无误",
    aiVerdictCaveats: "附边界通过",
    aiVerdictNone: "未审计",
    statusLabel: "我的审阅状态",
    statusAll: "全部状态",
    statusUnreviewed: "未审阅",
    statusDraft: "草稿中",
    statusReviewed: "已给出结论",
    statusNeedsRevision: "需修订",
    copyLink: "复制当前学科审稿包链接",
    linkCopied: "审稿包链接已复制",
    showing: "显示 {shown} / {total} 个单元",
    pageInfo: "第 {page} / {pages} 页",
    prev: "上一页",
    next: "下一页",
    empty: "没有符合当前筛选条件的单元。",
    exportTitle: "批量导出、导入与离线审阅",
    exportHint:
      "所有记录仅保存在当前浏览器。可导出带署名的 Markdown 报告或 JSON 文件直接回传——无需 GitHub 账号。",
    exportMd: "下载我的审阅报告（.md）",
    exportJson: "下载我的审阅记录（.json）",
    copyAll: "复制我的审阅记录",
    downloadChecklist: "下载当前筛选清单（.md）",
    importJson: "导入 JSON 草稿",
    imported: "已导入 {n} 条审阅记录。",
    importError: "无法读取该 JSON 文件。",
    noReviews: "暂无可导出的审阅记录——请先展开单元并给出结论。",
    copiedAll: "审阅记录已复制到剪贴板",
    copyFailed: "复制失败，请手动选中复制。",
    badgeFanIn: "被 {n} 个模块依赖",
    badgeTheorems: "{n} 条定理",
    badgeDepth: "深度 {d}",
    badgeQueued: "专家待审",
    auditBtn: "展开审稿卡",
    closeBtn: "收起审稿卡",
    sourceLink: "GitHub 源码",
    blueprintLink: "蓝图",
    docgenLink: "doc-gen4 文档",
    entryLink: "条目页",
    statusUnreviewedShort: "未审阅",
    statusDraftShort: "草稿",
    statusReviewedShort: "已审",
    aboutModule: "模块概要",
    primaryTheorem: "主定理",
    tierRationale: "入选本层原因",
    modelAssumptions: "模型假设与物理适用范围",
    premiseStructures: "前提结构与见证",
    noneRecorded: "模块文档字符串中未记录。",
    witnessLabel: "见证",
    inheritedLabel: "继承 {n} 个字段",
    fieldsLabel: "{n} 个字段",
    caveatsTitle: "AI 双盲适用边界",
    caveatsNone: "未记录适用边界——双盲判定为忠实无误。",
    declarationsTitle: "已证声明列表",
    auditFormTitle: "您的化学审阅",
    check1: "物理定义、常数与单位忠实无误。",
    check2: "假设与适用区间无关键遗漏。",
    check3: "定理结论符合物理含义，无过度声称。",
    check4: "已记录的适用边界如实反映实际局限。",
    verdictLabel: "专家结论",
    verdictFaithful: "批准忠实",
    verdictCaveats: "附边界通过",
    verdictNeedsRevision: "需修订",
    verdictAbstain: "存疑待讨论",
    notesLabel: "备注：补充边界、文献引用、符号 / 单位意见",
    notesPlaceholder: "例如：式 (4) 符号约定与 Bard & Faulkner 第 3 章一致；需 T > 0 且稀薄理想溶液……",
    saveHint: "草稿会自动保存在当前浏览器。",
    submitIssue: "通过 GitHub 议题提交本条审阅",
    clearReview: "清空本条审阅",
    cleared: "已清空本条审阅。",
    issueHint: "将在 {repo} 上打开预填的 GitHub 议题。",
    updatedAt: "已保存 {time}",
    tierLabel: "层级",
    repoLabelShort: "仓库",
    domainLabel: "学科",
    allLabel: "全部",
    profileSummary: "{name} · {affiliation}",
    profileSummaryNoAff: "{name}",
    noProfile: "未署名审稿人",
    olderCommitBadge: "审阅于旧提交 {commit}",
    reviewerAttribution: "审稿人",
    reviewedCommitLabel: "审阅提交",
    importedForeignReviewer:
      "已导入 {n} 条审阅记录；保留您当前的审稿人信息，导入记录各自保留原审稿人署名。",
    storageWarningTitle: "浏览器本地存储不可用——草稿未能保存。",
    storageWarningBody:
      "本地存储写入失败（{reason}）。当前修改仅保存在内存中：请立即导出 JSON 或 Markdown，以免丢失。",
    saveFailedHint: "未写入浏览器本地存储——请立即导出。",
    copyIssueMd: "复制单条议题正文",
    issueCopied: "议题正文已复制",
    issueTruncated: "备注过长，链接正文已截断；请用「复制单条议题正文」粘贴完整内容。",
    storageUnknownError: "未知错误",
    showEnglish: "对照英文原文",
    hideEnglish: "收起英文原文",
    englishOriginal: "英文原文对照",
    expertRationale: "专家待审理由",
  },
} as const

type Copy = { [K in keyof (typeof COPY)["en"]]: string }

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

function emptyChecks(): Checks {
  return { definitions: false, assumptions: false, conclusion: false, caveats: false }
}

function emptyProfile(): Profile {
  return { name: "", affiliation: "", specialty: "", contact: "" }
}

function isVerdict(value: unknown): value is ExpertVerdict {
  return typeof value === "string" && (VERDICT_OPTIONS as string[]).includes(value)
}

function sanitizeReviewer(raw: unknown): ReviewerSnapshot | null {
  if (!raw || typeof raw !== "object") return null
  const obj = raw as Record<string, unknown>
  const name = typeof obj.name === "string" ? obj.name.trim() : ""
  const affiliation = typeof obj.affiliation === "string" ? obj.affiliation.trim() : ""
  const orcid =
    typeof obj.orcid === "string"
      ? obj.orcid.trim()
      : typeof obj.contact === "string"
        ? obj.contact.trim()
        : ""
  const specialty = typeof obj.specialty === "string" ? obj.specialty.trim() : ""
  if (!name && !affiliation && !orcid && !specialty) return null
  return { name, affiliation, orcid, specialty }
}

function snapshotProfile(profile: Profile): ReviewerSnapshot {
  return {
    name: profile.name.trim(),
    affiliation: profile.affiliation.trim(),
    orcid: profile.contact.trim(),
    specialty: profile.specialty.trim(),
  }
}

function hasSnapshot(snapshot: ReviewerSnapshot | null | undefined): boolean {
  return Boolean(
    snapshot && (snapshot.name || snapshot.affiliation || snapshot.orcid || snapshot.specialty),
  )
}

function reviewerLine(snapshot: ReviewerSnapshot | null | undefined, c: Copy): string {
  if (!hasSnapshot(snapshot)) return "—"
  const parts = [snapshot!.name, snapshot!.affiliation, snapshot!.orcid, snapshot!.specialty].filter(Boolean)
  return parts.length ? parts.join(" · ") : c.noProfile
}

function shortCommit(sha: string | null | undefined): string {
  return sha ? sha.slice(0, 8) : "—"
}

function isOlderCommit(record: ReviewRecord | undefined, unit: Unit): boolean {
  return Boolean(
    record?.reviewed_commit && record.reviewed_commit !== unit.audited_commit,
  )
}

function sanitizeRecord(raw: unknown): ReviewRecord | null {
  if (!raw || typeof raw !== "object") return null
  const obj = raw as Record<string, unknown>
  const checksRaw = (obj.checks && typeof obj.checks === "object" ? obj.checks : {}) as Record<string, unknown>
  const checks: Checks = {
    definitions: checksRaw.definitions === true,
    assumptions: checksRaw.assumptions === true,
    conclusion: checksRaw.conclusion === true,
    caveats: checksRaw.caveats === true,
  }
  const verdict = isVerdict(obj.verdict) ? obj.verdict : ""
  const notes = typeof obj.notes === "string" ? obj.notes : ""
  const updated =
    typeof obj.updated_at === "string"
      ? obj.updated_at
      : typeof obj.updatedAt === "string"
        ? obj.updatedAt
        : ""
  const reviewedCommit =
    typeof obj.reviewed_commit === "string" && obj.reviewed_commit.trim()
      ? obj.reviewed_commit.trim()
      : null
  const reviewer = sanitizeReviewer(obj.reviewer)
  if (!verdict && !notes && !checks.definitions && !checks.assumptions && !checks.conclusion && !checks.caveats) {
    return null
  }
  return {
    verdict,
    checks,
    notes,
    updated_at: updated,
    reviewed_commit: reviewedCommit,
    reviewer,
  }
}

function statusOf(record: ReviewRecord | undefined): "unreviewed" | "draft" | ExpertVerdict {
  if (!record) return "unreviewed"
  if (record.verdict) return record.verdict
  if (
    record.notes.trim() ||
    record.checks.definitions ||
    record.checks.assumptions ||
    record.checks.conclusion ||
    record.checks.caveats
  ) {
    return "draft"
  }
  return "unreviewed"
}

const DOMAIN_ZH_FALLBACK: Record<string, string> = {
  Bridges: "跨域桥接",
  Megatheorems: "大定理",
}

function translateReason(reason: string, lang: Lang): string {
  if (lang === "en") return reason
  if (reason.startsWith("Foundation domain: ")) {
    const domain = reason.slice("Foundation domain: ".length)
    return `核心基础域：${DOMAIN_ZH_FALLBACK[domain] ?? domain}`
  }
  if (reason === "Core interface / operator / manifold module") {
    return "核心类型类 / 算符 / 流形模块"
  }
  const fan = reason.match(/^High downstream fan-in \((\d+) importing modules\)$/)
  if (fan) return `跨仓高入度（被 ${fan[1]} 个模块依赖）`
  if (reason === "Queued for human expert review") return "原人类专家待审队列"
  if (reason === "Dual-blind verdict: verified_faithful") return "双盲裁决：无附加限定"
  if (reason === "Flagship synthesis module") return "跨领域综合模块"
  if (reason === "Foundations domain") return "物理基础域"
  if (reason === "Remaining chemlib core entry") return "其余 chemlib 核心条目"
  if (reason === "FormalChem domain entry") return "FormalChem 拓展领域条目"
  if (reason === "Shared core infrastructure module") return "共享核心底座模块"
  return reason
}

function unitTierReasons(unit: Unit, lang: Lang): string[] {
  if (lang === "zh" && unit.tier_reasons_zh?.length) return unit.tier_reasons_zh
  return unit.tier_reasons.map((reason) => translateReason(reason, lang))
}

function unitDocSummary(unit: Unit, lang: Lang): string {
  if (lang === "zh" && unit.doc_summary_zh) return unit.doc_summary_zh
  return unit.doc_summary
}

function unitModelAssumptions(unit: Unit, lang: Lang): string[] {
  if (lang === "zh" && unit.model_assumptions_zh?.length) return unit.model_assumptions_zh
  return unit.model_assumptions
}

function unitCaveats(unit: Unit, lang: Lang): string[] {
  if (lang === "zh" && unit.caveats_zh?.length) return unit.caveats_zh
  return unit.caveats
}

function unitExpertRationale(unit: Unit, lang: Lang): string | null {
  if (lang === "zh" && unit.expert_rationale_zh) return unit.expert_rationale_zh
  return unit.expert_rationale
}

function verdictLabel(c: Copy, verdict: string | null): string {
  switch (verdict) {
    case "verified_faithful":
      return c.verdictFaithful
    case "verified_with_caveats":
      return c.verdictCaveats
    case "needs_revision":
      return c.verdictNeedsRevision
    case "abstain":
      return c.verdictAbstain
    default:
      return c.statusUnreviewedShort
  }
}

function depthCode(depth: string | null): string | null {
  if (!depth) return null
  return depth.slice(0, 2)
}

function repoSlug(repo: string): string {
  return repo === "chemlib" ? "FormalChem/chemlib" : "FormalChem/FormalChem"
}

function downloadFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function copyText(text: string): Promise<void> {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(text)
  }
  return new Promise((resolve, reject) => {
    try {
      const area = document.createElement("textarea")
      area.value = text
      area.setAttribute("readonly", "")
      area.style.position = "fixed"
      area.style.opacity = "0"
      document.body.appendChild(area)
      area.select()
      const ok = document.execCommand("copy")
      area.remove()
      if (ok) resolve()
      else reject(new Error("copy failed"))
    } catch (err) {
      reject(err)
    }
  })
}

function titleOf(unit: Unit, lang: Lang): string {
  return lang === "zh" ? unit.title_zh || unit.title : unit.title
}

function domainLabelOf(domain: string, domains: DomainMeta[], lang: Lang): string {
  const meta = domains.find((d) => d.name === domain)
  if (lang === "zh") {
    if (!meta) return DOMAIN_ZH_FALLBACK[domain] ?? domain
    const label = meta.label_zh || meta.name
    return label === meta.name && DOMAIN_ZH_FALLBACK[meta.name]
      ? DOMAIN_ZH_FALLBACK[meta.name]
      : label
  }
  return meta ? meta.label : domain
}

function profileLine(profile: Profile, c: Copy): string {
  if (!profile.name.trim() && !profile.affiliation.trim()) return c.noProfile
  const name = profile.name.trim() || c.noProfile
  if (profile.affiliation.trim()) {
    return fill(c.profileSummary, { name, affiliation: profile.affiliation.trim() })
  }
  return fill(c.profileSummaryNoAff, { name })
}

function buildMarkdownReport(
  pack: Pack,
  records: Record<string, ReviewRecord>,
  profile: Profile,
  lang: Lang,
): string {
  const zh = lang === "zh"
  const t = (en: string, zhText: string) => (zh ? zhText : en)
  const units = pack.units.filter((u) => records[u.id])
  const s = pack.summary
  const lines: string[] = []
  lines.push(zh ? "# 人类化学专家审阅报告" : "# Human Chemistry Expert Review Report")
  lines.push("")
  lines.push(`- ${t("Reviewer", "审稿人")}: ${profile.name.trim() || "—"}`)
  lines.push(`- ${t("Affiliation", "单位")}: ${profile.affiliation.trim() || "—"}`)
  lines.push(`- ${t("Specialty", "专长")}: ${profile.specialty.trim() || "—"}`)
  lines.push(`- ORCID / ${t("Email", "邮箱")}: ${profile.contact.trim() || "—"}`)
  lines.push(`- ${t("Generated", "导出时间")}: ${new Date().toISOString()}`)
  lines.push(
    `- ${t("Pack", "数据版本")}: chemlib ${s.chemlib_rev ?? "—"} (${s.chemlib_commit ?? "—"}) + FormalChem ${
      s.formalchem_rev ?? "—"
    } (${s.formalchem_commit ?? "—"})`,
  )
  lines.push(`- ${t("Units reviewed", "已审单元")}: ${units.length} / ${s.total_units}`)
  lines.push("")
  for (const unit of units) {
    const record = records[unit.id]
    if (!record) continue
    lines.push("---")
    lines.push("")
    lines.push(`## ${unit.id} — ${titleOf(unit, lang)}`)
    lines.push("")
    lines.push(`- ${t("Tier", "层级")}: \`${unit.tier}\``)
    lines.push(`- ${t("Repository", "仓库")}: \`${repoSlug(unit.repo)}\``)
    lines.push(`- ${t("Domain", "学科")}: ${domainLabelOf(unit.domain, pack.domains, lang)}`)
    lines.push(`- ${t("Path", "路径")}: \`${unit.path}\``)
    lines.push(`- ${t("Module", "模块")}: \`${unit.module}\``)
    lines.push(`- ${t("Fan-in", "下游依赖")}: ${unit.fan_in}`)
    const pinnedCommit = unit.repo === "chemlib" ? s.chemlib_commit : s.formalchem_commit
    lines.push(`- ${t("Pinned commit", "锁定提交")}: \`${pinnedCommit ?? "—"}\``)
    if (unit.audited_commit) lines.push(`- ${t("Audited commit", "审计提交")}: \`${unit.audited_commit}\``)
    lines.push(`- ${t("Reviewed commit", "审阅提交")}: \`${record.reviewed_commit ?? "—"}\``)
    if (isOlderCommit(record, unit)) {
      lines.push(
        `- ${t("Commit status", "提交状态")}: ${zh ? "审阅于旧提交" : "Reviewed on older commit"} \`${shortCommit(
          record.reviewed_commit,
        )}\` (${zh ? "当前审计提交" : "current audited commit"} \`${shortCommit(
          unit.audited_commit,
        )}\`)`,
      )
    }
    lines.push(`- ${t("Reviewer", "审稿人")}: ${reviewerLine(record.reviewer, COPY[lang])}`)
    lines.push(`- ${t("Expert verdict", "专家结论")}: \`${record.verdict || "draft"}\``)
    lines.push(
      zh
        ? `- 检查项: 物理定义、常数与单位=${record.checks.definitions ? "是" : "否"}；假设与适用区间=${
            record.checks.assumptions ? "是" : "否"
          }；定理结论=${record.checks.conclusion ? "是" : "否"}；适用边界=${
            record.checks.caveats ? "是" : "否"
          }`
        : `- Checklist: definitions=${record.checks.definitions ? "yes" : "no"}; assumptions=${
            record.checks.assumptions ? "yes" : "no"
          }; conclusion=${record.checks.conclusion ? "yes" : "no"}; caveats=${
            record.checks.caveats ? "yes" : "no"
          }`,
    )
    if (record.updated_at) lines.push(`- ${t("Saved", "保存时间")}: ${record.updated_at}`)
    lines.push("")
    if (record.notes.trim()) {
      lines.push(zh ? "### 备注" : "### Notes")
      lines.push("")
      lines.push(record.notes.trim())
      lines.push("")
    }
  }
  return lines.join("\n")
}

function buildChecklistMarkdown(
  units: Unit[],
  pack: Pack,
  filterSummary: string,
  lang: Lang,
): string {
  const zh = lang === "zh"
  const t = (en: string, zhText: string) => (zh ? zhText : en)
  const lines: string[] = []
  lines.push(zh ? "# 化学专家审稿清单" : "# Chemistry Expert Review Checklist")
  lines.push("")
  lines.push(`- ${t("Filter", "筛选条件")}: ${filterSummary}`)
  lines.push(`- ${t("Units", "单元数")}: ${units.length} / ${pack.summary.total_units}`)
  lines.push(
    `- ${t("Pack", "数据版本")}: chemlib ${pack.summary.chemlib_rev ?? "—"} (${pack.summary.chemlib_commit ?? "—"}) + FormalChem ${
      pack.summary.formalchem_rev ?? "—"
    } (${pack.summary.formalchem_commit ?? "—"})`,
  )
  lines.push("")
  for (const unit of units) {
    lines.push(`## ${unit.id} — ${titleOf(unit, lang)}`)
    lines.push("")
    const domainLabel = domainLabelOf(unit.domain, pack.domains, lang)
    lines.push(
      zh
        ? `- 层级 \`${unit.tier}\` · 仓库 \`${unit.repo}\` · 学科 ${domainLabel} · 下游依赖 ${unit.fan_in} · 定理数 ${unit.theorems}`
        : `- Tier \`${unit.tier}\` · Repo \`${unit.repo}\` · Domain ${domainLabel} · Fan-in ${unit.fan_in} · Theorems ${unit.theorems}`,
    )
    lines.push(`- ${t("Path", "路径")}: \`${unit.path}\``)
    if (unit.source_url) lines.push(`- ${t("Source", "源码")}: ${unit.source_url}`)
    if (unit.primary_theorem) lines.push(`- ${t("Primary theorem", "主定理")}: \`${unit.primary_theorem}\``)
    lines.push(
      `- ${t("Tier rationale", "入选本层原因")}: ${unitTierReasons(unit, lang).join(zh ? "；" : "; ")}`,
    )
    const rationale = unitExpertRationale(unit, lang)
    if (rationale) lines.push(`- ${t("Expert queue rationale", "专家待审理由")}: ${rationale}`)
    const summary = unitDocSummary(unit, lang)
    if (summary) {
      lines.push("")
      lines.push(summary)
    }
    const assumptions = unitModelAssumptions(unit, lang)
    if (assumptions.length) {
      lines.push("")
      lines.push(zh ? "### 模型假设与物理适用范围" : "### Model assumptions & physical scope")
      for (const item of assumptions) lines.push(`- ${item}`)
    }
    const caveats = unitCaveats(unit, lang)
    if (caveats.length) {
      lines.push("")
      lines.push(zh ? "### AI 双盲适用边界" : "### AI dual-blind caveats")
      for (const item of caveats) lines.push(`- ${item}`)
    }
    if (unit.premise_structures.length) {
      lines.push("")
      lines.push(zh ? "### 前提结构与见证" : "### Premise structures & witnesses")
      for (const item of unit.premise_structures) {
        lines.push(
          `- \`${item.name}\`: ${item.fields.length ? item.fields.join(", ") : "—"}${
            item.inherited
              ? zh
                ? `（继承 ${item.inherited} 个字段）`
                : ` (${item.inherited} inherited)`
              : ""
          }${
            item.witness
              ? zh
                ? ` — 见证 \`${item.witness}\``
                : ` — witness \`${item.witness}\``
              : ""
          }`,
        )
      }
    }
    lines.push("")
  }
  return lines.join("\n")
}

const ISSUE_URL_MAX_LENGTH = 7500

function buildIssueContent(
  unit: Unit,
  record: ReviewRecord | undefined,
  profile: Profile,
  pack: Pack,
  lang: Lang,
): { title: string; body: string } {
  const zh = lang === "zh"
  const slug = repoSlug(unit.repo)
  const commit = unit.repo === "chemlib" ? pack.summary.chemlib_commit : pack.summary.formalchem_commit
  const checks = record?.checks ?? emptyChecks()
  const check = (value: boolean) => (value ? "x" : " ")
  const verdict = record?.verdict || "verified_faithful / verified_with_caveats / needs_revision / abstain"
  const reviewer = hasSnapshot(record?.reviewer) ? record!.reviewer! : snapshotProfile(profile)
  const domainLabel = domainLabelOf(unit.domain, pack.domains, lang)
  const title =
    zh ? `人类化学专家审阅：${unit.id}` : `Human chemistry expert review: ${unit.id}`
  const body = zh
    ? [
        "## 审阅单元",
        "",
        `- ID: \`${unit.id}\``,
        `- 标题: ${titleOf(unit, lang)}`,
        `- 仓库: \`${slug}\``,
        `- 学科: ${domainLabel}`,
        `- 层级: \`${unit.tier}\``,
        `- 路径: \`${unit.path}\``,
        `- 模块: \`${unit.module}\``,
        `- 锁定提交: \`${commit ?? "—"}\``,
        `- 审计提交: \`${unit.audited_commit ?? "—"}\``,
        `- 审阅提交: \`${record?.reviewed_commit ?? "—"}\``,
        `- 源码: ${unit.source_url ?? "—"}`,
        "",
        "## 化学审阅四项检查",
        "",
        `- [${check(checks.definitions)}] ${COPY[lang].check1}`,
        `- [${check(checks.assumptions)}] ${COPY[lang].check2}`,
        `- [${check(checks.conclusion)}] ${COPY[lang].check3}`,
        `- [${check(checks.caveats)}] ${COPY[lang].check4}`,
        "",
        "## 专家结论",
        "",
        `\`${verdict}\``,
        "",
        "## 审稿人",
        "",
        `- 姓名: ${reviewer.name || "—"}`,
        `- 单位: ${reviewer.affiliation || "—"}`,
        `- 专长: ${reviewer.specialty || "—"}`,
        `- ORCID / 邮箱: ${reviewer.orcid || "—"}`,
        "",
        "## 备注",
        "",
        record?.notes.trim() || "—",
        "",
      ].join("\n")
    : [
        "## Unit",
        "",
        `- ID: \`${unit.id}\``,
        `- Title: ${titleOf(unit, lang)}`,
        `- Repository: \`${slug}\``,
        `- Domain: ${domainLabel}`,
        `- Tier: \`${unit.tier}\``,
        `- Path: \`${unit.path}\``,
        `- Module: \`${unit.module}\``,
        `- Pinned commit: \`${commit ?? "—"}\``,
        `- Audited commit: \`${unit.audited_commit ?? "—"}\``,
        `- Reviewed commit: \`${record?.reviewed_commit ?? "—"}\``,
        `- Source: ${unit.source_url ?? "—"}`,
        "",
        "## Four-point chemistry audit",
        "",
        `- [${check(checks.definitions)}] ${COPY[lang].check1}`,
        `- [${check(checks.assumptions)}] ${COPY[lang].check2}`,
        `- [${check(checks.conclusion)}] ${COPY[lang].check3}`,
        `- [${check(checks.caveats)}] ${COPY[lang].check4}`,
        "",
        "## Expert verdict",
        "",
        `\`${verdict}\``,
        "",
        "## Reviewer",
        "",
        `- Name: ${reviewer.name || "—"}`,
        `- Affiliation: ${reviewer.affiliation || "—"}`,
        `- Specialty: ${reviewer.specialty || "—"}`,
        `- ORCID / Email: ${reviewer.orcid || "—"}`,
        "",
        "## Notes",
        "",
        record?.notes.trim() || "—",
        "",
      ].join("\n")
  return { title, body }
}

function buildIssueLink(
  unit: Unit,
  record: ReviewRecord | undefined,
  profile: Profile,
  pack: Pack,
  lang: Lang,
): { url: string; truncated: boolean } {
  const slug = repoSlug(unit.repo)
  const { title, body } = buildIssueContent(unit, record, profile, pack, lang)
  const makeUrl = (candidate: string) =>
    `https://github.com/${slug}/issues/new?${new URLSearchParams({ title, body: candidate }).toString()}`
  const full = makeUrl(body)
  if (full.length <= ISSUE_URL_MAX_LENGTH) {
    return { url: full, truncated: false }
  }
  const notice =
    lang === "zh"
      ? "\n\n---\n\n> 备注过长，GitHub 议题链接已截断。完整正文请使用「复制单条议题正文」按钮粘贴。\n"
      : "\n\n---\n\n> Notes were truncated to fit the GitHub issue URL limit. Use “Copy issue Markdown” to paste the full text.\n"
  let lo = 0
  let hi = body.length
  let best = makeUrl(notice)
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2)
    const candidate = makeUrl(body.slice(0, mid) + notice)
    if (candidate.length <= ISSUE_URL_MAX_LENGTH) {
      best = candidate
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return { url: best, truncated: true }
}

export default function ExpertReviewWorkbench({ lang, base }: { lang: Lang; base: string }) {
  const c = COPY[lang]
  const [pack, setPack] = useState<Pack | null>(null)
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading")
  const [reloadKey, setReloadKey] = useState(0)

  const [tier, setTier] = useState<TierFilter>("all")
  const [domain, setDomain] = useState("all")
  const [repo, setRepo] = useState("all")
  const [verdict, setVerdict] = useState("all")
  const [status, setStatus] = useState("all")
  const [query, setQuery] = useState("")
  const [page, setPage] = useState(1)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [showEnglish, setShowEnglish] = useState(false)

  const [records, setRecords] = useState<Record<string, ReviewRecord>>({})
  const [profile, setProfile] = useState<Profile>(emptyProfile())
  const [profileOpen, setProfileOpen] = useState(false)
  const [toast, setToast] = useState("")
  const [storageStatus, setStorageStatus] = useState<"ok" | "error">("ok")
  const [storageErrorMessage, setStorageErrorMessage] = useState("")
  const [hydrated, setHydrated] = useState(false)
  const importRef = useRef<HTMLInputElement | null>(null)
  const toastTimer = useRef<number | null>(null)

  const showToast = useCallback((message: string) => {
    setToast(message)
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(""), 2600)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    setLoadState("loading")
    fetch(withBase("data/expert-review-pack.json", base), { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json() as Promise<Pack>
      })
      .then((data) => {
        setPack(data)
        setLoadState("ready")
      })
      .catch((err: unknown) => {
        if (
          err &&
          typeof err === "object" &&
          "name" in err &&
          (err as { name?: string }).name === "AbortError"
        ) {
          return
        }
        setLoadState("error")
      })
    return () => controller.abort()
  }, [base, reloadKey])

  // Hydrate local drafts, reviewer profile and URL query parameters once.
  useEffect(() => {
    try {
      const rawProfile = window.localStorage.getItem(PROFILE_KEY)
      if (rawProfile) {
        const parsed = JSON.parse(rawProfile) as Partial<Profile>
        setProfile({
          name: typeof parsed.name === "string" ? parsed.name : "",
          affiliation: typeof parsed.affiliation === "string" ? parsed.affiliation : "",
          specialty: typeof parsed.specialty === "string" ? parsed.specialty : "",
          contact: typeof parsed.contact === "string" ? parsed.contact : "",
        })
      }
    } catch {
      /* ignore malformed local storage */
    }
    try {
      const rawRecords = window.localStorage.getItem(RECORDS_KEY)
      if (rawRecords) {
        const parsed = JSON.parse(rawRecords) as Record<string, unknown>
        const next: Record<string, ReviewRecord> = {}
        for (const [id, value] of Object.entries(parsed)) {
          const record = sanitizeRecord(value)
          if (record) next[id] = record
        }
        setRecords(next)
      }
    } catch {
      /* ignore malformed local storage */
    }
    try {
      const params = new URLSearchParams(window.location.search)
      const qTier = params.get("tier")
      if (qTier && ["T0", "T1", "T2", "T3"].includes(qTier)) setTier(qTier as Tier)
      const qDomain = params.get("domain")
      if (qDomain) setDomain(qDomain)
      const qRepo = params.get("repo")
      if (qRepo && ["chemlib", "formalchem"].includes(qRepo)) setRepo(qRepo)
      const qVerdict = params.get("verdict")
      if (qVerdict) setVerdict(qVerdict)
      const qStatus = params.get("status")
      if (qStatus) setStatus(qStatus)
      const qQuery = params.get("q")
      if (qQuery) setQuery(qQuery)
    } catch {
      /* ignore malformed query string */
    }
    setHydrated(true)
  }, [])

  useEffect(() => {
    if (!hydrated) return
    try {
      window.localStorage.setItem(PROFILE_KEY, JSON.stringify(profile))
      window.localStorage.setItem(RECORDS_KEY, JSON.stringify(records))
      setStorageStatus("ok")
      setStorageErrorMessage("")
    } catch (err) {
      setStorageStatus("error")
      setStorageErrorMessage(err instanceof Error ? err.message : String(err))
    }
  }, [profile, records, hydrated])

  // Keep the shareable URL in sync with the active filters.
  useEffect(() => {
    if (!hydrated) return
    try {
      const url = new URL(window.location.href)
      const params = url.searchParams
      const setOrDelete = (key: string, value: string, fallback: string) => {
        if (value && value !== fallback) params.set(key, value)
        else params.delete(key)
      }
      setOrDelete("tier", tier, "all")
      setOrDelete("domain", domain, "all")
      setOrDelete("repo", repo, "all")
      setOrDelete("verdict", verdict, "all")
      setOrDelete("status", status, "all")
      setOrDelete("q", query.trim(), "")
      const next = `${url.pathname}${params.toString() ? `?${params.toString()}` : ""}${url.hash}`
      window.history.replaceState(null, "", next)
    } catch {
      /* ignore history errors */
    }
  }, [tier, domain, repo, verdict, status, query, hydrated])

  const units = useMemo(() => pack?.units ?? [], [pack])
  const domains = useMemo(() => pack?.domains ?? [], [pack])
  const tiers = useMemo(() => pack?.tiers ?? [], [pack])

  const reviewCountByTier = useMemo(() => {
    const counts: Record<string, number> = { T0: 0, T1: 0, T2: 0, T3: 0, all: 0 }
    for (const unit of units) {
      const record = records[unit.id]
      if (record && record.verdict) {
        counts[unit.tier] = (counts[unit.tier] ?? 0) + 1
        counts.all += 1
      }
    }
    return counts
  }, [units, records])

  const filtered = useMemo(() => {
    const needles = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
    return units.filter((unit) => {
      if (tier !== "all" && unit.tier !== tier) return false
      if (domain !== "all" && unit.domain !== domain) return false
      if (repo !== "all" && unit.repo !== repo) return false
      if (verdict !== "all" && (unit.verdict ?? "none") !== verdict) return false
      const st = statusOf(records[unit.id])
      if (status === "unreviewed" && st !== "unreviewed") return false
      if (status === "draft" && st !== "draft") return false
      if (status === "reviewed" && st !== "verified_faithful" && st !== "verified_with_caveats" && st !== "needs_revision" && st !== "abstain") {
        return false
      }
      if (status === "needs_revision" && st !== "needs_revision") return false
      if (needles.length) {
        const hay = [
          unit.id,
          unit.title,
          unit.title_zh,
          unit.path,
          unit.module,
          unit.domain,
          domainLabelOf(unit.domain, domains, lang),
          unit.tier,
          unit.primary_theorem ?? "",
          unit.doc_summary,
          unit.doc_summary_zh ?? "",
          ...unit.tier_reasons,
          ...(unit.tier_reasons_zh ?? []),
          ...unit.model_assumptions,
          ...(unit.model_assumptions_zh ?? []),
          ...unit.caveats,
          ...(unit.caveats_zh ?? []),
          unit.expert_rationale ?? "",
          unit.expert_rationale_zh ?? "",
        ]
          .join(" ")
          .toLowerCase()
        for (const needle of needles) {
          if (!hay.includes(needle)) return false
        }
      }
      return true
    })
  }, [units, domains, tier, domain, repo, verdict, status, query, records, lang])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pageRows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  const updateFilter = useCallback((apply: () => void) => {
    apply()
    setPage(1)
  }, [])

  const updateReview = useCallback(
    (unit: Unit, patch: Partial<ReviewRecord>) => {
      setRecords((prev) => {
        const existing = prev[unit.id] ?? {
          verdict: "",
          checks: emptyChecks(),
          notes: "",
          updated_at: "",
          reviewed_commit: null,
          reviewer: null,
        }
        const currentReviewer = snapshotProfile(profile)
        const reviewer = hasSnapshot(currentReviewer)
          ? currentReviewer
          : (existing.reviewer ?? null)
        const next: ReviewRecord = {
          ...existing,
          ...patch,
          checks: patch.checks ? { ...existing.checks, ...patch.checks } : existing.checks,
          // Preserve an imported record's original reviewed_commit; only stamp
          // the unit's current audited commit when none was recorded yet.
          reviewed_commit: existing.reviewed_commit ?? unit.audited_commit ?? null,
          reviewer,
          updated_at: new Date().toISOString(),
        }
        return { ...prev, [unit.id]: next }
      })
    },
    [profile],
  )

  const clearReview = useCallback(
    (id: string) => {
      setRecords((prev) => {
        const next = { ...prev }
        delete next[id]
        return next
      })
      showToast(c.cleared)
    },
    [c.cleared, showToast],
  )

  const shareableUrl = useCallback(() => {
    const url = new URL(window.location.href)
    const params = url.searchParams
    const setOrDelete = (key: string, value: string, fallback: string) => {
      if (value && value !== fallback) params.set(key, value)
      else params.delete(key)
    }
    setOrDelete("tier", tier, "all")
    setOrDelete("domain", domain, "all")
    setOrDelete("repo", repo, "all")
    setOrDelete("verdict", verdict, "all")
    setOrDelete("status", status, "all")
    setOrDelete("q", query.trim(), "")
    url.search = params.toString()
    return url.toString()
  }, [tier, domain, repo, verdict, status, query])

  const handleCopyLink = useCallback(() => {
    copyText(shareableUrl()).then(
      () => showToast(c.linkCopied),
      () => showToast(c.copyFailed),
    )
  }, [shareableUrl, c.linkCopied, c.copyFailed, showToast])

  const reviewedUnits = useMemo(() => units.filter((u) => records[u.id]), [units, records])

  const handleExportMarkdown = useCallback(() => {
    if (!pack) return
    if (!reviewedUnits.length) {
      showToast(c.noReviews)
      return
    }
    const text = buildMarkdownReport(pack, records, profile, lang)
    downloadFile(`formalchem-expert-review-${pack.generated || "draft"}.md`, text, "text/markdown;charset=utf-8")
  }, [pack, reviewedUnits, records, profile, c, lang, showToast])

  const handleExportJson = useCallback(() => {
    if (!pack) return
    if (!reviewedUnits.length) {
      showToast(c.noReviews)
      return
    }
    const payload = {
      schema_version: 1,
      generated: new Date().toISOString(),
      pack: {
        chemlib_rev: pack.summary.chemlib_rev,
        chemlib_commit: pack.summary.chemlib_commit,
        formalchem_rev: pack.summary.formalchem_rev,
        formalchem_commit: pack.summary.formalchem_commit,
      },
      reviewer: profile,
      reviews: reviewedUnits.map((unit) => {
        const record = records[unit.id]
        return {
          id: unit.id,
          repo: unit.repo,
          title: unit.title,
          domain: unit.domain,
          tier: unit.tier,
          path: unit.path,
          verdict: record.verdict,
          checks: record.checks,
          notes: record.notes,
          updated_at: record.updated_at,
          reviewed_commit: record.reviewed_commit,
          audited_commit: unit.audited_commit,
          reviewer: hasSnapshot(record.reviewer) ? record.reviewer : snapshotProfile(profile),
        }
      }),
    }
    downloadFile(
      `formalchem-expert-review-${pack.generated || "draft"}.json`,
      JSON.stringify(payload, null, 2) + "\n",
      "application/json;charset=utf-8",
    )
  }, [pack, reviewedUnits, records, profile, c, lang, showToast])

  const handleCopyAll = useCallback(() => {
    if (!pack) return
    if (!reviewedUnits.length) {
      showToast(c.noReviews)
      return
    }
    const text = buildMarkdownReport(pack, records, profile, lang)
    copyText(text).then(
      () => showToast(c.copiedAll),
      () => showToast(c.copyFailed),
    )
  }, [pack, reviewedUnits, records, profile, c, lang, showToast])

  const handleDownloadChecklist = useCallback(() => {
    if (!pack) return
    const zh = lang === "zh"
    const parts: string[] = []
    if (tier !== "all") parts.push(zh ? `层级：${tier}` : `tier=${tier}`)
    if (domain !== "all") {
      parts.push(
        zh ? `学科：${domainLabelOf(domain, domains, lang)}` : `domain=${domainLabelOf(domain, domains, lang)}`,
      )
    }
    if (repo !== "all") {
      const repoName = repo === "chemlib" ? "chemlib" : "FormalChem"
      parts.push(zh ? `仓库：${repoName}` : `repo=${repoName}`)
    }
    if (verdict !== "all") {
      const verdictName =
        verdict === "verified_faithful"
          ? c.aiVerdictFaithful
          : verdict === "verified_with_caveats"
            ? c.aiVerdictCaveats
            : verdict === "none"
              ? c.aiVerdictNone
              : verdict
      parts.push(zh ? `AI 判定：${verdictName}` : `verdict=${verdict}`)
    }
    if (status !== "all") {
      const statusName =
        status === "unreviewed"
          ? c.statusUnreviewed
          : status === "draft"
            ? c.statusDraft
            : status === "reviewed"
              ? c.statusReviewed
              : status === "needs_revision"
                ? c.statusNeedsRevision
                : status
      parts.push(zh ? `审阅状态：${statusName}` : `status=${status}`)
    }
    if (query.trim()) parts.push(zh ? `搜索：${query.trim()}` : `q=${query.trim()}`)
    const filterSummary = parts.length
      ? parts.join(zh ? "；" : ", ")
      : zh
        ? "全部单元"
        : "all units"
    const text = buildChecklistMarkdown(filtered, pack, filterSummary, lang)
    downloadFile(
      `formalchem-expert-checklist-${tier !== "all" ? tier : "all"}${
        domain !== "all" ? `-${domain}` : ""
      }.md`,
      text,
      "text/markdown;charset=utf-8",
    )
  }, [pack, filtered, domains, tier, domain, repo, verdict, status, query, lang, c])

  const handleImportFile = useCallback(
    (file: File) => {
      const reader = new FileReader()
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result)) as Record<string, unknown>
          const incoming: Record<string, unknown> = {}
          if (Array.isArray(parsed.reviews)) {
            for (const item of parsed.reviews as unknown[]) {
              if (item && typeof item === "object" && typeof (item as { id?: unknown }).id === "string") {
                incoming[(item as { id: string }).id] = item
              }
            }
          } else if (parsed.records && typeof parsed.records === "object") {
            Object.assign(incoming, parsed.records as Record<string, unknown>)
          }
          const knownIds = new Set(units.map((u) => u.id))
          const nextRecords = { ...records }
          let merged = 0
          for (const [id, raw] of Object.entries(incoming)) {
            if (knownIds.size && !knownIds.has(id)) continue
            const record = sanitizeRecord(raw)
            if (!record) continue
            const existing = nextRecords[id]
            if (!existing || !existing.updated_at || record.updated_at >= existing.updated_at) {
              nextRecords[id] = record
              merged += 1
            }
          }
          setRecords(nextRecords)
          const importedReviewerRaw =
            parsed.reviewer && typeof parsed.reviewer === "object"
              ? (parsed.reviewer as Record<string, unknown>)
              : null
          const importedReviewer: Profile | null = importedReviewerRaw
            ? {
                name: typeof importedReviewerRaw.name === "string" ? importedReviewerRaw.name.trim() : "",
                affiliation:
                  typeof importedReviewerRaw.affiliation === "string"
                    ? importedReviewerRaw.affiliation.trim()
                    : "",
                specialty:
                  typeof importedReviewerRaw.specialty === "string"
                    ? importedReviewerRaw.specialty.trim()
                    : "",
                contact:
                  typeof importedReviewerRaw.contact === "string"
                    ? importedReviewerRaw.contact.trim()
                    : typeof importedReviewerRaw.orcid === "string"
                      ? importedReviewerRaw.orcid.trim()
                      : "",
              }
            : null
          const currentProfile = snapshotProfile(profile)
          const hasCurrentProfile = hasSnapshot(currentProfile)
          const importedHasProfile = hasSnapshot(importedReviewer ? snapshotProfile(importedReviewer) : null)
          if (importedReviewer && importedHasProfile && !hasCurrentProfile) {
            setProfile(importedReviewer)
          }
          const foreignReviewer =
            importedHasProfile &&
            hasCurrentProfile &&
            importedReviewer !== null &&
            (importedReviewer.name !== currentProfile.name ||
              importedReviewer.contact !== currentProfile.orcid)
          showToast(
            fill(foreignReviewer ? c.importedForeignReviewer : c.imported, { n: merged }),
          )
        } catch {
          showToast(c.importError)
        }
      }
      reader.onerror = () => showToast(c.importError)
      reader.readAsText(file)
    },
    [units, records, profile, c.imported, c.importedForeignReviewer, c.importError, showToast],
  )

  if (loadState === "loading") {
    return (
      <div className="er-workbench" aria-busy="true">
        <p className="muted small">{c.loading}</p>
      </div>
    )
  }

  if (loadState === "error" || !pack) {
    return (
      <div className="er-workbench">
        <div className="er-empty" role="alert">
          <p>{c.error}</p>
          <button type="button" className="btn" onClick={() => setReloadKey((k) => k + 1)}>
            {c.retry}
          </button>
        </div>
      </div>
    )
  }

  const tierCards: {
    key: TierFilter
    label: string
    description: string
    count: number
    reviewed: number
  }[] = [
    ...tiers.map((t) => ({
      key: t.id as TierFilter,
      label: lang === "zh" ? t.label_zh : t.label_en,
      description: lang === "zh" ? t.description_zh : t.description_en,
      count: t.count,
      reviewed: reviewCountByTier[t.id] ?? 0,
    })),
    {
      key: "all",
      label: c.allTiers,
      description: c.allTiersDesc,
      count: pack.summary.total_units,
      reviewed: reviewCountByTier.all ?? 0,
    },
  ]

  const filterSummaryText =
    [
      tier !== "all" ? `${c.tierLabel}: ${tier}` : "",
      domain !== "all" ? `${c.domainLabel}: ${domainLabelOf(domain, domains, lang)}` : "",
      repo !== "all"
        ? `${c.repoLabelShort}: ${repo === "chemlib" ? "chemlib" : "FormalChem"}`
        : "",
      query.trim() ? `${c.searchLabel}: ${query.trim()}` : "",
    ]
      .filter(Boolean)
      .join(" · ") || c.allTiers

  return (
    <div className="er-workbench">
      <div className="er-toast" role="status" aria-live="polite" hidden={!toast}>
        {toast}
      </div>

      {storageStatus === "error" && (
        <div className="er-storage-warning" role="alert">
          <strong>{c.storageWarningTitle}</strong>
          <p>
            {fill(c.storageWarningBody, {
              reason: storageErrorMessage || c.storageUnknownError,
            })}
          </p>
        </div>
      )}

      {/* Reviewer profile */}
      <section className="er-panel" aria-labelledby="er-profile-title">
        <div className="er-panel-head">
          <div>
            <h2 id="er-profile-title" className="er-panel-title">
              {c.profileTitle}
            </h2>
            <p className="small muted">{c.profileHint}</p>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            aria-expanded={profileOpen}
            aria-controls="er-profile-fields"
            onClick={() => setProfileOpen((open) => !open)}
          >
            {profileOpen ? c.profileHide : c.profileEdit}
          </button>
        </div>
        {!profileOpen && (
          <p className="small er-profile-summary">{profileLine(profile, c)}</p>
        )}
        {profileOpen && (
          <div id="er-profile-fields" className="er-profile-grid">
            <div className="field">
              <label htmlFor="er-profile-name">{c.profileName}</label>
              <input
                id="er-profile-name"
                type="text"
                value={profile.name}
                placeholder={c.profileNamePh}
                autoComplete="name"
                onChange={(event) => setProfile({ ...profile, name: event.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="er-profile-aff">{c.profileAffiliation}</label>
              <input
                id="er-profile-aff"
                type="text"
                value={profile.affiliation}
                placeholder={c.profileAffiliationPh}
                autoComplete="organization"
                onChange={(event) => setProfile({ ...profile, affiliation: event.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="er-profile-spec">{c.profileSpecialty}</label>
              <input
                id="er-profile-spec"
                type="text"
                value={profile.specialty}
                placeholder={c.profileSpecialtyPh}
                onChange={(event) => setProfile({ ...profile, specialty: event.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="er-profile-contact">{c.profileContact}</label>
              <input
                id="er-profile-contact"
                type="text"
                value={profile.contact}
                placeholder={c.profileContactPh}
                onChange={(event) => setProfile({ ...profile, contact: event.target.value })}
              />
            </div>
          </div>
        )}
      </section>

      {/* Tier roadmap */}
      <section aria-labelledby="er-roadmap-title">
        <div className="er-section-head">
          <h2 id="er-roadmap-title" className="er-section-title">
            {c.roadmapTitle}
          </h2>
          <p className="small muted">{c.roadmapHint}</p>
        </div>
        <div className="er-tier-grid">
          {tierCards.map((card) => (
            <button
              key={card.key}
              type="button"
              className={`er-tier-card${tier === card.key ? " is-active" : ""}${
                card.key === "all" ? " is-all" : ""
              }`}
              aria-pressed={tier === card.key}
              onClick={() => updateFilter(() => setTier(card.key))}
            >
              <span className="er-tier-id">
                {card.key === "all" ? (lang === "zh" ? "全部" : "ALL") : card.key}
              </span>
              <span className="er-tier-count">{formatNumber(card.count)}</span>
              <span className="er-tier-label">{card.label}</span>
              <span className="er-tier-desc">{card.description}</span>
              <span className="er-tier-reviewed">
                {fill(c.reviewedLabel, { n: formatNumber(card.reviewed) })}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Filters */}
      <section className="er-panel" aria-labelledby="er-filter-title">
        <div className="er-section-head er-section-head-tight">
          <h2 id="er-filter-title" className="er-panel-title">
            {c.filterTitle}
          </h2>
        </div>
        <div className="er-domain-matrix" role="group" aria-label={c.domainAll}>
          <button
            type="button"
            className={`pill er-domain-pill${domain === "all" ? " is-active" : ""}`}
            aria-pressed={domain === "all"}
            onClick={() => updateFilter(() => setDomain("all"))}
          >
            {c.domainAll} ({formatNumber(pack.summary.total_units)})
          </button>
          {domains
            .filter((d) => d.count > 0)
            .map((d) => (
              <button
                key={d.name}
                type="button"
                className={`pill er-domain-pill${domain === d.name ? " is-active" : ""}`}
                aria-pressed={domain === d.name}
                onClick={() => updateFilter(() => setDomain(d.name))}
              >
                {lang === "zh" ? d.label_zh : d.label} ({formatNumber(d.count)})
              </button>
            ))}
        </div>
        <div className="er-filter-row">
          <div className="field er-search-field">
            <label htmlFor="er-search">{c.searchLabel}</label>
            <input
              id="er-search"
              type="search"
              value={query}
              placeholder={c.searchPlaceholder}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => updateFilter(() => setQuery(event.target.value))}
            />
          </div>
          <div className="field">
            <label htmlFor="er-repo">{c.repoLabel}</label>
            <select
              id="er-repo"
              value={repo}
              onChange={(event) => updateFilter(() => setRepo(event.target.value))}
            >
              <option value="all">{c.repoAll}</option>
              <option value="chemlib">chemlib</option>
              <option value="formalchem">FormalChem</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="er-verdict">{c.aiVerdictLabel}</label>
            <select
              id="er-verdict"
              value={verdict}
              onChange={(event) => updateFilter(() => setVerdict(event.target.value))}
            >
              <option value="all">{c.aiVerdictAll}</option>
              <option value="verified_faithful">{c.aiVerdictFaithful}</option>
              <option value="verified_with_caveats">{c.aiVerdictCaveats}</option>
              <option value="none">{c.aiVerdictNone}</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="er-status">{c.statusLabel}</label>
            <select
              id="er-status"
              value={status}
              onChange={(event) => updateFilter(() => setStatus(event.target.value))}
            >
              <option value="all">{c.statusAll}</option>
              <option value="unreviewed">{c.statusUnreviewed}</option>
              <option value="draft">{c.statusDraft}</option>
              <option value="reviewed">{c.statusReviewed}</option>
              <option value="needs_revision">{c.statusNeedsRevision}</option>
            </select>
          </div>
        </div>
        <div className="er-status-row">
          <p className="er-status" role="status" aria-live="polite">
            {fill(c.showing, {
              shown: formatNumber(filtered.length),
              total: formatNumber(units.length),
            })}
            <span className="er-status-sep">·</span>
            {fill(c.pageInfo, { page: safePage, pages: totalPages })}
          </p>
          <button type="button" className="btn btn-sm" onClick={handleCopyLink}>
            {c.copyLink}
          </button>
        </div>
      </section>

      {/* Export / import */}
      <section className="er-panel er-export-panel" aria-labelledby="er-export-title">
        <div className="er-section-head er-section-head-tight">
          <h2 id="er-export-title" className="er-panel-title">
            {c.exportTitle}
          </h2>
          <p className="small muted">{c.exportHint}</p>
        </div>
        <div className="er-export-actions">
          <button type="button" className="btn btn-primary btn-sm" onClick={handleExportMarkdown}>
            {c.exportMd}
          </button>
          <button type="button" className="btn btn-sm" onClick={handleExportJson}>
            {c.exportJson}
          </button>
          <button type="button" className="btn btn-sm" onClick={handleCopyAll}>
            {c.copyAll}
          </button>
          <button type="button" className="btn btn-sm" onClick={handleDownloadChecklist}>
            {c.downloadChecklist}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => importRef.current?.click()}
          >
            {c.importJson}
          </button>
          <input
            ref={importRef}
            type="file"
            accept=".json,application/json"
            className="er-file-input"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) handleImportFile(file)
              event.target.value = ""
            }}
          />
          <span className="small muted er-export-count">
            {formatNumber(reviewedUnits.length)} / {formatNumber(units.length)}
          </span>
        </div>
      </section>

      {/* Unit cards */}
      {pageRows.length === 0 ? (
        <p className="er-empty">{c.empty}</p>
      ) : (
        <div className="er-list">
          {pageRows.map((unit) => {
            const record = records[unit.id]
            const st = statusOf(record)
            const isOpen = expanded === unit.id
            const domainLabel = domainLabelOf(unit.domain, domains, lang)
            const depth = depthCode(unit.depth)
            const entryHref = unit.entry_url
              ? withBase(`${lang === "zh" ? "/zh" : ""}${unit.entry_url}`, base)
              : null
            const localLabel =
              st === "unreviewed"
                ? c.statusUnreviewedShort
                : st === "draft"
                  ? c.statusDraftShort
                  : verdictLabel(c, st)
            const localClass =
              st === "unreviewed"
                ? "badge"
                : st === "draft"
                  ? "badge badge-amber"
                  : st === "needs_revision" || st === "abstain"
                    ? "badge badge-amber"
                    : "badge badge-accent"
            const verdictClass =
              unit.verdict === "verified_faithful"
                ? "badge badge-accent"
                : unit.verdict === "verified_with_caveats"
                  ? "badge badge-amber"
                  : "badge"
            const olderCommit = isOlderCommit(record, unit)
            const issueLink = isOpen ? buildIssueLink(unit, record, profile, pack, lang) : null
            const reasons = unitTierReasons(unit, lang)
            const summary = unitDocSummary(unit, lang)
            const assumptions = unitModelAssumptions(unit, lang)
            const caveats = unitCaveats(unit, lang)
            const rationale = unitExpertRationale(unit, lang)
            return (
              <article key={unit.id} className={`er-card er-card-${unit.tier}`}>
                <div className="er-card-head">
                  <span className={`er-tier-badge er-tier-badge-${unit.tier}`}>{unit.tier}</span>
                  <span className="badge er-fanin-badge">{fill(c.badgeFanIn, { n: unit.fan_in })}</span>
                  <span className={unit.repo === "chemlib" ? "badge badge-accent" : "badge"}>
                    {unit.repo === "chemlib" ? "chemlib" : "FormalChem"}
                  </span>
                  <span className="badge">{domainLabel}</span>
                  <span className="badge">{fill(c.badgeTheorems, { n: unit.theorems })}</span>
                  {depth && <span className="badge">{fill(c.badgeDepth, { d: depth })}</span>}
                  {unit.verdict && (
                    <span className={verdictClass}>
                      {unit.verdict === "verified_faithful"
                        ? c.aiVerdictFaithful
                        : c.aiVerdictCaveats}
                    </span>
                  )}
                  {unit.expert_queued && <span className="badge badge-amber">{c.badgeQueued}</span>}
                  {olderCommit && (
                    <span className="badge badge-amber">
                      {fill(c.olderCommitBadge, { commit: shortCommit(record?.reviewed_commit) })}
                    </span>
                  )}
                  <span className={localClass}>{localLabel}</span>
                </div>

                <div className="er-card-title-row">
                  <div>
                    <div className="er-card-id">{unit.id}</div>
                    <h3 className="er-card-title">{titleOf(unit, lang)}</h3>
                    <div className="er-card-path">
                      {unit.path} · <code>{unit.module}</code>
                    </div>
                  </div>
                </div>

                <div className="er-card-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    aria-expanded={isOpen}
                    aria-controls={`er-detail-${unit.id}`}
                    onClick={() => {
                      setExpanded(isOpen ? null : unit.id)
                      setShowEnglish(false)
                    }}
                  >
                    {isOpen ? c.closeBtn : c.auditBtn}
                  </button>
                  {unit.source_url && (
                    <a
                      className="btn btn-sm"
                      href={unit.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {c.sourceLink} ↗
                    </a>
                  )}
                  {entryHref && (
                    <a className="btn btn-sm" href={entryHref}>
                      {c.entryLink} →
                    </a>
                  )}
                </div>

                {isOpen && (
                  <div className="er-detail" id={`er-detail-${unit.id}`}>
                    {lang === "zh" && (
                      <div className="er-english-toggle-row">
                        <button
                          type="button"
                          className="btn btn-sm"
                          aria-expanded={showEnglish}
                          onClick={() => setShowEnglish((value) => !value)}
                        >
                          {showEnglish ? c.hideEnglish : c.showEnglish}
                        </button>
                      </div>
                    )}
                    <div className="er-detail-grid">
                      <div>
                        <h4 className="er-detail-heading">{c.aboutModule}</h4>
                        {summary ? (
                          <p className="er-doc-summary">{summary}</p>
                        ) : (
                          <p className="small muted">{c.noneRecorded}</p>
                        )}
                        {unit.primary_theorem && (
                          <div className="er-kv">
                            <span className="mono-label">{c.primaryTheorem}</span>
                            <code className="er-code-block">{unit.primary_theorem}</code>
                          </div>
                        )}
                        <div className="er-kv">
                          <span className="mono-label">{c.tierRationale}</span>
                          <ul className="er-bullet-list">
                            {reasons.map((reason, index) => (
                              <li key={index}>{reason}</li>
                            ))}
                          </ul>
                        </div>
                        {rationale && (
                          <div className="er-kv">
                            <span className="mono-label">{c.expertRationale}</span>
                            <p className="er-expert-rationale">{rationale}</p>
                          </div>
                        )}
                        <div className="er-link-row">
                          {unit.source_url && (
                            <a href={unit.source_url} target="_blank" rel="noopener noreferrer">
                              {c.sourceLink} ↗
                            </a>
                          )}
                          <a href={unit.blueprint_url} target="_blank" rel="noopener noreferrer">
                            {c.blueprintLink} ↗
                          </a>
                          <a href={unit.docgen_url} target="_blank" rel="noopener noreferrer">
                            {c.docgenLink} ↗
                          </a>
                          {entryHref && <a href={entryHref}>{c.entryLink} →</a>}
                        </div>
                      </div>
                      <div>
                        <h4 className="er-detail-heading">{c.modelAssumptions}</h4>
                        {assumptions.length ? (
                          <ul className="er-bullet-list">
                            {assumptions.map((item, index) => (
                              <li key={index}>{item}</li>
                            ))}
                          </ul>
                        ) : (
                          <p className="small muted">{c.noneRecorded}</p>
                        )}
                        <h4 className="er-detail-heading">{c.premiseStructures}</h4>
                        {unit.premise_structures.length ? (
                          <ul className="er-structure-list">
                            {unit.premise_structures.map((item, index) => (
                              <li key={index}>
                                <code>{item.name}</code>
                                <span className="small muted">
                                  {" "}
                                  · {fill(c.fieldsLabel, { n: item.fields.length })}
                                  {item.fields.length ? ` (${item.fields.join(", ")})` : ""}
                                  {item.inherited ? ` · ${fill(c.inheritedLabel, { n: item.inherited })}` : ""}
                                  {item.witness ? ` · ${c.witnessLabel} ${item.witness}` : ""}
                                </span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="small muted">{c.noneRecorded}</p>
                        )}
                      </div>
                    </div>

                    {lang === "zh" && showEnglish && (
                      <div className="er-english-original">
                        <h4 className="er-detail-heading">{c.englishOriginal}</h4>
                        {unit.doc_summary ? (
                          <div className="er-kv">
                            <span className="mono-label">{c.aboutModule}</span>
                            <p className="er-doc-summary">{unit.doc_summary}</p>
                          </div>
                        ) : null}
                        {unit.model_assumptions.length ? (
                          <div className="er-kv">
                            <span className="mono-label">{c.modelAssumptions}</span>
                            <ul className="er-bullet-list">
                              {unit.model_assumptions.map((item, index) => (
                                <li key={index}>{item}</li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                        {unit.caveats.length ? (
                          <div className="er-kv">
                            <span className="mono-label">{c.caveatsTitle}</span>
                            <ul className="er-caveat-list">
                              {unit.caveats.map((item, index) => (
                                <li key={index}>{item}</li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                        {unit.expert_rationale ? (
                          <div className="er-kv">
                            <span className="mono-label">{c.expertRationale}</span>
                            <p className="er-expert-rationale">{unit.expert_rationale}</p>
                          </div>
                        ) : null}
                        {!unit.doc_summary &&
                          !unit.model_assumptions.length &&
                          !unit.caveats.length &&
                          !unit.expert_rationale && (
                            <p className="small muted">{c.noneRecorded}</p>
                          )}
                      </div>
                    )}

                    <div>
                      <h4 className="er-detail-heading">{c.caveatsTitle}</h4>
                      {caveats.length ? (
                        <ul className="er-caveat-list">
                          {caveats.map((item, index) => (
                            <li key={index}>{item}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="small muted">{c.caveatsNone}</p>
                      )}
                    </div>

                    <details className="disclosure er-declarations">
                      <summary>
                        {c.declarationsTitle} ({formatNumber(unit.declarations.length)})
                      </summary>
                      <div className="er-decl-list">
                        {unit.declarations.map((name) => (
                          <code key={name}>{name}</code>
                        ))}
                      </div>
                    </details>

                    <form
                      className="er-audit-form"
                      onSubmit={(event) => event.preventDefault()}
                      aria-label={c.auditFormTitle}
                    >
                      <h4 className="er-detail-heading">{c.auditFormTitle}</h4>
                      {record && (hasSnapshot(record.reviewer) || record.reviewed_commit) && (
                        <div className="er-attribution">
                          <span className="small muted">
                            {c.reviewerAttribution}: {reviewerLine(record.reviewer, c)}
                          </span>
                          <span className="small muted">
                            {c.reviewedCommitLabel}: <code>{shortCommit(record.reviewed_commit)}</code>
                          </span>
                          {olderCommit && (
                            <span className="badge badge-amber">
                              {fill(c.olderCommitBadge, { commit: shortCommit(record.reviewed_commit) })}
                            </span>
                          )}
                        </div>
                      )}
                      <div className="er-checklist">
                        {(
                          [
                            ["definitions", c.check1],
                            ["assumptions", c.check2],
                            ["conclusion", c.check3],
                            ["caveats", c.check4],
                          ] as const
                        ).map(([key, label]) => (
                          <label key={key} className="er-check">
                            <input
                              type="checkbox"
                              checked={Boolean(record?.checks[key])}
                              onChange={(event) =>
                                updateReview(unit, {
                                  checks: { ...(record?.checks ?? emptyChecks()), [key]: event.target.checked },
                                })
                              }
                            />
                            <span>{label}</span>
                          </label>
                        ))}
                      </div>

                      <fieldset className="er-verdict-group">
                        <legend className="mono-label">{c.verdictLabel}</legend>
                        <div className="er-verdict-options">
                          {VERDICT_OPTIONS.map((option) => (
                            <label
                              key={option}
                              className={`er-verdict-option${
                                record?.verdict === option ? " is-selected" : ""
                              }`}
                            >
                              <input
                                type="radio"
                                name={`er-verdict-${unit.id}`}
                                value={option}
                                checked={record?.verdict === option}
                                onChange={() => updateReview(unit, { verdict: option })}
                              />
                              <span>{verdictLabel(c, option)}</span>
                            </label>
                          ))}
                        </div>
                      </fieldset>

                      <div className="field">
                        <label htmlFor={`er-notes-${unit.id}`}>{c.notesLabel}</label>
                        <textarea
                          id={`er-notes-${unit.id}`}
                          rows={4}
                          value={record?.notes ?? ""}
                          placeholder={c.notesPlaceholder}
                          onChange={(event) => updateReview(unit, { notes: event.target.value })}
                        />
                      </div>

                      <div className="er-audit-footer">
                        <span className="small muted">
                          {storageStatus === "error" ? c.saveFailedHint : c.saveHint}
                        </span>
                        {storageStatus === "ok" && record?.updated_at && (
                          <span className="small muted">
                            {fill(c.updatedAt, { time: record.updated_at.slice(0, 16).replace("T", " ") })}
                          </span>
                        )}
                        <div className="er-audit-buttons">
                          {issueLink && (
                            <a
                              className="btn btn-primary btn-sm"
                              href={issueLink.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={fill(c.issueHint, { repo: repoSlug(unit.repo) })}
                            >
                              {c.submitIssue} ↗
                            </a>
                          )}
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => {
                              const content = buildIssueContent(unit, record, profile, pack, lang)
                              const text = `# ${content.title}\n\n${content.body}`
                              copyText(text).then(
                                () => showToast(c.issueCopied),
                                () => showToast(c.copyFailed),
                              )
                            }}
                          >
                            {c.copyIssueMd}
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => clearReview(unit.id)}
                          >
                            {c.clearReview}
                          </button>
                        </div>
                        {issueLink?.truncated && (
                          <p className="small muted er-issue-truncated">{c.issueTruncated}</p>
                        )}
                      </div>
                    </form>
                  </div>
                )}
              </article>
            )
          })}
        </div>
      )}

      {totalPages > 1 && (
        <div className="er-pagination">
          <button
            type="button"
            className="btn btn-sm"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            ← {c.prev}
          </button>
          <span className="small muted">
            {fill(c.pageInfo, { page: safePage, pages: totalPages })}
          </span>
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

      <p className="small muted er-filter-summary">
        {c.tierLabel}: {filterSummaryText}
      </p>
    </div>
  )
}
