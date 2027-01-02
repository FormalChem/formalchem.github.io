# FormalChem portal

Static, bilingual research-community portal for the
[FormalChem](https://github.com/FormalChem) proof library. Built with Astro
(static output), build-time KaTeX math rendering, and small React islands for
global search, the law showcase, the domain wall, the library explorer, the
semantic review browser, the growth chart, and the Chemistry Atlas.

Ecosystem repositories: [FormalChem/FormalChem](https://github.com/FormalChem/FormalChem),
[FormalChem/chemlib](https://github.com/FormalChem/chemlib),
[FormalChem/FormalChem-Research](https://github.com/FormalChem/FormalChem-Research),
[FormalChem/FormalChem-PDE](https://github.com/FormalChem/FormalChem-PDE), and the
seven-dimensional SI/ISQ interoperability bridge
[FormalChem/chemlib-physlib-bridge](https://github.com/FormalChem/chemlib-physlib-bridge).
The latest linked releases are FormalChem `v0.14.0`, `chemlib v0.39.0`, and
`chemlib-physlib-bridge v0.1.1` (pinned to `chemlib v0.39.0`); together the two
core repositories contain **730** active entries and **15,241** registered
theorems (**15,268** audited declarations; 317 `verified_faithful`,
413 `verified_with_caveats`, 0 `stale`) across **814** compiled modules
(812 library files + 2 roots). `chemlib v0.39.0` exposes **18,110** public API
declarations and **146** public global `@[simp]` FQNs, and satisfies the
**4/4** static Lean Reservoir inclusion-checklist criteria (live indexing is
external to the repository).

## Architecture

- **Static pages** — home, 22 domain pages, 730 permanent entry pages (462 chemlib + 268 FormalChem; 15,241 theorems), research,
  tasks, verification, examples, review, growth, worker CLI, propose, news,
  atlas, and about pages, in English (`/…`) and Chinese (`/zh/…`).
  Interactive filtering on the research, task, and examples pages uses small
  inline scripts rather than page-specific React islands (the shared layout
  mounts only the lazy `GlobalSearch` `client:idle` island).
- **Four-group navigation** — `Header.astro` provides Library, Research,
  Contribute, and Project dropdown groups (click, hover, `Esc`, keyboard Tab;
  collapsible mobile drawer), keeping the `⌘K` search trigger, EN/中 locale
  switch, and theme toggle. `Footer.astro` mirrors the new routes and public
  data links.
- **Global search** — `GlobalSearch` (`client:idle`) is mounted once in the
  layout. It loads `/data/entries-index.json`, `/data/research-catalog.json`,
  and `/data/open-tasks.json` only when opened, and lazily loads
  `/data/search-decls.json` once the query reaches two characters. Shortcuts:
  `⌘K` / `Ctrl+K`, `/`, or start typing; `↑`/`↓` navigate and `Enter` opens.
- **Interactive islands** — `LawShowcase` (`client:load`) on the home page
  compares five classical laws against their real Lean 4 statements;
  `DomainWall` (`client:idle`) filters the 21 scientific domains; `/library/`
  mounts `LibraryExplorer`, which lazy-loads `/data/entries-index.json` on
  mount and `/data/search-decls.json` on the first search input (filters sync
  with the URL query `?repo=&domain=&group=&depth=&audit=&q=`); `/review/`
  mounts `ReviewBrowser`, which lazy-loads `/data/review-index.json` (730
  dual-blind audit records + 30-entry human expert queue, 0/30 reviewed) and supports verdict
  tabs, repository/domain filters, keyword search over titles, paths, and
  caveat text, inline caveat/metadata expansion, and prefilled expert-review
  issues; `/growth/` mounts `GrowthChart`, a dependency-free responsive SVG
  chart that receives only the lightweight 83-point `SITE.growth` series and
  plots theorems, entries, or domains with hover/keyboard tooltips.
- **Server-only data** — `src/data/site.json` is read only in `.astro`
  frontmatter and server modules (`src/lib/site.ts`). It is never imported by a
  React island; the review and growth islands load their data from
  `public/data/` or lightweight props.
- **Build-time math** — `src/lib/math.ts` renders `$…$` and `$$…$$` with KaTeX
  in Astro frontmatter (`renderDisplayMath`, `renderInlineMath`,
  `renderRichMathText`); the KaTeX stylesheet and fonts are bundled locally in
  `dist/_astro/`.
- **Chinese task titles** — `src/lib/taskTranslations.ts` provides natural
  Chinese titles and one-line summaries for the current open tasks (11 claimable entries, `TASK-36`–`TASK-47` excluding completed `TASK-42` and `TASK-43a`, in `roadmap/open_tasks.yaml`, which tracks 13 tasks including 2 completed), used by the
  Chinese home page, `/zh/tasks/`, and global search.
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
| `/`, `/zh/` | Hero search, four plain-language metrics, interactive law ↔ Lean 4 showcase, filterable domain wall, featured conjectures and tasks, visitor paths |
| `/library/`, `/zh/library/` | React island explorer with search, filters, pagination, URL sync |
| `/library/<domain>/` | Static domain page with full entry table (22 domains × 2 languages) |
| `/library/entry/<id>/` | Permanent static entry page: plain-language overview and caveats, on-demand declaration renderings, collapsible technical audit record, metadata and citation (730 entries × 2 languages) |
| `/research/`, `/zh/research/` | Three hash-linked tabs: companion paper cards, KaTeX-rendered open conjectures with claim links, and a filterable 31-entry research archive |
| `/tasks/`, `/zh/tasks/` | Searchable card board with category/difficulty/domain pills, expandable claim and acceptance steps, `tools/worker` quick start, AI agent prompt |
| `/verification/`, `/zh/verification/` | Six rules, dual-blind semantic audit, assumption ledger, derivation depth, fingerprints |
| `/examples/`, `/zh/examples/` | Six full Lean 4 + plain-language featured examples, plus one representative proved entry per each of the 21 scientific domains with group pills |
| `/review/`, `/zh/review/` | 730/730 dual-blind audit summary, 30-entry human expert review queue (0/30 reviewed), and the interactive `ReviewBrowser` island (lazy-loads `review-index.json`) |
| `/growth/`, `/zh/growth/` | Interactive SVG growth chart over 83 real git snapshots (theorems / entries / domains), snapshot and version release point tables |
| `/contribute/worker/`, `/zh/contribute/worker/` | `tools/worker` install, six-subcommand quick reference, Issue claim marker format, trusted-baseline security boundary, end-to-end walkthrough, task ↔ Issue map |
| `/contribute/propose/`, `/zh/contribute/propose/` | Three active roadmap topics (`roadmap/*/Suggested.lean`), templates and steps for new roadmap topics, and how to propose an open conjecture to FormalChem-Research |
| `/news/`, `/zh/news/` | Release and architecture release points anchored to real versions, PRs, and data snapshots |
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
- `open-tasks.json` — 11 claimable open tasks (13 tracked in `roadmap/open_tasks.yaml`, including 2 completed) with acceptance commands
- `growth.json` — historical snapshots replayed from git history (83 points)
- `review-index.json` — 730 semantic-audit records with verdicts, caveats,
  audit metadata, and the 30-entry human expert review queue
- `atlas.json` — Chemistry Atlas graph: 730 entry nodes, 2,261 Lean dependency
  edges, 22 domain galaxies, papers, conjectures, and tasks
- `entries-index.json`, `search-decls.json` — lazy-loaded explorer indexes
- `declarations/{en,zh}/<domain>.json` — per-domain declaration renderings

## Deployment

`.github/workflows/deploy.yml` builds the catalog, runs `npm run build`, checks
that `dist/chemlib` does not exist and that the public JSON exports (including
`atlas.json` and `review-index.json`) are present, mirrors the four legacy JSON
files to `dist/website/data/` for legacy clients, and deploys to GitHub Pages.
Top-level workflow permissions are limited to `contents: read`; `pages: write`
and `id-token: write` are granted only to the deploy job.
