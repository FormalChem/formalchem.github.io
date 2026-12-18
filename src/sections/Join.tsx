import { Rich } from "../components/Rich"
import { CopyButton } from "../components/CopyButton"
import { useLang } from "../components/LangContext"
import { AGENT_PROMPT, QUICKSTART, WORKER_QUICKSTART } from "../lib/agentPrompt"
import { DATA, gettingStartedUrl, repoBlobUrl } from "../lib/data"

const STEPS = [1, 2, 3, 4] as const

export function Join() {
  const { lang, t } = useLang()
  const gettingStartedHref = gettingStartedUrl(lang)
  const community = DATA.community_docs
  const openTasks = DATA.open_tasks ?? []
  const openTasksHref = repoBlobUrl("roadmap/open_tasks.yaml")
  const coordinationHref = repoBlobUrl("COORDINATION.md")
  const hasGuideLinks = Boolean(
    gettingStartedHref ||
      community?.roadmap_dir_url ||
      community?.rubrics_url ||
      coordinationHref ||
      openTasksHref,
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

        <div className="join-grid">
          <div className="join-col">
            <h3 className="col-title">{t("join.worker")}</h3>
            <p className="fine">
              <Rich text={t("join.workerNote")} />
            </p>
            <pre className="code">
              <code>{WORKER_QUICKSTART}</code>
            </pre>
            <CopyButton variant="quiet" value={WORKER_QUICKSTART} label={t("join.copyCommands")} />
          </div>

          <div className="join-col">
            <h3 className="col-title">{t("join.tasks.title", { n: openTasks.length })}</h3>
            {openTasks.length > 0 ? (
              <>
                <ul className="join-tasks-list">
                  {openTasks.slice(0, 6).map((task) => (
                    <li key={task.id}>
                      <span className="join-task-id">{task.id}</span>{" "}
                      <span className="join-task-title">{task.title}</span>
                      {task.difficulty && (
                        <span className="join-task-diff"> · {task.difficulty}</span>
                      )}
                      {task.issue_url && (
                        <a
                          className="join-task-claim"
                          href={task.issue_url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {" "}
                          · {t("join.tasks.claimOnGithub")}
                          {task.issue_number ? ` #${task.issue_number}` : ""}{" "}
                          <span aria-hidden="true">↗</span>
                        </a>
                      )}
                      <span className="join-task-claim">
                        {" "}
                        · <code>formalchem claim acquire {task.id}</code>
                      </span>
                    </li>
                  ))}
                </ul>
                {openTasksHref && (
                  <a
                    className="resource-link"
                    href={openTasksHref}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {t("join.tasks.more")} <span aria-hidden="true">↗</span>
                  </a>
                )}
              </>
            ) : (
              <p className="fine">{t("join.tasks.empty")}</p>
            )}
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
              {coordinationHref && (
                <a
                  className="resource-link"
                  href={coordinationHref}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t("join.links.coordination")} <span aria-hidden="true">↗</span>
                </a>
              )}
              {openTasksHref && (
                <a
                  className="resource-link"
                  href={openTasksHref}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t("join.links.openTasks")} <span aria-hidden="true">↗</span>
                </a>
              )}
              <a
                className="resource-link"
                href="https://github.com/FormalChem/FormalChem/tree/main/tools/worker"
                target="_blank"
                rel="noopener noreferrer"
              >
                {t("join.links.worker")} <span aria-hidden="true">↗</span>
              </a>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
