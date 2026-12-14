import { Rich } from "../components/Rich"
import { useLang } from "../components/LangContext"
import { assumptionLedgerUrl, DATA, semanticAuditUrl, SHOW_COMPANION_PAPERS } from "../lib/data"

export function Footer() {
  const { lang, t } = useLang()
  const ledgerHref = assumptionLedgerUrl(lang)
  const semAuditHref = semanticAuditUrl(lang)
  const community = DATA.community_docs
  const baseUrl = import.meta.env.BASE_URL

  const repoLinks = [
    { href: "https://github.com/orgs/FormalChem/repositories", key: "foot.org" },
    { href: DATA.repo, key: "foot.repo" },
    ...(community?.contributing_url
      ? [{ href: community.contributing_url, key: "foot.contr" }]
      : []),
    ...(community?.ai_policy_url
      ? [{ href: community.ai_policy_url, key: "foot.ai" }]
      : []),
    ...(community?.roadmap_url
      ? [{ href: community.roadmap_url, key: "foot.road" }]
      : []),
    ...(community?.roadmap_dir_url
      ? [{ href: community.roadmap_dir_url, key: "foot.roadmapDir" }]
      : []),
    ...(ledgerHref ? [{ href: ledgerHref, key: "foot.ledger" }] : []),
    ...(semAuditHref ? [{ href: semAuditHref, key: "foot.semAudit" }] : []),
    ...(community?.rubrics_url ? [{ href: community.rubrics_url, key: "foot.rubrics" }] : []),
    ...(community?.governance_url
      ? [{ href: community.governance_url, key: "foot.governance" }]
      : []),
    ...(community?.decision_making_url
      ? [{ href: community.decision_making_url, key: "foot.decisions" }]
      : []),
    ...(SHOW_COMPANION_PAPERS && DATA.papers_release_url
      ? [{ href: DATA.papers_release_url, key: "foot.papers" }]
      : []),
    ...(community?.citation_url
      ? [{ href: community.citation_url, key: "foot.cite" }]
      : []),
    { href: "https://github.com/FormalChem/formalchem.github.io", key: "foot.portal" },
  ]

  return (
    <footer className="footer">
      <div className="wrap footer-inner">
        <div className="footer-brand">
          <strong>{DATA.project}</strong>
          <p>{t("foot.tag")}</p>
        </div>
        <nav className="footer-nav" aria-label={t("aria.repoLinks")}>
          {repoLinks.map((link) => (
            <a key={link.key} href={link.href} target="_blank" rel="noopener noreferrer">
              {t(link.key)}
            </a>
          ))}
        </nav>
      </div>

      <div className="wrap footer-data">
        <span className="footer-data-label">{t("foot.dataLabel")}</span>
        <div className="footer-data-links">
          <a
            href={`${baseUrl}data/library-summary.json`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <code>library-summary.json</code> <span aria-hidden="true">↗</span>
          </a>
          <a
            href={`${baseUrl}data/growth.json`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <code>growth.json</code> <span aria-hidden="true">↗</span>
          </a>
        </div>
      </div>

      <div className="wrap footer-fine">
        <span>
          <Rich text={t("foot.fine1", { commit: DATA.source_commit })} />
        </span>
        <span>{t("foot.fine2")}</span>
      </div>
    </footer>
  )
}
