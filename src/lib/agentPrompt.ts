import { DATA } from "./data"

export const REPO = DATA.repo
const RESEARCH_REPO = "https://github.com/FormalChem/FormalChem-Research"
const WORKER_REPO = "https://github.com/FormalChem/FormalChemWorker"
const CLAIMS_REPO = "https://github.com/FormalChem/formalchem-claims"
const CORE_LIB = DATA.library || "Chemlib"
const CORE_IMPORT_SCOPE = DATA.upstream_core
  ? `Mathlib, ${DATA.upstream_core.library}, and ${CORE_LIB}`
  : `Mathlib and ${CORE_LIB}`

/** The prompt the site hands to a contributing agent. It asks for the build
 *  baseline first and the kernel audit last, so an agent cannot report success
 *  without one. */
export const AGENT_PROMPT = `You are contributing to FormalChem, an Apache-2.0 Lean 4 library that formalizes
the mathematical foundations of chemistry on Mathlib (${REPO}).

Objective: deliver one zero-\`sorry\` contribution that passes the repository's kernel audit.

1. Build the baseline before changing anything.
   git clone ${REPO} && cd FormalChem
   lake exe cache get
   bash scripts/build_all.sh
   python3 -m pip install pyyaml
   python3 -B scripts/check_repo.py
   Do not write code until this exits clean.

2. Pick exactly one target and claim it.
   Read COORDINATION.md, CONTRIBUTING.md, docs/AI-POLICY.md, and the task lists:
   roadmap/open_tasks.yaml, docs/GETTING_STARTED_TASKS.md, and the domain
   roadmaps under roadmap/. Open-cycle conjecture and paper targets live in
   ${RESEARCH_REPO} (lean/Conjectures/README.md).
   The standalone worker CLI handles discovery and cooperative claims:
   uv tool install git+${WORKER_REPO}
   formalchem doctor
   formalchem claim acquire <task-id>   # cooperative lease in ${CLAIMS_REPO}
   One target per pull request.

3. Write the module.
   Platform / domain module: FormalChem/<Domain>/<Module>.lean
   Upstream core library: ${CORE_LIB}/<Domain>/<Module>.lean (via FormalChem/chemlib)
   Conjecture or paper suite: ${RESEARCH_REPO}/lean/Conjectures/<ProblemSlug>/
   or lean/Papers/<PaperSlug>/
   Physical approximations must be explicit typed hypotheses, never baked into
   definitions. Imports stay inside ${CORE_IMPORT_SCOPE}; paper and conjecture
   suites live in FormalChem-Research and may import the vendored, audited
   persistence modules. No sorry, admit, axiom, native_decide, @[extern],
   \`import all\`, or automation attributes on axioms.

4. Register and verify.
   Add the entry to formalization.yaml (verified_declarations). Conjecture, paper and
   comparator entries are registered in the owning repository's formalization.yaml,
   indexed in docs/STATEMENTS.md, and every proved declaration indexed in
   docs/PROOFS.md. Then run \`python3 -B scripts/check_repo.py\` until it is clean;
   it performs the Lean kernel axiom audit itself.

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
formalchem claim acquire <task-id>
formalchem work --dry-run`
