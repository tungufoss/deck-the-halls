I compared two Dots 400 sets in the same living room, with aesthetic symmetry switched off and on. The [Actions run 49659657002](https://github.com/tungufoss/deck-the-halls/actions/runs/49659657002) supplies the figures below.

I am repeating this preliminary test with up to 350 minutes of full search per variant. The longer search may close the gap to zero, although the solver may still reach its time limit.

| Measure | Without symmetry | With symmetry |
|:--|--:|--:|
| Actual outer frame lit | 3260 cm | 3265 cm |
| Outer frame left dark | 88 cm | 83 cm |
| Local / wall / type symmetry score | Not applied / Not applied / Not applied | 1 / 1 / 1 |
| Reported gap | 12.27% | 15.20% |
| Status | Time limit (direct formulation) | Time limit (direct formulation) |

The symmetry solution leaves 5 cm less of outer frame dark. These are the best solutions found within the allotted time.

The scores compare qualifying edges. Coverage is the actual illuminated length, which can differ from threshold credit. A nonzero gap leaves the optimum unproven. The two objective values use different symmetry terms and cannot be compared directly. This artifact contains aggregate metrics, so it does not supply route drawings.

Reproduction details: source commit `1f2a475848e5ad08ae86b9995caf57553f966d59`, seed 487005180, warm-up 60 s, full search 300 s per variant. Solver: HiGHS direct arc MILP 1.16.1.
