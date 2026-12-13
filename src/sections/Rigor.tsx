import { Rich } from "../components/Rich"
import { useLang } from "../components/LangContext"
import { assumptionLedgerUrl, DATA, semanticAuditUrl } from "../lib/data"
import { fmt } from "../lib/utils"

const RULES = [1, 2, 3, 4, 5, 6] as const

export function Rigor() {
  const { lang, t } = useLang()
  const ledgerHref = assumptionLedgerUrl(lang)
  const audit = DATA.premise_audit
  const witnessedPct =
    audit && audit.structures > 0
      ? audit.witnessed === audit.structures
        ? "100%"
        : `${((audit.witnessed / audit.structures) * 100).toFixed(1)}%`
      : null

  const semAudit = DATA.semantic_audit
  const semAuditHref = semanticAuditUrl(lang)
  const community = DATA.community_docs
  const semPassingPct =
    semAudit && semAudit.tier0_total > 0
      ? semAudit.tier0_passing === semAudit.tier0_total
        ? "100%"
        : `${((semAudit.tier0_passing / semAudit.tier0_total) * 100).toFixed(1)}%`
      : null
  const hasSemSecondaryLinks = Boolean(
    community?.rubrics_url || community?.governance_url || community?.decision_making_url,
  )

  return (
    <section className="wrap section" id="standards">
      <div className="section-head">
        <h2>{t("rigor.h2")}</h2>
        <p>{t("rigor.p")}</p>
      </div>

      <div className="rules">
        {RULES.map((n) => (
          <article className="rule" key={n}>
            <h3>
              <Rich text={t(`rule.${n}.h`)} />
            </h3>
            <p>
              <Rich text={t(`rule.${n}.p`)} />
            </p>
            {n === 3 && ledgerHref && (
              <a
                className="rule-link"
                href={ledgerHref}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t("rule.3.ledger")}
                <span aria-hidden="true">↗</span>
              </a>
            )}
          </article>
        ))}
      </div>

      {audit && (
        <div className="premise-audit">
          <div className="audit-head">
            <h3>{t("rigor.audit.h3")}</h3>
            <p>
              <Rich text={t("rigor.audit.p")} />
            </p>
          </div>

          <dl className="audit-metrics">
            <div className="audit-metric">
              <dt>{t("rigor.audit.witnessed")}</dt>
              <dd>
                <strong>
                  {fmt(audit.witnessed)} / {fmt(audit.structures)}
                </strong>
                {witnessedPct && <span className="audit-sub">{witnessedPct}</span>}
              </dd>
            </div>

            <div className="audit-metric">
              <dt>{t("rigor.audit.modules")}</dt>
              <dd>
                <strong>{fmt(audit.modules)}</strong>
                <span className="audit-sub">
                  {t("rigor.audit.modulesSub", { domains: fmt(audit.domains) })}
                </span>
              </dd>
            </div>

            <div className="audit-metric">
              <dt>{t("rigor.audit.split")}</dt>
              <dd>
                <strong className="audit-split-val">
                  {t("rigor.audit.splitVal", {
                    data: fmt(audit.data_structures),
                    prop: fmt(audit.prop_structures),
                  })}
                </strong>
                <span className="audit-sub">{t("rigor.audit.splitSub")}</span>
              </dd>
            </div>

            <div className="audit-metric">
              <dt>{t("rigor.audit.shared")}</dt>
              <dd>
                <strong>{fmt(audit.shared_base_migrations)}</strong>
                <span className="audit-sub">
                  <Rich
                    text={t("rigor.audit.sharedSub", {
                      bases: fmt(audit.shared_bases.length),
                    })}
                  />
                </span>
              </dd>
            </div>
          </dl>

          <div className="audit-foot">
            {audit.shared_bases.length > 0 && (
              <div className="audit-bases">
                <span className="audit-bases-label">{t("rigor.audit.basesLabel")}</span>
                <div className="audit-base-list">
                  {audit.shared_bases.map((base) => (
                    <code className="audit-base" key={base}>
                      {base}
                    </code>
                  ))}
                </div>
              </div>
            )}

            {ledgerHref && (
              <a
                className="resource-link is-primary audit-cta"
                href={ledgerHref}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t("rigor.audit.cta")} <span aria-hidden="true">↗</span>
              </a>
            )}
          </div>
        </div>
      )}

      {semAudit && (
        <div className="premise-audit semantic-audit">
          <div className="audit-head">
            <h3>{t("rigor.sem.h3")}</h3>
            <p>
              <Rich text={t("rigor.sem.p", { commit: semAudit.audited_commit })} />
            </p>
          </div>

          <dl className="audit-metrics">
            <div className="audit-metric">
              <dt>{t("rigor.sem.passing")}</dt>
              <dd>
                <strong>
                  {fmt(semAudit.tier0_passing)} / {fmt(semAudit.tier0_total)}
                </strong>
                {semPassingPct && <span className="audit-sub">{semPassingPct}</span>}
              </dd>
            </div>

            <div className="audit-metric">
              <dt>{t("rigor.sem.verdicts")}</dt>
              <dd>
                <strong className="audit-split-val">
                  {t("rigor.sem.verdictsVal", {
                    faithful: fmt(semAudit.verified_faithful),
                    caveats: fmt(semAudit.verified_with_caveats),
                  })}
                </strong>
                <span className={semAudit.needs_revision > 0 ? "audit-sub is-warn" : "audit-sub"}>
                  {t("rigor.sem.verdictsSub", { revision: fmt(semAudit.needs_revision) })}
                </span>
              </dd>
            </div>

            <div className="audit-metric">
              <dt>{t("rigor.sem.decls")}</dt>
              <dd>
                <strong>{fmt(semAudit.declarations_audited)}</strong>
                <span className="audit-sub">
                  {t("rigor.sem.declsSub", { records: fmt(semAudit.records_total) })}
                </span>
              </dd>
            </div>

            <div className="audit-metric">
              <dt>{t("rigor.sem.snapshot")}</dt>
              <dd>
                <strong className="audit-commit-val">
                  <code>{semAudit.audited_commit}</code>
                </strong>
                <span className="audit-sub">
                  {t("rigor.sem.snapshotSub", {
                    stale: fmt(semAudit.stale),
                    pending: fmt(semAudit.pending),
                  })}
                </span>
              </dd>
            </div>
          </dl>

          {(semAuditHref || hasSemSecondaryLinks) && (
            <div className="audit-foot">
              {hasSemSecondaryLinks && (
                <div className="audit-links">
                  {community?.rubrics_url && (
                    <a
                      className="resource-link"
                      href={community.rubrics_url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {t("rigor.sem.rubrics")} <span aria-hidden="true">↗</span>
                    </a>
                  )}
                  {community?.governance_url && (
                    <a
                      className="resource-link"
                      href={community.governance_url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {t("rigor.sem.governance")} <span aria-hidden="true">↗</span>
                    </a>
                  )}
                  {community?.decision_making_url && (
                    <a
                      className="resource-link"
                      href={community.decision_making_url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {t("rigor.sem.decisions")} <span aria-hidden="true">↗</span>
                    </a>
                  )}
                </div>
              )}

              {semAuditHref && (
                <a
                  className="resource-link is-primary audit-cta"
                  href={semAuditHref}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t("rigor.sem.cta")} <span aria-hidden="true">↗</span>
                </a>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
