# Twinkly window routes

[Open the project](https://tungufoss.github.io/twinkly/). The page follows one continuous story, with a single **Installation guide** link. Use the plan selector in the page to compare the original assumption, two or three Dots 400 sets, and the Dots + Curtain option. The focused guide includes branch routes, anchor locations and dry-fit instructions.

## Update and solve a plan

1. Run `npm install` once. Edit `living-room.yaml` to set window geometry, outlets, product specifications, routing constraints and the scenarios to compare. Distances are metres along the unfolded inside walls.
2. Run `npm run check` to validate the YAML, then `npm run solve` with a Gurobi licence and `gurobi_cl` on PATH. Pass `--config another-room.yaml` for another installation. The solver writes all route and accounting data to `site/plan.js`.
3. Run `python check_plan.py` to check the generated routes against their YAML source without Gurobi. Use `--config another-room.yaml` when checking a different config.
4. Open `site/index.html` and dry-fit the plan. Add `?embed=true` to hide the standalone header and footer inside an iframe. The guide reports each complete LED length as unlit, repeated (overlit), or uniquely covered. Power and splitter leads are reported separately because they can be bundled.

Product descriptions and links use Twinkly's official pages. The Dots 400 package image is supplied for this project. GitHub Actions deploys the `site` directory on pushes to `main`.