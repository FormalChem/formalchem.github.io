# FormalChem portal

Static, bilingual research-community portal for the
[FormalChem](https://github.com/FormalChem) proof library. Built with Astro
(static output) and a single React island for the library explorer.

## Architecture

- **Static pages** — home, 22 domain pages, 528 permanent entry pages, research,
  tasks, verification, and about pages, in English (`/…`) and Chinese (`/zh/…`).
  These pages ship no React runtime.
- **Single React island** — `/library/` and `/zh/library/` mount
  `LibraryExplorer`, which lazy-loads `/data/entries-index.json` on mount and
  `/data/search-decls.json` on the first search input. Filters sync with the URL
  query (`?repo=&domain=&group=&depth=&audit=&q=`).
- **On-demand declarations** — entry pages render declaration names statically
  and fetch `/data/declarations/<lang>/<domain>.json` only when the reader asks
  for plain-language statements.
- **Server-only data** — `src/data/site.json` is read only in `.astro`
  frontmatter and server modules (`src/lib/site.ts`). It is never imported by a
  React island.
- **Reserved subpath** — `/chemlib/` belongs to `FormalChem/chemlib`'s `doc-gen4`
  API documentation. The portal must never emit a `dist/chemlib` directory.

## Routes

| Route | Contents |
| --- | --- |
| `/`, `/zh/` | Overview, metrics, repository stack, open conjectures and tasks, domain table, featured Lean 4 examples |
| `/library/`, `/zh/library/` | React island explorer with search, filters, pagination, URL sync |
| `/library/<domain>/` | Static domain page with full entry table (22 domains × 2 languages) |
| `/library/entry/<id>/` | Permanent static entry page: metadata, semantic audit, declarations, citation (528 entries × 2 languages) |
| `/research/`, `/zh/research/` | Companion papers, FormalChem-Research archive, open candidate conjectures |
| `/tasks/`, `/zh/tasks/` | 25-task board with filters, `tools/worker` quick start, AI agent prompt |
| `/verification/`, `/zh/verification/` | Six rules, dual-blind semantic audit, assumption ledger, derivation depth, fingerprints |
| `/about/`, `/zh/about/` | Repository stack, BibTeX citation, FAQ, JSON data contracts |

Legacy links are preserved: `/` redirects `?lang=zh` to `/zh/` and maps old
anchors (`#catalog`, `#conjectures`, `#papers`, `#join`, `#rigor`, `#ecosystem`,
`#faq`) to the corresponding static pages. `public/website/index.html` and
`public/404.html` remain in place.

## Build

The catalog step is generated from the library checkouts and writes
`src/data/site.json` plus the public JSON exports under `public/data/`.

```bash
python3 -m pip install pyyaml

# Dual-repo snapshot (FormalChem + locked chemlib):
python3 -B build_catalog.py --source _library --chemlib _chemlib \
  --research formalchem-research-src --out src/data/site.json

# Single-repo snapshot (auto-detected layout):
python3 -B build_catalog.py --source _library \
  --research formalchem-research-src --out src/data/site.json

npm install
npm run dev      # local development server
npm run build    # static output in dist/
npm run check    # astro check (TypeScript + Astro diagnostics)
```

`build_catalog.py` delegates to `catalog_builder/` and validates the locked
`chemlib` commit in `lake-manifest.json`, catalog consistency, semantic audit
records, and commit-pinned URLs.

## Base path

`astro.config.mjs` reads `PORTAL_BASE_PATH` or `VITE_BASE_PATH` and normalises
it to a leading and trailing slash (default `/`). For example:

```bash
PORTAL_BASE_PATH=/website/ npm run build
```

## Data contracts

The build publishes stable machine-readable JSON under `dist/data/`:

- `library-summary.json` — library stats, domains, semantic and premise audits
- `research-catalog.json` — FormalChem-Research archive (31 entries)
- `open-tasks.json` — 25 open tasks with GitHub Issues and acceptance commands
- `growth.json` — historical snapshots replayed from git history
- `entries-index.json`, `search-decls.json` — lazy-loaded explorer indexes
- `declarations/{en,zh}/<domain>.json` — per-domain declaration renderings

## Deployment

`.github/workflows/deploy.yml` builds the catalog, runs `npm run build`, checks
that `dist/chemlib` does not exist and that the public JSON exports are present,
mirrors the four public JSON files to `dist/website/data/` for legacy clients,
and deploys to GitHub Pages. Top-level workflow permissions are limited to
`contents: read`; `pages: write` and `id-token: write` are granted only to the
deploy job.
