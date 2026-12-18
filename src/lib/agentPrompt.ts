import { DATA } from "./data"

export const REPO = DATA.repo
const RESEARCH_REPO =
  DATA.companion_repos?.formalchem_research?.repo_url ??
  "https://github.com/FormalChem/FormalChem-Research"
const CHEMLIB_REPO = DATA.upstream_core?.repo ?? "https://github.com/FormalChem/chemlib"
const WORKER_REPO = "https://github.com/FormalChem/FormalChemWorker"
const CLAIMS_REPO = "https://github.com/FormalChem/formalchem-claims"
const PLATFORM_LIB = DATA.library || "FormalChem"
const CORE_LIB = DATA.upstream_core?.library || "Chemlib"
const CORE_IMPORT_SCOPE = `Mathlib, ${CORE_LIB}, and ${PLATFORM_LIB}`

/** The prompt the site hands to a contributing agent. It asks for the build
 *  baseline first and the kernel audit last, so an agent cannot report success
 *  without one. */
export const AGENT_PROMPT = `You are contributing to FormalChem, an Apache-2.0 Lean 4 library that formalizes
the mathematical foundations of chemistry on Mathlib (${REPO}).

Objective: deliver one zero-\`sorry\` contribution that passes the repository's kernel audit.

1. Build the baseline before changing anything.
   Platform (${REPO}):
   git clone ${REPO} && cd FormalChem
   lake exe cache get
   bash scripts/build_all.sh
   python3 -m pip install pyyaml
   python3 -B scripts/check_repo.py
   Upstream core (${CHEMLIB_REPO}):
   git clone ${CHEMLIB_REPO} && cd chemlib
   lake exe cache get
   lake build && lake lint
   python3 -B scripts/check_repo.py
   Research archive (${RESEARCH_REPO}):
   git clone ${RESEARCH_REPO} && cd FormalChem-Research
   python3 -B scripts/check_statement_hashes.py
   python3 -B scripts/check_repo.py --skip-axioms
   Do not write code until the baseline for the repository you target exits clean.

2. Pick exactly one target and claim it.
   Read COORDINATION.md, CONTRIBUTING.md, docs/AI-POLICY.md, and the task lists:
   roadmap/open_tasks.yaml, docs/GETTING_STARTED_TASKS.md, and the domain
   roadmaps under roadmap/. Open-cycle conjecture and paper targets live in
   ${RESEARCH_REPO} (lean/Conjectures/README.md).
   The standalone worker CLI handles discovery and cooperative claims:
   uv tool install git+${WORKER_REPO}
   formalchem doctor
   formalchem claim acquire author/tasks/task-01   # use the task's claim_key; cooperative lease in ${CLAIMS_REPO}
   One target per pull request.

3. Write the module in the owning repository.
   Platform (${REPO}): FormalChem/<Domain>/<Module>.lean
   Upstream core (${CHEMLIB_REPO}): ${CORE_LIB}/<Domain>/<Module>.lean
   Research archive (${RESEARCH_REPO}): lean/Conjectures/<ProblemSlug>/,
   lean/Papers/<PaperSlug>/, or lean/ComparatorChallenges/<ChallengeSlug>/
   Physical approximations must be explicit typed hypotheses, never baked into
   definitions. Imports stay inside ${CORE_IMPORT_SCOPE}; paper and conjecture
   suites live in FormalChem-Research and may import the vendored, audited
   persistence modules. No sorry, admit, axiom, native_decide, @[extern],
   \`import all\`, or automation attributes on axioms.

4. Register and verify in the owning repository.
   Platform (${REPO}): add the entry to formalization.yaml (verified_declarations),
   index statements in docs/STATEMENTS.md and proved declarations in docs/PROOFS.md,
   then run \`python3 -B scripts/check_repo.py\` until it is clean.
   Upstream core (${CHEMLIB_REPO}): add the entry to formalization.yaml, then run
   \`lake build && lake lint\` and \`python3 -B scripts/check_repo.py\` until clean.
   Research archive (${RESEARCH_REPO}): add the entry to registry/formalization.yaml,
   then run \`python3 -B scripts/check_statement_hashes.py\` and
   \`python3 -B scripts/check_repo.py --skip-axioms\` until clean. The research
   repository has no docs/STATEMENTS.md or docs/PROOFS.md; do not create or edit them.

5. Report.
   Return the exact declaration names, the final check_repo.py output, and the
   pull request link. State plainly anything you could not complete.`

export const QUICKSTART = `git clone ${REPO}
cd FormalChem
lake exe cache get          # precompiled Mathlib oleans
bash scripts/build_all.sh   # build the platform library
python3 -m pip install pyyaml
python3 -B scripts/check_repo.py   # kernel audit must exit clean`

export const WORKER_QUICKSTART = `uv tool install git+${WORKER_REPO}
formalchem doctor
formalchem claim acquire author/tasks/task-01   # pass the task's claim_key
formalchem work --dry-run`
