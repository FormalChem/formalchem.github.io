# FormalChem portal

The public front door for the [FormalChem](https://github.com/FormalChem) GitHub
organization (`FormalChem`, `FormalChem-PDE`, `FormalChemLab`, and
`FormalChemGen`): progress across the 19 scientific domains plus the
`Composition` interface domain (20 non-infrastructure catalog domains), curated
kernel-checked core examples, the full theorem catalog, Lean 4 integration
instructions, the Assumption Ledger, the Dual-Blind Semantic Audit snapshot
panel, and a three-minute path for a human or an AI agent to make a first
contribution. English and Chinese.

Library counts, declarations, domain states, and proved/audited entries are
generated directly from `FormalChem`'s `formalization.yaml`. Companion paper
metadata and literature-candidate open conjectures remain parsed by
`build_catalog.py` when opted in (`PUBLISH_COMPANION_PAPERS = False`,
`PUBLISH_OPEN_CONJECTURES = False`; UI gated via `SHOW_COMPANION_PAPERS` and
`SHOW_OPEN_CONJECTURES` in `src/lib/data.ts`), while sibling repository
summaries in the ecosystem section are maintained in this repository and checked
against each public source.

## Build

Two steps: generate the payload from the library, then build the page.

```bash
python3 -m pip install pyyaml
python3 -B build_catalog.py --source ../FormalChem   # pre-split single-repo snapshot
# Post-split v0.5 dual-repo snapshot (auto-detected from lake-manifest.json):
python3 -B build_catalog.py --source ../FormalChem --chemlib ../chemlib
npm install
npm run build                                        # → dist/ (default root base / for formalchem.github.io)
VITE_BASE_PATH=/website/ npm run build               # → dist/ for legacy subpath hosting (/website/)
```

`build_catalog.py` automatically detects whether `--source` is a pre-split
single-repo snapshot (`ChemPaperLib/`) or a post-split dual-repo snapshot
(`FormalChem/` + `chemlib` locked in `lake-manifest.json`); CI reuses the exact
same detector via `--detect-ci --github-output "$GITHUB_OUTPUT"`. On pre-split
snapshots, `--chemlib` is explicitly ignored to prevent double-counting. On
post-split snapshots, `--chemlib` (or `.lake/packages/chemlib`) must match the
exact 40-hex commit SHA locked in `lake-manifest.json`. By default, tracked
worktrees in `--source` and `--chemlib` must be clean (pass `--allow-dirty` to
override during local iteration). The builder fails closed on ambiguous layouts,
unvalidated `lake-manifest.json` `chemlib` entries, missing
`Megatheorems/registry.yaml` or `Foundations/Premises.lean`, duplicate entry IDs
/ declaration FQNs / relative `.lean` paths, missing or divergent
`v05_*_map.json` files, YAML-divergent or double-counted audit summaries, any
`/main/` source URL, or any commit-pinned URL whose git object does not match
its owning checkout.

`dist/` is a static bundle: publish it to any static host. Set `VITE_BASE_PATH`
(default `/` for `FormalChem/formalchem.github.io`; `/website/` for subpath
hosting) to control the Vite asset base path. Root-domain builds ship
`public/website/index.html` and `public/404.html`, and the Pages deploy workflow
additionally mirrors `dist/website/data/{library-summary,growth}.json` so legacy
`formalchem.github.io/website/*` links and JSON clients keep working cleanly.
During development, `npm run dev` serves it with hot reload; the catalog step
still has to run first, because `src/data/catalog.json` is generated and not
committed.

When this folder sits inside a checkout of the library, `--source` defaults to
the parent directory and can be omitted.

## Stack

React 19 with TypeScript, built by Vite, styled with Tailwind and the editorial
CSS layer in `src/styles.css`, on Radix primitives in the shadcn arrangement.
No runtime dependency on a backend: the payload is a JSON module compiled into
the bundle at build time.

## What comes from where

| Page element | Source |
| --- | --- |
| Theorem, entry and domain counts | `formalization.yaml` (`entries`, `verified_declarations`) |
| Domain tiles and their live/open state | `formalization.yaml` (`domains`) |
| Representative theorem signatures | `*.lean` verbatim extraction |
| Theorem catalog and search index | `formalization.yaml` (`verified_declarations`) |
| Full-chemistry target rows | `catalog/domains/*.yaml` |
| Open conjecture cards (UI gated via `SHOW_OPEN_CONJECTURES`) | `Conjectures/README.md` (candidate backlog) + audited entries |
| Premise audit summary | `docs/ASSUMPTION_LEDGER.md` & `Chemlib/Foundations/Premises.lean` (or `ChemPaperLib/Foundations/Premises.lean`) |
| Dual-blind semantic audit panel | `docs/SEMANTIC_AUDIT.md` (and `docs/zh-CN/SEMANTIC_AUDIT.md`) |
| Companion papers & `Papers/` metadata (UI gated via `SHOW_COMPANION_PAPERS`) | `Papers/`, `docs/PAPERS.md` (or `PAPERS.md`), and `build_catalog.py` mappings |
| Organization ecosystem cards | Public `FormalChem` org repos (`FormalChem`, `FormalChem-PDE` `v0.1.0-m4`, `FormalChemLab` `v1.0`, `FormalChemGen` `v0.3.0`) |
| Growth history data export (section currently hidden on homepage) | `git log --first-parent -- formalization.yaml` → `public/data/growth.json` |
| Downloadable open data | `public/data/library-summary.json` & `public/data/growth.json` (published under `data/`) |
| Commit stamp in the hero and footer | `git -C <source> rev-parse --short HEAD` |

The build only reads the library: it never writes to it. A domain added to
`formalization.yaml` appears on the site without touching a component; its
one-line scope blurb and display names live in the maps at the top of
`build_catalog.py` and fall back to the raw domain name when missing.

## Layout

| Path | Role |
| --- | --- |
| `build_catalog.py` | Extracts and normalises the catalog into `src/data/catalog.json` plus the on-demand chunks |
| `translations/` | The site's own Chinese rendering of target titles, statements, boundaries, proved-catalog entries, conjectures, and one plain-language sentence per theorem |
| `src/App.tsx` | Section order and the shared catalog filter state |
| `src/sections/` | One component per page section |
| `src/components/ui/` | Button, chip and input primitives |
| `src/components/Rich.tsx` | Renders the four inline tags allowed in copy strings |
| `src/lib/i18n.ts` | English and Chinese copy |
| `src/lib/data.ts` | Typed access to the generated payload |
| `src/lib/mathText.tsx` | Renders the catalog's ASCII mathematics as real sub/superscripts and Greek |
| `src/styles.css` | Design tokens, layout, components (light and dark) |
| `vite.config.ts` | Build config; `base` matches the GitHub Pages path |
| `.github/workflows/deploy.yml` | Builds from the library's `main` and deploys to GitHub Pages |

### What is shipped on demand

Three things are too large to put in the main bundle, so Vite splits each into
its own chunk, fetched the first time a reader needs it:

| Chunk | Fetched when | Holds |
| --- | --- | --- |
| `statements.en.json` / `statements.zh.json` | a target row opens | the three key theorems and boundaries of every catalog target, per language |
| `declaration-text.en.json` / `declaration-text.zh.json` | a proved entry opens | one plain-language sentence per theorem, per language |

A reader therefore downloads one language, not both; the English file is pulled
in Chinese only when the reader asks for the original.


## Deployment

`.github/workflows/deploy.yml` checks out this repository plus the library,
rebuilds the catalog from the library's `main`, runs `npm ci && npm run build`,
and publishes `dist/` to GitHub Pages. It runs on every push to `main`, nightly
on a schedule, and on manual dispatch — so library progress appears on the site
without touching this repository.

One-time setup: in the repository settings, set **Pages → Build and deployment →
Source** to *GitHub Actions*.

## Editorial rules

Same standards as the library: no internal paths or hostnames, no endorsement of
unreproduced work, and no invented numbers. Conjecture statements are kept in the
repository's language (English) rather than re-translated on the site.

## License

Apache-2.0, matching the library.
