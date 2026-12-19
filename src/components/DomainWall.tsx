import { useMemo, useState } from "react"
import { t } from "../lib/glossary"
import { formatNumber } from "../lib/format"
import { domainPath, withBase } from "../lib/paths"
import type { Lang } from "../lib/types"

export type WallDomain = {
  name: string
  monogram: string
  label: string
  label_zh: string
  scope: string
  scope_zh: string
  entries: number
  theorems: number
  group: string
}

export type WallCategory = {
  id: string
  label: string
}

interface Props {
  lang: Lang
  base: string
  domains: WallDomain[]
  categories: WallCategory[]
}

export default function DomainWall({ lang, base, domains, categories }: Props) {
  const [active, setActive] = useState("all")

  const visible = useMemo(
    () => (active === "all" ? domains : domains.filter((d) => d.group === active)),
    [active, domains],
  )

  return (
    <div className="domain-wall">
      <div className="filter-pills" role="tablist" aria-label={t(lang, "home.domains.h2")}>
        <button
          type="button"
          role="tab"
          aria-selected={active === "all"}
          className={`pill${active === "all" ? " is-active" : ""}`}
          onClick={() => setActive("all")}
        >
          {t(lang, "home.domains.all")}
        </button>
        {categories.map((category) => (
          <button
            key={category.id}
            type="button"
            role="tab"
            aria-selected={active === category.id}
            className={`pill${active === category.id ? " is-active" : ""}`}
            onClick={() => setActive(category.id)}
          >
            {category.label}
          </button>
        ))}
      </div>

      <div className="domain-grid">
        {visible.map((domain) => (
          <a
            key={domain.name}
            className="domain-card"
            href={withBase(domainPath(lang, domain.name), base)}
          >
            <span className="domain-card-mono" aria-hidden="true">
              {domain.monogram}
            </span>
            <span className="domain-card-body">
              <span className="domain-card-name">
                {lang === "zh" ? domain.label_zh : domain.label}
              </span>
              <span className="domain-card-scope">
                {lang === "zh" ? domain.scope_zh : domain.scope}
              </span>
            </span>
            <span className="domain-card-counts">
              <span>
                <strong>{formatNumber(domain.entries)}</strong> {t(lang, "home.domains.entries")}
              </span>
              <span>
                <strong>{formatNumber(domain.theorems)}</strong>{" "}
                {t(lang, "home.domains.theorems")}
              </span>
            </span>
          </a>
        ))}
      </div>
    </div>
  )
}
