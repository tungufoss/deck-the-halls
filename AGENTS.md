# Agent instructions

## Branch and model ownership

Keep the friendly walkthrough and LaTeX placeholder on `docs`, not `main`.
`main` owns the solver, configuration, local tools and CI definitions; `experiment-history`
owns the append-only publication archive. Do not merge archive data or publication
sources into the solver branch. Direct routing with the candidate-MIP warm-up is
the default local model; use the historical candidate-only path explicitly for
publication-baseline runs until new-model experiments are reviewed.

## Reproducible optimisation runs

For repository-owned experiments, checkpoint the work in Git between runs so the next agent can reconstruct exactly what was attempted.

- Before starting a run, review the current branch, Git status, previous run records and YAML. Commit the exact input YAML, product scenario, solver/model settings and relevant code changes in a clearly labelled checkpoint.
- After each run (including timeouts, infeasibility, failures and user interrupts), save its results and metrics in the same append-only SQLite history database. Never delete or recreate history merely to start another run.
- Commit a consistent SQLite database snapshot together with the corresponding YAML, result files, generated figures and other reproducibility artifacts where applicable. Use SQLite's backup API or close the writer and checkpoint the WAL before copying; do not commit a live database with its WAL/SHM sidecars, temporary files or caches.
- Record the run ID, scenario, fixed product inventory, seed, solver/version, time budgets, termination status, and applicable objective, bound and gap. Link the relevant issue in the commit message. Keep enough information to distinguish failed attempts from successful runs.
- Use a dedicated experiment branch and one checkpoint commit per completed attempt where practical. Do not overwrite prior records. Before the next run, inspect the latest checkpoint and database.
- The community user's local database and private YAML remain local and ignored by default. Do not commit or push participant data, identifying information, or private geometry without explicit permission. For approved research artifacts, stage the selected consistent snapshot explicitly; do not force-add the entire ignored working directory. Inspect the staged diff before committing. Do not push unless authorised.


## Versioned research experiments

Do not rerun all community experiments on a routine commit. Release a new
solver tag only for an intentional model/algorithm version; a version tag
triggers all published scenarios. A newly added community room uses the latest
solver tag and runs only its own fixed inventories. Do not retag old results
or silently compare incompatible model objectives. Keep historical publication
data until the new run databases and figures have been reviewed.
