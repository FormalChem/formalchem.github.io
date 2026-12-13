import { Rich } from "../components/Rich"
import { CopyButton } from "../components/CopyButton"
import { ButtonLink } from "../components/ui/button"
import { useLang } from "../components/LangContext"
import { AGENT_PROMPT } from "../lib/agentPrompt"
import { DATA } from "../lib/data"
import { fmt } from "../lib/utils"

export function Hero() {
  const { t } = useLang()
  const s = DATA.stats

  return (
    <section className="hero wrap" id="top">
      <p className="kicker">
        <span>{DATA.license}</span>
        <span className="dot">·</span>
        <span>
          Lean <span>{DATA.lean}</span>
        </span>
        <span className="dot">·</span>
        <span>Mathlib v{DATA.lean}</span>
        <span className="dot">·</span>
        <span>
          <Rich text={t("kicker.zero")} />
        </span>
      </p>

      <h1>{t("hero.title")}</h1>
      <p className="lede">{t("hero.lede")}</p>

      <div className="cta-row">
        <ButtonLink variant="solid" href="#join">
          {t("cta.start")}
        </ButtonLink>
        <ButtonLink variant="outline" href="#catalog">
          {t("cta.browse")}
        </ButtonLink>
        <CopyButton variant="quiet" value={AGENT_PROMPT} label={t("cta.copy")} />
      </div>

      <dl className="figures" aria-label={t("aria.projectStatus")}>
        <div className="figure">
          <dt>{t("fig.theorems")}</dt>
          <dd>{fmt(s.theorems)}</dd>
        </div>
        <div className="figure">
          <dt>{t("fig.entries")}</dt>
          <dd>{fmt(s.entries)}</dd>
        </div>
        <div className="figure">
          <dt>{t("fig.domains")}</dt>
          <dd>
            {s.scientific_live}
            <span className="of"> / {s.scientific_domains}</span>
          </dd>
        </div>
        <div className="figure">
          <dt>
            <Rich text={t("fig.axioms")} />
          </dt>
          <dd>{s.extra_axioms ?? 0}</dd>
        </div>
      </dl>

      <p className="figure-note">
        <Rich text={t("fig.note", { commit: DATA.source_commit, generated: DATA.generated })} />
      </p>

      <nav className="org-strip" aria-label={t("aria.orgProjects")}>
        <span className="org-strip-label">{t("hero.orgLabel")}</span>
        <a href={DATA.repo} target="_blank" rel="noopener noreferrer">
          FormalChem <span aria-hidden="true">↗</span>
        </a>
        <a href="https://github.com/FormalChem/FormalChem-PDE" target="_blank" rel="noopener noreferrer">
          FormalChem-PDE <span className="org-tag">v0.1.0-m4</span> <span aria-hidden="true">↗</span>
        </a>
        <a href="https://github.com/FormalChem/FormalChemLab" target="_blank" rel="noopener noreferrer">
          FormalChemLab <span className="org-tag">v1.0</span> <span aria-hidden="true">↗</span>
        </a>
        <a href="https://github.com/FormalChem/FormalChemGen" target="_blank" rel="noopener noreferrer">
          FormalChemGen <span className="org-tag">v0.3.0</span> <span aria-hidden="true">↗</span>
        </a>
        <a href="https://github.com/FormalChem/FormalChemBench" target="_blank" rel="noopener noreferrer">
          FormalChemBench <span aria-hidden="true">↗</span>
        </a>
        <span className="org-sep" aria-hidden="true">
          ·
        </span>
        <a className="org-arch" href="#ecosystem">
          {t("hero.orgArch")}
        </a>
      </nav>
    </section>
  )
}
