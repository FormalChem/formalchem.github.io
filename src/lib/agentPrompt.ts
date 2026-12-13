import { DATA } from "./data"

export const REPO = DATA.repo
const CORE_LIB = DATA.library || "ChemPaperLib"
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

2. Pick exactly one target.
   Read CONTRIBUTING.md, AI-POLICY.md, and the domain section of ROADMAP.md.
   Choose either an item in Conjectures/README.md marked \`candidate\`, or a domain
   with no verified module in formalization.yaml. Open a GitHub issue naming the
   target before you start. One target per pull request.

3. Write the module.
   Core library: ${CORE_LIB}/<Domain>/<Module>.lean
   Conjecture statement: Conjectures/<ProblemSlug>.lean
   Paper formalization: Papers/<PaperSlug>/
   Physical approximations must be explicit typed hypotheses, never baked into
   definitions. Core-library imports stay inside ${CORE_IMPORT_SCOPE}; paper
   folders may also import the vendored, audited GACPersistence modules.
   No sorry, admit, axiom, native_decide, @[extern], \`import all\`, or automation
   attributes on axioms.

4. Register and verify.
   Add the entry to formalization.yaml (verified_declarations). Conjecture, paper and
   comparator entries must also be registered in STATEMENTS.md, and every proved
   declaration indexed in PROOFS.md. Then run \`python3 -B scripts/check_repo.py\`
   until it is clean; it performs the Lean kernel axiom audit itself.

5. Report.
   Return the exact declaration names, the final check_repo.py output, and the
   pull request link. State plainly anything you could not complete.`

export const QUICKSTART = `git clone ${REPO}
cd FormalChem
lake exe cache get          # precompiled Mathlib oleans
bash scripts/build_all.sh   # library, papers, conjectures
python3 -m pip install pyyaml
python3 -B scripts/check_repo.py   # kernel audit must exit clean`
