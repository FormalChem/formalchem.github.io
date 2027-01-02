export type Lang = "en" | "zh"

export type DomainKind = "scientific" | "infrastructure"

export type Domain = {
  name: string
  label: string
  label_zh: string
  scope: string
  scope_zh: string
  monogram: string
  kind: DomainKind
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

export type DeclarationBlock = {
  module: string
  declarations: string[]
}

export type DerivationDepth =
  | "L0_mathematical_foundation"
  | "L1_constitutive"
  | "L2_reduced_derivation"
  | "L3_first_principles"

export type AuditVerdict = "verified_faithful" | "verified_with_caveats"

export type AuditProvenance = {
  independent_of_author?: boolean
  review_commit?: string
  backfilled_from_upstream_prose?: boolean
  backfill_origin_commit?: string
}

export type EntrySemanticAudit = {
  record_id: string
  verdict: AuditVerdict | string
  derived_status: string
  audited_commit: string
  audit_schema_version?: number
  caveats?: string[]
  provenance?: AuditProvenance
}

export type Entry = {
  id: string
  canonical_id?: string
  title: string
  title_zh?: string
  domain: string
  kind: string
  path: string
  status: string
  axioms: string | null
  notes: string
  notes_zh?: string
  proved: boolean
  board: string
  theorems: number
  declarations: DeclarationBlock[]
  url?: string
  source_repo: "chemlib" | "formalchem" | "formalchem-research" | string
  semantic_audit?: EntrySemanticAudit
  derivation_depth?: DerivationDepth | null
  primary_theorem?: string
  rationale?: string
  caveats?: string[]
  paper_pdf_url?: string
  in_tree_pdf_url?: string
  paper_pages?: number
  paper_doi?: string
  paper_doi_url?: string
  derivation_url?: string
  suite_readme_url?: string
  suite_readme_zh_url?: string
}

export type ResearchEntry = {
  id: string
  title: string
  title_zh?: string
  domain: string
  kind: "paper" | "conjecture" | "comparator" | string
  source_repo: string
  path: string
  status: string
  axioms: string | null
  notes: string
  notes_zh?: string
  proved: boolean
  board: string
  theorems: number
  declarations: DeclarationBlock[]
  url?: string
  suite_readme_url?: string
  suite_readme_zh_url?: string
  paper_pdf_url?: string
  paper_pages?: number
  paper_doi?: string
  paper_doi_url?: string
  derivation_url?: string
}

export type OpenTask = {
  id: string
  title: string
  domain: string
  difficulty: string
  target_files: string[]
  acceptance_command: string
  labels: string[]
  suggested_body: string
  issue_number?: number
  issue_url?: string
}

export type Conjecture = {
  title: string
  title_zh?: string
  domain: string
  domains: string[]
  label: string
  body: string
  body_zh?: string
  source_repo?: string
}

export type FeaturedExample = {
  fqn: string
  entry_title: string
  entry_title_zh?: string
  domain: string
  module: string
  file: string
  line: number
  url: string
  signature: string
  en: string
  zh: string
}

export type ActivityItem = {
  date: string
  sha: string
  subject: string
}

export type GrowthPoint = {
  date: string
  commit: string
  entries: number
  theorems: number
  domains: number
}

export type PremiseAudit = {
  structures: number
  witnessed: number
  modules: number
  data_structures: number
  prop_structures: number
  shared_base_migrations: number
  domains: number
  shared_bases: string[]
}

export type SemanticAuditRepo = {
  scope: string
  catalog_total: number
  entries_audited: number
  entries_passing: number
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
}

export type SemanticAudit = {
  scope: string
  catalog_total: number
  entries_audited: number
  entries_passing: number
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
  repos: Record<"chemlib" | "formalchem" | string, SemanticAuditRepo>
}

export type UpstreamCore = {
  repo: string
  package_name: string
  library: string
  rev: string
  commit: string
  commit_full: string
  entries: number
  theorems: number
}

export type CommunityDocs = {
  start_url?: string
  contributing_url?: string
  citation_url?: string
  getting_started_url?: string
  getting_started_zh_url?: string
  ai_policy_url?: string
  roadmap_url?: string
  governance_url?: string
  decision_making_url?: string
  papers_index_url?: string
  papers_index_zh_url?: string
  roadmap_dir_url?: string
  rubrics_url?: string
}

export type CompanionResearch = {
  schema_version: number
  repo: string
  repo_url: string
  commit: string
  commit_short: string
  entries_count: number
  papers_count: number
  conjectures_count: number
  comparators_count: number
  proved_count: number
  statement_audited_count: number
  declarations_count: number
}

export type Citation = {
  title: string
  version: string
  date_released: string
  url: string
}

export type Stats = {
  theorems: number
  entries: number
  all_entries: number
  domains: number
  scientific_domains: number
  scientific_live: number
  planned_scientific: number
  paper_entries: number
  extra_axioms: number
  bricks: number
  challenges: number
  open_conjectures: number
  companion_pdfs?: number
  zenodo_dois?: number
}

export type Board = {
  id: string
  group: string
  entries: number
  theorems: number
  domains: number
}

export type RoadmapTier = {
  id: string
  modules: number[] | null
  theorems: number[] | null
  per_domain: number[] | null
  conjectures?: number[] | null
  sources: string
}

export type SiteData = {
  topology: string
  project: string
  library: string
  package_name: string
  license: string
  lean: string
  toolchain: string
  repo: string
  upstream_core: UpstreamCore
  papers_release_url?: string
  assumption_ledger_url?: string
  assumption_ledger_zh_url?: string
  chemlib_assumption_ledger_url?: string
  library_roots: string[]
  community_docs: CommunityDocs
  entries: Entry[]
  domains: Domain[]
  groups: Group[]
  boards: Board[]
  roadmap: RoadmapTier[]
  catalog: { available: boolean; entries: unknown[]; domains: unknown[]; layers: unknown[] }
  stats: Stats
  research_entries?: ResearchEntry[]
  open_tasks: OpenTask[]
  conjectures: Conjecture[]
  activity: ActivityItem[]
  citation: Citation
  premise_audit: PremiseAudit
  semantic_audit: SemanticAudit
  derivation_depth_counts: Record<string, number>
  statement_fingerprints: { format: string; count: number }
  expert_review: { total_targets: number; queued: number; assigned: number; reviewed: number }
  expert_review_workbench?: {
    total_units: number
    by_tier: Record<"T0" | "T1" | "T2" | "T3", number>
  }
  examples: FeaturedExample[]
  growth: GrowthPoint[]
  source_commit: string
  source_commit_full: string
  generated: string
  companion_repos: { formalchem_research?: CompanionResearch }
}
