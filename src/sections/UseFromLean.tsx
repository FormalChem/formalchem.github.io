import { Rich } from "../components/Rich"
import { CopyButton } from "../components/CopyButton"
import { useLang } from "../components/LangContext"
import { DATA } from "../lib/data"

const REPO_CLEAN = DATA.repo.replace(/\/+$/, "")
const REPO_GIT_URL = REPO_CLEAN.endsWith(".git") ? REPO_CLEAN : `${REPO_CLEAN}.git`
const PINNED_REV = DATA.source_commit || "main"
const PKG_NAME = DATA.package_name || "FormalChem"
const CORE_LIB = DATA.library || "ChemPaperLib"

const LAKEFILE_SNIPPET = [
  "[[require]]",
  `name = "${PKG_NAME}"`,
  `git = "${REPO_GIT_URL}"`,
  `rev = "${PINNED_REV}"`,
].join("\n")

const BUILD_SNIPPET = [
  "lake update",
  "lake exe cache get",
  `lake build ${CORE_LIB}`,
].join("\n")

const IMPORT_SNIPPET = [
  `import ${CORE_LIB}.Thermodynamics.GibbsPhaseRule`,
  `import ${CORE_LIB}.Kinetics.ArrheniusLaw`,
  "",
  `#check @${CORE_LIB}.Thermodynamics.GibbsPhaseRule.gibbs_phase_rule_nonreactive`,
  `#check @${CORE_LIB}.Kinetics.ArrheniusLaw.log_arrhenius`,
].join("\n")

const STEPS = [
  { n: 1 as const, code: DATA.toolchain },
  { n: 2 as const, code: LAKEFILE_SNIPPET },
  { n: 3 as const, code: BUILD_SNIPPET },
  { n: 4 as const, code: IMPORT_SNIPPET },
]

export function UseFromLean() {
  const { t } = useLang()

  return (
    <section className="wrap section" id="use">
      <div className="section-head">
        <h2>{t("use.h2")}</h2>
        <p>
          <Rich text={t("use.p", { lean: DATA.lean, lib: CORE_LIB })} />
        </p>
      </div>

      <ol className="use-steps">
        {STEPS.map((step) => (
          <li className="use-step" key={step.n}>
            <div className="use-step-head">
              <span className="step">{String(step.n).padStart(2, "0")}</span>
              <h3>
                <Rich text={t(`use.${step.n}.h`, { pkg: PKG_NAME })} />
              </h3>
            </div>
            <p className="use-desc">
              <Rich text={t(`use.${step.n}.p`, { lib: CORE_LIB })} />
            </p>
            <pre className="code use-code">
              <code>{step.code}</code>
            </pre>
            <CopyButton
              variant="quiet"
              className="use-copy"
              value={step.code}
              label={t("use.copy")}
            />
          </li>
        ))}
      </ol>

      {DATA.source_commit && (
        <p className="fine use-note">
          <Rich text={t("use.note", { commit: DATA.source_commit })} />
        </p>
      )}
    </section>
  )
}
