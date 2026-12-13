import { Rich } from "../components/Rich"
import { useLang } from "../components/LangContext"
import { assumptionLedgerUrl, DATA } from "../lib/data"

export function Footer() {
  const { lang, t } = useLang()
  const ledgerHref = assumptionLedgerUrl(lang)
  const baseUrl = import.meta.env.BASE_URL

  const repoLinks = [
    { href: "https://github.com/orgs/FormalChem/repositories", key: "foot.org" },
    { href: DATA.repo, key: "foot.repo" },
    { href: `${DATA.repo}/blob/main/CONTRIBUTING.md`, key: "foot.contr" },
    { href: `${DATA.repo}/blob/main/AI-POLICY.md`, key: "foot.ai" },
    { href: `${DATA.repo}/blob/main/ROADMAP.md`, key: "foot.road" },
    ...(ledgerHref ? [{ href: ledgerHref, key: "foot.ledger" }] : []),
    ...(DATA.papers_release_url ? [{ href: DATA.papers_release_url, key: "foot.papers" }] : []),
    { href: `${DATA.repo}/blob/main/CITATION.cff`, key: "foot.cite" },
    { href: "https://github.com/FormalChem/website", key: "foot.portal" },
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
