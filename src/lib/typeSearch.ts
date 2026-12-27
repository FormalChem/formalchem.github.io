/* Client-side Loogle-style Lean type-signature search over the compact
   public/data/search-types.json index. Pure data helpers: no site imports. */

export type TypeIndexRepo = {
  id: string
  label: string
  repo_url: string
  commit: string
  declarations: number
}

export type TypeRow = [number, number, number, string, number, number[], number[], number]

export type TypeIndex = {
  schema_version: number
  generated?: string | null
  relative_name_prefix?: string
  repos: TypeIndexRepo[]
  kinds: string[]
  modules: string[]
  consts: string[]
  entry_ids: string[]
  rows: TypeRow[]
  counts?: { declarations?: number; by_repo?: Record<string, number> }
}

export type TypeSearchHit = {
  key: string
  repoId: string
  repoLabel: string
  kind: string
  fullName: string
  shortName: string
  module: string
  head: string | null
  hyps: string[]
  classes: string[]
  entryId: string | null
  sourceUrl: string
  score: number
}

export type ParsedTypeQuery = {
  hasTurnstile: boolean
  hyps: string[]
  conclusion: string[]
  headTarget: string | null
  tokens: string[]
}

export type TypeSearchResult = {
  items: TypeSearchHit[]
  total: number
}

export const TYPE_SEARCH_EXAMPLES: string[] = [
  "Continuous |- LE.le",
  "IsSelfAdjoint |-",
  "QuantumHamiltonianSystem |- LE.le",
  "|- Eq",
  "|- MemSobolev",
  "DynamicalFlowSystem |-",
]

/* Operator and notation aliases mirroring chemlib's search_theorems.py. */
const OPERATOR_ALIASES: Record<string, string> = {
  "≤": "LE.le",
  "<=": "LE.le",
  "<": "LT.lt",
  "=": "Eq",
  "≠": "Ne",
  "!=": "Ne",
  "∧": "And",
  "∨": "Or",
  "∃": "Exists",
  "¬": "Not",
  "∑": "Finset.sum",
  "∫": "MeasureTheory.integral",
  "↔": "Iff",
  "<->": "Iff",
}

const TOKEN_RE =
  /<->|<=|!=|[≤<>≠∃↔¬∧∨=∑∫]|[\p{L}\p{N}_']+(?:\.[\p{L}\p{N}_']+)*/gu

const NO_MATCH = 99

export function hasTurnstile(raw: string): boolean {
  return raw.includes("|-") || raw.includes("⊢")
}

function rawTokens(expr: string): string[] {
  return expr.match(TOKEN_RE) ?? []
}

function mapToken(token: string): string | null {
  if (token === "_") return null
  return OPERATOR_ALIASES[token] ?? token
}

/** Tokenize a Lean type expression, folding operator aliases and dropping `_`. */
export function tokenizeTypeExpr(expr: string): string[] {
  const out: string[] = []
  for (const token of rawTokens(expr)) {
    const mapped = mapToken(token)
    if (mapped) out.push(mapped)
  }
  return out
}

/** Parse a Loogle-style query (`Hyp1, Hyp2 |- ConclHead` or free tokens). */
export function parseTypeQuery(raw: string): ParsedTypeQuery {
  const text = raw.trim()
  const dashIndex = text.indexOf("|-")
  const unicodeIndex = text.indexOf("⊢")
  let turnstileIndex = -1
  if (dashIndex >= 0 && (unicodeIndex < 0 || dashIndex <= unicodeIndex)) {
    turnstileIndex = dashIndex
  } else if (unicodeIndex >= 0) {
    turnstileIndex = unicodeIndex
  }
  if (turnstileIndex < 0) {
    return {
      hasTurnstile: false,
      hyps: [],
      conclusion: [],
      headTarget: null,
      tokens: tokenizeTypeExpr(text),
    }
  }
  const isDash = text.startsWith("|-", turnstileIndex)
  const left = text.slice(0, turnstileIndex)
  const right = text.slice(turnstileIndex + (isDash ? 2 : 1))
  const hyps = tokenizeTypeExpr(left)
  const conclusion = tokenizeTypeExpr(right)
  const rightRaw = rawTokens(right)
  const operatorToken = rightRaw.find((token) => token in OPERATOR_ALIASES)
  const headTarget = operatorToken
    ? OPERATOR_ALIASES[operatorToken]
    : (conclusion[0] ?? null)
  return {
    hasTurnstile: true,
    hyps,
    conclusion,
    headTarget,
    tokens: [...hyps, ...conclusion],
  }
}

function matchQuality(candidate: string, target: string): number {
  if (!candidate || !target) return NO_MATCH
  if (candidate === target || candidate.endsWith("." + target)) return 0
  const cLower = candidate.toLowerCase()
  const tLower = target.toLowerCase()
  if (cLower === tLower || cLower.endsWith("." + tLower)) return 1
  if (candidate.includes(target)) return 2
  if (cLower.includes(tLower)) return 3
  return NO_MATCH
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

export function decodeTypeIndex(raw: unknown): TypeIndex {
  if (!raw || typeof raw !== "object") {
    throw new Error("invalid type index")
  }
  const doc = raw as Partial<TypeIndex>
  if (doc.schema_version !== 1) {
    throw new Error("unsupported type index schema")
  }
  if (
    !Array.isArray(doc.repos) ||
    !Array.isArray(doc.kinds) ||
    !Array.isArray(doc.modules) ||
    !Array.isArray(doc.consts) ||
    !Array.isArray(doc.entry_ids) ||
    !Array.isArray(doc.rows)
  ) {
    throw new Error("invalid type index tables")
  }
  return doc as TypeIndex
}

/** Run a Loogle-style query against a decoded type index. */
export function searchTypeIndex(
  index: TypeIndex,
  rawQuery: string,
  limit = 60,
): TypeSearchResult {
  const parsed = parseTypeQuery(rawQuery)
  if (!parsed.hasTurnstile && parsed.tokens.length === 0) {
    return { items: [], total: 0 }
  }
  if (parsed.hasTurnstile && parsed.hyps.length === 0 && !parsed.headTarget) {
    return { items: [], total: 0 }
  }
  const prefix = index.relative_name_prefix || "."
  const { repos, kinds, modules, consts, entry_ids, rows } = index
  const matches: Array<{
    hit: TypeSearchHit
    repoIdx: number
    module: string
    fullName: string
  }> = []

  for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
    const row = rows[rowIndex]
    const repoIdx = row[0]
    const moduleIdx = row[1]
    const kindIdx = row[2]
    const rawName = row[3]
    const module = modules[moduleIdx]
    const fullName = rawName.startsWith(prefix) ? module + rawName : rawName
    const headIdx = row[4]
    const head = headIdx >= 0 ? consts[headIdx] : null
    const hypsIdx = row[5]
    const classesIdx = row[6]
    let score = 0

    if (parsed.hasTurnstile) {
      let ok = true
      for (const token of parsed.hyps) {
        let best = NO_MATCH
        for (const i of classesIdx) {
          const q = matchQuality(consts[i], token)
          if (q < best) best = q
          if (best === 0) break
        }
        if (best !== 0) {
          for (const i of hypsIdx) {
            const q = matchQuality(consts[i], token)
            if (q < best) best = q
            if (best === 0) break
          }
        }
        if (best === NO_MATCH) {
          ok = false
          break
        }
        score += best
      }
      if (!ok) continue
      if (parsed.headTarget) {
        if (!head) continue
        const q = matchQuality(head, parsed.headTarget)
        if (q === NO_MATCH) continue
        score += q * 2
      }
    } else {
      let ok = true
      for (const token of parsed.tokens) {
        let best = matchQuality(fullName, token)
        if (best !== 0 && head) {
          const q = matchQuality(head, token)
          if (q < best) best = q
        }
        if (best !== 0) {
          for (const i of classesIdx) {
            const q = matchQuality(consts[i], token)
            if (q < best) best = q
            if (best === 0) break
          }
        }
        if (best !== 0) {
          for (const i of hypsIdx) {
            const q = matchQuality(consts[i], token)
            if (q < best) best = q
            if (best === 0) break
          }
        }
        if (best === NO_MATCH) {
          ok = false
          break
        }
        score += best
      }
      if (!ok) continue
    }

    const entryIdx = row[7]
    const entryId = entryIdx >= 0 ? entry_ids[entryIdx] : null
    const repo = repos[repoIdx]
    const modulePath = module.replace(/\./g, "/") + ".lean"
    const sourceUrl = repo.commit
      ? `${repo.repo_url}/blob/${repo.commit}/${modulePath}`
      : `${repo.repo_url}/blob/HEAD/${modulePath}`
    const dot = fullName.lastIndexOf(".")
    const shortName = dot >= 0 ? fullName.slice(dot + 1) : fullName
    matches.push({
      repoIdx,
      module,
      fullName,
      hit: {
        key: `type-${repoIdx}-${rowIndex}`,
        repoId: repo.id,
        repoLabel: repo.label,
        kind: kinds[kindIdx],
        fullName,
        shortName,
        module,
        head,
        hyps: hypsIdx.map((i) => consts[i]),
        classes: classesIdx.map((i) => consts[i]),
        entryId,
        sourceUrl,
        score,
      },
    })
  }

  matches.sort(
    (a, b) =>
      a.hit.score - b.hit.score ||
      a.repoIdx - b.repoIdx ||
      compareText(a.module, b.module) ||
      compareText(a.fullName, b.fullName),
  )
  if (
    matches.length === 0 &&
    parsed.hasTurnstile &&
    parsed.hyps.length > 0 &&
    !parsed.headTarget
  ) {
    // Hypothesis-only pattern with no strict hyps/classes match: fall back to a
    // whole-signature search so constants that occur only in conclusions (such
    // as `MemSobolev`) remain discoverable.
    return searchTypeIndex(index, parsed.hyps.join(" "), limit)
  }
  return {
    items: matches.slice(0, limit).map((entry) => entry.hit),
    total: matches.length,
  }
}
