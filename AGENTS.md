# AGENTS.md — docs branch

## Scope and branch ownership

- This branch owns the website and its reader-facing content. Work on `docs`; do not merge main wholesale into docs or overwrite its design with main's older site sources.
- **Never rerun the optimisation because documentation changed.** A docs change renders against the latest successful, validated standard experiment from `main` in the SQLite archive. Only solver/configuration changes on main (or an explicit experiment dispatch) trigger cloud experiments.
- Solver, room configuration and experimental changes belong on `main`. Coordinate necessary changes to default-branch Actions definitions there; keep their docs equivalents aligned.
- `experiment-history` is a machine-managed data branch, not an editing target.

## Authoring and rendering

- Read root README.md for the render sequence and file map. Quarto 1.8.27 and the Háskóli Íslands format are the supported publication environment.
- Edit `site/*.qmd`, the standalone installation guide, shared CSS, rendering scripts, and source SVG assets. Never edit `site/_site/`.
- Preserve the reading paths: landing page, short illustrated introduction, detailed walkthrough, separate unsolved student challenge, package documentation, community guide and installation guide.
- Use “walkthrough”, not “article”, for reader-facing references. Keep captions brief, explain technical terms in prose, and preserve figure references.
- The latest archived standard experiment is a measured result of its own model version. Explain the current network solver separately; allow preliminary discussion until the new full experiments are reviewed. Never claim global optimality from restricted-master gap or remove substantive feasibility qualifications. Use numbered Quarto equations (with references in the text) and numbered, referenced figures and tables. Keep the short illustrated introduction brief. The formal paper is separate; the LaTeX placeholder in `paper/` is kept on `docs` for now, not on `main`. Do not represent it as a started or completed manuscript.
- Use the latest SQLite snapshot through `python site/export_experiment.py`. The generated `site/plan.js` and inline gallery SVGs are derived data; use the graph exports belonging to that exact experiment. Do not manually hard-code or adjust results in captions, tables, scripts or SVGs. Shared numerical accounting belongs in `coverage.js`.
- Do not rerun the cloud experiment workflow for a docs-only edit. For a local prose preview, the committed snapshot is acceptable; a release must use the current archived standard experiment.
- Keep figures and tables readable at mobile widths: the page must not scroll horizontally; only genuinely wide diagrams/tables may scroll within their own region. Preserve the HÍ palette and existing theme.
- Preserve the approved landing-page gallery: narrow continuous blue frame with turquoise Sjónabók edging (natmus453_772_p6) and 45-degree mitres, previous/next arrows centred on the vertical jambs, and minimal flush SVG with coloured strands, outline and socket dots only. No labels, dimensions or nested installation-guide iframe. Keep static SVG fallback and enlargement working. Use the shared `drawMap` renderer in `guide.js` with `minimal:true` for gallery maps; `window-map-svg.js` is its SVG backend, and `render-window-map.mjs` generates the same SVG during SQLite export. Do not duplicate the window or lead geometry.

## Validation before delivery

1. Inspect the actual diff; avoid unrelated changes.
2. Run `npm ci`, `npm run test`, and `quarto render site` against the matching snapshot where the environment permits.
3. Verify generated links, figures, numerical tables, gallery navigation/enlargement, and installation guide. Inspect desktop and phone widths (e.g. 390 px), including wide equations and tables. Check for document-level horizontal overflow and blank interactive drawings.
4. Confirm the Pages workflow succeeds and verify the live URL before reporting that deployment is complete. If unavailable or pending, explicitly distinguish a committed change from a verified deployment.
5. Never silently substitute stale results if the latest standard experiment or its matching graph is unavailable; report the blocker.

See [README.md](README.md) for the full layout and pipeline.
