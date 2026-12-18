import * as React from "react"
import { useLang, labelOf } from "../components/LangContext"
import { DATA, SHOW_OPEN_CONJECTURES } from "../lib/data"
import { claimURL, conjectureURL, RESEARCH_REPO } from "../lib/issue"
import { prose } from "../lib/tex"
import type { Conjecture, Lang } from "../lib/types"

type Card = {
  title: string
  title_zh?: string
  body: string
  body_zh?: string
  domains: string[]
  label: string
  claim: string
  id?: string
}

function domainLabel(name: string, lang: Lang): string {
  const d =
    DATA.domains.find((x) => x.name === name) ??
    DATA.catalog.domains.find((x) => x.name === name)
  return labelOf(d, lang) || name
}

// The status label under a card ("candidate", "statement_audited") is a raw
// library value; Chinese gets a reading, with an unmapped value left as-is.
const LABEL_ZH: Record<string, string> = {
  candidate: "候选",
  statement_audited: "陈述已审计",
  hashed: "已锁定哈希",
  locked: "已锁定",
}
function labelTag(label: string, lang: Lang): string {
  return lang === "zh" ? (LABEL_ZH[label] ?? label) : label
}

function ConjectureCard({ card }: { card: Card }) {
  const { lang, t } = useLang()
  const [open, setOpen] = React.useState(false)
  const title = lang === "zh" && card.title_zh ? card.title_zh : card.title
  const body = lang === "zh" && card.body_zh ? card.body_zh : card.body

  return (
    <article className="conj">
      <div className="conj-top">
        <span className="domain-tag">{card.domains.map((d) => domainLabel(d, lang)).join(" · ")}</span>
        <span className="label-tag">{labelTag(card.label, lang)}</span>
      </div>
      <h3>{prose(title)}</h3>
      {/* Some audited entries carry no notes in the library file. Printing an
          empty paragraph plus a "read the statement" toggle that expands to
          nothing is worse than printing only the title. */}
      {body.trim() && (
        <>
          <p className={open ? undefined : "clamp"}>{prose(body)}</p>
          <button
            className="body-more"
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? t("conj.collapse") : t("conj.read")}
          </button>
        </>
      )}
      <a className="claim" href={card.claim} target="_blank" rel="noopener">
        {t("conj.claim")}
      </a>
    </article>
  )
}

export function Conjectures() {
  const { t } = useLang()

  if (!SHOW_OPEN_CONJECTURES) return null

  // Open problems arrive from two places: the curated backlog in the library's
  // Conjectures/README.md, and statement-audited entries in formalization.yaml.
  // Proved conjectures are ground, not problems, and stay out of this section.
  const allEntries = [...DATA.entries, ...(DATA.research_entries ?? [])]
  const fromCatalog: Card[] = allEntries
    .filter((e) => e.board === "conjectures")
    .map((e) => ({
      title: e.title,
      title_zh: e.title_zh,
      body: e.notes || "",
      body_zh: e.notes_zh,
      domains: [e.domain],
      label: e.status,
      claim: claimURL(e, e.source_repo === "formalchem-research" ? RESEARCH_REPO : undefined),
      id: e.id,
    }))

  const backlog: Card[] = (DATA.conjectures || []).map((c: Conjecture) => ({
    title: c.title,
    title_zh: c.title_zh,
    body: c.body,
    body_zh: c.body_zh,
    domains: c.domains?.length ? c.domains : [c.domain],
    label: c.label,
    claim: conjectureURL(
      c,
      c.source_repo === "formalchem-research" ? RESEARCH_REPO : undefined,
    ),
  }))

  // Two evidence levels, kept apart on purpose: a statement written in Lean and
  // passed a semantic audit is not the same artefact as a candidate noted from
  // the literature. Mixing them would overstate the weaker one.
  const isAudited = (label: string) => /audited|hashed|locked/i.test(label || "")
  const audited = [...fromCatalog, ...backlog.filter((c) => isAudited(c.label))]
  const candidates = backlog.filter((c) => !isAudited(c.label))

  const blocks = [
    { id: "audited", list: audited, h: "conj.audited.h", note: "conj.audited.note" },
    { id: "candidates", list: candidates, h: "conj.candidates.h", note: "conj.candidates.note" },
  ].filter((b) => b.list.length > 0)

  if (!blocks.length) return null

  return (
    <section className="wrap section" id="conjectures">
      <div className="section-head">
        <h2>{t("conj.h2")}</h2>
        <p>{t("conj.p")}</p>
      </div>

      <div className="conj-blocks">
        {blocks.map((block) => (
          <section className="conj-block" data-block={block.id} key={block.id}>
            <h3 className="conj-block-h">
              {t(block.h)}
              <span className="n">{block.list.length}</span>
            </h3>
            <p className="conj-block-note">{t(block.note)}</p>
            <div className="conj-grid">
              {block.list.map((card) => (
                <ConjectureCard card={card} key={card.id ?? card.title} />
              ))}
            </div>
          </section>
        ))}
      </div>

      <p className="conj-foot">
        <span dangerouslySetInnerHTML={{ __html: t("conj.foot") }} />
      </p>
    </section>
  )
}
