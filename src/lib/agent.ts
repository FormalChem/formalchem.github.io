/* Contributor command snippets and the agent prompt. Pure strings so the
   Tasks page can render them without any client-side data dependency. */

export const REPO_URL = "https://github.com/FormalChem/FormalChem"
export const CHEMLIB_URL = "https://github.com/FormalChem/chemlib"
export const RESEARCH_URL = "https://github.com/FormalChem/FormalChem-Research"

export const WORKER_INSTALL = `uv tool install "git+${REPO_URL}.git#subdirectory=tools/worker"
# or, from a clone of FormalChem/FormalChem:
pip install -e tools/worker`

export const WORKER_INSPECT = `formalchem doctor
formalchem status`

export const WORKER_CLAIM = `formalchem claim acquire TASK-36`

export const WORKER_LIFECYCLE = `formalchem work --target TASK-36
formalchem review 123
formalchem claim release TASK-36`

export const BASELINE_COMMANDS = `git clone ${REPO_URL}
cd FormalChem
lake exe cache get
bash scripts/build_all.sh
python3 -m pip install pyyaml
python3 -B scripts/check_repo.py`

export const AGENT_PROMPT = `You are contributing to FormalChem, an Apache-2.0 Lean 4 library that formalizes
the mathematical foundations of chemistry on Mathlib (${REPO_URL}).

Objective: deliver one zero-\`sorry\` contribution that passes the repository's kernel audit.

1. Build the baseline before changing anything.
   Platform (${REPO_URL}):
   git clone ${REPO_URL} && cd FormalChem
   lake exe cache get
   bash scripts/build_all.sh
   python3 -m pip install pyyaml
   python3 -B scripts/check_repo.py
   Upstream core (${CHEMLIB_URL}):
   git clone ${CHEMLIB_URL} && cd chemlib
   lake exe cache get
   lake build && lake lint
   python3 -B scripts/check_repo.py
   Research archive (${RESEARCH_URL}):
   git clone ${RESEARCH_URL} && cd FormalChem-Research
   python3 -B scripts/check_statement_hashes.py
   python3 -B scripts/check_repo.py --skip-axioms
   Do not write code until the baseline for the repository you target exits clean.

2. Pick exactly one target and claim it.
   Read COORDINATION.md, CONTRIBUTING.md, docs/AI-POLICY.md, and the task lists:
   roadmap/open_tasks.yaml, docs/GETTING_STARTED_TASKS.md, and the domain
   roadmaps under roadmap/. Open-cycle conjecture and paper targets live in
   ${RESEARCH_URL} (lean/Conjectures/README.md).
   The board lists 11 open claimable tasks (TASK-36 through TASK-47; TASK-42
   and TASK-43a are completed; earlier tasks TASK-01 through TASK-35 are closed)
   in roadmap/open_tasks.yaml and as GitHub Issues in ${REPO_URL}. The current
   releases are FormalChem v0.14.0 (locked to chemlib v0.39.0) and upstream
   chemlib v0.39.0. The built-in worker CLI (tools/worker in ${REPO_URL}) handles
   discovery and claims:
   uv tool install "git+${REPO_URL}.git#subdirectory=tools/worker"
   formalchem doctor
   formalchem claim acquire TASK-36   # or comment on the task's GitHub Issue to claim it
   One target per pull request.

3. Write the module in the owning repository.
   Platform (${REPO_URL}): FormalChem/<Domain>/<Module>.lean
   Upstream core (${CHEMLIB_URL}): Chemlib/<Domain>/<Module>.lean
   Research archive (${RESEARCH_URL}): lean/Conjectures/<ProblemSlug>/,
   lean/Papers/<PaperSlug>/, or lean/ComparatorChallenges/<ChallengeSlug>/
   Physical approximations must be explicit typed hypotheses, never baked into
   definitions. Imports stay inside Mathlib, Chemlib, and FormalChem; paper and
   conjecture suites live in FormalChem-Research and may import the vendored,
   audited persistence modules. No sorry, admit, axiom, native_decide, @[extern],
   \`import all\`, or automation attributes on axioms.

4. Register and verify in the owning repository.
   Platform (${REPO_URL}): add the entry to formalization.yaml (verified_declarations),
   index statements in docs/STATEMENTS.md and proved declarations in docs/PROOFS.md,
   then run \`python3 -B scripts/check_repo.py\` until it is clean.
   Upstream core (${CHEMLIB_URL}): add the entry to formalization.yaml, then run
   \`lake build && lake lint\` and \`python3 -B scripts/check_repo.py\` until clean.
   Research archive (${RESEARCH_URL}): add the entry to registry/formalization.yaml,
   then run \`python3 -B scripts/check_statement_hashes.py\` and
   \`python3 -B scripts/check_repo.py --skip-axioms\` until clean. The research
   repository has no docs/STATEMENTS.md or docs/PROOFS.md; do not create or edit them.

5. Report.
   Return the exact declaration names, the final check_repo.py output, and the
   pull request link. State plainly anything you could not complete.`
