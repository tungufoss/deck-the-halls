# Twinkly window routes

[Read the article](https://tungufoss.github.io/twinkly/) or open the [mobile installation guide](https://tungufoss.github.io/twinkly/installation-guide.html). The article is a Quarto document using the shared `tungufoss/quarto-hi` article layout (vendored theme and article styles from commit `3eb4c6683cdf78e5766a07061d4774368ee5d571`). The scenarios, all diagrams and every result are rendered from the same data and JavaScript coverage function; no scenario PNGs are stored.

## Update and solve a plan

1. Run `npm ci`. Edit `living-room.yaml` to set window geometry, sockets, product specifications, routing constraints and scenarios. Distances are metres along the unfolded inside walls; post wrapping distances are not projected widths.
2. Run `npm run check` to validate the YAML, then `npm run solve` with a Gurobi licence and `gurobi_cl` on PATH. Pass `--config another-room.yaml` for another installation. The solver writes route data and lightable frame segments to `site/plan.js`.
3. Optionally use HiGHS: install `highspy` with Python, and run `TWINKLY_SOLVER="$PWD/solve-highs.py" npm run solve`. An optional `TWINKLY_WARM_START=1` passes matching earlier routes to HiGHS; `TWINKLY_TIME_LIMIT` sets seconds per scenario. A time-limited feasible solution is reported honestly with its gap. To solve just one existing or newly added scenario without changing the others, pass `-- --scenario-only mixed` to `npm run solve` (or substitute its scenario ID). The optional `branches` list specifies one or two 10 m strands per controller. The saved routes use the explicitly assigned sockets and their receptacle capacities.
4. Run `npm run test` and `python check_plan.py` to check geometry, routes and coverage accounting. For a different room, pass its config to the validator.
5. Install Quarto 1.8+ and run `quarto render site`; open `site/_site/index.html`. Add `?embed=true` to the article URL for iframe embedding.

Frame coverage counts each distinct rail, jamb and mullion-face section once, whether illuminated once or repeatedly. Leads, tucked crossings and LEDs off the frame are excluded from frame coverage. Curtain drops are separately accounted for in the LED budget.

The minimum-cost endpoint minimises additional cost subject to coverage of the outer frames, with a full-width, reachable Curtain substituting for G5 and socket capacities respected. Run `npm run solve -- --purchase-only` to evaluate that endpoint using existing route certificates and test cheaper configurations. The report separately compares coverage-seeking routes for each of the zero/one-additional-product alternatives, with non-dominated feasible incumbents and conditional Curtain results (not a certified global Pareto frontier). Run `npm run solve -- --coverage-alternative 3 --warm-from mixed` with `TWINKLY_WARM_START=1` to seek a better route for the three-Dots scenario without replacing the historical installation; use any configured scenario key instead of 3.

GitHub Actions validates the committed solver output and renders the Quarto site for Pages on pushes to main. This publishing workflow does not require a commercial solver licence; to update routes, run the solver and commit its new output first.
