# Twinkly window routes

[Open the phone guide](https://tungufoss.github.io/twinkly/). Compare one, two or three Twinkly Dots 400 sets and open a branch to see the cable route and clip positions. Each paired branch control represents one set. The two-set plan is at [2 × 400](https://tungufoss.github.io/twinkly/#2).

## Update the plan

1. Edit `measurements.json` with the installed dimensions, outlet positions and set scenarios. Coordinates are metres along the unfolded inside walls. `floorY` is the distance down from the top of the frames to the floor. Each set uses a 90 cm mains lead to its splitter and 140 cm of unlit lead per branch.
2. Run `node solve.mjs` with a Gurobi license and `gurobi_cl` on PATH. The solver regenerates `site/plan.js` with branch routes, anchor coordinates, remaining dark frame sections using the supplied leads.
3. Run `python check_plan.py` to validate the generated plans without Gurobi.
4. Open `site/index.html` and dry-fit the plan. GitHub Actions deploys the `site` directory on pushes to `main`.

Repeated post passes are allowed and penalized. G5 matches the number of passes across the centre pane. The centre-facing post faces are selected together, and any outer faces are also paired.

The [About tab](https://tungufoss.github.io/twinkly/#about) has a schematic of the fixed frame, route and anchors, plus the measurements, equations, objective priorities and measured Gurobi times. The solver uses a one-hour time limit per scenario and keeps a feasible incumbent when it reaches the limit. Set `TWINKLY_SOLVER_LOG=1` to print full Gurobi logs. The architectural source PDF stays outside the public guide.
