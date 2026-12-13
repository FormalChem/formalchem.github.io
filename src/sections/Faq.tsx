import { Rich } from "../components/Rich"
import { CopyButton } from "../components/CopyButton"
import { useLang } from "../components/LangContext"
import { DATA, hasPapersContent } from "../lib/data"

const ITEMS = [1, 2, 3, 4, 5, 6] as const
const HAS_PAPERS = hasPapersContent()

function escapeBibtex(text: string): string {
  return text.replace(/&/g, "\\&")
}

const CITE_TITLE =
  DATA.citation?.title ||
  "FormalChem & ChemPaperLib: Machine-Checked Formalization of Chemistry in Lean 4"
const CITE_VERSION = DATA.citation?.version || "0.2.0"
const CITE_DATE = DATA.citation?.date_released || "2026-12-10"
const CITE_YEAR = CITE_DATE.slice(0, 4) || "2026"
const CITE_URL = DATA.citation?.url || DATA.repo

const BIBTEX = [
  "@software{formalchem2026,",
  "  author  = {Hu, Keqin and {FormalChem Contributors}},",
  `  title   = {{${escapeBibtex(CITE_TITLE)}}},`,
  ...(CITE_VERSION ? [`  version = {${CITE_VERSION}},`] : []),
  ...(CITE_DATE ? [`  date    = {${CITE_DATE}},`] : []),
  `  year    = {${CITE_YEAR}},`,
  `  url     = {${CITE_URL}},`,
  `  license = {${DATA.license}},`,
  "}",
].join("\n")

export function Faq() {
  const { t } = useLang()

  return (
    <section className="wrap section" id="faq">
      <div className="section-head">
        <h2>{t("faq.h2")}</h2>
        <p>
          <Rich text={t("faq.p")} />
        </p>
      </div>

      <div className="faq-list">
        {ITEMS.map((n) => (
          <details className="faq-item" key={n}>
            <summary className="faq-q">
              <Rich text={t(`faq.${n}.q`)} />
            </summary>
            <div className="faq-a">
              <p>
                <Rich text={t(`faq.${n}.a`)} />
              </p>
              {n === 6 && (
                <div className="faq-cite">
                  <pre className="code faq-bib">
                    <code>{BIBTEX}</code>
                  </pre>
                  <div className="faq-cite-actions">
                    <CopyButton variant="quiet" value={BIBTEX} label={t("faq.copyBib")} />
                    {DATA.community_docs?.citation_url && (
                      <a
                        className="resource-link"
                        href={DATA.community_docs.citation_url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {t("faq.citeLink")} <span aria-hidden="true">↗</span>
                      </a>
                    )}
                    {HAS_PAPERS && (
                      <a className="resource-link" href="#papers">
                        {t("faq.papersLink")} <span aria-hidden="true">↑</span>
                      </a>
                    )}
                  </div>
                </div>
              )}
            </div>
          </details>
        ))}
      </div>
    </section>
  )
}
