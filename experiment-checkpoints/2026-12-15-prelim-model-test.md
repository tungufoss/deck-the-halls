# Prelim model test checkpoint

Issue [#32](https://github.com/tungufoss/deck-the-halls/issues/32).

- Branch: codex/prelim-model-test
- Inputs: configs/prelim-no-symmetry.yaml and configs/prelim-with-symmetry.yaml, derived from the already published living-room configuration.
- Fixed inventory: two Dots 400 sets, two branches each, sockets 1 and 2.
- Direct arc MILP with native HiGHS, seed 487005180.
- Each variant has 60 seconds for warm-up and 300 seconds for the full MIP.
- The baseline disables aesthetic symmetry penalties and symmetry-specific equalities. Search symmetry breaking remains enabled in both variants.
- GitHub Actions publishes aggregate metrics only. Route data and the SQLite history remain local.
- Status: prepared, not yet run.
