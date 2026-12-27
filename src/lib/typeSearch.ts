/* Client-side Loogle-style Lean type-signature search over the compact
   public/data/search-types.json index. Pure data helpers: no site imports. */

export type TypeIndexRepo = {
  id: string
  label: string
  repo_url: string
  commit: string
  declarations: number
}

/* Decoded row: [repo, module, kind, name, head, hyps, classes, conclConsts, entry]. */
export type TypeRow = [
  number,
  number,
  number,
  string,
  number,
  number[],
  number[],
  number[],
  number,
]

export type TypeIndex = {
  schema_version: number
  generated?: string | null
  relative_name_prefix?: string
  repos: TypeIndexRepo[]
  kinds: string[]
  modules: string[]
  consts: string[]
  entry_ids: string[]
  extra_consts: Map<number, number[]>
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
  valid: boolean
  hasTurnstile: boolean
  required: string[]
  conclusion: string[]
  headTarget: string | null
}

export type TypeSearchResult = {
  items: TypeSearchHit[]
  total: number
}

/* Every example below is verified against upstream search_theorems.py over the
   exported 39,212 declarations and returns at least one strict match. */
export const TYPE_SEARCH_EXAMPLES: string[] = [
  "QuantumHamiltonianSystem |- LE.le",
  "IsSelfAdjoint |- Eq",
  "DynamicalFlowSystem |- Eq",
  "MolecularStructureSystem |- Eq",
  "|- MemSobolev",
  "|- Eq",
]

/* Operator aliases mirroring chemlib's search_theorems.py exactly. A Map keeps
   lookups prototype-safe for tokens such as `constructor` or `toString`. */
const OPERATOR_ALIASES = new Map<string, string>([
  ["≤", "LE.le"],
  ["<=", "LE.le"],
  ["<", "LT.lt"],
  ["=", "Eq"],
  ["≠", "Ne"],
  ["!=", "Ne"],
  ["∃", "Exists"],
  ["↔", "Iff"],
  ["<->", "Iff"],
  ["¬", "Not"],
  ["∧", "And"],
  ["∨", "Or"],
])

/* Token pattern mirroring search_theorems.py's TOKEN regex. */
const TOKEN_RE = /<->|<=|!=|[≤<=≠∃↔¬∧∨]|[\p{L}\p{N}_']+(?:\.[\p{L}\p{N}_']+)*/gu

/* Compact list codec shared with catalog_builder/validation.py. */
const LIST_CODEC = "compact-base64url-v1"
const CODEC_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
const CODEC_CHAR_VALUES = new Int16Array(128).fill(-1)
for (let i = 0; i < CODEC_ALPHABET.length; i += 1) {
  CODEC_CHAR_VALUES[CODEC_ALPHABET.charCodeAt(i)] = i
}
const TWO_CHAR_LIMIT = 56 * 64
const THREE_CHAR_LIMIT = TWO_CHAR_LIMIT + 4 * 64 * 64

export function hasTurnstile(raw: string): boolean {
  return raw.includes("|-") || raw.includes("⊢")
}

/** Return the constant tokens of a Lean type expression, or null if invalid. */
function expressionConstants(expr: string): string[] | null {
  const tokens: string[] = []
  for (const raw of expr.match(TOKEN_RE) ?? []) {
    if (raw === "_") continue
    tokens.push(OPERATOR_ALIASES.get(raw) ?? raw)
  }
  if (tokens.length === 0 && expr.trim() !== "_") return null
  return tokens
}

function invalidQuery(): ParsedTypeQuery {
  return {
    valid: false,
    hasTurnstile: false,
    required: [],
    conclusion: [],
    headTarget: null,
  }
}

/** Parse a Loogle-style query (`Hyp1, Hyp2 |- ConclHead` or free constants). */
export function parseTypeQuery(raw: string): ParsedTypeQuery {
  const text = raw.trim().replace(/⊢/g, "|-")
  // Mirror upstream search_theorems.py: a trailing turnstile or arrow leaves
  // the conclusion empty. `->` preceded by `<` is the `<->` token, not an arrow.
  if (/(?:\|-|(?<!<)->|→)$/.test(text)) return invalidQuery()
  const turnstileIndex = text.indexOf("|-")
  if (turnstileIndex < 0) {
    const required: string[] = []
    if (text.length > 0) {
      for (const part of text.split(",")) {
        const tokens = expressionConstants(part)
        if (tokens === null) return invalidQuery()
        required.push(...tokens)
      }
    }
    return {
      valid: true,
      hasTurnstile: false,
      required,
      conclusion: [],
      headTarget: null,
    }
  }
  const left = text.slice(0, turnstileIndex)
  const right = text.slice(turnstileIndex + 2)
  if (right.includes("|-")) return invalidQuery()
  const required: string[] = []
  if (left.trim().length > 0) {
    for (const part of left.split(",")) {
      const tokens = expressionConstants(part)
      if (tokens === null) return invalidQuery()
      required.push(...tokens)
    }
  }
  const conclusion = expressionConstants(right)
  if (conclusion === null) return invalidQuery()
  const operatorToken = (right.match(TOKEN_RE) ?? []).find((token) =>
    OPERATOR_ALIASES.has(token),
  )
  const headTarget =
    operatorToken !== undefined
      ? (OPERATOR_ALIASES.get(operatorToken) as string)
      : (conclusion[0] ?? null)
  return {
    valid: true,
    hasTurnstile: true,
    required,
    conclusion,
    headTarget,
  }
}

/** Upstream `contains`: exact constant name or `.Token` namespace suffix. */
function containsConstant(names: string[], target: string): boolean {
  const suffix = "." + target
  for (const name of names) {
    if (name && (name === target || name.endsWith(suffix))) return true
  }
  return false
}

function indicesContain(
  indices: number[],
  consts: string[],
  target: string,
): boolean {
  const suffix = "." + target
  for (let i = 0; i < indices.length; i += 1) {
    const name = consts[indices[i]]
    if (name && (name === target || name.endsWith(suffix))) return true
  }
  return false
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function codecValue(text: string, offset: number, where: string): number {
  const code = text.charCodeAt(offset)
  if (!(code >= 0 && code < CODEC_CHAR_VALUES.length)) {
    throw new Error(`${where}: invalid codec character at offset ${offset}`)
  }
  const value = CODEC_CHAR_VALUES[code]
  if (value < 0) {
    throw new Error(`${where}: invalid codec character at offset ${offset}`)
  }
  return value
}

function decodeIndexList(text: string, limit: number, where: string): number[] {
  const out: number[] = []
  let i = 0
  while (i < text.length) {
    const a = codecValue(text, i, where)
    let value: number
    if (a < 56) {
      if (i + 1 >= text.length) {
        throw new Error(`${where}: truncated 2-character code at offset ${i}`)
      }
      const b = codecValue(text, i + 1, where)
      value = a * 64 + b
      i += 2
    } else if (a < 60) {
      if (i + 2 >= text.length) {
        throw new Error(`${where}: truncated 3-character code at offset ${i}`)
      }
      const b = codecValue(text, i + 1, where)
      const c = codecValue(text, i + 2, where)
      value = TWO_CHAR_LIMIT + (a - 56) * 4096 + b * 64 + c
      i += 3
    } else {
      if (i + 3 >= text.length) {
        throw new Error(`${where}: truncated 4-character code at offset ${i}`)
      }
      const b = codecValue(text, i + 1, where)
      const c = codecValue(text, i + 2, where)
      const d = codecValue(text, i + 3, where)
      value = THREE_CHAR_LIMIT + (a - 60) * 262144 + b * 4096 + c * 64 + d
      i += 4
    }
    if (!(value >= 0 && value < limit)) {
      throw new Error(`${where}: constant index ${value} out of range`)
    }
    out.push(value)
  }
  return out
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value)
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0
}

/** Strictly validate and decode the wire index produced by exports.py. */
export function decodeTypeIndex(raw: unknown): TypeIndex {
  if (!isRecord(raw)) throw new Error("invalid type index")
  if (raw.schema_version !== 1) throw new Error("unsupported type index schema")
  if (raw.list_codec !== LIST_CODEC) {
    throw new Error("unsupported type index list codec")
  }
  const generated = raw.generated
  if (generated !== undefined && generated !== null && typeof generated !== "string") {
    throw new Error("invalid type index generated timestamp")
  }
  const prefix = raw.relative_name_prefix === undefined ? "." : raw.relative_name_prefix
  if (!isNonEmptyString(prefix)) throw new Error("invalid type index name prefix")
  const reposRaw = raw.repos
  const kindsRaw = raw.kinds
  const modulesRaw = raw.modules
  const constsRaw = raw.consts
  const entryIdsRaw = raw.entry_ids
  const rowsRaw = raw.rows
  if (
    !Array.isArray(reposRaw) ||
    !Array.isArray(kindsRaw) ||
    !Array.isArray(modulesRaw) ||
    !Array.isArray(constsRaw) ||
    !Array.isArray(entryIdsRaw) ||
    !Array.isArray(rowsRaw)
  ) {
    throw new Error("invalid type index tables")
  }
  if (reposRaw.length === 0) throw new Error("invalid type index repos")
  const repos: TypeIndexRepo[] = reposRaw.map((repo, index) => {
    if (
      !isRecord(repo) ||
      !isNonEmptyString(repo.id) ||
      !isNonEmptyString(repo.label) ||
      !isNonEmptyString(repo.repo_url) ||
      typeof repo.commit !== "string" ||
      !isInteger(repo.declarations) ||
      repo.declarations < 0
    ) {
      throw new Error(`invalid type index repo ${index}`)
    }
    return {
      id: repo.id,
      label: repo.label,
      repo_url: repo.repo_url,
      commit: repo.commit,
      declarations: repo.declarations,
    }
  })
  const stringTable = (table: unknown[], where: string): string[] => {
    if (!table.every(isNonEmptyString)) {
      throw new Error(`invalid type index ${where} table`)
    }
    return table as string[]
  }
  const kinds = stringTable(kindsRaw, "kinds")
  const modules = stringTable(modulesRaw, "modules")
  const consts = stringTable(constsRaw, "consts")
  const entryIds = stringTable(entryIdsRaw, "entry_ids")
  const extraRaw = raw.extra_consts
  if (!isRecord(extraRaw)) throw new Error("invalid type index extra_consts")
  const extraConsts = new Map<number, number[]>()
  for (const [key, value] of Object.entries(extraRaw)) {
    if (!/^(0|[1-9][0-9]*)$/.test(key)) {
      throw new Error("invalid type index extra_consts key")
    }
    const rowIndex = Number(key)
    if (!(rowIndex >= 0 && rowIndex < rowsRaw.length)) {
      throw new Error("type index extra_consts key out of range")
    }
    if (typeof value !== "string") {
      throw new Error("invalid type index extra_consts entry")
    }
    extraConsts.set(
      rowIndex,
      decodeIndexList(value, consts.length, `extra_consts[${key}]`),
    )
  }
  const rows: TypeRow[] = []
  let previousRepo = -1
  let previousModule = ""
  let previousName = ""
  for (let index = 0; index < rowsRaw.length; index += 1) {
    const row = rowsRaw[index]
    const where = `type index rows[${index}]`
    if (!Array.isArray(row) || row.length !== 9) {
      throw new Error(`${where}: expected a 9-element row`)
    }
    const [
      repoIndex,
      moduleIndex,
      kindIndex,
      name,
      headIndex,
      hypsText,
      classesText,
      conclText,
      entryIndex,
    ] = row
    if (
      !isInteger(repoIndex) ||
      repoIndex < 0 ||
      repoIndex >= repos.length ||
      !isInteger(moduleIndex) ||
      moduleIndex < 0 ||
      moduleIndex >= modules.length ||
      !isInteger(kindIndex) ||
      kindIndex < 0 ||
      kindIndex >= kinds.length ||
      !isNonEmptyString(name) ||
      !isInteger(headIndex) ||
      !(headIndex === -1 || (headIndex >= 0 && headIndex < consts.length)) ||
      typeof hypsText !== "string" ||
      typeof classesText !== "string" ||
      typeof conclText !== "string" ||
      !isInteger(entryIndex) ||
      !(entryIndex === -1 || (entryIndex >= 0 && entryIndex < entryIds.length))
    ) {
      throw new Error(`${where}: invalid field type or index`)
    }
    const hyps = decodeIndexList(hypsText, consts.length, `${where}.hyps`)
    const classes = decodeIndexList(classesText, consts.length, `${where}.classes`)
    const conclConsts = decodeIndexList(conclText, consts.length, `${where}.concl_consts`)
    const module = modules[moduleIndex]
    const fullName = name.startsWith(prefix) ? module + name : name
    if (!fullName) throw new Error(`${where}: invalid declaration name`)
    if (
      repoIndex < previousRepo ||
      (repoIndex === previousRepo &&
        (module < previousModule ||
          (module === previousModule && fullName < previousName)))
    ) {
      throw new Error(`${where}: rows are not in deterministic sorted order`)
    }
    previousRepo = repoIndex
    previousModule = module
    previousName = fullName
    rows.push([
      repoIndex,
      moduleIndex,
      kindIndex,
      name,
      headIndex,
      hyps,
      classes,
      conclConsts,
      entryIndex,
    ])
  }
  const countsRaw = raw.counts
  let counts: TypeIndex["counts"]
  if (countsRaw !== undefined) {
    if (!isRecord(countsRaw)) throw new Error("invalid type index counts")
    const declarationCount = countsRaw.declarations
    if (!isInteger(declarationCount) || declarationCount !== rows.length) {
      throw new Error("invalid type index counts")
    }
    counts = { declarations: declarationCount }
    const byRepoRaw = countsRaw.by_repo
    if (byRepoRaw !== undefined) {
      if (!isRecord(byRepoRaw)) {
        throw new Error("invalid type index counts.by_repo")
      }
      const byRepo: Record<string, number> = {}
      for (const [key, value] of Object.entries(byRepoRaw)) {
        if (!isInteger(value) || value < 0) {
          throw new Error("invalid type index counts.by_repo")
        }
        byRepo[key] = value
      }
      counts.by_repo = byRepo
    }
  }
  const actualCounts = repos.map(() => 0)
  for (const row of rows) actualCounts[row[0]] += 1
  for (let index = 0; index < repos.length; index += 1) {
    if (actualCounts[index] !== repos[index].declarations) {
      throw new Error("type index repo declaration count mismatch")
    }
  }
  return {
    schema_version: 1,
    generated: generated ?? null,
    relative_name_prefix: prefix,
    repos,
    kinds,
    modules,
    consts,
    entry_ids: entryIds,
    extra_consts: extraConsts,
    rows,
    counts,
  }
}

/** Run a Loogle-style query against a decoded type index. */
export function searchTypeIndex(
  index: TypeIndex,
  rawQuery: string,
  limit = 60,
): TypeSearchResult {
  const parsed = parseTypeQuery(rawQuery)
  if (!parsed.valid) return { items: [], total: 0 }
  const prefix = index.relative_name_prefix || "."
  const { repos, kinds, modules, consts, entry_ids, extra_consts, rows } = index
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
    const conclIdx = row[7]

    if (parsed.hasTurnstile) {
      let ok = true
      for (const token of parsed.required) {
        if (
          !indicesContain(classesIdx, consts, token) &&
          !indicesContain(hypsIdx, consts, token)
        ) {
          ok = false
          break
        }
      }
      if (!ok) continue
      if (parsed.headTarget) {
        if (!containsConstant(head ? [head] : [], parsed.headTarget)) continue
      }
      for (const token of parsed.conclusion) {
        if (!indicesContain(conclIdx, consts, token)) {
          ok = false
          break
        }
      }
      if (!ok) continue
    } else {
      // Free-token queries match upstream's `all_consts`: the union of the
      // stored fields plus the sparse signature-only extras.
      const extraIdx = extra_consts.get(rowIndex)
      let ok = true
      for (const token of parsed.required) {
        let found =
          indicesContain(classesIdx, consts, token) ||
          indicesContain(hypsIdx, consts, token) ||
          indicesContain(conclIdx, consts, token) ||
          containsConstant(head ? [head] : [], token)
        if (!found && extraIdx) found = indicesContain(extraIdx, consts, token)
        if (!found) {
          ok = false
          break
        }
      }
      if (!ok) continue
    }

    const entryIdx = row[8]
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
        score: 0,
      },
    })
  }

  matches.sort(
    (a, b) =>
      a.repoIdx - b.repoIdx ||
      compareText(a.module, b.module) ||
      compareText(a.fullName, b.fullName),
  )
  return {
    items: matches.slice(0, limit).map((entry) => entry.hit),
    total: matches.length,
  }
}
