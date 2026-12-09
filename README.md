# Deck the halls — Twinkly window routes

[Read the article](https://tungufoss.github.io/deck-the-halls/) or open the [mobile installation guide](https://tungufoss.github.io/deck-the-halls/installation-guide.html). The Quarto site uses the shared `tungufoss/quarto-hi` article layout. The diagrams and results use the same geometry and JavaScript coverage function; no scenario PNGs are stored.

## Update and solve a plan

1. Run `npm ci` and `python -m pip install scipy`. Edit `living-room.yaml` to configure the window geometry, sockets, products and fixed hardware scenarios. Distances are metres along the unfolded inside walls; post wrapping distances are not projected widths.
2. Run `npm run check` and `npm run solve` (optionally `-- --config another-room.yaml`). The solver writes route data, the frame geometry and the numbered graph to `site/plan.js`, `site/graph.js` and `site/graph.svg`.
3. Run `npm run test` and `python check_plan.py` to independently check the saved routes and coverage. The Python validator accepts `--config`. Install Quarto 1.8+ and run `quarto render site` to render the article locally.

## Model

Each hardware scenario fixes the numbers of controllers and branches and their sockets. The solver works backwards from physical graph junctions, taking full edges until the residual LED length determines the starting fraction of the first edge exactly. There is no predetermined grid of stopping positions; all LED cable is allocated, including repeated passes and connections. The unlit leads are separate.

The open-source HiGHS MILP solver (through SciPy) selects connected walks from a bounded, diverse candidate pool. `TWINKLY_BEAM_WIDTH`, `TWINKLY_POOL_LIMIT`, `TWINKLY_MASTER_LIMIT` and `TWINKLY_TIME_LIMIT` govern the search; defaults are 7, 2600, 220 and 50 seconds per master solve. A zero gap certifies the restricted master only, not global optimality across all possible walks. The solver seeks complete outer-frame coverage first, falling back to a strongly outer-frame-weighted solution if no such incumbent is found. Optional internal edges and outer-frame symmetry remain subject to the priority rules. Moving sash members are permitted but heavily penalised. Third and subsequent LED passes are penalised more than the second. Clear leads and J0 connections do not contribute to frame coverage.

The Dots-only scenarios compare the two owned sets, one additional Dots 200, two additional Dots 200, and one additional Dots 400. A separate Curtain scenario substitutes for G5's outer-frame requirement when its width and lead are sufficient; the bottom rail remains optional. Purchase price is calculated after solving each hardware configuration, rather than coupled to route selection.

GitHub Actions checks the committed results and renders the Quarto site for Pages. It does not rerun the solver on publication.
