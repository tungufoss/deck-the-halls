# Deck the Halls — documentation branch

This branch (`docs`) owns the public [Deck the Halls website](https://tungufoss.github.io/deck-the-halls/), a reproducible walkthrough of decorative-lighting optimisation by Helga Ingimundardóttir, University of Iceland.

## Branch responsibilities

| Branch | Responsibility |
|---|---|
| `main` | Python/Node solver, YAML room configuration, tests, cloud experiments and the default-branch GitHub Actions definitions |
| `docs` | Quarto source, HÍ styling, illustrations, interactive viewers, reader-facing explanations, publication workflow and LaTeX manuscript placeholder |
| `experiment-history` | Machine-generated SQLite experiment archive and matching graph exports; never hand-edit or merge into the docs branch |

Make reader-facing changes on `docs`. Change model assumptions, data or solver code on `main`. Cloud experiments are independent of prose changes.

## Site organisation

| Source | Published page / purpose |
|---|---|
| `site/index.qmd` | Landing page, reading choices and community gallery |
| `site/tldr.qmd` | Short illustrated introduction |
| `site/methods.qmd` | Detailed walkthrough: formulation, equations, figures and results |
| `site/student-challenge.qmd` | Unsolved fictional modelling challenge; no spoilers |
| `site/package.qmd` | Software and CLI documentation |
| `site/community-guide.qmd` | Community room contribution guide |
| `site/installation-guide.html` | Standalone mobile installation guide |
| `site/_quarto.yml` | Render list, static resources, output directory and Háskóli Íslands Quarto format |
| `site/style.css` | Shared page styling, responsive layouts, gallery frame |
| `site/assets/`, `site/img/` | Illustrations, holly SVG, Sjónabók edging, logos and other assets |
| `site/coverage.js` | Shared coverage accounting, graph helpers and purchase trade-offs |
| `site/report.js` | Detailed walkthrough numerical tables and figures |
| `site/tldr-results.js` | Short introduction cost–coverage chart and table |
| `site/guide.js` | Shared `drawMap` renderer; annotated views and `minimal:true` for the gallery | 
| `site/window-map-svg.js` | SVG backend for the shared minimal renderer |
| `site/render-window-map.mjs` | Node entry point for the same static gallery SVG at build time |
| `site/community-gallery.js` | Gallery navigation, minimal SVG and enlargement |
| `site/article-labels.js` | Figure/table numbering and reference labels |

Generated browser inputs are `site/plan.js`, `site/graph.js`, `site/graph.svg` and the inline gallery SVGs in `index.qmd`. The rendered output is `site/_site/`, not an authoring directory.

## Render locally

Use Git, Python 3 (standard-library SQLite), Node.js 22/npm and Quarto 1.8.27 (the version pinned in CI). Run from the repository root:

```bash
git switch docs
git pull --ff-only
npm ci
git fetch origin experiment-history
mkdir -p results
git show origin/experiment-history:results/experiments.sqlite > results/experiments.sqlite
python site/export_experiment.py
```

The export prints the selected experiment ID and regenerates the browser plan and landing-page SVGs. Retrieve its matching graph from the history branch when `results/standard-experiment-id` matches that ID:

```bash
git show origin/experiment-history:results/graph.js > site/graph.js
git show origin/experiment-history:results/graph.svg > site/graph.svg
npm run test
quarto render site
quarto preview site
```

For older snapshots without persistent graph files, use the matching `experiment-standard` Actions artifact (see the publication workflow); do not combine graphs and results from different experiments. For a prose-only preview using existing checked-in browser data, run `quarto preview site` directly, but do not treat those data as the authoritative experiment.

The generated site can also be served with `python -m http.server 8000 --directory site/_site`. Use HTTP rather than opening local HTML via `file://`.

## Reproducible publication

```mermaid
flowchart TD
  A[main: solver and YAML configuration] --> B[Run lighting experiments]
  B --> C[Quick / standard / extended profiles]
  C --> D[Validate and archive]
  D --> E[(experiment-history: SQLite)]
  E --> F[Select latest standard experiment]
  G[docs: Quarto sources and assets] --> H[Publish workflow]
  F --> H
  H --> I[Export browser data and gallery]
  I --> J[Quarto render]
  J --> K[GitHub Pages]
```

- [Experiment workflow](https://github.com/tungufoss/deck-the-halls/blob/main/.github/workflows/experiments.yml) runs in GitHub's cloud when solver/configuration inputs change on main or when manually dispatched. It validates each profile, archives results and consolidates history.
- [Pages workflow](.github/workflows/pages.yml) runs when site sources change on docs, after successful main experiments, or on manual dispatch. It always checks out docs and obtains the latest standard experiment from SQLite, with its matching graph.
- `site/export_experiment.py` reads the database in read-only mode. The `experiments` table stores input configuration, commit/profile metadata and full plan JSON. `scenario_runs` stores per-scenario result JSON and solver statistics. Browser scripts consume the exported plan and derive coverage using the shared accounting code.
- The experiment ID is printed in the workflow log. Check both the Actions result and the live page before claiming successful publication.
- Do not hard-code numerical experiment results in prose or manually recalculate them in separate figures. Illustrative teaching numbers and historical facts may remain explicit.

## Editorial conventions

Use **short illustrated introduction**, **detailed walkthrough**, and **student challenge** consistently. Describe the results as completed experiment outcomes, but retain the distinction between a feasible incumbent, a certified restricted-master optimum and a globally optimal solution. The LaTeX file [`paper/main.tex`](paper/main.tex) is a placeholder for the future research manuscript, not a completed or submitted manuscript. It is kept on this branch for now, separately from the published walkthrough.

See [AGENTS.md](AGENTS.md) for maintenance and verification instructions.

## Licence and citation

Software is [MIT](LICENSE); original documentation prose and explanatory figures are [CC BY 4.0](LICENSE-DOCS). Configuration and experimental data are not relicensed by either notice; third-party assets retain their licences. See [CITATION.cff](CITATION.cff).
