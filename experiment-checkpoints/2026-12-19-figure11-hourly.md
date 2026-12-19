# Figure 11 one-hour comparison

Public input: `configs/figure11-public.yaml` (5 cm socket height).
Inventories A–E, each with maximum outer-frame coverage and complete-window
priority with coverage as the tie-breaker. HiGHS 1.16.1, seed 487005180,
2 threads, 30 seconds warm-up plus 3570 seconds search per solve.

Save the best feasible incumbent available at 5, 10, 15, 30, 45 and 60
minutes from process start. Carry completed results forward with their
termination status and first observed objective time. The 60-minute entry
includes the final solver result. Bounds on intermediate entries are the
bounds reported with that incumbent. Preserve earlier attempts and append
both the final results and checkpoints to `figure11.sqlite`.

See issue #32.
