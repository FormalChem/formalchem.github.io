export type Domain = {
  name: string
  label: string
  label_zh: string
  scope: string
  scope_zh: string
  monogram: string
  kind: "scientific" | "infrastructure"
  entries: number
  theorems: number
  state: "live" | "open"
}

export type Group = {
  id: string
  members: string[]
  domains: number
  theorems: number
  entries: number
  live: number
}

export type Declaration = { module: string; declarations: string[] }

export type DerivationDepth =
  | "L0_mathematical_foundation"
  | "L1_constitutive"
  | "L2_reduced_derivation"
  | "L3_first_principles"

export interface EntrySemanticAudit {
  record_id: string
  verdict: string
  derived_status: string
  audited_commit: string
  audit_schema_version?: 1 | 2
  caveats?: string[]
  provenance?: {
    independent_of_author: true
    review_commit: string
  }
}

export type Entry = {
  id: string
  title: string
  title_zh?: string
  domain: string
  kind: string
  tier?: string
  source_repo?: "chemlib" | "formalchem" | "formalchem-research"
  semantic_audit?: EntrySemanticAudit
  derivation_depth?: DerivationDepth
  primary_theorem?: string
  rationale?: string
  caveats?: string[]
  path: string
  status: string
  axioms: string | null
  notes: string
  notes_zh?: string
  proved: boolean
  board: string
  theorems: number
  declarations: Declaration[]
  url?: string
  paper_pdf_url?: string
  in_tree_pdf_url?: string
  paper_pages?: number
  paper_tex_url?: string
  paper_doi?: string
  paper_doi_url?: string
  derivation_url?: string
  suite_readme_url?: string
  suite_readme_zh_url?: string
}

export interface OpenTask {
  id: string
  issue_number?: number
  issue_url?: string
  title: string
  domain: string
  difficulty: string
  target_files: string[]
  acceptance_command: string
  labels: string[]
  suggested_body: string
}

export interface ResearchCompanionSummary {
  schema_version: 1
  repo: "FormalChem/FormalChem-Research"
  repo_url?: string
  commit: string
  commit_short?: string
  entries_count: number
  papers_count: number
  conjectures_count: number
  comparators_count: number
  proved_count: number
  statement_audited_count: number
  declarations_count: number
}

export type Board = {
  id: string
  group: "foundation" | "problems"
  entries: number
  theorems: number
  domains: number
}

export type RoadmapTier = {
  id: "tier1" | "tier2" | "tier3"
  modules: [number, number] | null
  theorems: [number, number] | null
  per_domain: [number, number] | null
  conjectures?: [number, number] | null
  sources: string
}

export type CatalogRow = {
  id: string
  title: string
  title_zh?: string
  domain: string
  layer: number | null
  difficulty: string
  target_path: string
  reference: string
  statements: number
  prerequisites: number
  derivation_depth?: DerivationDepth
}

/** The statements behind one target, loaded only when a reader opens the row.
 *  Shipped per language: statements.en.json and statements.zh.json carry the
 *  same shape, with the prose in English and Chinese respectively. */
export type TargetStatements = {
  key_theorems: string[]
  scope_notes: string
  prerequisites: string[]
}

export type CatalogDomain = {
  name: string
  label: string
  label_zh: string
  layer: number | null
  layer_name: string
  entries: number
  url: string
}

export type CatalogLayer = {
  layer: number
  name: string
  entries: number
  domains: number
}

export type DomainCatalog = {
  available: boolean
  entries: CatalogRow[]
  domains: CatalogDomain[]
  layers: CatalogLayer[]
}

export type Conjecture = {
  title: string
  title_zh?: string
  domain: string
  domains: string[]
  label: string
  body: string
  body_zh?: string
  claim?: string
  id?: string
  source_repo?: "formalchem" | "formalchem-research"
}

export type ActivityItem = { date: string; sha: string; subject: string }

export type Stats = {
  theorems: number
  entries: number
  all_entries: number
  domains: number
  scientific_domains: number
  scientific_live: number
  planned_scientific: number
  paper_entries: number
  companion_pdfs?: number
  zenodo_dois?: number
  extra_axioms: number
  bricks: number
  challenges: number
  open_conjectures: number
}

export interface PremiseAudit {
  structures: number
  witnessed: number
  modules: number
  data_structures: number
  prop_structures: number
  shared_base_migrations: number
  shared_bases: string[]
  domains: number
}

export interface UpstreamCoreRepo {
  repo: string
  package_name: string
  library: string
  rev: string
  commit: string
  commit_full: string
  entries: number
  theorems: number
}

export interface SemanticAudit {
  scope: "repository" | "tier0"
  catalog_total: number
  entries_audited: number
  entries_passing: number
  baseline_passing?: number
  baseline_total?: number
  verified_faithful: number
  verified_with_caveats: number
  needs_revision: number
  stale: number
  pending: number
  declarations_audited: number
  records_total: number
  audited_commit: string
  url: string
  zh_url?: string
  chemlib_url?: string
  chemlib_zh_url?: string
  repos?: {
    chemlib?: SemanticAudit
    formalchem?: SemanticAudit
  }
}

export interface CommunityDocs {
  start_url?: string
  contributing_url?: string
  citation_url?: string
  getting_started_url?: string
  getting_started_zh_url?: string
  ai_policy_url?: string
  roadmap_url?: string
  papers_index_url?: string
  papers_index_zh_url?: string
  governance_url?: string
  decision_making_url?: string
  roadmap_dir_url?: string
  rubrics_url?: string
}

export interface CitationMeta {
  title: string
  version: string
  date_released: string
  url: string
}

export interface FeaturedExample {
  fqn: string
  entry_title: string
  entry_title_zh: string
  domain: string
  module: string
  file: string
  line: number
  url: string
  signature: string
  en: string
  zh: string
  paper_pdf_url?: string
  paper_doi_url?: string
  derivation_url?: string
}

export interface GrowthPoint {
  date: string
  commit: string
  entries: number
  theorems: number
  domains: number
}

export type Payload = {
  topology?: "single_repo" | "dual_repo"
  project: string
  library: string
  package_name?: string
  alpha_library?: string
  upstream_core?: UpstreamCoreRepo
  companion_repos?: LibrarySummary["companion_repos"]
  license: string
  lean: string
  toolchain: string
  repo: string
  papers_release_url?: string
  assumption_ledger_url?: string
  assumption_ledger_zh_url?: string
  chemlib_assumption_ledger_url?: string
  chemlib_assumption_ledger_zh_url?: string
  citation?: CitationMeta
  entries: Entry[]
  research_entries?: Entry[]
  open_tasks?: OpenTask[]
  domains: Domain[]
  groups: Group[]
  boards: Board[]
  roadmap: RoadmapTier[]
  catalog: DomainCatalog
  declarations: { name: string; short: string; module: string; entry: string; domain: string; kind: string }[]
  stats: Stats
  conjectures: Conjecture[]
  activity: ActivityItem[]
  premise_audit?: PremiseAudit
  semantic_audit?: SemanticAudit
  derivation_depth_counts?: Record<DerivationDepth, number>
  statement_fingerprints?: { format: string; count: number }
  expert_review?: ExpertReview
  community_docs?: CommunityDocs
  library_roots?: string[]
  examples?: FeaturedExample[]
  growth?: GrowthPoint[]
  source_commit: string
  source_commit_full?: string
  generated: string
}

export interface ExpertReview {
  total_targets: number
  reviewed: number
  queued: number
  assigned: number
}

export interface LibrarySummary {
  derivation_depth_counts?: Record<DerivationDepth, number>
  statement_fingerprints?: { format: string; count: number }
  expert_review?: ExpertReview
  companion_repos?: {
    formalchem_pde?: {
      schema_version: 1
      repo: "FormalChem/FormalChem-PDE"
      contracts_count: number
      lean_toolchain: string
      mathlib_rev: string
    }
    formalchem_research?: ResearchCompanionSummary
  }
}

export type Lang = "en" | "zh"
