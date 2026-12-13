import { Rich } from "../components/Rich"
import { useLang } from "../components/LangContext"
import { DATA } from "../lib/data"
import { fmt } from "../lib/utils"

const ORG_REPOS_URL = "https://github.com/orgs/FormalChem/repositories"
const PORTAL_REPO_URL = "https://github.com/FormalChem/website"

export function Ecosystem() {
  const { t } = useLang()

  return (
    <section className="wrap section" id="ecosystem">
      <div className="section-head">
        <h2>{t("eco.h2")}</h2>
        <p>{t("eco.p")}</p>
      </div>

      <div className="eco-grid">
        <article className="eco eco-core">
          <div className="eco-top">
            <span className="eco-name">{DATA.repo.replace("https://github.com/", "")}</span>
            <span className="eco-state live">{t("eco.base.state")}</span>
          </div>
          <p className="eco-role">
            <Rich text={t("eco.base.role")} />
          </p>
          <p className="eco-facts">
            <span>
              <b>{fmt(DATA.stats.theorems)}</b> {t("eco.fact.theorems")}
            </span>
            <span>
              <b>{fmt(DATA.stats.entries)}</b> {t("eco.fact.entries")}
            </span>
            <span>{DATA.license}</span>
            <span>Mathlib v{DATA.lean}</span>
          </p>
          <a className="eco-link" href={DATA.repo} target="_blank" rel="noopener noreferrer">
            {t("eco.open")} <span aria-hidden="true">↗</span>
          </a>
        </article>

        <article className="eco">
          <div className="eco-top">
            <span className="eco-name">FormalChem/FormalChem-PDE</span>
            <span className="eco-state live">{t("eco.pde.state")}</span>
          </div>
          <p className="eco-role">
            <Rich text={t("eco.pde.role")} />
          </p>
          <p className="eco-facts">
            <span>{t("eco.pde.fact1")}</span>
            <span>{t("eco.pde.fact2")}</span>
            <span>Lean 4.36</span>
            <span>Apache-2.0</span>
          </p>
          <a
            className="eco-link"
            href="https://github.com/FormalChem/FormalChem-PDE"
            target="_blank"
            rel="noopener noreferrer"
          >
            {t("eco.open")} <span aria-hidden="true">↗</span>
          </a>
        </article>

        <article className="eco">
          <div className="eco-top">
            <span className="eco-name">FormalChem/FormalChemLab</span>
            <span className="eco-state live">{t("eco.lab.state")}</span>
          </div>
          <p className="eco-role">
            <Rich text={t("eco.lab.role")} />
          </p>
          <p className="eco-facts">
            <span>{t("eco.lab.fact1")}</span>
            <span>{t("eco.lab.fact2")}</span>
            <span>Python + Lean 4</span>
            <span>Apache-2.0</span>
          </p>
          <a
            className="eco-link"
            href="https://github.com/FormalChem/FormalChemLab"
            target="_blank"
            rel="noopener noreferrer"
          >
            {t("eco.open")} <span aria-hidden="true">↗</span>
          </a>
        </article>

        <article className="eco">
          <div className="eco-top">
            <span className="eco-name">FormalChem/FormalChemGen</span>
            <span className="eco-state live">{t("eco.gen.state")}</span>
          </div>
          <p className="eco-role">
            <Rich text={t("eco.gen.role")} />
          </p>
          <p className="eco-facts">
            <span>v0.3.0</span>
            <span>Python</span>
            <span>Apache-2.0</span>
          </p>
          <a
            className="eco-link"
            href="https://github.com/FormalChem/FormalChemGen"
            target="_blank"
            rel="noopener noreferrer"
          >
            {t("eco.open")} <span aria-hidden="true">↗</span>
          </a>
        </article>

        <article className="eco">
          <div className="eco-top">
            <span className="eco-name">FormalChem/FormalChemBench</span>
            <span className="eco-state init">{t("eco.bench.state")}</span>
          </div>
          <p className="eco-role">
            <Rich text={t("eco.bench.role")} />
          </p>
          <p className="eco-facts">
            <span>{t("eco.bench.fact1")}</span>
            <span>{t("eco.bench.fact2")}</span>
          </p>
          <a
            className="eco-link"
            href="https://github.com/FormalChem/FormalChemBench"
            target="_blank"
            rel="noopener noreferrer"
          >
            {t("eco.open")} <span aria-hidden="true">↗</span>
          </a>
        </article>
      </div>

      <div className="eco-foot">
        <p className="eco-foot-note">{t("eco.foot.note")}</p>
        <div className="eco-foot-links">
          <a className="eco-foot-link" href={ORG_REPOS_URL} target="_blank" rel="noopener noreferrer">
            {t("eco.foot.allRepos")} <span aria-hidden="true">↗</span>
          </a>
          <a className="eco-foot-link" href={PORTAL_REPO_URL} target="_blank" rel="noopener noreferrer">
            {t("eco.foot.portalSource")} <span aria-hidden="true">↗</span>
          </a>
        </div>
      </div>
    </section>
  )
}
