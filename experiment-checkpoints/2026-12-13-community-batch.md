# Community batch checkpoint — 2026-12-13

- Issue: [#32](https://github.com/tungufoss/deck-the-halls/issues/32)
- Branch: `feature/network-flow-routing`
- Source revision: `215a3564e480abcca1431ab4cf353c40fbae5b1b`
- Input: `living-room.yaml`, expanded by `deck_the_halls.batch.discover` with the three published gallery scenarios. First job: Living Room / scenario `2` (two fixed Dots 400 sets; branches `[2, 2]`; outlets `[0, 1]`).
- Exact first-job configuration SHA-256: `503024b99712ee5a659244220599f232bb3631517154faf6d61299694f574364` (3,081 bytes).
- Community submissions: five checked-in graph JSONs; batch preflight found 27 runnable scenarios and zero blocked scenarios. Living Room is first.
- Solver: native HiGHS via `highspy` 1.16.1; Python 3.13; backend callback supports improving-incumbent events and complete MIP starts. Dashboard persists validated incumbent snapshots in the existing local SQLite history.
- Seed: `487005180`, read from the existing `.deck-the-halls/history.sqlite` settings table. The database contained zero prior runs; it is retained and will be appended to.
- Budgets: warm-up 900 seconds; full MIP 3,600 seconds; periodic snapshot interval 600 seconds. Sequential execution with `--resume`; matching completed runs are skipped.
- Starting repository change: closes each dashboard SQLite connection after transaction completion. This fixes three Windows test cleanup errors and makes backup/close behavior reliable.
- Validation before the run: 16 unit tests pass (one optional Gurobi test skipped); batch `--list` reports exactly 27 runnable scenarios.
- Current result: not started at checkpoint creation.

The repository's local history database, generated run folders, and source room configurations remain subject to the privacy and staging rules in `AGENTS.md`. This checkpoint records the committed source inputs and exact experiment parameters; per-attempt metrics will be recorded after completion.
