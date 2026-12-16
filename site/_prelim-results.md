I compared two Dots 400 sets in the same living room, with aesthetic symmetry switched off and on. The [Actions run 49666275996](https://github.com/tungufoss/deck-the-halls/actions/runs/49666275996) supplies the figures below.

I repeated the preliminary test with a longer search budget. A zero gap would certify optimality for this formulation within the solver's tolerances.

| Measure | Without symmetry | With symmetry |
|:--|--:|--:|
| Actual outer frame lit | 3260 cm | 3265 cm |
| Outer frame left dark | 88 cm | 83 cm |
| Local / wall / type symmetry score | Not applied / Not applied / Not applied | 1 / 1 / 1 |
| Reported gap | 7.25% | 8.59% |
| Status | Time limit (direct formulation) | Time limit (direct formulation) |

The symmetry solution leaves 5 cm less of outer frame dark. These are the best solutions found within the allotted time.

The scores compare qualifying edges. Coverage is the actual illuminated length, which can differ from threshold credit. A nonzero gap leaves the optimum unproven. The two objective values use different symmetry terms and cannot be compared directly. This artifact contains aggregate metrics, so it does not supply route drawings.

Reproduction details: source commit `05a04de44049da80907b829a6cf35f24de5a7635`, seed 487005180, warm-up 60 s, full search 21000 s per variant. Solver: HiGHS direct arc MILP 1.16.1.
