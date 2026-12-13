import { Rich } from "../components/Rich"
import { useLang, labelOf } from "../components/LangContext"
import { DATA } from "../lib/data"
import type { Lang } from "../lib/types"
import { fmt } from "../lib/utils"

type TileProps = {
  domain: (typeof DATA.domains)[number]
  lang: Lang
  t: (key: string, vars?: Record<string, string | number>) => string
  onPick: (name: string) => void
}

function Tile({ domain, lang, t, onPick }: TileProps) {
  const scope = lang === "zh" && domain.scope_zh ? domain.scope_zh : domain.scope
  const open = domain.state === "open"

  return (
    <button
      className={`tile${domain.kind === "infrastructure" ? " is-infra" : ""}${open ? " is-open" : ""}`}
      type="button"
      title={scope}
      onClick={() => onPick(domain.name)}
    >
      <span className="mono-mark">{domain.monogram}</span>
      <span className="tile-name">{labelOf(domain, lang)}</span>
      <span className="tile-scope">{scope}</span>
      <span className="tile-count">
        {open ? (
          <span className="tile-open">{t("tile.open")}</span>
        ) : (
          <>
            {fmt(domain.theorems)}
            <small>
              {t("tile.theorems")} · {domain.entries} {t(domain.entries === 1 ? "tile.entry" : "tile.entries")}
            </small>
          </>
        )}
      </span>
    </button>
  )
}

export function Progress({ onPickDomain }: { onPickDomain: (name: string) => void }) {
  const { lang, t } = useLang()
  const byName = new Map(DATA.domains.map((d) => [d.name, d]))
  // The counts in this section's copy come from the payload, so the heading
  // never drifts from the grid it introduces.
  const counts = {
    n: DATA.stats.scientific_domains,
  }

  return (
    <section className="band" id="progress">
      <div className="wrap">
        <div className="section-head">
          <h2>{t("progress.h2", counts)}</h2>
          <p className="[&_em]:italic">
            <Rich text={t("progress.p", counts)} />
          </p>
        </div>

        <div className="domain-grid" aria-label={t("aria.domains")}>
          {DATA.groups.map((group) => {
            const members = group.members
              .map((m) => byName.get(m))
              .filter((d): d is NonNullable<typeof d> => d !== undefined && d.kind === "scientific")
            if (members.length === 0) return null
            const live = members.filter((d) => d.state === "live").length
            const theorems = members.reduce((sum, d) => sum + d.theorems, 0)
            return (
              <section className="domain-group" key={group.id}>
                <header className="group-head">
                  <h3>{t(`group.${group.id}`)}</h3>
                  <span className="group-meta">
                    {t("group.meta", {
                      domains: members.length,
                      live,
                      theorems: fmt(theorems),
                    })}
                  </span>
                </header>
                <div className="domain-row">
                  {members.map((d) => (
                    <Tile key={d.name} domain={d} lang={lang} t={t} onPick={onPickDomain} />
                  ))}
                </div>
              </section>
            )
          })}
        </div>

        <p className="legend">
          <span className="key">
            <i className="sw live" /> {t("legend.live")}
          </span>
          <span className="key">
            <i className="sw open" /> {t("legend.open")}
          </span>
        </p>
      </div>
    </section>
  )
}
