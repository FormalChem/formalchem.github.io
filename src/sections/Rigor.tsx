import { Rich } from "../components/Rich"
import { useLang } from "../components/LangContext"
import { assumptionLedgerUrl, DATA, semanticAuditUrl } from "../lib/data"
import { DEPTH_KEY, DEPTH_ORDER, resolveDepthCounts } from "../lib/depth"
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
  const semCoveragePct =
    semAudit && semAudit.catalog_total > 0
      ? semAudit.entries_audited === semAudit.catalog_total
        ? "100%"
        : `${((semAudit.entries_audited / semAudit.catalog_total) * 100).toFixed(1)}%`
      : null
  const semPassingPct =
    semAudit && semAudit.entries_audited > 0
      ? semAudit.entries_passing === semAudit.entries_audited
        ? "100%"
        : `${((semAudit.entries_passing / semAudit.entries_audited) * 100).toFixed(1)}%`
      : null
  const hasSemSecondaryLinks = Boolean(
    community?.rubrics_url || community?.governance_url || community?.decision_making_url,
  )

  const depthCounts = resolveDepthCounts(DATA.derivation_depth_counts, DATA.entries)
  const depthTotal = depthCounts
    ? DEPTH_ORDER.reduce((sum, key) => sum + (depthCounts[key] ?? 0), 0)
    : 0
  const rawFingerprints = DATA.statement_fingerprints
  const fingerprints =
    rawFingerprints &&
    typeof rawFingerprints === "object" &&
    typeof rawFingerprints.count === "number" &&
    Number.isFinite(rawFingerprints.count) &&
    rawFingerprints.count > 0 &&
    typeof rawFingerprints.format === "string" &&
    rawFingerprints.format.length > 0
      ? rawFingerprints
      : null
  const rawExpert = DATA.expert_review as
    | { total_targets?: unknown; reviewed?: unknown; queued?: unknown; assigned?: unknown }
    | undefined
  const isNonNegative = (v: unknown): v is number =>
    typeof v === "number" && Number.isFinite(v) && v >= 0
  const expertReview =
    rawExpert &&
    typeof rawExpert === "object" &&
    typeof rawExpert.total_targets === "number" &&
    Number.isFinite(rawExpert.total_targets) &&
    rawExpert.total_targets > 0 &&
    isNonNegative(rawExpert.reviewed) &&
    isNonNegative(rawExpert.queued)
      ? {
          total_targets: rawExpert.total_targets,
          reviewed: rawExpert.reviewed,
          queued: rawExpert.queued,
          assigned: isNonNegative(rawExpert.assigned) ? rawExpert.assigned : 0,
        }
      : null
  const auditedEntries = DATA.entries.filter((e) => Boolean(e.semantic_audit)).length
  const schemaV2Count = DATA.entries.filter(
    (e) => e.semantic_audit?.audit_schema_version === 2,
  ).length
  const showDepth = Boolean(depthCounts && depthTotal > 0)
  const showFingerprints = Boolean(fingerprints)
  const showSchemaV2 = schemaV2Count > 0
  const showExpertReview = Boolean(expertReview)
  const hasEvidence = showDepth || showFingerprints || showSchemaV2 || showExpertReview
  const evidenceParts: string[] = []
  if (showDepth) evidenceParts.push(t("rigor.evidence.pDepth"))
  if (showFingerprints) evidenceParts.push(t("rigor.evidence.pFingerprints"))
  if (showSchemaV2) evidenceParts.push(t("rigor.evidence.pSchemaV2"))
  if (showExpertReview) evidenceParts.push(t("rigor.evidence.pExpert"))
  const evidenceIntro = evidenceParts.length
    ? t("rigor.evidence.pLead") +
      (lang === "zh"
        ? evidenceParts.length === 1
          ? evidenceParts[0]
          : `${evidenceParts.slice(0, -1).join("、")}以及${evidenceParts[evidenceParts.length - 1]}`
        : evidenceParts.length === 1
          ? evidenceParts[0]
          : `${evidenceParts.slice(0, -1).join(", ")} and ${evidenceParts[evidenceParts.length - 1]}`)
    : ""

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
              <dt>
                {t(semAudit.scope === "repository" ? "rigor.sem.audited" : "rigor.sem.auditedTier0")}
              </dt>
              <dd>
                <strong>
                  {fmt(semAudit.entries_audited)} / {fmt(semAudit.catalog_total)}
                </strong>
                {semCoveragePct && (
                  <span className="audit-sub">
                    {semAudit.baseline_passing !== undefined &&
                    semAudit.baseline_total !== undefined
                      ? t("rigor.sem.auditedSubBaseline", {
                          pct: semCoveragePct,
                          passing: fmt(semAudit.baseline_passing),
                          total: fmt(semAudit.baseline_total),
                        })
                      : semCoveragePct}
                  </span>
                )}
              </dd>
            </div>

            <div className="audit-metric">
              <dt>{t("rigor.sem.passing")}</dt>
              <dd>
                <strong>
                  {semAudit.entries_audited > 0
                    ? `${fmt(semAudit.entries_passing)} / ${fmt(semAudit.entries_audited)}`
                    : "—"}
                </strong>
                <span className={semAudit.needs_revision > 0 ? "audit-sub is-warn" : "audit-sub"}>
                  {semPassingPct
                    ? t("rigor.sem.passingSub", {
                        pct: semPassingPct,
                        faithful: fmt(semAudit.verified_faithful),
                        caveats: fmt(semAudit.verified_with_caveats),
                        revision: fmt(semAudit.needs_revision),
                      })
                    : t("rigor.sem.passingSubNoPct", {
                        faithful: fmt(semAudit.verified_faithful),
                        caveats: fmt(semAudit.verified_with_caveats),
                        revision: fmt(semAudit.needs_revision),
                      })}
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

      {hasEvidence && (
        <div className="premise-audit evidence-audit">
          <div className="audit-head">
            <h3>{t("rigor.evidence.h3")}</h3>
            {evidenceIntro && (
              <p>
                <Rich text={evidenceIntro} />
              </p>
            )}
          </div>

          {showDepth && depthCounts && (
            <div className="depth-panel">
              <h4 className="evidence-subhead">{t("rigor.depth.h4")}</h4>
              <p className="evidence-note">
                {t("rigor.depth.note", { total: fmt(depthTotal) })}
              </p>
              <ul className="depth-list">
                {DEPTH_ORDER.map((depth) => {
                  const key = DEPTH_KEY[depth]
                  const count = depthCounts[depth] ?? 0
                  const pct = depthTotal > 0 ? (count / depthTotal) * 100 : 0
                  return (
                    <li key={depth} title={t(`depth.${key}.full`)}>
                      <span className="depth-code">{key}</span>
                      <span className="depth-name">{t(`depth.${key}.name`)}</span>
                      <span className="depth-bar" aria-hidden="true">
                        <i style={{ width: `${pct}%` }} />
                      </span>
                      <span className="depth-count">{fmt(count)}</span>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}

          {(showFingerprints || showSchemaV2 || showExpertReview) && (
            <dl className="audit-metrics evidence-metrics">
              {fingerprints && (
                <div className="audit-metric">
                  <dt>{t("rigor.evidence.fingerprints")}</dt>
                  <dd>
                    <strong>{fmt(fingerprints.count)}</strong>
                    <span className="audit-sub">
                      <Rich
                        text={t("rigor.evidence.fingerprintsSub", {
                          format: fingerprints.format,
                        })}
                      />
                    </span>
                  </dd>
                </div>
              )}

              {showSchemaV2 && (
                <div className="audit-metric">
                  <dt>{t("rigor.evidence.schemaV2")}</dt>
                  <dd>
                    <strong>{fmt(schemaV2Count)}</strong>
                    <span className="audit-sub">
                      {t("rigor.evidence.schemaV2Sub", { audited: fmt(auditedEntries) })}
                    </span>
                  </dd>
                </div>
              )}

              {expertReview && (
                <div className="audit-metric">
                  <dt>{t("rigor.evidence.expert")}</dt>
                  <dd>
                    <strong>
                      {fmt(expertReview.reviewed)} / {fmt(expertReview.total_targets)}
                    </strong>
                    <span className="audit-sub">
                      {t("rigor.evidence.expertSub", {
                        queued: fmt(expertReview.queued),
                        assigned:
                          expertReview.assigned > 0
                            ? t("rigor.evidence.expertAssigned", {
                                assigned: fmt(expertReview.assigned),
                              })
                            : "",
                      })}
                    </span>
                  </dd>
                </div>
              )}
            </dl>
          )}

          {expertReview && (
            <p className="evidence-note evidence-expert-note">
              {t("rigor.evidence.expertNote")}
            </p>
          )}
        </div>
      )}
    </section>
  )
}
