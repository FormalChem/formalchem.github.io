import { Rich } from "../components/Rich"
import { useLang, labelOf } from "../components/LangContext"
import { DATA, SHOW_COMPANION_PAPERS } from "../lib/data"

function domainRecord(name: string) {
  return (
    DATA.domains.find((d) => d.name === name) ??
    (DATA.catalog.domains || []).find((d) => d.name === name) ??
    null
  )
}

export function Examples() {
  const { lang, t } = useLang()
  const items = DATA.examples ?? []

  if (items.length === 0) return null

  return (
    <section className="band" id="examples">
      <div className="wrap">
        <div className="section-head">
          <h2>{t("ex.h2")}</h2>
          <p>
            <Rich text={t("ex.p", { n: String(items.length) })} />
          </p>
        </div>

        <div className="ex-grid">
          {items.map((ex) => {
            const domain = domainRecord(ex.domain)
            const domainLabel = labelOf(domain, lang) || ex.domain
            const title = lang === "zh" && ex.entry_title_zh ? ex.entry_title_zh : ex.entry_title
            const statement = lang === "zh" && ex.zh ? ex.zh : ex.en
            const sourceLabel = t("ex.source", { line: String(ex.line) })

            return (
              <article className="ex-card" key={ex.fqn}>
                <div className="ex-top">
                  <span className="ex-domain">{domainLabel}</span>
                  <span className="ex-mod">{ex.module}</span>
                </div>

                <h3 className="ex-title">{title}</h3>
                <p className="ex-say">{statement}</p>

                <pre className="code ex-code">
                  <code>{ex.signature}</code>
                </pre>

                <div className="ex-actions">
                  <a
                    className="resource-link is-primary"
                    href={ex.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${sourceLabel} — ${title}`}
                  >
                    {sourceLabel} <span aria-hidden="true">↗</span>
                  </a>
                  {SHOW_COMPANION_PAPERS && ex.paper_pdf_url && (
                    <a
                      className="resource-link"
                      href={ex.paper_pdf_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${t("cat.readPdfNoPages")} — ${title}`}
                    >
                      {t("cat.readPdfNoPages")} <span aria-hidden="true">↗</span>
                    </a>
                  )}
                  {ex.derivation_url && (
                    <a
                      className="resource-link"
                      href={ex.derivation_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${t("cat.readDerivation")} — ${title}`}
                    >
                      {t("cat.readDerivation")} <span aria-hidden="true">↗</span>
                    </a>
                  )}
                  {SHOW_COMPANION_PAPERS && ex.paper_doi_url && (
                    <a
                      className="resource-link"
                      href={ex.paper_doi_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${t("cat.doiTag")} — ${title}`}
                    >
                      {t("cat.doiTag")} <span aria-hidden="true">↗</span>
                    </a>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      </div>
    </section>
  )
}
