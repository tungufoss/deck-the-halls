# Twinkly window routes

[Open the phone guide](https://tungufoss.github.io/twinkly/)

Two Twinkly Dots 400 sets, each with two branches, frame three G8s and one G5. Each G8 post is lit once, down its left face as seen from inside. The G5 outer frame is available, and optional post runs use only the faces toward the center pane, with preference for the right post. The guide marks the sections that stay dark with the available cable.

## Update the plan

1. Edit `measurements.json` with the installed dimensions and outlet offsets. Positions are metres along the unfolded inside walls. `floorY` is the distance down from the top of the frames to the floor. Both outlets are at floor level. `postWidth` defaults to 0.05 m and moves the cable from the post centerline to the specified face.
2. Run `node solve.mjs` with Gurobi licensed and `gurobi_cl` on PATH. Review the four branch lengths and their spare cable. The solver regenerates `site/plan.js`.
3. Open `site/index.html` and dry-fit the route. GitHub Actions deploys the `site` directory on pushes to `main`.

The model enumerates continuous branch walks on measured frame edges and allows crossings between windows only at floor level. Unlit leads run along the floor from each outlet and rise at the starting window if needed. It selects two walks per controller, requires a single pass on all three G8 posts, maximizes covered frame length, then prefers the right G5 post and minimizes lit cable used. It budgets four nominal 10 m lit branches with 0.10 m of reserve each. Unlit reach is excluded from the solve. Check lead paths before mounting.

The cable follows the inside perimeter, estimated at 25 mm in from the outer frame. Horizontal runs tuck across the ends of the posts, and the 50 mm crossing length counts toward the same cable budget. The architectural source PDF stays outside the public guide. Window dimensions and pane details come from the elevation and floor plan.
