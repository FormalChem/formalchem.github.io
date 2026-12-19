export function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-US").format(value)
}

export function formatPercent(part: number, total: number, digits = 1): string {
  if (!total) return "0%"
  const pct = (part / total) * 100
  const rounded = Math.round(pct * 10 ** digits) / 10 ** digits
  return `${rounded}%`
}

export function shortCommit(sha: string | undefined): string {
  return sha ? sha.slice(0, 8) : ""
}

export function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value)
}
