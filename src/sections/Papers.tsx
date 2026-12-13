import { Rich } from "../components/Rich"
import { useLang, labelOf } from "../components/LangContext"
import { ButtonLink } from "../components/ui/button"
import {
  DATA,
  featuredPaperEntries,
  papersIndexUrl,
  paperSuiteEntries,
  SHOW_COMPANION_PAPERS,
} from "../lib/data"
import { fmt } from "../lib/utils"

function domainRecord(name: string) {
  return (
    DATA.domains.find((d) => d.name === name) ??
    (DATA.catalog.domains || []).find((d) => d.name === name) ??
    null
  )
}

export function Papers() {
  const { lang, t } = useLang()

  if (!SHOW_COMPANION_PAPERS) return null

  const featured = featuredPaperEntries()
  const paperSuites = paperSuiteEntries()

  if (!featured.length && !paperSuites.length) return null

  const pdfEntries = featured.filter((e) => Boolean(e.paper_pdf_url))
  const pdfCount = pdfEntries.length
  const totalPages = pdfEntries.reduce((sum, e) => sum + (e.paper_pages ?? 0), 0)
  const derivCount = featured.filter((e) => Boolean(e.derivation_url)).length
  const doiCount = featured.filter((e) => Boolean(e.paper_doi_url)).length
  const suiteTheorems = paperSuites.reduce((sum, e) => sum + e.theorems, 0)
  const papersIndexHref = papersIndexUrl(lang)

  return (
    <section className="band" id="papers">
      <div className="wrap">
        <div className="section-head">
          <h2>{t("papers.h2")}</h2>
          {featured.length > 0 && (
            <p>
              {t("papers.p", {
                dois: fmt(doiCount),
                pages: fmt(totalPages),
                derivs: fmt(derivCount),
              })}
            </p>
          )}
        </div>

        {featured.length > 0 && (
          <>
            <div className="papers-bar">
              <p className="papers-summary">
                {t("papers.summary", {
                  pdfs: fmt(pdfCount),
                  pages: fmt(totalPages),
                  dois: fmt(doiCount),
                  derivs: fmt(derivCount),
                })}
              </p>
              {(DATA.papers_release_url || papersIndexHref) && (
                <div className="papers-bar-actions">
                  {DATA.papers_release_url && (
                    <ButtonLink
                      variant="outline"
                      className="papers-release"
                      href={DATA.papers_release_url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {t("papers.release", {
                        pdfs: fmt(pdfCount),
                        pages: fmt(totalPages),
                      })}{" "}
                      <span aria-hidden="true">↗</span>
                    </ButtonLink>
                  )}
                  {papersIndexHref && (
                    <ButtonLink
                      variant="quiet"
                      className="papers-index"
                      href={papersIndexHref}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {t("papers.index")} <span aria-hidden="true">↗</span>
                    </ButtonLink>
                  )}
                </div>
              )}
            </div>

            <div className="papers-grid">
              {featured.map((entry) => {
                const domain = domainRecord(entry.domain)
                const title = lang === "zh" && entry.title_zh ? entry.title_zh : entry.title

                return (
                  <article className="paper-card" key={entry.id}>
                    <div className="paper-top">
                      <span className="paper-domain">{labelOf(domain, lang) || entry.domain}</span>
                      <span className="paper-theorems">
                        {fmt(entry.theorems)}{" "}
                        {t(entry.theorems === 1 ? "cat.theorem" : "cat.theorems")}
                      </span>
                    </div>

                    <h3 className="paper-title">{title}</h3>

                    <div className="paper-actions">
                      {entry.paper_pdf_url && (
                        <a
                          className="resource-link is-primary"
                          href={entry.paper_pdf_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`${entry.paper_pages ? t("cat.readPdf", { pages: entry.paper_pages }) : t("cat.readPdfNoPages")} — ${title}`}
                        >
                          {entry.paper_pages
                            ? t("cat.readPdf", { pages: entry.paper_pages })
                            : t("cat.readPdfNoPages")}{" "}
                          <span aria-hidden="true">↗</span>
                        </a>
                      )}
                      {entry.derivation_url && (
                        <a
                          className={
                            entry.paper_pdf_url ? "resource-link" : "resource-link is-primary"
                          }
                          href={entry.derivation_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`${t("cat.readDerivation")} — ${title}`}
                        >
                          {t("cat.readDerivation")} <span aria-hidden="true">↗</span>
                        </a>
                      )}
                      {entry.paper_doi_url && (
                        <a
                          className={
                            entry.paper_pdf_url || entry.derivation_url
                              ? "resource-link"
                              : "resource-link is-primary"
                          }
                          href={entry.paper_doi_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`${t("cat.doiLink", { doi: entry.paper_doi ?? "" })} — ${title}`}
                        >
                          {t("cat.doiLink", { doi: entry.paper_doi ?? "" })}{" "}
                          <span aria-hidden="true">↗</span>
                        </a>
                      )}
                      {entry.paper_tex_url && (
                        <a
                          className="resource-link"
                          href={entry.paper_tex_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`${t("cat.readTex")} — ${title}`}
                        >
                          {t("cat.readTex")} <span aria-hidden="true">↗</span>
                        </a>
                      )}
                      {entry.url && (
                        <a
                          className="resource-link"
                          href={entry.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`${t("papers.leanSource")} — ${title}`}
                        >
                          {t("papers.leanSource")} <span aria-hidden="true">↗</span>
                        </a>
                      )}
                    </div>
                  </article>
                )
              })}
            </div>
          </>
        )}

        {paperSuites.length > 0 && (
          <div className="paper-suites">
            <div className="paper-suites-head">
              <div>
                <h3>{t("papers.suites.h3")}</h3>
                <p>
                  <Rich
                    text={t("papers.suites.p", {
                      suites: fmt(paperSuites.length),
                      theorems: fmt(suiteTheorems),
                    })}
                  />
                </p>
              </div>
              {featured.length === 0 && papersIndexHref && (
                <ButtonLink
                  variant="quiet"
                  className="papers-index"
                  href={papersIndexHref}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t("papers.index")} <span aria-hidden="true">↗</span>
                </ButtonLink>
              )}
            </div>

            <div className="papers-grid">
              {paperSuites.map((entry) => {
                const domain = domainRecord(entry.domain)
                const title = lang === "zh" && entry.title_zh ? entry.title_zh : entry.title
                const readmeHref =
                  lang === "zh"
                    ? (entry.suite_readme_zh_url ?? entry.suite_readme_url)
                    : (entry.suite_readme_url ?? entry.suite_readme_zh_url)

                return (
                  <article className="paper-card" key={entry.id}>
                    <div className="paper-top">
                      <span className="paper-domain">{labelOf(domain, lang) || entry.domain}</span>
                      <span className="paper-theorems">
                        {fmt(entry.theorems)}{" "}
                        {t(entry.theorems === 1 ? "cat.theorem" : "cat.theorems")}
                      </span>
                    </div>

                    <h4 className="paper-title">{title}</h4>

                    <div className="paper-actions">
                      {entry.in_tree_pdf_url && (
                        <a
                          className="resource-link is-primary"
                          href={entry.in_tree_pdf_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`${entry.paper_pages ? t("cat.readPdf", { pages: entry.paper_pages }) : t("cat.readPdfNoPages")} — ${title}`}
                        >
                          {entry.paper_pages
                            ? t("cat.readPdf", { pages: entry.paper_pages })
                            : t("cat.readPdfNoPages")}{" "}
                          <span aria-hidden="true">↗</span>
                        </a>
                      )}
                      {readmeHref && (
                        <a
                          className={
                            entry.in_tree_pdf_url ? "resource-link" : "resource-link is-primary"
                          }
                          href={readmeHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`${t("papers.suiteReadme")} — ${title}`}
                        >
                          {t("papers.suiteReadme")} <span aria-hidden="true">↗</span>
                        </a>
                      )}
                      {entry.paper_tex_url && (
                        <a
                          className="resource-link"
                          href={entry.paper_tex_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`${t("cat.readTex")} — ${title}`}
                        >
                          {t("cat.readTex")} <span aria-hidden="true">↗</span>
                        </a>
                      )}
                      {entry.url && (
                        <a
                          className={
                            !entry.in_tree_pdf_url && !readmeHref
                              ? "resource-link is-primary"
                              : "resource-link"
                          }
                          href={entry.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`${t("papers.leanSource")} — ${title}`}
                        >
                          {t("papers.leanSource")} <span aria-hidden="true">↗</span>
                        </a>
                      )}
                    </div>
                  </article>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
