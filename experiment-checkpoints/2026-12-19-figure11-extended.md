# Figure 11 matched extended comparison

Run F (3 Ãƒâ€” Dots 400) and G (2 Ãƒâ€” Dots 400 + 1 Ãƒâ€” Dots 200) using
`configs/figure11-extended.yaml`. Same geometry, threshold, objectives,
seed 487005180, HiGHS and 30 + 3570 second budget as the one-hour simple
comparison. Archive all six checkpoints per solve. Use the one-hour D
result as the baseline. See issue #32.

Attempt github-50639019528-1 failed for all four solves. Socket 3
was beyond the 90 cm power lead reach. Retry using the second
receptacle at socket 2. The failed records remain in the archive.

Local smoke test with socket 2 timed out without an incumbent in 20 seconds.
Seed the extended search with the matched D routes and a copy of the
socket-2 branches for the additional controller. The original D baseline
is github-50516514460-1. Keep the 60-minute budget and all checkpoints.
