import * as React from "react"
import { useLang } from "../components/LangContext"
import { CopyButton } from "../components/CopyButton"
import { ButtonLink } from "../components/ui/button"
import { AGENT_PROMPT } from "../lib/agentPrompt"
import { DATA, hasOpenConjecturesContent, hasPapersContent } from "../lib/data"

type NavItem = { href: string; key: string }
type NavGroup = { id: string; key: string; items: readonly NavItem[] }

const HAS_EXAMPLES = (DATA.examples?.length ?? 0) > 0
const HAS_GROWTH = (DATA.growth?.length ?? 0) >= 2
const HAS_CONJECTURES = hasOpenConjecturesContent()
const HAS_PAPERS = hasPapersContent()

const NAV_GROUPS: readonly NavGroup[] = [
  {
    id: "library",
    key: "nav.group.library",
    items: [
      { href: "#progress", key: "nav.progress" },
      ...(HAS_EXAMPLES ? [{ href: "#examples", key: "nav.examples" }] : []),
      { href: "#catalog", key: "nav.catalog" },
      ...(HAS_CONJECTURES ? [{ href: "#conjectures", key: "nav.conjectures" }] : []),
      ...(HAS_PAPERS ? [{ href: "#papers", key: "nav.papers" }] : []),
    ],
  },
  {
    id: "use",
    key: "nav.group.use",
    items: [
      { href: "#use", key: "nav.use" },
      { href: "#join", key: "nav.join" },
      { href: "#standards", key: "nav.rigor" },
    ],
  },
  {
    id: "project",
    key: "nav.group.project",
    items: [
      ...(HAS_GROWTH ? [{ href: "#growth", key: "nav.growth" }] : []),
      { href: "#ecosystem", key: "nav.ecosystem" },
      { href: "#activity", key: "nav.activity" },
    ],
  },
]

export function Masthead() {
  const { lang, t, setLang } = useLang()
  const [openMenu, setOpenMenu] = React.useState<string | null>(null)
  const [mobileOpen, setMobileOpen] = React.useState(false)
  const headerRef = React.useRef<HTMLElement | null>(null)
  const triggerRefs = React.useRef<Record<string, HTMLButtonElement | null>>({})
  const mobileBtnRef = React.useRef<HTMLButtonElement | null>(null)

  React.useEffect(() => {
    if (!openMenu && !mobileOpen) return

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null
      if (headerRef.current && target && !headerRef.current.contains(target)) {
        setOpenMenu(null)
        setMobileOpen(false)
      }
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      if (openMenu) {
        const activeId = openMenu
        setOpenMenu(null)
        triggerRefs.current[activeId]?.focus()
      } else if (mobileOpen) {
        setMobileOpen(false)
        mobileBtnRef.current?.focus()
      }
    }

    const mq = window.matchMedia("(min-width: 861px)")
    const onMqChange = () => {
      setOpenMenu(null)
      setMobileOpen(false)
    }

    document.addEventListener("pointerdown", onPointerDown)
    document.addEventListener("keydown", onKeyDown)
    mq.addEventListener("change", onMqChange)
    return () => {
      document.removeEventListener("pointerdown", onPointerDown)
      document.removeEventListener("keydown", onKeyDown)
      mq.removeEventListener("change", onMqChange)
    }
  }, [openMenu, mobileOpen])

  const closeAll = () => {
    setOpenMenu(null)
    setMobileOpen(false)
  }

  const handleHeaderBlur = (e: React.FocusEvent<HTMLElement>) => {
    const next = e.relatedTarget as Node | null
    if (headerRef.current && next && !headerRef.current.contains(next)) {
      closeAll()
    }
  }

  return (
    <header className="masthead" ref={headerRef} onBlur={handleHeaderBlur}>
      <div className="wrap masthead-inner">
        <a className="wordmark" href="#top" aria-label={t("aria.home")} onClick={closeAll}>
          <svg className="glyph" viewBox="0 0 32 32" aria-hidden="true">
            <circle cx="16" cy="16" r="12.5" fill="none" stroke="currentColor" strokeWidth="2" />
            <path d="M6.5 13.5h19M6.5 18.5h19M16 3.5v25" stroke="currentColor" strokeWidth="1.2" opacity=".55" />
            <circle cx="16" cy="16" r="3.4" fill="currentColor" />
          </svg>
          <span>{DATA.project}</span>
        </a>

        <nav className="nav" aria-label={t("aria.sections")}>
          {NAV_GROUPS.map((group) => {
            const isOpen = openMenu === group.id
            const menuId = `nav-menu-${group.id}`
            return (
              <div className="nav-group" key={group.id}>
                <button
                  ref={(el) => {
                    triggerRefs.current[group.id] = el
                  }}
                  type="button"
                  className="nav-trigger"
                  aria-expanded={isOpen}
                  aria-controls={isOpen ? menuId : undefined}
                  onClick={() => setOpenMenu((prev) => (prev === group.id ? null : group.id))}
                >
                  <span>{t(group.key)}</span>
                  <svg className="nav-caret" viewBox="0 0 12 12" aria-hidden="true">
                    <path
                      d="M3 4.5 6 7.5 9 4.5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>

                {isOpen && (
                  <div className="nav-menu" id={menuId}>
                    {group.items.map((item) => (
                      <a key={item.href} href={item.href} onClick={closeAll}>
                        {t(item.key)}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )
          })}

          <a className="nav-direct" href="#faq" onClick={closeAll}>
            {t("nav.faq")}
          </a>
        </nav>

        <div className="masthead-actions">
          <button
            ref={mobileBtnRef}
            className="btn btn-quiet mobile-menu-btn"
            type="button"
            aria-expanded={mobileOpen}
            aria-controls={mobileOpen ? "mobile-nav" : undefined}
            onClick={() => {
              setOpenMenu(null)
              setMobileOpen((prev) => !prev)
            }}
          >
            {t("nav.menu")}
            <svg className="nav-caret" viewBox="0 0 12 12" aria-hidden="true">
              <path
                d="M3 4.5 6 7.5 9 4.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>

          <button
            className="btn btn-quiet"
            type="button"
            aria-label={lang === "en" ? "Switch to Chinese" : "切换到英文"}
            onClick={() => {
              closeAll()
              setLang(lang === "en" ? "zh" : "en")
            }}
          >
            {t("mast.lang")}
          </button>
          <ButtonLink
            variant="quiet"
            className="gh"
            href="https://github.com/FormalChem"
            target="_blank"
            rel="noopener noreferrer"
            onClick={closeAll}
          >
            {t("mast.github")} <span aria-hidden="true">↗</span>
          </ButtonLink>
          <CopyButton
            variant="solid"
            className="mast-copy"
            value={AGENT_PROMPT}
            label={t("mast.copy")}
          />
        </div>
      </div>

      {mobileOpen && (
        <nav className="mobile-nav" id="mobile-nav" aria-label={t("aria.sections")}>
          <div className="wrap mobile-nav-inner">
            {NAV_GROUPS.map((group) => (
              <div className="mobile-nav-group" key={group.id}>
                <p className="mobile-nav-heading">{t(group.key)}</p>
                <div className="mobile-nav-links">
                  {group.items.map((item) => (
                    <a key={item.href} href={item.href} onClick={closeAll}>
                      {t(item.key)}
                    </a>
                  ))}
                </div>
              </div>
            ))}
            <div className="mobile-nav-foot">
              <a className="mobile-nav-faq" href="#faq" onClick={closeAll}>
                {t("nav.faq")}
              </a>
              <a
                className="mobile-nav-gh"
                href="https://github.com/FormalChem"
                target="_blank"
                rel="noopener noreferrer"
                onClick={closeAll}
              >
                {t("mast.github")} <span aria-hidden="true">↗</span>
              </a>
              <CopyButton
                variant="solid"
                className="mobile-nav-copy"
                value={AGENT_PROMPT}
                label={t("mast.copy")}
              />
            </div>
          </div>
        </nav>
      )}
    </header>
  )
}
