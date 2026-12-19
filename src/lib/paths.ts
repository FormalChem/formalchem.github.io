import type { Lang } from "./types"

/** Resolve the base path baked into the build ("/" or a subpath like "/website/"). */
export function currentBase(): string {
  const raw = import.meta.env.BASE_URL
  if (!raw) return "/"
  const trimmed = raw.trim()
  if (!trimmed || trimmed === "/") return "/"
  const stripped = trimmed.replace(/^\/+|\/+$/g, "")
  return stripped ? `/${stripped}/` : "/"
}

/** Join a site-relative path onto a base path, always producing a leading slash. */
export function withBase(path: string, base: string = currentBase()): string {
  const b = base.endsWith("/") ? base.slice(0, -1) : base
  const p = path.replace(/^\/+/, "")
  if (!p) return b ? `${b}/` : "/"
  return `${b}/${p}`
}

/** Strip the configured base from a browser pathname, returning a base-free path. */
export function stripBase(pathname: string, base: string = currentBase()): string {
  const b = base.endsWith("/") ? base.slice(0, -1) : base
  if (!b) return pathname
  if (pathname === b) return "/"
  if (pathname.startsWith(`${b}/`)) return pathname.slice(b.length)
  return pathname
}

/** Normalise a base-free path to a trailing-slash form ("", "library/", "zh/library/"). */
export function normalizePath(path: string): string {
  const clean = path.replace(/^\/+/, "").replace(/\/+$/, "")
  return clean ? `${clean}/` : ""
}

/** Return the English and Chinese base-free paths for a locale-neutral path. */
export function localePaths(localeNeutralPath: string): { en: string; zh: string } {
  const bare = normalizePath(localeNeutralPath).replace(/^zh\/?/, "")
  return {
    en: bare,
    zh: bare ? `zh/${bare}` : "zh/",
  }
}

/** Build a locale path from a base-free path, prefixing zh/ for Chinese. */
export function localePath(lang: Lang, barePath: string): string {
  const { en, zh } = localePaths(barePath)
  return lang === "zh" ? zh : en
}

/** Entry permalink path (base-free) for an entry ID. */
export function entryPath(lang: Lang, id: string): string {
  return localePath(lang, `library/entry/${encodeURIComponent(id)}/`)
}

/** Domain index path (base-free) for a domain name. */
export function domainPath(lang: Lang, domain: string): string {
  return localePath(lang, `library/${encodeURIComponent(domain)}/`)
}

/** Section path (base-free) such as "library/", "research/". */
export function sectionPath(lang: Lang, section: string): string {
  return localePath(lang, section)
}
