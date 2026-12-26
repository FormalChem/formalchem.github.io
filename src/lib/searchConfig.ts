import type { Lang } from "./types"

/* Client-safe search helpers shared by the hero search and the global search
   modal. Pure data, no site import. */

export const SEARCH_SUGGESTIONS: Record<Lang, string[]> = {
  en: ["Arrhenius", "Nernst", "Gibbs", "Langmuir", "Marcus"],
  zh: ["阿伦尼乌斯", "能斯特", "吉布斯", "朗缪尔", "热力学"],
}

/* Map common Chinese transliterations to the Latin keywords used in titles,
   domains and declaration names. */
export const SEARCH_ALIASES: Record<string, string[]> = {
  阿伦尼乌斯: ["arrhenius"],
  能斯特: ["nernst"],
  吉布斯: ["gibbs"],
  朗缪尔: ["langmuir"],
  马库斯: ["marcus"],
  热力学: ["thermodynamics", "热力学"],
  动力学: ["kinetics", "动力学"],
  电化学: ["electrochemistry", "电化学"],
  量子化学: ["quantumchemistry", "quantum chemistry", "量子化学"],
  统计力学: ["statisticalmechanics", "statistical mechanics", "统计力学"],
  光谱: ["spectroscopy", "光谱"],
  催化: ["catalysis", "催化"],
  表面: ["surface", "表面"],
  高分子: ["polymer", "高分子"],
  分析化学: ["analyticalchemistry", "analytical chemistry", "分析化学"],
  生物化学: ["biochemistry", "生物化学"],
  有机: ["organic", "有机"],
  无机: ["inorganic", "无机"],
  材料: ["materials", "材料"],
  固体: ["solid", "固体"],
  结构: ["structure", "结构"],
  基础: ["foundations", "基础"],
  计算化学: ["computationalchemistry", "computational chemistry", "计算化学"],
  环境: ["environmental", "环境"],
  地球化学: ["geochemistry", "地球化学"],
  核化学: ["nuclear", "核化学"],
  放射化学: ["radiochemistry", "放射化学"],
  化学工程: ["chemicalengineering", "chemical engineering", "化学工程"],
  软物质: ["softmatter", "soft matter", "软物质"],
  相律: ["phaserule", "phase rule", "相律"],
  平衡: ["equilibrium", "平衡"],
  吸附: ["adsorption", "吸附"],
  速率: ["rate", "速率"],
  熵: ["entropy", "熵"],
  焓: ["enthalpy", "焓"],
  自由能: ["freeenergy", "free energy", "自由能"],
}

/** Expand a query into lowercase needles, including known Chinese aliases. */
export function expandQuery(raw: string): string[] {
  const q = raw.trim().toLowerCase()
  if (!q) return []
  const needles = new Set<string>([q])
  for (const part of q.split(/\s+/)) {
    if (!part) continue
    needles.add(part)
    const aliases = SEARCH_ALIASES[part]
    if (aliases) for (const alias of aliases) needles.add(alias.toLowerCase())
  }
  // Whole-query alias lookup (e.g. "阿伦尼乌斯速率")
  for (const [key, aliases] of Object.entries(SEARCH_ALIASES)) {
    if (q.includes(key)) for (const alias of aliases) needles.add(alias.toLowerCase())
  }
  return [...needles]
}

const GREEK_LATEX_TO_UNICODE: Record<string, string> = {
  alpha: "α",
  beta: "β",
  gamma: "γ",
  delta: "δ",
  epsilon: "ε",
  varepsilon: "ε",
  zeta: "ζ",
  eta: "η",
  theta: "θ",
  vartheta: "ϑ",
  iota: "ι",
  kappa: "κ",
  lambda: "λ",
  mu: "μ",
  nu: "ν",
  xi: "ξ",
  omicron: "ο",
  pi: "π",
  varpi: "ϖ",
  rho: "ρ",
  varrho: "ϱ",
  sigma: "σ",
  varsigma: "ς",
  tau: "τ",
  upsilon: "υ",
  phi: "φ",
  varphi: "φ",
  chi: "χ",
  psi: "ψ",
  omega: "ω",
  Gamma: "Γ",
  Delta: "Δ",
  Theta: "Θ",
  Lambda: "Λ",
  Xi: "Ξ",
  Pi: "Π",
  Sigma: "Σ",
  Upsilon: "Υ",
  Phi: "Φ",
  Psi: "Ψ",
  Omega: "Ω",
}

const GREEK_LATEX_RE =
  /\\(alpha|beta|gamma|delta|epsilon|varepsilon|zeta|eta|theta|vartheta|iota|kappa|lambda|mu|nu|xi|omicron|pi|varpi|rho|varrho|sigma|varsigma|tau|upsilon|phi|varphi|chi|psi|omega|Gamma|Delta|Theta|Lambda|Xi|Pi|Sigma|Upsilon|Phi|Psi|Omega)(?![A-Za-z])/g

/** Fold Greek LaTeX commands to Unicode and lowercase, so "μ" matches "\mu". */
export function normalizeFormulaText(text: string): string {
  return text
    .replace(GREEK_LATEX_RE, (match, name: string) => GREEK_LATEX_TO_UNICODE[name] ?? match)
    .toLowerCase()
}
