# Figure 11 public comparison checkpoint

Input: `configs/figure11-public.yaml`, derived from the already published living-room example.
Inventories A–E: 1 × Dots 200, 2 × Dots 200, 1 × Dots 400, 2 × Dots 400, and 1 × Dots 400 + 1 × Dots 200.

Two independent objectives use the same routing constraints. Coverage maximises unique illuminated length on J1. The complete-window target first maximises the number of windows whose outer edges qualify, then J1 length. The cutoff is taken from the input.

HiGHS uses seed 487005180, two threads, up to 30 seconds of warm-up and 270 seconds of direct search per inventory and objective. The workflow runs the two objectives concurrently, with five sequential inventories per job. The public history branch stores the SQLite snapshot, exact input, route files and logs for each attempt. The workflow commit identifies the code used.

The earlier local comparison used all lighting edges for coverage. These runs are intended to replace that comparison for the J1-only objectives.
