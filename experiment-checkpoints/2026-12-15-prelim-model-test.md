# Prelim model test checkpoint

Issue [#32](https://github.com/tungufoss/deck-the-halls/issues/32).

- Branch: codex/prelim-model-test
- Inputs: configs/prelim-no-symmetry.yaml and configs/prelim-with-symmetry.yaml, derived from the already published living-room configuration.
- Fixed inventory: two Dots 400 sets, two branches each, sockets 1 and 2.
- Direct arc MILP with native HiGHS, seed 487005180.
- Each variant has 60 seconds for warm-up and 300 seconds for the full MIP.
- The baseline disables aesthetic symmetry penalties and symmetry-specific equalities. Search symmetry breaking remains enabled in both variants.
- GitHub Actions publishes aggregate metrics only. Route data and the SQLite history remain local.


## Completed attempt

- Actions run [49659657002](https://github.com/tungufoss/deck-the-halls/actions/runs/49659657002), source commit 1f2a475848e5ad08ae86b9995caf57553f966d59.
- HiGHS 1.16.1, seed 487005180, 60 s warm-up and 300 s full-search budget per variant.
- Both variants returned feasible solutions at the time limit. Without symmetry the objective was -343915, bound -386104.5, gap 12.27%. With symmetry the objective was -334432.5, bound -385264.0994, gap 15.20%.
- Aggregate metrics are in prelim-49659657002-summary.json. The local SQLite history contains both attempts and exact inputs. Private routes and database are excluded from this checkpoint.
