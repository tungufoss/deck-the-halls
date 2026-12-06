# Twinkly window routes

[Open the phone guide](https://tungufoss.github.io/twinkly/). Read the problem background, compare the original assumption, two or three Twinkly Dots 400 sets and open a branch to see the cable route and clip positions. Each paired branch control represents one set. The two-set plan is at [2 × 400](https://tungufoss.github.io/twinkly/#2).

## Update the plan

1. Edit `measurements.json` with the installed dimensions, outlet positions and set scenarios. Coordinates are metres along the unfolded inside walls. `floorY` is the distance down from the top of the frames to the floor. Each set uses a 90 cm lead to its splitter and 140 cm of measured unlit lead per branch.
2. Run `node solve.mjs` with a Gurobi license and `gurobi_cl` on PATH. The solver regenerates `site/plan.js` with branch routes, anchor coordinates, remaining dark frame sections using the supplied leads.
3. Run `python check_plan.py` to validate the generated plans without Gurobi.
4. Open `site/index.html` and dry-fit the plan. GitHub Actions deploys the `site` directory on pushes to `main`.

Repeated post passes are allowed and penalized. G5 matches the number of passes across the centre pane. The centre-facing post faces are selected together, and any outer faces are also paired.

[Measurements](https://tungufoss.github.io/twinkly/#about) lists measurements to verify. The default is the problem overview; the installation guide is at [3 × 400](https://tungufoss.github.io/twinkly/#3). [G5 Curtain](https://tungufoss.github.io/twinkly/#hybrid) uses two Dots sets on the G8s and one Curtain 400 on G5. Use Show anchors to see the four planned corner clips on each frame and any horizontal or vertical branch clips. The solver favours a corner when that saves an extra start or end clip. Centre post use requires left–right symmetry of the lit frame. The one- and two-set solves prioritise outer-frame coverage. Solver runs charts log observations from fresh solves. The house drawings stay outside the public guide.

The Original assumption tab tests two continuous 20 m strands from P1 and P2, each with a 2.5 m lead and no repeated segment. Use `node solve.mjs --assumption-only` to check this hypothetical case independently.
