import { SITE } from "./site"
import type { Entry } from "./types"

export function citationBibtex(): string {
  const year = SITE.generated.slice(0, 4) || "2026"
  return `@software{formalchem${year},
  author       = {Hu, Keqin and {FormalChem Contributors}},
  title        = {${SITE.citation.title}},
  year         = {${year}},
  version      = {${SITE.citation.version}},
  url          = {${SITE.citation.url}},
  license      = {${SITE.license}},
  note         = {Lean ${SITE.lean}; catalog snapshot commit ${SITE.source_commit}}
}`
}

export function entryBibtex(entry: Entry, permalink: string): string {
  const year = SITE.generated.slice(0, 4) || "2026"
  const key = `formalchem_${entry.id.replace(/[^A-Za-z0-9]+/g, "_")}`
  const title = entry.title.replace(/[{}]/g, "")
  return `@misc{${key},
  author       = {{FormalChem Contributors}},
  title        = {${title}},
  year         = {${year}},
  howpublished = {\\url{${permalink}}},
  note         = {Kernel-verified entry ${entry.id} in FormalChem, catalog commit ${SITE.source_commit}}
}`
}
