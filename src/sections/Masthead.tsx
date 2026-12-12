import { useLang } from "../components/LangContext"
import { CopyButton } from "../components/CopyButton"
import { ButtonLink } from "../components/ui/button"
import { AGENT_PROMPT } from "../lib/agentPrompt"
import { DATA } from "../lib/data"

const NAV = [
  { href: "#progress", key: "nav.progress" },
  { href: "#catalog", key: "nav.catalog" },
  { href: "#conjectures", key: "nav.conjectures" },
  { href: "#papers", key: "nav.papers" },
  { href: "#ecosystem", key: "nav.ecosystem" },
  { href: "#join", key: "nav.join" },
  { href: "#standards", key: "nav.rigor" },
]

export function Masthead() {
  const { lang, t, setLang } = useLang()

  return (
    <header className="masthead">
      <div className="wrap masthead-inner">
        <a className="wordmark" href="#top" aria-label={t("aria.home")}>
          <svg className="glyph" viewBox="0 0 32 32" aria-hidden="true">
            <circle cx="16" cy="16" r="12.5" fill="none" stroke="currentColor" strokeWidth="2" />
            <path d="M6.5 13.5h19M6.5 18.5h19M16 3.5v25" stroke="currentColor" strokeWidth="1.2" opacity=".55" />
            <circle cx="16" cy="16" r="3.4" fill="currentColor" />
          </svg>
          <span>{DATA.project}</span>
        </a>

        <nav className="nav" aria-label={t("aria.sections")}>
          {NAV.map((item) => (
            <a key={item.href} href={item.href}>
              {t(item.key)}
            </a>
          ))}
        </nav>

        <div className="masthead-actions">
          <button
            className="btn btn-quiet"
            type="button"
            aria-label={lang === "en" ? "Switch to Chinese" : "切换到英文"}
            onClick={() => setLang(lang === "en" ? "zh" : "en")}
          >
            {t("mast.lang")}
          </button>
          <ButtonLink
            variant="quiet"
            className="gh"
            href="https://github.com/FormalChem"
            target="_blank"
            rel="noopener noreferrer"
          >
            {t("mast.github")} <span aria-hidden="true">↗</span>
          </ButtonLink>
          <CopyButton variant="solid" value={AGENT_PROMPT} label={t("mast.copy")} />
        </div>
      </div>
    </header>
  )
}
