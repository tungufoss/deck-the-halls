# Focused Figure 11 comparison checkpoint

Inputs: `configs/figure11-focused.yaml`, derived from the public living-room example.

D uses 2 Dots 400 sets, F uses 3 Dots 400 sets, and G uses 2 Dots 400 sets plus 1 Dots 200 set. Each inventory is fixed before solving. F and G are exploratory additions to the two sets already owned.

The two objectives maximise J1 illuminated length and prioritise complete windows before J1 length. HiGHS uses seed 487005180, two threads, up to 30 seconds of warm-up and 270 seconds of direct search per inventory and objective. The two objectives run concurrently, with three sequential inventories per job. The history branch records the input, commit, results, logs and SQLite snapshot.
