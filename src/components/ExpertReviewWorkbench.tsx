import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import katex from "katex"
import { withBase } from "../lib/paths"
import {
  buildReviewUrl,
  isSingleCharQuery,
  matchesSingleCharSymbol,
  normalizeFormulaText,
  validFormulaIndex,
} from "../lib/searchConfig"
import type { Lang } from "../lib/types"

type Tier = "T0" | "T1" | "T2" | "T3"
type TierFilter = "all" | Tier

type PremiseStructure = {
  name: string
  fields: string[]
  inherited: number
  witness: string | null
}

type KeyFormula = {
  decl: string
  kind: string
  label_zh: string
  label_en: string
  latex: string
  conditions_zh: string
  conditions_en: string
  lean_code: string
  lean_file: string
  lean_line: number | null
  lean_url: string
}

type SymbolItem = {
  sym: string
  zh?: string
  en?: string
}

type ChemistBrief = {
  one_liner_zh?: string
  one_liner_en?: string
  symbols?: SymbolItem[]
  assumptions_zh?: string[]
  assumptions_en?: string[]
  limitations_zh?: string[]
  limitations_en?: string[]
  review_questions_zh?: string[]
  review_questions_en?: string[]
}

type Unit = {
  id: string
  title: string
  title_zh: string
  repo: "chemlib" | "formalchem" | string
  domain: string
  is_infra?: boolean
  is_foundational_math?: boolean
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
  key_formulas?: KeyFormula[]
  source_url: string | null
  blueprint_url: string
  docgen_url: string
  entry_url: string | null
  expert_queued: boolean
  expert_status: string | null
  expert_priority: string | null
  expert_rationale: string | null
  expert_rationale_zh?: string | null
  chemist_brief?: ChemistBrief | null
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
    loading: "Loading the expert review pack…",
    error: "Could not load data/expert-review-pack.json. Check your connection and try again.",
    retry: "Retry",
    progressLabel: "You have reviewed {n} / {total}",
    profileTitle: "Reviewer signature",
    profileHint:
      "Enter once; your name and affiliation are attached to exported reports. Stored only in this browser.",
    profileEdit: "Edit signature",
    profileHide: "Hide",
    profileDone: "Done",
    profileName: "Name",
    profileNamePh: "Prof. Ada Chemist",
    profileAffiliation: "Affiliation",
    profileAffiliationPh: "Department of Chemistry, …",
    profileSpecialty: "Specialty",
    profileSpecialtyPh: "Electrochemistry, kinetics, …",
    profileContact: "ORCID / Email",
    profileContactPh: "0000-0000-0000-0000 or name@uni.edu",
    copyResultsBtn: "Copy review results (paste into email or chat)",
    downloadReportBtn: "Download review report (.md)",
    moreTools: "More export & batch tools",
    exportJson: "Download JSON draft",
    importJson: "Import JSON draft",
    downloadChecklist: "Download filtered checklist",
    copyLink: "Copy link to this filtered view",
    linkCopied: "Link copied",
    copiedAll: "Review results copied — paste into email or chat",
    copyFailed: "Copy failed — please select and copy manually.",
    noReviews: "No reviews yet — open a card and record a verdict first.",
    importError: "Could not read that JSON file.",
    imported: "Imported {n} review(s).",
    importedForeignReviewer:
      "Imported {n} review(s); kept your current signature — imported records keep their own reviewer attribution.",
    step1Title: "① Pick your field",
    domainAll: "All disciplines",
    batchLabel: "Review batches",
    batchAll: "All ({n})",
    batchT0: "Batch 1: Core foundational laws ({n}, priority)",
    batchT1: "Batch 2: Other core theorems ({n})",
    batchT2: "Batch 3: Key synthesis topics ({n})",
    batchT3: "Batch 4: Domain extensions ({n})",
    tierShortT0: "Batch 1 · Core foundation",
    tierShortT1: "Batch 2 · Core theorems",
    tierShortT2: "Batch 3 · Key topics",
    tierShortT3: "Batch 4 · Extensions",
    searchLabel: "Search",
    searchPlaceholder: "Search title, formula name or keyword…",
    advancedFilters: "Advanced filters (repository / AI pre-check / review status)",
    repoLabel: "Repository",
    repoAll: "Both repositories",
    aiVerdictLabel: "AI pre-check verdict",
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
    showing: "Showing {shown} of {total}",
    pageInfo: "Page {page} of {pages}",
    prev: "Previous",
    next: "Next",
    empty: "No topics match these filters.",
    badgeFormulas: "{n} formulas",
    badgeTheorems: "{n} theorems",
    startBtn: "Start review",
    continueBtn: "Continue review",
    closeBtn: "Close",
    statusUnreviewedShort: "Not reviewed",
    statusDraftShort: "Draft",
    statusReviewedShort: "Reviewed",
    formulasTitle: "📐 Key mathematical formulas (check each against the machine-proved source)",
    formulasTrust:
      "Each formula below is shown together with the verbatim source line that the computer actually proved (extracted directly from source, not rewritten). You can check both the chemistry and the translation at once.",
    leanBlockLabel: "Machine-proved source (verbatim from source)",
    sourceLineLink: "View source line {n} ↗",
    formulaFallbackNote:
      "No translated formula is recorded for this topic yet; the verbatim source lines below are shown instead.",
    kindDef: "definition",
    kindTheorem: "theorem",
    summaryTitle: "📖 Topic summary",
    noneRecorded: "None recorded.",
    assumptionsTitle: "Assumptions and simplifications this model relies on",
    assumptionsPrompt:
      "Please check: do these assumptions make chemical sense, and is any key condition missing?",
    caveatsTitle: "Explicitly excluded effects / known limitations",
    caveatsPrompt: "Please check: are these limitations accurate and complete, and is any boundary missing?",
    caveatsNone: "No limitations recorded.",
    auditFormTitle: "⑤ What to check on this topic + your review",
    check1: "The physical quantities, constants and units in the formulas follow chemistry conventions.",
    check2: "The premises and applicability conditions omit no key restriction.",
    check3: "The conclusions match physical chemistry facts without overclaiming.",
    check4: "The recorded limitations are accurate (or I have noted corrections below).",
    verdictLabel: "Your verdict",
    verdictFaithful: "Accurate",
    verdictCaveats: "Basically correct; note limitations",
    verdictNeedsRevision: "Needs revision",
    verdictAbstain: "Outside my expertise / no opinion",
    notesLabel: "Notes (extra conditions, literature references, sign / unit comments)",
    notesPlaceholder:
      "e.g. sign convention matches the textbook; should also state T > 0 and a dilute ideal solution…",
    saveAndNext: "Save and review next →",
    savedLast: "Saved. This is the last item in the current filter.",
    clearReview: "Clear this review",
    cleared: "Review cleared.",
    devOptions: "Developer options: submit via GitHub issue / copy single Markdown",
    submitIssue: "Submit this review via GitHub issue",
    copyIssueMd: "Copy issue Markdown",
    issueHint: "Opens a pre-filled GitHub issue on {repo}.",
    issueCopied: "Issue Markdown copied",
    issueTruncated:
      "Notes exceed the GitHub URL limit; the link is truncated. Use “Copy issue Markdown” to paste the full text.",
    saveHint: "Drafts save automatically in this browser.",
    saveFailedHint: "Not saved to browser storage — copy or download now.",
    updatedAt: "Saved {time}",
    reviewerAttribution: "Reviewer",
    reviewedCommitLabel: "Reviewed commit",
    olderCommitBadge: "Reviewed on older commit {commit}",
    englishDetails: "English original",
    englishOriginal: "Original English text",
    techDetails: "Technical details, raw AI audit record & Lean source (chemists can skip)",
    techId: "ID",
    techRepo: "Repository",
    techPath: "Source path",
    techAudited: "Audited commit",
    techTierReasons: "Why this batch",
    techFanIn: "Downstream modules",
    primaryTheorem: "Primary theorem",
    premiseStructures: "Premise structures & witnesses",
    declarationsTitle: "Verified declarations",
    sourceLink: "GitHub source",
    blueprintLink: "Blueprint",
    docgenLink: "doc-gen4 API",
    entryLink: "Entry page",
    witnessLabel: "witness",
    inheritedLabel: "{n} inherited",
    fieldsLabel: "{n} fields",
    expertRationale: "Expert queue rationale",
    storageWarningTitle: "Browser storage unavailable — your drafts are not being saved.",
    storageWarningBody:
      "Local storage failed ({reason}). Your edits stay in memory only: copy or download your report now to avoid losing work.",
    storageUnknownError: "unknown error",
    tierLabel: "Batch",
    repoLabelShort: "Repo",
    domainLabel: "Field",
    allLabel: "All",
    profileSummary: "{name} · {affiliation}",
    profileSummaryNoAff: "{name}",
    noProfile: "Unnamed reviewer",
    aboutModule: "Topic summary",
    modelAssumptions: "Key assumptions & applicability",
    tierRationale: "Why this batch",
    foundMathTag: "Maths & dimensional foundation",
    sectionOneLiner: "① In one sentence",
    sectionSymbols: "② Symbols and physical quantities",
    symbolColumnSym: "Symbol",
    symbolColumnMeaning: "Meaning",
    sectionFormulas: "③ Core mathematical formulas",
    sectionFormulasSub:
      "Formulas are labelled “model definition” or “proved theorem”; check both the chemistry and the plain-language wording.",
    groupModel: "Starting point: model definitions",
    groupProved: "Core conclusions derived by the machine (proved theorems)",
    badgeProved: "Proved theorem",
    badgeModelDef: "Model definition",
    badgeFoundation: "Foundation",
    rawCodeToggle: "Verify raw Lean code ▾",
    expandAllSources: "Expand all raw Lean code",
    collapseAllSources: "Collapse all raw Lean code",
    sectionAssumptions: "④ Assumptions vs known limitations",
    sectionQuestionsLead: "This topic — please help us confirm:",
    sectionQuestionsTitle: "⑤ What to check on this topic + your review",
    fallbackQ1: "Do the quantities, symbols, signs and units in the formula follow textbook conventions in this field?",
    fallbackQ2: "Do the assumptions on the left omit a key condition, or state too broad a scope?",
    fallbackQ3: "Are the known limitations on the right accurate and complete?",
    verdictFaithfulRubric:
      "Formula, symbols, assumptions and stated limitations all match chemical fact; textbook idealisations listed under known limitations are fine.",
    verdictCaveatsRubric:
      "Core formula is right, but a key restriction is missing — add one line in the notes.",
    verdictNeedsRevisionRubric:
      "A substantive error in the formula, symbols, signs or chemical concept.",
    verdictAbstainRubric: "Not a field I know well — skip it.",
    verdictFaithfulShort: "Accurate",
    verdictCaveatsShort: "Basically correct; note limitations",
    verdictNeedsRevisionShort: "Needs revision",
    verdictAbstainShort: "Outside my expertise / no opinion",
    rawAuditTitle: "AI pre-check raw copy (Chinese originals)",
    rawSummary: "Original summary",
    rawAssumptions: "Original assumptions",
    rawCaveats: "Original limitations",
    rawQuestions: "Suggested review questions",
    englishBriefOneLiner: "English one-liner",
    englishAssumptions: "English assumptions",
    englishLimitations: "English limitations",
    englishQuestions: "English review questions",
    oneLinerNote: "What this topic models and proves:",
  },
  zh: {
    loading: "正在加载专家审稿数据包…",
    error: "无法加载 data/expert-review-pack.json，请检查网络连接后重试。",
    retry: "重试",
    progressLabel: "您已审阅 {n} / {total} 条",
    profileTitle: "审稿人署名",
    profileHint: "填写一次即可；姓名与单位会自动附加到导出报告。仅保存在当前浏览器。",
    profileEdit: "修改署名",
    profileHide: "收起",
    profileDone: "完成",
    profileName: "姓名",
    profileNamePh: "张化学 教授",
    profileAffiliation: "单位 / 院系",
    profileAffiliationPh: "……大学化学系",
    profileSpecialty: "专长领域",
    profileSpecialtyPh: "电化学、反应动力学……",
    profileContact: "ORCID / 邮箱",
    profileContactPh: "0000-0000-0000-0000 或 name@uni.edu",
    copyResultsBtn: "一键复制审阅结果（可直接粘贴发微信/邮件）",
    downloadReportBtn: "下载审阅报告（.md）",
    moreTools: "更多导出与批量工具",
    exportJson: "下载 JSON 草稿",
    importJson: "导入 JSON 草稿",
    downloadChecklist: "下载当前筛选清单",
    copyLink: "复制当前学科审稿链接",
    linkCopied: "审稿链接已复制",
    copiedAll: "审阅结果已复制，可直接粘贴发微信/邮件",
    copyFailed: "复制失败，请手动选中复制。",
    noReviews: "还没有审阅记录——请先打开一条卡片并给出结论。",
    importError: "无法读取该 JSON 文件。",
    imported: "已导入 {n} 条审阅记录。",
    importedForeignReviewer:
      "已导入 {n} 条审阅记录；保留您当前的审稿人署名，导入记录各自保留原审稿人署名。",
    step1Title: "① 选您的研究方向",
    domainAll: "全部学科",
    batchLabel: "审阅批次",
    batchAll: "全部 ({n})",
    batchT0: "第 1 批：核心基础定律 ({n}，优先)",
    batchT1: "第 2 批：其他核心定理 ({n})",
    batchT2: "第 3 批：重点综合专题 ({n})",
    batchT3: "第 4 批：细分领域拓展 ({n})",
    tierShortT0: "第 1 批·核心基础",
    tierShortT1: "第 2 批·核心定理",
    tierShortT2: "第 3 批·重点专题",
    tierShortT3: "第 4 批·领域拓展",
    searchLabel: "搜索",
    searchPlaceholder: "搜索专题标题、公式名或关键词…",
    advancedFilters: "高级筛选（来源仓库 / AI 预审 / 审阅状态）",
    repoLabel: "来源仓库",
    repoAll: "两个仓库",
    aiVerdictLabel: "AI 预审",
    aiVerdictAll: "全部",
    aiVerdictFaithful: "忠实无误",
    aiVerdictCaveats: "附边界通过",
    aiVerdictNone: "未审计",
    statusLabel: "我的审阅状态",
    statusAll: "全部状态",
    statusUnreviewed: "未审阅",
    statusDraft: "草稿中",
    statusReviewed: "已给出结论",
    statusNeedsRevision: "需修订",
    showing: "显示 {shown} / {total} 条",
    pageInfo: "第 {page} / {pages} 页",
    prev: "上一页",
    next: "下一页",
    empty: "没有符合当前筛选条件的专题。",
    badgeFormulas: "{n} 条公式",
    badgeTheorems: "{n} 条定理",
    startBtn: "开始审阅",
    continueBtn: "继续审阅",
    closeBtn: "收起",
    statusUnreviewedShort: "未审阅",
    statusDraftShort: "草稿",
    statusReviewedShort: "已审",
    formulasTitle: "📐 核心数学公式（与机器实际证明原式逐条核对）",
    formulasTrust:
      "下方每条公式均附有计算机实际证明的源码原式（直接提取自源码、未经人工改写），您可同时核对公式的化学正确性与中文/公式转写是否准确。",
    leanBlockLabel: "机器实际证明原式（直接提取自源码）",
    sourceLineLink: "查看源码第 {n} 行 ↗",
    formulaFallbackNote: "该专题暂无中文公式说明，下方为源码原式。",
    kindDef: "定义",
    kindTheorem: "定理",
    summaryTitle: "📖 本专题概述",
    noneRecorded: "文档中未记录。",
    assumptionsTitle: "本模型依赖的前提与简化",
    assumptionsPrompt: "请核对：这些假设是否符合化学常理，有无遗漏关键限制条件？",
    caveatsTitle: "明确排除的效应 / 已知局限",
    caveatsPrompt: "请核对：下列局限是否准确客观，是否还缺少重要边界？",
    caveatsNone: "未记录适用边界。",
    auditFormTitle: "⑤ 本条请重点把关 + 您的审阅意见",
    check1: "公式里的物理量定义、常数与单位符合化学规范",
    check2: "前提假设与适用条件没有遗漏关键限制",
    check3: "推导结论符合物理化学事实，没有夸大适用范围",
    check4: "“目前已记录的局限”准确客观（或已在下方备注补充）",
    verdictLabel: "您的判断",
    verdictFaithful: "准确无误",
    verdictCaveats: "基本正确，需补充局限",
    verdictNeedsRevision: "有问题，需要修改",
    verdictAbstain: "超出专长 / 暂不表态",
    notesLabel: "备注（可写补充条件、文献依据、符号 / 单位意见）",
    notesPlaceholder: "例如：符号约定与教材一致；还需注明 T > 0 且稀薄理想溶液……",
    saveAndNext: "保存并审阅下一条 →",
    savedLast: "已保存。这是当前筛选下的最后一条。",
    clearReview: "清空本条",
    cleared: "已清空本条审阅。",
    devOptions: "开发者选项：通过 GitHub Issue 提交 / 复制单条 Markdown",
    submitIssue: "通过 GitHub 议题提交本条审阅",
    copyIssueMd: "复制单条议题正文",
    issueHint: "将在 {repo} 上打开预填的 GitHub 议题。",
    issueCopied: "议题正文已复制",
    issueTruncated: "备注过长，链接正文已截断；请用「复制单条议题正文」粘贴完整内容。",
    saveHint: "草稿会自动保存在当前浏览器。",
    saveFailedHint: "未写入浏览器本地存储——请立即复制或下载。",
    updatedAt: "已保存 {time}",
    reviewerAttribution: "审稿人",
    reviewedCommitLabel: "审阅提交",
    olderCommitBadge: "审阅于旧提交 {commit}",
    englishDetails: "对照英文原文",
    englishOriginal: "英文原文对照",
    techDetails: "技术详情、AI 原始审计记录与 Lean 源码（化学专家可忽略）",
    techId: "编号",
    techRepo: "来源仓库",
    techPath: "源码路径",
    techAudited: "审计提交",
    techTierReasons: "入选本批原因",
    techFanIn: "被依赖模块数",
    primaryTheorem: "主定理",
    premiseStructures: "前提结构与见证",
    declarationsTitle: "已证声明列表",
    sourceLink: "GitHub 源码",
    blueprintLink: "蓝图",
    docgenLink: "doc-gen4 文档",
    entryLink: "条目页",
    witnessLabel: "见证",
    inheritedLabel: "继承 {n} 个字段",
    fieldsLabel: "{n} 个字段",
    expertRationale: "专家待审理由",
    storageWarningTitle: "浏览器本地存储不可用——草稿未能保存。",
    storageWarningBody:
      "本地存储写入失败（{reason}）。当前修改仅保存在内存中：请立即复制或下载审阅报告，以免丢失。",
    storageUnknownError: "未知错误",
    tierLabel: "批次",
    repoLabelShort: "仓库",
    domainLabel: "学科",
    allLabel: "全部",
    profileSummary: "{name} · {affiliation}",
    profileSummaryNoAff: "{name}",
    noProfile: "未署名",
    aboutModule: "本专题概述",
    modelAssumptions: "核心假设与适用条件",
    tierRationale: "入选本批原因",
    foundMathTag: "数学与量纲基础",
    sectionOneLiner: "① 一句话看懂本专题",
    sectionSymbols: "② 符号与物理量说明",
    symbolColumnSym: "符号",
    symbolColumnMeaning: "物理量含义",
    sectionFormulas: "③ 核心数学公式",
    sectionFormulasSub: "公式按「模型定义」与「已证结论」分开标注；请同时核对化学含义与中文说明是否准确。",
    groupModel: "模型出发点（定义）",
    groupProved: "机器推导出的核心结论（已证定理）",
    badgeProved: "已证结论",
    badgeModelDef: "模型定义",
    badgeFoundation: "基础定义",
    rawCodeToggle: "核对程序原式 ▾",
    expandAllSources: "展开全部程序原式",
    collapseAllSources: "收起全部程序原式",
    sectionAssumptions: "④ 前提假设 vs 已知局限",
    sectionQuestionsLead: "本条请重点帮我们确认：",
    sectionQuestionsTitle: "⑤ 本条请重点把关 + 您的审阅意见",
    fallbackQ1: "公式中的物理量、符号、正负号与单位是否符合本领域的教材惯例？",
    fallbackQ2: "左侧列出的前提与简化是否遗漏了关键适用条件，或把适用范围写得过宽？",
    fallbackQ3: "右侧列出的已知局限是否准确、完整？",
    verdictFaithfulRubric:
      "公式、符号、前提与已知局限均符合化学事实（教科书常见理想化简化，只要已在“已知局限”写明，直接选此项）。",
    verdictCaveatsRubric: "核心公式没问题，但前提或局限漏了关键限制，在备注补一句即可。",
    verdictNeedsRevisionRubric: "公式、符号、正负号或化学概念存在实质错误。",
    verdictAbstainRubric: "非本人熟悉领域，直接跳过。",
    verdictFaithfulShort: "准确无误",
    verdictCaveatsShort: "基本正确，需补充局限",
    verdictNeedsRevisionShort: "有问题，需要修改",
    verdictAbstainShort: "超出专长 / 暂不表态",
    rawAuditTitle: "AI 原始审计记录（中文原文）",
    rawSummary: "原始概述",
    rawAssumptions: "原始假设",
    rawCaveats: "原始局限",
    rawQuestions: "建议重点确认的问题",
    englishBriefOneLiner: "英文一句话概述",
    englishAssumptions: "英文前提假设",
    englishLimitations: "英文已知局限",
    englishQuestions: "英文重点问题",
    oneLinerNote: "本专题建了什么模型、证明了什么结论：",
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

function unitKeyFormulas(unit: Unit): KeyFormula[] {
  return unit.key_formulas ?? []
}

function unitBrief(unit: Unit): ChemistBrief | null {
  const brief = unit.chemist_brief
  return brief && typeof brief === "object" ? brief : null
}

function cleanBriefList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    .map((item) => item.trim())
}

function briefText(value: unknown): string {
  return typeof value === "string" ? value.trim() : ""
}

function unitOneLiner(unit: Unit, lang: Lang): string {
  const brief = unitBrief(unit)
  const fromBrief = briefText(lang === "zh" ? brief?.one_liner_zh : brief?.one_liner_en)
  if (fromBrief) return fromBrief
  return unitDocSummary(unit, lang)
}

function normalizeForDedup(text: string): string {
  return text
    .replace(/^[^—]*—+/, "")
    .replace(/[\s，。；、：:,.;()（）"]/g, "")
    .toLowerCase()
}

function unitBriefSymbols(unit: Unit, lang: Lang): { sym: string; meaning: string }[] {
  const brief = unitBrief(unit)
  const raw = brief?.symbols
  if (!Array.isArray(raw)) return []
  const out: { sym: string; meaning: string }[] = []
  for (const item of raw) {
    if (!item || typeof item !== "object") continue
    const sym = typeof item.sym === "string" ? item.sym.trim() : ""
    if (!sym) continue
    const zh = typeof item.zh === "string" ? item.zh.trim() : ""
    const en = typeof item.en === "string" ? item.en.trim() : ""
    const meaning = lang === "zh" ? zh || en : en || zh
    out.push({ sym, meaning })
  }
  return out
}

function unitBriefAssumptions(unit: Unit, lang: Lang): string[] {
  const brief = unitBrief(unit)
  const fromBrief = cleanBriefList(lang === "zh" ? brief?.assumptions_zh : brief?.assumptions_en)
  const list = fromBrief.length ? fromBrief : unitModelAssumptions(unit, lang)
  // Never repeat the overview paragraph inside the assumptions panel.
  const overview = normalizeForDedup(unitOneLiner(unit, lang))
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of list) {
    const norm = normalizeForDedup(item)
    if (!norm || seen.has(norm)) continue
    if (norm.length > 12 && overview && (overview === norm || overview.includes(norm))) continue
    seen.add(norm)
    out.push(item)
  }
  return out
}

function unitBriefLimitations(unit: Unit, lang: Lang): string[] {
  const brief = unitBrief(unit)
  const fromBrief = cleanBriefList(lang === "zh" ? brief?.limitations_zh : brief?.limitations_en)
  return fromBrief.length ? fromBrief : unitCaveats(unit, lang)
}

function unitBriefQuestions(unit: Unit, lang: Lang, c: Copy): string[] {
  const brief = unitBrief(unit)
  const fromBrief = cleanBriefList(
    lang === "zh" ? brief?.review_questions_zh : brief?.review_questions_en,
  )
  if (fromBrief.length) return fromBrief
  return [c.fallbackQ1, c.fallbackQ2, c.fallbackQ3]
}

function formulaIsTheorem(formula: KeyFormula): boolean {
  return formula.kind === "theorem" || formula.kind === "lemma"
}

function formulaKindLabel(formula: KeyFormula, c: Copy): string {
  if (formulaIsTheorem(formula)) return c.badgeProved
  if (formula.kind === "def" || formula.kind === "abbrev") return c.badgeModelDef
  return c.badgeFoundation
}

function formulaKindClass(formula: KeyFormula): string {
  if (formulaIsTheorem(formula)) return "theorem"
  if (formula.kind === "def" || formula.kind === "abbrev") return "def"
  return "foundation"
}

function formulaSourceKey(unitId: string, index: number, formula: KeyFormula): string {
  return `${unitId}:${index}:${formula.decl}`
}

function renderInlineFormulaHtml(latex: string): string {
  if (!latex) return ""
  try {
    return katex.renderToString(latex, {
      displayMode: false,
      throwOnError: false,
      strict: "ignore",
      trust: false,
    })
  } catch {
    return ""
  }
}

function verdictRubricText(c: Copy, verdict: ExpertVerdict): string {
  switch (verdict) {
    case "verified_faithful":
      return c.verdictFaithfulRubric
    case "verified_with_caveats":
      return c.verdictCaveatsRubric
    case "needs_revision":
      return c.verdictNeedsRevisionRubric
    case "abstain":
      return c.verdictAbstainRubric
  }
}

function formulaLabel(formula: KeyFormula, lang: Lang): string {
  const label = lang === "zh" ? formula.label_zh : formula.label_en
  if (label) return label
  return lang === "zh" ? formula.label_zh || formula.decl : formula.label_en || formula.decl
}

function formulaConditions(formula: KeyFormula, lang: Lang): string {
  return lang === "zh" ? formula.conditions_zh : formula.conditions_en
}

function renderFormulaHtml(latex: string): string {
  if (!latex) return ""
  try {
    return katex.renderToString(latex, {
      displayMode: true,
      throwOnError: false,
      strict: "ignore",
      trust: false,
    })
  } catch {
    return ""
  }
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

function tierShortLabel(c: Copy, tier: Tier): string {
  switch (tier) {
    case "T0":
      return c.tierShortT0
    case "T1":
      return c.tierShortT1
    case "T2":
      return c.tierShortT2
    case "T3":
      return c.tierShortT3
  }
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
  const c = COPY[lang]
  const t = (en: string, zhText: string) => (zh ? zhText : en)
  const units = pack.units.filter((u) => records[u.id] && statusOf(records[u.id]) !== "unreviewed")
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
  lines.push(`- ${t("Units reviewed", "已审专题")}: ${units.length} / ${s.total_units}`)
  lines.push("")
  for (const unit of units) {
    const record = records[unit.id]
    if (!record) continue
    lines.push("---")
    lines.push("")
    lines.push(`## ${unit.id} — ${titleOf(unit, lang)}`)
    lines.push("")
    lines.push(`- ${t("Tier", "批次")}: \`${unit.tier}\``)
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
    lines.push(`- ${t("Reviewer", "审稿人")}: ${reviewerLine(record.reviewer, c)}`)
    lines.push(`- ${t("Expert verdict", "专家判断")}: \`${record.verdict || "draft"}\``)
    lines.push(
      `- ${t("Checklist", "检查项")}: ${c.check1}=${record.checks.definitions ? (zh ? "是" : "yes") : zh ? "否" : "no"}; ${
        c.check2
      }=${record.checks.assumptions ? (zh ? "是" : "yes") : zh ? "否" : "no"}; ${c.check3}=${
        record.checks.conclusion ? (zh ? "是" : "yes") : zh ? "否" : "no"
      }; ${c.check4}=${record.checks.caveats ? (zh ? "是" : "yes") : zh ? "否" : "no"}`,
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
  lines.push(`- ${t("Units", "专题数")}: ${units.length} / ${pack.summary.total_units}`)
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
        ? `- 批次 \`${unit.tier}\` · 仓库 \`${unit.repo}\` · 学科 ${domainLabel} · 下游依赖 ${unit.fan_in} · 定理数 ${unit.theorems}`
        : `- Batch \`${unit.tier}\` · Repo \`${unit.repo}\` · Domain ${domainLabel} · Fan-in ${unit.fan_in} · Theorems ${unit.theorems}`,
    )
    lines.push(`- ${t("Path", "路径")}: \`${unit.path}\``)
    if (unit.source_url) lines.push(`- ${t("Source", "源码")}: ${unit.source_url}`)
    if (unit.primary_theorem) lines.push(`- ${t("Primary theorem", "主定理")}: \`${unit.primary_theorem}\``)
    const formulas = unitKeyFormulas(unit)
    if (formulas.length) {
      lines.push("")
      lines.push(zh ? "### 核心数学公式" : "### Key mathematical formulas")
      for (const formula of formulas) {
        const label = formulaLabel(formula, lang)
        const latex = formula.latex ? ` — $${formula.latex}$` : ""
        lines.push(`- ${label || formula.decl} (\`${formula.decl}\`)${latex}`)
      }
    }
    const summary = unitDocSummary(unit, lang)
    if (summary) {
      lines.push("")
      lines.push(summary)
    }
    const assumptions = unitModelAssumptions(unit, lang)
    if (assumptions.length) {
      lines.push("")
      lines.push(zh ? "### 核心假设与适用条件" : "### Key assumptions & applicability")
      for (const item of assumptions) lines.push(`- ${item}`)
    }
    const caveats = unitCaveats(unit, lang)
    if (caveats.length) {
      lines.push("")
      lines.push(zh ? "### 目前已记录的局限与边界" : "### Recorded limitations & boundaries")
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
        "## 审阅专题",
        "",
        `- ID: \`${unit.id}\``,
        `- 标题: ${titleOf(unit, lang)}`,
        `- 仓库: \`${slug}\``,
        `- 学科: ${domainLabel}`,
        `- 批次: \`${unit.tier}\``,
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
        "## 专家判断",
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
        "## Topic",
        "",
        `- ID: \`${unit.id}\``,
        `- Title: ${titleOf(unit, lang)}`,
        `- Repository: \`${slug}\``,
        `- Domain: ${domainLabel}`,
        `- Batch: \`${unit.tier}\``,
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
      : "\n\n---\n\n> Notes were truncated to fit the GitHub issue URL limit. Use “Copy Issue Markdown” to paste the full text.\n"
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
  const [autoExpand, setAutoExpand] = useState(false)
  const [openSources, setOpenSources] = useState<Record<string, boolean>>({})
  const initialExpandDone = useRef(false)
  const deepLinkRef = useRef<{ unit: string; formulaIndex: number | null } | null>(null)

  const [records, setRecords] = useState<Record<string, ReviewRecord>>({})
  const [profile, setProfile] = useState<Profile>(emptyProfile())
  const [profileOpen, setProfileOpen] = useState(false)
  const [toast, setToast] = useState("")
  const [storageStatus, setStorageStatus] = useState<"ok" | "error">("ok")
  const [storageErrorMessage, setStorageErrorMessage] = useState("")
  const [hydrated, setHydrated] = useState(false)
  const [deepLinkSettled, setDeepLinkSettled] = useState(false)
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
      const qUnit = params.get("unit")
      if (qUnit) {
        const hashMatch = /^#formula-(\d+)$/.exec(window.location.hash)
        deepLinkRef.current = {
          unit: qUnit,
          formulaIndex: hashMatch ? Number(hashMatch[1]) : null,
        }
      } else {
        setDeepLinkSettled(true)
      }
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
    if (!hydrated || !deepLinkSettled) return
    try {
      const currentUnit = pack?.units.find((item) => item.id === expanded)
      const formulaCount = currentUnit ? unitKeyFormulas(currentUnit).length : 0
      const next = buildReviewUrl(window.location.href, {
        tier,
        domain,
        repo,
        verdict,
        status,
        query,
        expanded,
        formulaCount,
      })
      window.history.replaceState(null, "", next)
    } catch {
      /* ignore history errors */
    }
  }, [tier, domain, repo, verdict, status, query, expanded, hydrated, pack, deepLinkSettled])

  const units = useMemo(() => pack?.units ?? [], [pack])
  const domains = useMemo(() => pack?.domains ?? [], [pack])
  const tiers = useMemo(() => pack?.tiers ?? [], [pack])

  const reviewedTotal = useMemo(
    () => units.filter((unit) => Boolean(records[unit.id]?.verdict)).length,
    [units, records],
  )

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

  const needles = useMemo(
    () => query.trim().toLowerCase().split(/\s+/).filter(Boolean),
    [query],
  )
  const normNeedles = useMemo(() => needles.map(normalizeFormulaText), [needles])

  const unitMatchesQuery = useCallback(
    (
      unit: Unit,
      queryNeedles: string[],
      queryNormNeedles: string[],
      rawQuery: string,
    ) => {
      if (!queryNeedles.length) return true
      const brief = unitBrief(unit)
      if (isSingleCharQuery(rawQuery)) {
        // One-character queries match exact physical-symbol tokens only, with
        // case preserved (`G` vs `g`, `Ω` vs `ω`), never arbitrary prose text.
        for (const symbol of brief?.symbols ?? []) {
          if (matchesSingleCharSymbol(rawQuery, symbol.sym, symbol.zh, symbol.en)) {
            return true
          }
        }
        for (const formula of unitKeyFormulas(unit)) {
          if (matchesSingleCharSymbol(rawQuery, formula.latex, formula.label_zh, formula.label_en)) {
            return true
          }
        }
        return false
      }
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
        ...unitKeyFormulas(unit).flatMap((f) => [
          f.decl,
          f.label_zh,
          f.label_en,
          f.latex,
          f.conditions_zh,
          f.conditions_en,
          f.lean_code,
        ]),
        brief?.one_liner_zh ?? "",
        brief?.one_liner_en ?? "",
        ...(brief?.assumptions_zh ?? []),
        ...(brief?.assumptions_en ?? []),
        ...(brief?.limitations_zh ?? []),
        ...(brief?.limitations_en ?? []),
        ...(brief?.review_questions_zh ?? []),
        ...(brief?.review_questions_en ?? []),
        ...(brief?.symbols ?? []).flatMap((s) => [s.sym ?? "", s.zh ?? "", s.en ?? ""]),
      ].join(" ")
      const rawHay = hay.toLowerCase()
      const normHay = normalizeFormulaText(hay)
      for (let i = 0; i < queryNeedles.length; i += 1) {
        if (!rawHay.includes(queryNeedles[i]) && !normHay.includes(queryNormNeedles[i])) {
          return false
        }
      }
      return true
    },
    [domains, lang],
  )

  const filtered = useMemo(() => {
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
      return unitMatchesQuery(unit, needles, normNeedles, query)
    })
  }, [units, domains, tier, domain, repo, verdict, status, query, needles, normNeedles, records, lang, unitMatchesQuery])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pageRows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  const updateFilter = useCallback((apply: () => void) => {
    apply()
    setPage(1)
  }, [])

  const scrollToCard = useCallback((id: string) => {
    const attempt = (tries: number) => {
      const node = document.getElementById(`er-card-${id}`)
      if (node) {
        node.scrollIntoView({ behavior: "smooth", block: "start" })
        return
      }
      if (tries > 0) window.setTimeout(() => attempt(tries - 1), 60)
    }
    window.requestAnimationFrame(() => attempt(3))
  }, [])

  const scrollToDeepLink = useCallback((unitId: string, formulaIndex: number | null) => {
    const attempt = (tries: number) => {
      const formulaNode =
        formulaIndex !== null ? document.getElementById(`formula-${formulaIndex}`) : null
      const node = formulaNode ?? document.getElementById(`er-card-${unitId}`)
      if (node) {
        node.scrollIntoView({ behavior: "smooth", block: "start" })
        return
      }
      if (tries > 0) window.setTimeout(() => attempt(tries - 1), 60)
    }
    window.requestAnimationFrame(() => attempt(12))
  }, [])

  const clearFormulaHash = useCallback(() => {
    try {
      if (/^#formula-\d+$/.test(window.location.hash)) {
        const url = new URL(window.location.href)
        url.hash = ""
        window.history.replaceState(null, "", `${url.pathname}${url.search}`)
      }
    } catch {
      /* ignore history errors */
    }
  }, [])

  // Switching to another unit always drops a stale `#formula-<idx>` anchor.
  const selectExpanded = useCallback(
    (nextId: string | null) => {
      setExpanded(nextId)
      clearFormulaHash()
    },
    [clearFormulaHash],
  )

  // Apply a ?unit=<id>#formula-<idx> deep link from global search.
  useEffect(() => {
    if (loadState === "error") {
      deepLinkRef.current = null
      setDeepLinkSettled(true)
      return
    }
    if (loadState !== "ready" || !pack || !hydrated) return
    const deep = deepLinkRef.current
    if (!deep) return
    deepLinkRef.current = null
    const unit = pack.units.find((item) => item.id === deep.unit)
    if (!unit) {
      clearFormulaHash()
      setDeepLinkSettled(true)
      return
    }
    initialExpandDone.current = true
    // Clear stale facet filters, but preserve an active ?q= query so a shared
    // filtered link reopens the same view instead of wiping the search.
    if (tier !== "all") setTier("all")
    if (domain !== "all") setDomain("all")
    if (repo !== "all") setRepo("all")
    if (verdict !== "all") setVerdict("all")
    if (status !== "all") setStatus("all")
    const activeQuery = query.trim()
    const activeNeedles = activeQuery.toLowerCase().split(/\s+/).filter(Boolean)
    const activeNormNeedles = activeNeedles.map(normalizeFormulaText)
    if (
      activeQuery &&
      !unitMatchesQuery(unit, activeNeedles, activeNormNeedles, activeQuery)
    ) {
      // Do not expand a unit that the active query filters out.
      setExpanded(null)
      setPage(1)
      clearFormulaHash()
      setDeepLinkSettled(true)
      return
    }
    const visible = units.filter((item) =>
      activeQuery ? unitMatchesQuery(item, activeNeedles, activeNormNeedles, activeQuery) : true,
    )
    const index = visible.findIndex((item) => item.id === unit.id)
    if (index < 0) {
      setDeepLinkSettled(true)
      return
    }
    setPage(Math.floor(index / PAGE_SIZE) + 1)
    const formulas = unitKeyFormulas(unit)
    const formulaIndex = validFormulaIndex(deep.formulaIndex, formulas.length)
    if (deep.formulaIndex !== null && formulaIndex === null) clearFormulaHash()
    setExpanded(unit.id)
    scrollToDeepLink(unit.id, formulaIndex)
    setDeepLinkSettled(true)
  }, [
    loadState,
    pack,
    hydrated,
    units,
    tier,
    domain,
    repo,
    verdict,
    status,
    query,
    scrollToDeepLink,
    unitMatchesQuery,
    clearFormulaHash,
  ])

  // On first load, open the first matching card so chemists land on a full,
  // readable card instead of a list of closed titles.
  useEffect(() => {
    if (loadState !== "ready" || initialExpandDone.current) return
    if (deepLinkRef.current) return
    initialExpandDone.current = true
    if (expanded === null && filtered.length > 0) {
      selectExpanded(filtered[0].id)
    }
  }, [loadState, expanded, filtered, selectExpanded])

  // After picking a discipline, immediately open the first matching card.
  useEffect(() => {
    if (!autoExpand) return
    setAutoExpand(false)
    const first = filtered[0]
    if (first) {
      selectExpanded(first.id)
      setPage(1)
      scrollToCard(first.id)
    }
  }, [autoExpand, filtered, scrollToCard, selectExpanded])

  const handlePickDomain = useCallback(
    (name: string) => {
      updateFilter(() => setDomain(name))
      if (name !== "all") setAutoExpand(true)
    },
    [updateFilter],
  )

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

  const handleSaveAndNext = useCallback(
    (unit: Unit) => {
      const index = filtered.findIndex((u) => u.id === unit.id)
      const nextUnit = index >= 0 ? filtered[index + 1] : undefined
      if (!nextUnit) {
        showToast(storageStatus === "error" ? c.saveFailedHint : c.savedLast)
        return
      }
      const nextIndex = index + 1
      const nextPage = Math.floor(nextIndex / PAGE_SIZE) + 1
      if (nextPage !== safePage) setPage(nextPage)
      selectExpanded(nextUnit.id)
      scrollToCard(nextUnit.id)
    },
    [filtered, safePage, storageStatus, c.saveFailedHint, c.savedLast, scrollToCard, showToast, selectExpanded],
  )

  const shareableUrl = useCallback(() => {
    const currentUnit = units.find((item) => item.id === expanded)
    const formulaCount = currentUnit ? unitKeyFormulas(currentUnit).length : 0
    return buildReviewUrl(window.location.href, {
      tier,
      domain,
      repo,
      verdict,
      status,
      query,
      expanded,
      formulaCount,
    })
  }, [tier, domain, repo, verdict, status, query, expanded, units])

  const handleCopyLink = useCallback(() => {
    copyText(shareableUrl()).then(
      () => showToast(c.linkCopied),
      () => showToast(c.copyFailed),
    )
  }, [shareableUrl, c.linkCopied, c.copyFailed, showToast])

  const reviewedUnits = useMemo(
    () => units.filter((u) => records[u.id] && statusOf(records[u.id]) !== "unreviewed"),
    [units, records],
  )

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
    if (tier !== "all") parts.push(zh ? `批次：${tier}` : `tier=${tier}`)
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
      parts.push(zh ? `AI 预审：${verdictName}` : `verdict=${verdict}`)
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
        ? "全部专题"
        : "all topics"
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

  const batchTabs: { key: TierFilter; label: string; count: number; reviewed: number }[] = [
    {
      key: "all",
      label: fill(c.batchAll, { n: formatNumber(pack.summary.total_units) }),
      count: pack.summary.total_units,
      reviewed: reviewCountByTier.all ?? 0,
    },
    ...tiers.map((t) => ({
      key: t.id as TierFilter,
      label:
        t.id === "T0"
          ? fill(c.batchT0, { n: formatNumber(t.count) })
          : t.id === "T1"
            ? fill(c.batchT1, { n: formatNumber(t.count) })
            : t.id === "T2"
              ? fill(c.batchT2, { n: formatNumber(t.count) })
              : fill(c.batchT3, { n: formatNumber(t.count) }),
      count: t.count,
      reviewed: reviewCountByTier[t.id] ?? 0,
    })),
  ]

  const progressPct = units.length ? Math.round((reviewedTotal / units.length) * 100) : 0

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

      {/* Sticky progress, signature and one-click return */}
      <div className="er-topbar">
        <div className="er-topbar-main">
          <div className="er-progress">
            <strong>{fill(c.progressLabel, { n: formatNumber(reviewedTotal), total: formatNumber(units.length) })}</strong>
            <div className="er-progress-track" aria-hidden="true">
              <span style={{ width: `${progressPct}%` }} />
            </div>
          </div>
          <button
            type="button"
            className="er-signature"
            aria-expanded={profileOpen}
            aria-controls="er-profile-fields"
            onClick={() => setProfileOpen((open) => !open)}
          >
            <span className="er-signature-name">{profileLine(profile, c)}</span>
            <span className="er-signature-edit">{profileOpen ? c.profileHide : c.profileEdit}</span>
          </button>
        </div>
        <div className="er-topbar-actions">
          <button type="button" className="btn btn-primary" onClick={handleCopyAll}>
            {c.copyResultsBtn}
          </button>
          <button type="button" className="btn" onClick={handleExportMarkdown}>
            {c.downloadReportBtn}
          </button>
        </div>
        {profileOpen && (
          <div id="er-profile-fields" className="er-profile-inline">
            <p className="small muted er-profile-hint">{c.profileHint}</p>
            <div className="er-profile-grid">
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
            <div className="er-profile-actions">
              <button type="button" className="btn btn-sm" onClick={() => setProfileOpen(false)}>
                {c.profileDone}
              </button>
            </div>
          </div>
        )}
        <details className="er-more-tools">
          <summary>{c.moreTools}</summary>
          <div className="er-export-actions">
            <button type="button" className="btn btn-sm" onClick={handleExportJson}>
              {c.exportJson}
            </button>
            <button type="button" className="btn btn-sm" onClick={() => importRef.current?.click()}>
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
            <button type="button" className="btn btn-sm" onClick={handleDownloadChecklist}>
              {c.downloadChecklist}
            </button>
            <button type="button" className="btn btn-sm" onClick={handleCopyLink}>
              {c.copyLink}
            </button>
          </div>
        </details>
      </div>

      {/* Step 1: pick a discipline first */}
      <section className="er-pick" aria-labelledby="er-pick-title">
        <h2 id="er-pick-title" className="er-section-title">
          {c.step1Title}
        </h2>
        <div className="er-domain-matrix" role="group" aria-label={c.domainAll}>
          <button
            type="button"
            className={`pill er-domain-pill${domain === "all" ? " is-active" : ""}`}
            aria-pressed={domain === "all"}
            onClick={() => handlePickDomain("all")}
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
                onClick={() => handlePickDomain(d.name)}
              >
                {lang === "zh" ? d.label_zh : d.label} ({formatNumber(d.count)})
              </button>
            ))}
        </div>

        <div className="er-batch-tabs" role="group" aria-label={c.batchLabel}>
          {batchTabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              className={`er-batch-tab${tier === tab.key ? " is-active" : ""}`}
              aria-pressed={tier === tab.key}
              onClick={() => updateFilter(() => setTier(tab.key))}
            >
              <span>{tab.label}</span>
              {tab.reviewed > 0 && (
                <span className="er-batch-reviewed">{formatNumber(tab.reviewed)}</span>
              )}
            </button>
          ))}
        </div>

        <div className="er-search-row">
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
          <details className="er-advanced">
            <summary>{c.advancedFilters}</summary>
            <div className="er-filter-row">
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
          </details>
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
        </div>
      </section>

      {/* Step 2: review cards */}
      {pageRows.length === 0 ? (
        <p className="er-empty">{c.empty}</p>
      ) : (
        <div className="er-list">
          {pageRows.map((unit) => {
            const record = records[unit.id]
            const st = statusOf(record)
            const isOpen = expanded === unit.id
            const domainLabel = domainLabelOf(unit.domain, domains, lang)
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
            const olderCommit = isOlderCommit(record, unit)
            const issueLink = isOpen ? buildIssueLink(unit, record, profile, pack, lang) : null
            const reasons = unitTierReasons(unit, lang)
            const oneLiner = unitOneLiner(unit, lang)
            const symbols = unitBriefSymbols(unit, lang)
            const assumptions = unitBriefAssumptions(unit, lang)
            const limitations = unitBriefLimitations(unit, lang)
            const questions = unitBriefQuestions(unit, lang, c)
            const rationale = unitExpertRationale(unit, lang)
            const formulas = unitKeyFormulas(unit)
            const hasLatex = formulas.some((f) => Boolean(f.latex))
            const brief = unitBrief(unit)
            const sourceKeys = formulas.flatMap((formula, index) =>
              formula.lean_code ? [formulaSourceKey(unit.id, index, formula)] : [],
            )
            const allSourcesOpen =
              sourceKeys.length > 0 && sourceKeys.every((key) => Boolean(openSources[key]))
            const toggleAllSources = (open: boolean) => {
              setOpenSources((prev) => {
                const next = { ...prev }
                for (const key of sourceKeys) next[key] = open
                return next
              })
            }
            const modelEntries = formulas
              .map((formula, index) => ({ formula, index }))
              .filter((entry) => !formulaIsTheorem(entry.formula))
            const theoremEntries = formulas
              .map((formula, index) => ({ formula, index }))
              .filter((entry) => formulaIsTheorem(entry.formula))
            const hasBothGroups = modelEntries.length > 0 && theoremEntries.length > 0
            const renderFormulaCard = (formula: KeyFormula, index: number) => {
              const label = formulaLabel(formula, lang)
              const conditions = formulaConditions(formula, lang)
              const html = formula.latex ? renderFormulaHtml(formula.latex) : ""
              const sourceKey = formulaSourceKey(unit.id, index, formula)
              return (
                <div
                  key={`${formula.decl}-${index}`}
                  id={`formula-${index}`}
                  className="er-formula-card"
                >
                  <div className="er-formula-head">
                    <span className={`er-formula-badge er-formula-badge-${formulaKindClass(formula)}`}>
                      {formulaKindLabel(formula, c)}
                    </span>
                    <div className="er-formula-title">{label || formula.decl}</div>
                  </div>
                  {conditions && <p className="er-formula-cond">{conditions}</p>}
                  {html && (
                    <div
                      className="formula-box"
                      // KaTeX output for our own translation strings (trust: false).
                      dangerouslySetInnerHTML={{ __html: html }}
                    />
                  )}
                  {formula.lean_code && (
                    <details
                      className="er-formula-source"
                      open={Boolean(openSources[sourceKey])}
                      onToggle={(event) => {
                        const nextOpen = event.currentTarget.open
                        setOpenSources((prev) => {
                          if (Boolean(prev[sourceKey]) === nextOpen) return prev
                          return { ...prev, [sourceKey]: nextOpen }
                        })
                      }}
                    >
                      <summary>{c.rawCodeToggle}</summary>
                      <div className="er-lean-block">
                        <div className="er-lean-label">{c.leanBlockLabel}</div>
                        <pre className="er-lean-code">
                          <code>{formula.lean_code}</code>
                        </pre>
                        <div className="er-lean-foot">
                          {formula.lean_file && (
                            <span className="er-lean-file">{formula.lean_file}</span>
                          )}
                          {formula.lean_url && (
                            <a
                              href={formula.lean_url}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              {fill(c.sourceLineLink, {
                                n: formula.lean_line ?? "—",
                              })}
                            </a>
                          )}
                        </div>
                      </div>
                    </details>
                  )}
                </div>
              )
            }
            return (
              <article
                key={unit.id}
                id={`er-card-${unit.id}`}
                className={`er-card er-card-${unit.tier}${isOpen ? " is-open" : ""}`}
              >
                <div className="er-card-summary">
                  <div className="er-card-summary-text">
                    <h3 className="er-card-title">{titleOf(unit, lang)}</h3>
                    <div className="er-card-pills">
                      <span className="badge">{domainLabel}</span>
                      <span className={`er-batch-pill er-batch-pill-${unit.tier}`}>
                        {tierShortLabel(c, unit.tier)}
                      </span>
                      <span className="badge">{fill(c.badgeFormulas, { n: formulas.length })}</span>
                      {unit.is_foundational_math && (
                        <span className="er-found-tag">{c.foundMathTag}</span>
                      )}
                      {olderCommit && (
                        <span className="badge badge-amber">
                          {fill(c.olderCommitBadge, { commit: shortCommit(record?.reviewed_commit) })}
                        </span>
                      )}
                      <span className={localClass}>{localLabel}</span>
                    </div>
                    {!isOpen && oneLiner && <p className="er-card-preview">{oneLiner}</p>}
                  </div>
                  <div className="er-card-summary-actions">
                    <button
                      type="button"
                      className={`btn btn-sm${isOpen ? "" : " btn-primary"}`}
                      aria-expanded={isOpen}
                      aria-controls={`er-detail-${unit.id}`}
                      onClick={() => selectExpanded(isOpen ? null : unit.id)}
                    >
                      {isOpen ? c.closeBtn : st === "unreviewed" ? c.startBtn : c.continueBtn}
                    </button>
                  </div>
                </div>

                {isOpen && (
                  <div className="er-detail" id={`er-detail-${unit.id}`}>
                    {/* 1. One-sentence summary */}
                    <section className="er-block">
                      <h4 className="er-section-heading">{c.sectionOneLiner}</h4>
                      <div className="er-oneliner">
                        <span className="er-oneliner-note">{c.oneLinerNote}</span>
                        {oneLiner ? (
                          <p>{oneLiner}</p>
                        ) : (
                          <p className="small muted">{c.noneRecorded}</p>
                        )}
                      </div>
                    </section>

                    {/* 2. Symbols and physical quantities */}
                    {symbols.length > 0 && (
                      <section className="er-block" aria-label={c.sectionSymbols}>
                        <h4 className="er-section-heading">{c.sectionSymbols}</h4>
                        <div className="er-symbol-grid">
                          {symbols.map((item, index) => {
                            const symHtml = renderInlineFormulaHtml(item.sym)
                            return (
                              <div className="er-symbol-chip" key={`${item.sym}-${index}`}>
                                <span className="er-symbol-sym">
                                  {symHtml ? (
                                    <span
                                      // KaTeX output for our own symbol strings (trust: false).
                                      dangerouslySetInnerHTML={{ __html: symHtml }}
                                    />
                                  ) : (
                                    <code>{item.sym}</code>
                                  )}
                                </span>
                                <span className="er-symbol-meaning">{item.meaning}</span>
                              </div>
                            )
                          })}
                        </div>
                      </section>
                    )}

                    {/* 3. Core formulas: model definitions vs proved theorems */}
                    <section className="er-formulas" aria-label={c.sectionFormulas}>
                      <div className="er-section-head-row">
                        <h4 className="er-section-heading">{c.sectionFormulas}</h4>
                        {sourceKeys.length > 0 && (
                          <button
                            type="button"
                            className="btn btn-sm er-formula-toggle"
                            onClick={() => toggleAllSources(!allSourcesOpen)}
                          >
                            {allSourcesOpen ? c.collapseAllSources : c.expandAllSources}
                          </button>
                        )}
                      </div>
                      <p className="er-formulas-trust">{c.sectionFormulasSub}</p>
                      {!hasLatex && formulas.length > 0 && (
                        <p className="small muted">{c.formulaFallbackNote}</p>
                      )}
                      {formulas.length === 0 ? (
                        <p className="small muted">{c.noneRecorded}</p>
                      ) : hasBothGroups ? (
                        <div className="er-formula-groups">
                          <div className="er-formula-group">
                            <h5 className="er-formula-group-title er-formula-group-model">{c.groupModel}</h5>
                            <div className="er-formula-list">
                              {modelEntries.map(({ formula, index }) =>
                                renderFormulaCard(formula, index),
                              )}
                            </div>
                          </div>
                          <div className="er-formula-group">
                            <h5 className="er-formula-group-title er-formula-group-proved">{c.groupProved}</h5>
                            <div className="er-formula-list">
                              {theoremEntries.map(({ formula, index }) =>
                                renderFormulaCard(formula, index),
                              )}
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="er-formula-list">
                          {[...modelEntries, ...theoremEntries].map(({ formula, index }) =>
                            renderFormulaCard(formula, index),
                          )}
                        </div>
                      )}
                    </section>

                    {/* 4. Assumptions vs known limitations */}
                    <section className="er-block" aria-label={c.sectionAssumptions}>
                      <h4 className="er-section-heading">{c.sectionAssumptions}</h4>
                      <div className="er-assumption-grid">
                        <div className="er-panel er-panel-assumptions">
                          <h5 className="er-panel-title">{c.assumptionsTitle}</h5>
                          {assumptions.length ? (
                            <ul className="er-bullet-list">
                              {assumptions.map((item, index) => (
                                <li key={index}>{item}</li>
                              ))}
                            </ul>
                          ) : (
                            <p className="small muted">{c.noneRecorded}</p>
                          )}
                        </div>
                        <div className="er-panel er-panel-limitations">
                          <h5 className="er-panel-title">{c.caveatsTitle}</h5>
                          {limitations.length ? (
                            <ul className="er-caveat-list">
                              {limitations.map((item, index) => (
                                <li key={index}>{item}</li>
                              ))}
                            </ul>
                          ) : (
                            <p className="small muted">{c.caveatsNone}</p>
                          )}
                        </div>
                      </div>
                    </section>

                    {/* 5. What to check + your chemistry review */}
                    <form
                      className="er-audit-form"
                      onSubmit={(event) => event.preventDefault()}
                      aria-label={c.auditFormTitle}
                    >
                      <h4 className="er-section-heading">{c.auditFormTitle}</h4>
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
                      <div className="er-questions" role="note">
                        <div className="er-questions-lead">{c.sectionQuestionsLead}</div>
                        <ol className="er-questions-list">
                          {questions.map((question, index) => (
                            <li key={index}>{question}</li>
                          ))}
                        </ol>
                      </div>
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
                        <legend className="er-field-legend">{c.verdictLabel}</legend>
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
                              <span className="er-verdict-text">
                                <span className="er-verdict-name">{verdictLabel(c, option)}</span>
                                <span className="er-verdict-rubric">{verdictRubricText(c, option)}</span>
                              </span>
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
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => handleSaveAndNext(unit)}
                          >
                            {c.saveAndNext}
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => clearReview(unit.id)}
                          >
                            {c.clearReview}
                          </button>
                        </div>
                      </div>

                      <details className="er-dev-options">
                        <summary>{c.devOptions}</summary>
                        <div className="er-dev-body">
                          <div className="er-audit-buttons">
                            {issueLink && (
                              <a
                                className="btn btn-sm"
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
                          </div>
                          {issueLink && (
                            <p className="small muted er-issue-hint">
                              {fill(c.issueHint, { repo: repoSlug(unit.repo) })}
                            </p>
                          )}
                          {issueLink?.truncated && (
                            <p className="small muted er-issue-truncated">{c.issueTruncated}</p>
                          )}
                        </div>
                      </details>
                    </form>

                    {/* 6. English original */}
                    {lang === "zh" && (
                      <details className="disclosure er-english-details">
                        <summary>{c.englishDetails}</summary>
                        <div className="er-english-original">
                          {unit.title && (
                            <div className="er-kv">
                              <span className="mono-label">{c.englishOriginal}</span>
                              <p className="er-doc-summary">{unit.title}</p>
                            </div>
                          )}
                          {briefText(brief?.one_liner_en) && (
                            <div className="er-kv">
                              <span className="mono-label">{c.englishBriefOneLiner}</span>
                              <p className="er-doc-summary">{briefText(brief?.one_liner_en)}</p>
                            </div>
                          )}
                          {unit.doc_summary && (
                            <div className="er-kv">
                              <span className="mono-label">{c.aboutModule}</span>
                              <p className="er-doc-summary">{unit.doc_summary}</p>
                            </div>
                          )}
                          {cleanBriefList(brief?.assumptions_en).length > 0 && (
                            <div className="er-kv">
                              <span className="mono-label">{c.englishAssumptions}</span>
                              <ul className="er-bullet-list">
                                {cleanBriefList(brief?.assumptions_en).map((item, index) => (
                                  <li key={index}>{item}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                          {unit.model_assumptions.length > 0 && (
                            <div className="er-kv">
                              <span className="mono-label">{c.modelAssumptions}</span>
                              <ul className="er-bullet-list">
                                {unit.model_assumptions.map((item, index) => (
                                  <li key={index}>{item}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                          {cleanBriefList(brief?.limitations_en).length > 0 && (
                            <div className="er-kv">
                              <span className="mono-label">{c.englishLimitations}</span>
                              <ul className="er-caveat-list">
                                {cleanBriefList(brief?.limitations_en).map((item, index) => (
                                  <li key={index}>{item}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                          {unit.caveats.length > 0 && (
                            <div className="er-kv">
                              <span className="mono-label">{c.caveatsTitle}</span>
                              <ul className="er-caveat-list">
                                {unit.caveats.map((item, index) => (
                                  <li key={index}>{item}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                          {cleanBriefList(brief?.review_questions_en).length > 0 && (
                            <div className="er-kv">
                              <span className="mono-label">{c.englishQuestions}</span>
                              <ol className="er-bullet-list">
                                {cleanBriefList(brief?.review_questions_en).map((item, index) => (
                                  <li key={index}>{item}</li>
                                ))}
                              </ol>
                            </div>
                          )}
                          {unit.expert_rationale && (
                            <div className="er-kv">
                              <span className="mono-label">{c.expertRationale}</span>
                              <p className="er-expert-rationale">{unit.expert_rationale}</p>
                            </div>
                          )}
                          {!unit.title &&
                            !briefText(brief?.one_liner_en) &&
                            !unit.doc_summary &&
                            !cleanBriefList(brief?.assumptions_en).length &&
                            !unit.model_assumptions.length &&
                            !cleanBriefList(brief?.limitations_en).length &&
                            !unit.caveats.length &&
                            !cleanBriefList(brief?.review_questions_en).length &&
                            !unit.expert_rationale && (
                              <p className="small muted">{c.noneRecorded}</p>
                            )}
                        </div>
                      </details>
                    )}

                    {/* 7. Technical details, raw AI audit record & Lean source */}
                    <details className="disclosure er-tech-details">
                      <summary>{c.techDetails}</summary>
                      <div className="er-tech-body">
                        <dl className="er-tech-grid">
                          <div>
                            <dt>{c.techId}</dt>
                            <dd>
                              <code>{unit.id}</code>
                            </dd>
                          </div>
                          <div>
                            <dt>{c.techRepo}</dt>
                            <dd>
                              <code>{unit.repo}</code>
                            </dd>
                          </div>
                          <div>
                            <dt>{c.techPath}</dt>
                            <dd>
                              <code>{unit.path}</code>
                            </dd>
                          </div>
                          <div>
                            <dt>{c.techAudited}</dt>
                            <dd>
                              <code>{unit.audited_commit ?? "—"}</code>
                            </dd>
                          </div>
                          <div>
                            <dt>{c.techFanIn}</dt>
                            <dd>{unit.fan_in}</dd>
                          </div>
                          <div>
                            <dt>{c.primaryTheorem}</dt>
                            <dd>
                              <code>{unit.primary_theorem ?? "—"}</code>
                            </dd>
                          </div>
                        </dl>
                        <div className="er-kv">
                          <span className="mono-label">{c.techTierReasons}</span>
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
                        <div className="er-kv">
                          <span className="mono-label">{c.rawAuditTitle}</span>
                          {unit.doc_summary_zh && (
                            <div className="er-kv">
                              <span className="mono-label">{c.rawSummary}</span>
                              <p className="er-doc-summary">{unit.doc_summary_zh}</p>
                            </div>
                          )}
                          {unit.model_assumptions_zh && unit.model_assumptions_zh.length > 0 && (
                            <div className="er-kv">
                              <span className="mono-label">{c.rawAssumptions}</span>
                              <ul className="er-bullet-list">
                                {unit.model_assumptions_zh.map((item, index) => (
                                  <li key={index}>{item}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                          {unit.caveats_zh && unit.caveats_zh.length > 0 && (
                            <div className="er-kv">
                              <span className="mono-label">{c.rawCaveats}</span>
                              <ul className="er-caveat-list">
                                {unit.caveats_zh.map((item, index) => (
                                  <li key={index}>{item}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                          {!unit.doc_summary_zh &&
                            !(unit.model_assumptions_zh && unit.model_assumptions_zh.length) &&
                            !(unit.caveats_zh && unit.caveats_zh.length) && (
                              <p className="small muted">{c.noneRecorded}</p>
                            )}
                        </div>
                        <div className="er-kv">
                          <span className="mono-label">{c.premiseStructures}</span>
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
                        <details className="er-declarations">
                          <summary>
                            {c.declarationsTitle} ({formatNumber(unit.declarations.length)})
                          </summary>
                          <div className="er-decl-list">
                            {unit.declarations.map((name) => (
                              <code key={name}>{name}</code>
                            ))}
                          </div>
                        </details>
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
                    </details>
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
    </div>
  )
}
