# Figure 11: corrected sockets and 20% cutoff

Input: `configs/figure11-socket-15cm-cutoff-20.yaml`. Socket height is 15 cm,
with Euclidean socket links and the middle socket centred between the windows.
The 2 × Dots 400 inventory (D) is fixed.

Run coverage and complete-window-first objectives independently with HiGHS,
seed 487005180, two threads, symmetry breaking enabled, 30 s warm-up and
3,570 s search per objective. A qualifying edge must have strictly more than
20% unique coverage. The complete-window objective uses coverage to break ties.
Results and checkpoints are appended to the public Figure 11 SQLite history,
including timeouts or failures. See issue #32.
