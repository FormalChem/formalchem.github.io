import { Rich } from "../components/Rich"
import { CopyButton } from "../components/CopyButton"
import { useLang } from "../components/LangContext"
import { AGENT_PROMPT, QUICKSTART } from "../lib/agentPrompt"
import { DATA, gettingStartedUrl } from "../lib/data"

const STEPS = [1, 2, 3, 4] as const

export function Join() {
  const { lang, t } = useLang()
  const gettingStartedHref = gettingStartedUrl(lang)
  const community = DATA.community_docs
  const hasGuideLinks = Boolean(
    gettingStartedHref || community?.roadmap_dir_url || community?.rubrics_url,
  )

  return (
    <section className="band" id="join">
      <div className="wrap">
        <div className="section-head">
          <h2>{t("join.h2")}</h2>
          <p>
            <Rich text={t("join.p")} />
          </p>
        </div>

        <div className="join-grid">
          <div className="join-col">
            <h3 className="col-title">{t("join.run")}</h3>
            <pre className="code">
              <code>{QUICKSTART}</code>
            </pre>
            <CopyButton variant="quiet" value={QUICKSTART} label={t("join.copyCommands")} />
            <p className="fine">
              <Rich text={t("join.fine1")} />
            </p>
          </div>

          <div className="join-col">
            <h3 className="col-title">{t("join.agent")}</h3>
            <p className="fine">{t("join.agentNote")}</p>
            <pre className="code prompt" aria-label={t("join.promptLabel")}>
              <code>{AGENT_PROMPT}</code>
            </pre>
            <CopyButton variant="solid" value={AGENT_PROMPT} label={t("join.copyPrompt")} />
          </div>
        </div>

        <div className="join-steps">
          {STEPS.map((n) => (
            <div className="join-step" key={n}>
              <h4>
                <Rich text={t(`join.step${n}`)} />
              </h4>
              <p>
                <Rich text={t(`join.step${n}p`)} />
              </p>
            </div>
          ))}
        </div>

        {hasGuideLinks && (
          <div className="join-links">
            <span className="join-links-label">{t("join.links.label")}</span>
            <div className="join-links-list">
              {gettingStartedHref && (
                <a
                  className="resource-link is-primary"
                  href={gettingStartedHref}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t("join.links.gettingStarted")} <span aria-hidden="true">↗</span>
                </a>
              )}
              {community?.roadmap_dir_url && (
                <a
                  className="resource-link"
                  href={community.roadmap_dir_url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t("join.links.roadmapDir")} <span aria-hidden="true">↗</span>
                </a>
              )}
              {community?.rubrics_url && (
                <a
                  className="resource-link"
                  href={community.rubrics_url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t("join.links.rubrics")} <span aria-hidden="true">↗</span>
                </a>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
