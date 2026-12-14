# Deck the halls

Research software for optimising decorative lighting routes.

The reader-choice documentation includes a [friendly short introduction](https://tungufoss.github.io/deck-the-halls/tldr.html), [detailed article](https://tungufoss.github.io/deck-the-halls/methods.html), and [unsolved student challenge](https://tungufoss.github.io/deck-the-halls/student-challenge.html). The formal manuscript is a work in progress.

[Methods article](https://tungufoss.github.io/deck-the-halls/) · [Installation guide](https://tungufoss.github.io/deck-the-halls/installation-guide.html)

## Installation (development version)

```bash
pip install -e .
npm ci
deck-the-halls solve --all
deck-the-halls validate
```

The current development version still uses Node.js for candidate generation. The Python package provides the HiGHS restricted master and command-line interface.

## Reproducible experiments

```mermaid
flowchart TD
  A[Python package and YAML] --> B[Action 1: experiments]
  B --> C[Quick, standard and extended profiles]
  C --> D[Scenarios A–F and validation]
  D --> E[(SQLite snapshots)]
  E --> F[Action 2: website]
  F --> G[Quarto HI documentation, methods and working paper]
```

The experiment workflow is implemented on the development branch. The downstream workflow and persistent historical consolidation are still being developed.

```mermaid
erDiagram
  EXPERIMENTS ||--|{ SCENARIO_RUNS : contains
  EXPERIMENTS {
    text id PK
    text commit_sha
    text profile
    text config_hash
    real elapsed_seconds
    text plan_json
  }
  SCENARIO_RUNS {
    text experiment_id FK
    text scenario
    real solver_seconds
    int decision_variables
    int constraints
    real gap
    text result_json
  }
```

Each snapshot preserves the full configuration and route results. Separate normalised coverage, route and solver-progress tables are planned.

| Profile | Beam width | Generated pool per controller | Master limit per controller | Time limit per solve (s) |
|---|---:|---:|---:|---:|
| Quick | 4 | 1000 | 100 | 60 |
| Standard | 7 | 2600 | 220 | 600 |
| Extended | 10 | 6000 | 500 | 3600 |

## Documentation and research

The planned Quarto HI site separates package documentation, the accessible methods article and a formal working paper. All will use validated experiment snapshots.

## Versions

- 0.1.0 (development): Python restricted master, CLI and experiment archive.

## Contact and citation

Helga Ingimundardóttir, University of Iceland. Use the repository's GitHub issues for technical questions.

## Licence

Software source code is licensed under [MIT](LICENSE). Original documentation prose and explanatory figures are licensed under [CC BY 4.0](LICENSE-DOCS). These grants have separate scopes: configuration and experimental data are not relicensed by either notice, and third-party images, fonts, libraries and other assets retain their own terms. See each asset's attribution and metadata before reuse.

## Citation

See [CITATION.cff](CITATION.cff) for citation metadata.

## Existing model and workflow


[Read the article](https://tungufoss.github.io/deck-the-halls/) or open the [mobile installation guide](https://tungufoss.github.io/deck-the-halls/installation-guide.html). The Quarto site uses the shared `tungufoss/quarto-hi` article layout. The diagrams and results use the same geometry and JavaScript coverage function; no scenario PNGs are stored.

## Update and solve a plan

1. Run `npm ci` and `python -m pip install scipy`. Edit `living-room.yaml` to configure the window geometry, sockets, products and fixed hardware scenarios. Distances are metres along the unfolded inside walls; post wrapping distances are not projected widths.
2. Run `npm run check` and `npm run solve` (optionally `-- --config another-room.yaml`). The solver writes route data, the frame geometry and the numbered graph to `site/plan.js`, `site/graph.js` and `site/graph.svg`.
3. Run `npm run test` and `python check_plan.py` to independently check the saved routes and coverage. The Python validator accepts `--config`. Install Quarto 1.8+ and run `quarto render site` to render the article locally.

## Model

Each hardware scenario fixes the numbers of controllers and branches and their sockets. The solver works backwards from physical graph junctions, taking full edges until the residual LED length determines the starting fraction of the first edge exactly. There is no predetermined grid of stopping positions; all LED cable is allocated, including repeated passes and connections. The unlit leads are separate.

The open-source HiGHS MILP solver (through SciPy) selects connected walks from a bounded, diverse candidate pool. `TWINKLY_BEAM_WIDTH`, `TWINKLY_POOL_LIMIT`, `TWINKLY_MASTER_LIMIT` and `TIME_LIMIT` govern the search; defaults are 7, 2600, 220 and 50 seconds per master solve. A zero gap certifies the restricted master only, not global optimality across all possible walks. The solver seeks complete outer-frame coverage first, falling back to a strongly outer-frame-weighted solution if no such incumbent is found. Optional internal edges and outer-frame symmetry remain subject to the priority rules. Moving sash members are permitted but heavily penalised. Third and subsequent LED passes are penalised more than the second. Clear leads and J0 connections do not contribute to frame coverage.

The Dots-only scenarios compare the two owned sets, one additional Dots 200, two additional Dots 200, and one additional Dots 400. A separate Curtain scenario substitutes for G5's outer-frame requirement when its width and lead are sufficient; the bottom rail remains optional. Purchase price is calculated after solving each hardware configuration, rather than coupled to route selection.

The existing Pages workflow checks committed results. The new experiment workflow runs the solver independently.

### Experimental direct network routing

On the network-routing branch, install with `pip install -e .` and `npm ci`,
then run:

```sh
deck-the-halls solve --network --scenario B
# Or run all hardware scenarios and generate the existing plan:
deck-the-halls solve --network --all
PYTHONPATH=src python -m unittest discover -s tests -v
```

The Python MILP selects integer traversal counts on directed physical edges,
a first traversal (possibly partial), a terminal traversal, and shared
controller positions. Length and lead reach are enforced in millimetres.
Flow balance and a separate connectivity flow enforce a connected Euler
trail; the final traversal is selected explicitly and cannot run upwards.
Euler extraction only orders the selected traversals. Node.js still provides
the shared graph geometry and report serialization, but does not generate
candidate routes in this mode. The legacy solver is unchanged by default.

This is an experimental formulation, not yet a replacement for the published
results. It restricts partial starts to straight edges and final traversals
to lighting edges, allows repeated traversals, and uses exact union coverage
and repeat length. It uses an outer-first rule based on threshold coverage,
binary symmetry on explicitly paired optional members, and soft local/wall/type
symmetry. It does not reproduce legacy exact interval symmetry, congestion,
or lexicographic focal scoring. It reports a solver gap for its own model,
not a global certificate for the original continuous problem. A failed
time-limited solve is not evidence of infeasibility. No published plans or
archived experiments have been replaced.

#### Select the MILP backend

HiGHS (via SciPy) remains the default. To use Gurobi with a valid licence:

```sh
pip install -e '.[gurobi]'
TIME_LIMIT=3600 deck-the-halls solve --network --solver gurobi --all
TIME_LIMIT=3600 deck-the-halls solve --network --solver highs --all
```

Both backends receive the same sparse MILP matrix, objective, variable bounds,
integrality flags and row bounds. The time limit applies per solve attempt,
including any separate outer-frame fallback. Gurobi is optional and currently
supported for the direct network formulation only. No silent solver fallback
occurs if Gurobi is unavailable.

The existing archive command stores the backend, solver/interface version,
objective, best bound, gap, nodes, elapsed time and route result in each
scenario's JSON. Query `scenario_solver_stats` in a newly created or updated
archive for comparison without changing the existing tables. Use distinct run
IDs for each backend and archive validated plans before overwriting them.

#### Label symmetry breaking

The direct network MILP orders interchangeable branches by selected directed
starting-arc index within each controller. It orders interchangeable
controllers by integer splitter coordinate, breaking coordinate ties by their
first branch's starting-arc index. Controller equivalence requires the same
socket, branch count (hardware in the current formulation), dedicated-owner
role and edge-eligibility mask. These constraints do not change the lighting
objective or impose aesthetic symmetry. Ties can leave further label symmetry.
Benchmark against the unstrengthened model with:

```sh
deck-the-halls solve --network --solver highs --no-symmetry-breaking --scenario D
```

The scenario benchmark records whether symmetry breaking is enabled and the
number of branch/controller ordering constraints.

#### Two-stage matheuristic (experimental)

```sh
WARMUP_TIME_LIMIT=120 TIME_LIMIT=3000 deck-the-halls solve --network --solver highs --scenario B
TIME_LIMIT=3000 deck-the-halls solve --network --solver highs --cold-start --scenario B
```

Beam search generates candidate walks; a restricted version of the **same**
direct MILP selects them by linking the branch arc variables to candidate
selectors. All original direct-model constraints and objective coefficients
remain in place. The restricted incumbent is validated against the full
matrix and retained if exact search cannot improve it. Candidate search
and restricted MILP share the warm-up budget. Full MILP stages share the
separate exact budget; setup/validation overhead may be additional.

For native HiGHS starts install `pip install -e '.[highs]'`; otherwise SciPy
HiGHS uses an incumbent objective cutoff and preserves the validated
incumbent externally (not a native MIP start). Gurobi uses its native
MIP start. Cold-start comparison skips candidate generation. The archive
includes the warm-up objective and route record, final objective, bound,
gap, termination status and incumbent source. A fallback outer-frame
formulation is identified separately; no global certificate is claimed
for the historical model. The full model still needs the remaining exact
interval-symmetry, congestion and focal-objective requirements.

### Local community dashboard (HiGHS)

From a repository checkout, install the Python package with native HiGHS and
the JavaScript graph/guide dependencies:

```sh
pip install -e ".[highs]"
npm ci
deck-the-halls dashboard
```

Open http://127.0.0.1:8765. Review the YAML geometry, choose a scenario, set
independent warm-up and full MIP budgets in minutes, then save and start.
Snapshots default to every ten minutes (zero disables periodic snapshots; warm
and final results are still saved). The progress bars measure elapsed time,
not optimality. Native HiGHS reports improving incumbents; with the SciPy
fallback, intermediate snapshots retain the last known feasible solution.
A local random seed is generated once and stored in SQLite. The dashboard
stores configuration revisions, run parameters, events, and guide-ready
snapshots in `.deck-the-halls/history.sqlite`; selected runs can be manually
exported as JSON. Nothing is automatically uploaded. The JSON contains the
configuration geometry, so inspect it before sharing. No addresses or machine
names are collected. Gurobi remains a research command-line option:
`deck-the-halls solve --network --solver gurobi --scenario E`.
Set `SOLVER_RANDOM_SEED`, `WARMUP_TIME_LIMIT` and `TIME_LIMIT` (seconds for
the two limits) for reproducible command-line comparisons. Wall time can
vary even with a fixed seed. The dashboard is a local Python service alongside
the static Quarto documentation, not a hosted GitHub Pages solver.

Each run fixes the selected product inventory and socket assignments. The
dashboard derives the product choices from YAML `scenarios` (plus the fixed
hybrid scenario), rather than optimising which products to purchase. For
example, add a one-Dots-200 scenario with a unique ID, `sets: 1`,
`branches: [1]`, and `outlets: [0]`. All scenarios and retries share the
same SQLite history; every run records its selected inventory and assignments.
Use **Stop optimisation** to interrupt the current run without waiting for
the scheduled snapshot interval. The local runner checks approximately twice
per second, stops the process tree, retains the most recent recorded feasible
incumbent if one exists, and logs `user_interrupt` separately from time
limits and solver failures. With SciPy, a solution not yet returned by the
solver cannot be recovered on interruption.

The **Run history** page at http://127.0.0.1:8765/history reads the same
SQLite database, displays saved installation snapshots using the guide
renderer, and lets users filter by fixed inventory, sort by outer-frame
coverage, inspect past runs, and export selected runs. Missing metrics and
runs without an incumbent are shown explicitly, not as zero-valued results.

The history gallery groups repeated attempts by room and fixed product
inventory. Enter a stable room name when starting a run (previous names are
suggested). Older runs without a name are shown as “Unnamed room”. Select
one or more rooms and termination statuses, optionally filter by minimum and
maximum quantities of each product and by total or additional purchase cost.
Local inventory and unit-price overrides are saved in the same SQLite
database, independently of immutable optimisation records. Additional cost
deducts owned products per candidate installation, not across multiple rooms
simultaneously; missing prices produce unknown costs, not zero. Currency is
a label for your entered prices, not automatic currency conversion.

### Sequential community test batch (experimental)

```sh
pip install -e ".[highs]"
npm ci
bash test.sh --list
bash test.sh --allow-partial --resume
```

Defaults: 15 minutes warm-up, 60 minutes full MIP and 10-minute snapshots,
living room first, sequentially, using the same local history database and
persistent seed. `--resume` skips matching completed attempts; failed or
interrupted attempts are retained and can be retried. Ctrl+C requests a
logged interruption. Do not run the interactive solver concurrently against
the same database. Source configurations are not overwritten; the exact
batch input manifest is kept locally.

All 27 defined scenarios now enter the shared direct-arc MILP. Native
living-room geometry retains its continuous floor-splitter formulation; the
four explicit community graphs use measured network shortest-path distances
and fixed published controller/socket/splitter assignments. The adapter
does not infer extra edges, optimise product selection, or silently use
Euclidean reach. The published community preference weights for connections,
repeat and optional members are applied; declared window ranges and type symmetry
groups are used for matching coverage pairs. Other advanced room-specific symmetry,
window completeness and corner-traversal preferences are not yet translated
into the direct MILP. All four explicit rooms have passed short feasible
solution smoke tests using SciPy HiGHS; native highspy and the full-length
batch remain to be tested. Unknown graph/product inputs fail preflight.

#### Threshold coverage and aesthetic symmetry (direct MILP)

For each lighting edge e (not J0), let d_e be its length in integer mm,
c_e the unique illuminated length in mm, and x_e a binary coverage indicator.
The default threshold is strictly more than one-third: T_e = floor(d_e/3)+1.
The two rows c_e >= T_e x_e and
c_e <= T_e-1 + (d_e-T_e+1)x_e enforce the exact equivalence.
A 2190 mm edge qualifies at 731 mm, not 730 mm. Set
`coverageThresholds: {default: "1/3", J1: "1/3"}` in YAML to override
the strict fractional threshold by class, or use
`edgeCoverageThresholds: {"0": "1/2"}` for an edge index (or unique graph
segment ID). Thresholds must be in [0,1).

Coverage credit is d_e x_e; actual illuminated length is c_e, not the credit.
Full traversals and partial starts still consume their exact physical cable
length, and repeat and sash penalties still use actual length. The outer-first
stage now requires all eligible J1 edges to qualify, rather than every
millimetre to be lit. Explicit hard optional-member symmetry compares binary
coverage rather than exact lengths.

For each geometric pair (e,f), delta = |x_e-x_f| is enforced by four linear
inequalities. Local reflection, wall reflection and translated same-type
windows generate pairs only where the actual endpoints, length and class match.
Unmatched edges are not invented. Use `symmetry.edgePairs` with local, global
or type lists of edge-index/unique-ID pairs for other correspondences.
The penalty is the category weight times the mean edge length in mm times
delta, to use the same length scale as the coverage credit. Local, global,
and type weights are configurable as localWeight, wallWeight, and typeWeight.
The reported score is 1 minus the fraction of mismatched pairs (null when no
pairs exist); absence of a pair is not evidence of symmetry.

The restricted candidate MIP and full direct MIP use the same variables,
thresholds and objective; beam candidate ranking remains approximate. Both
stages preserve actual and credited lengths, per-edge threshold decisions,
and symmetry metrics. Archived histories predate this change where their
model version is absent; the batch resume check will not skip a new-model
run based on an old-model result. Do not compare the objectives or bounds
of different model versions directly.

A potential warm-up improvement is restricted dynamic programming (resource
labels by vertex, used cable, covered-edge mask and first/end feasibility).
Compare it against the existing reverse beam candidate generation at equal
warm-up budgets; the full MILP remains the exact joint optimisation stage.
