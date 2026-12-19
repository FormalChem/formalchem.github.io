export type AtlasStats = {
  nodes: number
  edges: number
  cross_domain_edges: number
  papers: number
  conjectures: number
  tasks: number
  theorems: number
  audit_coverage: number | null
  source_commit: string
  chemlib_rev: string | null
  generated: string
}

export type AtlasSector = {
  id: string
  cx: number
  cy: number
  r: number
}

export type AtlasGalaxy = {
  name: string
  label: string
  label_zh: string
  monogram: string
  kind: string
  entries: number
  theorems: number
  group: string
  r: number
  chemlib_entries: number
  formalchem_entries: number
  faithful: number
  caveats: number
  x: number
  y: number
}

export type AtlasDeclBlock = {
  m: string
  n: string[]
}

export type AtlasNode = {
  id: string
  title: string
  title_zh: string | null
  domain: string
  repo: string
  theorems: number
  depth: string | null
  verdict: string
  url: string
  path: string
  caveats_count: number
  has_pdf: boolean
  pdf_url: string | null
  doi_url: string | null
  in_deg: number
  out_deg: number
  decls: AtlasDeclBlock[]
  group: string
  x: number
  y: number
}

/** [upstreamIndex, downstreamIndex, isCrossDomain] */
export type AtlasEdge = [number, number, number]

export type AtlasPaper = {
  id: string
  title: string
  title_zh: string | null
  domain: string
  pdf_url: string | null
  doi_url: string | null
  derivation_url: string | null
  theorems: number
  entry_id: string
  pages: number | null
  x: number
  y: number
}

export type AtlasConjecture = {
  id: string
  title: string
  title_zh: string | null
  domain: string
  body: string
  body_zh: string | null
  repo_url: string
  x: number
  y: number
}

export type AtlasTask = {
  id: string
  title: string
  domain: string
  difficulty: string
  issue_number: number | null
  issue_url: string | null
  mapped_domain: string
  x: number
  y: number
}

export type AtlasData = {
  stats: AtlasStats
  sectors: AtlasSector[]
  galaxies: AtlasGalaxy[]
  nodes: AtlasNode[]
  edges: AtlasEdge[]
  papers: AtlasPaper[]
  conjectures: AtlasConjecture[]
  tasks: AtlasTask[]
}

export type AtlasTheme = "dark" | "light"

export type Selection =
  | { type: "galaxy"; id: string }
  | { type: "node"; id: string }
  | { type: "planet"; id: string; fqn: string }
  | { type: "paper"; id: string }
  | { type: "conjecture"; id: string }
  | { type: "task"; id: string }

export type Hover =
  | { type: "galaxy"; index: number; sx: number; sy: number }
  | { type: "node"; index: number; sx: number; sy: number }
  | { type: "planet"; nodeIndex: number; fqn: string; sx: number; sy: number }
  | { type: "paper"; index: number; sx: number; sy: number }
  | { type: "conjecture"; index: number; sx: number; sy: number }
  | { type: "task"; index: number; sx: number; sy: number }
  | { type: "pr"; index: number; sx: number; sy: number }

export type PrInfo = {
  number: number
  title: string
  url: string
  author: string
  branch: string
}

export type Camera = {
  cx: number
  cy: number
  zoom: number
}

export type DeclMap = Record<string, string>

export type PlanetPos = {
  fqn: string
  name: string
  module: string
  moduleIndex: number
  angle: number
  ring: number
  ringRadius: number
  index: number
}
