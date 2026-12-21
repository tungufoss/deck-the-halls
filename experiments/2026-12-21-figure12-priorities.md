# Figure 12 lighting priorities

Input: `configs/figure12-priorities.yaml`. Fixed inventories D, F and G are
2 × Dots 400, 3 × Dots 400 and 2 × Dots 400 + 1 × Dots 200.
Sockets are 15 cm high, with Euclidean links and a centred middle socket.
An edge qualifies above 20% unique coverage.

HiGHS uses seed 487005180, two threads, 30 s warm-up and 1,770 s search
per scenario. Interchangeable strand ordering is enabled. The priorities
objective rewards qualifying length with J1=10, J3 preferred=4,
J3 other=1, J2=0.05 and J0=0. Repeated lighting has a 0.35 penalty.
No aesthetic symmetry constraints or penalties are applied.

Each outcome, including timeouts and failures, is appended to the public
Figure 11/12 SQLite history with input and checkpoints. See issue #32.

The first Figure 12 tab runs the matching outer-length-only objective under
the same settings and budget. It has no repeat or internal-edge reward.
See .github/workflows/figure12-baseline.yml.

The revised priority objective rewards unique illuminated length on each edge,
including partial edges below the qualification cutoff. Earlier attempts used
qualifying edge length and remain in the append-only history for comparison.
Run the revision with figure12-length-priorities.yml.
