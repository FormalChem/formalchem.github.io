import type { DerivationDepth, Entry } from "./types"

export const DEPTH_ORDER: readonly DerivationDepth[] = [
  "L0_mathematical_foundation",
  "L1_constitutive",
  "L2_reduced_derivation",
  "L3_first_principles",
]

export type DepthCode = "L0" | "L1" | "L2" | "L3"

export const DEPTH_KEY: Record<DerivationDepth, DepthCode> = {
  L0_mathematical_foundation: "L0",
  L1_constitutive: "L1",
  L2_reduced_derivation: "L2",
  L3_first_principles: "L3",
}

/** Count derivation depth straight from entries, for builds that predate the
 *  top-level summary field. Returns null when no entry carries a depth. */
export function countsFromEntries(entries: Entry[]): Record<DerivationDepth, number> | null {
  const counts = {
    L0_mathematical_foundation: 0,
    L1_constitutive: 0,
    L2_reduced_derivation: 0,
    L3_first_principles: 0,
  }
  let seen = 0
  for (const entry of entries) {
    const depth = entry.derivation_depth
    if (depth && depth in counts) {
      counts[depth] += 1
      seen += 1
    }
  }
  return seen > 0 ? counts : null
}

function finiteNonNegative(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0
}

export function resolveDepthCounts(
  summaryCounts: Record<DerivationDepth, number> | undefined,
  entries: Entry[],
): Record<DerivationDepth, number> | null {
  if (summaryCounts && typeof summaryCounts === "object") {
    const normalized = {
      L0_mathematical_foundation: finiteNonNegative(summaryCounts.L0_mathematical_foundation),
      L1_constitutive: finiteNonNegative(summaryCounts.L1_constitutive),
      L2_reduced_derivation: finiteNonNegative(summaryCounts.L2_reduced_derivation),
      L3_first_principles: finiteNonNegative(summaryCounts.L3_first_principles),
    }
    const total = DEPTH_ORDER.reduce((sum, key) => sum + normalized[key], 0)
    if (total > 0) return normalized
  }
  return countsFromEntries(entries)
}

export function shortSha(sha: string | undefined): string {
  return sha ? sha.slice(0, 8) : ""
}
