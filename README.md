# Twinkly window routes

[Open the phone guide](https://tungufoss.github.io/twinkly/)

Two Twinkly Dots 400 sets, each with two branches, frame three G8s and one G5. G8 posts are optional and may be traversed once. G5 posts are omitted.

## Update the plan

1. Edit `measurements.json` with the installed dimensions and outlet offsets. Positions are metres along the unfolded inside walls. `drop` is the distance down from the top of the frames to an outlet. `controllerRise` is the distance from outlet up to controller and must fit the available power lead.
2. Run `node solve.mjs` with Gurobi licensed and `gurobi_cl` on PATH. Review the four branch lengths and their spare cable. The solver regenerates `site/plan.js`.
3. Open `site/index.html` and dry-fit the route. GitHub Actions deploys the `site` directory on pushes to `main`.

The model enumerates continuous branch walks on measured frame edges and wall crossings at configured heights. It selects two walks per controller, covers every outer frame segment, and maximizes single-pass G8 post coverage, then minimizes lit cable used. It budgets two nominal 10 m lit branches per set and 2.5 m usable unlit reach from each controller. Verify these assumptions and the 1 m power-cable allowance on the hardware.

The architectural source PDF stays outside the public guide. Window dimensions and pane details come from the elevation and floor plan.
