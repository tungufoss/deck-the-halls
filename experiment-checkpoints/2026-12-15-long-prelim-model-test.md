# Longer paired preliminary test

Issue #32. Builds on run 49659657002.

- Fixed inventory: two Dots 400 sets, sockets 1 and 2.
- Variants: aesthetic symmetry off and on, with identical published living-room inputs.
- Direct arc MILP, native HiGHS, seed 487005180.
- Each parallel job allows 60 seconds of warm-up and 21,000 seconds (350 minutes) of full search. GitHub-hosted jobs have a 360-minute limit.
- The workflow publishes aggregate metrics only and dispatches the Pages workflow after the metrics are available. Routes and local SQLite history remain private.

## Superseded attempt

Actions run 49665953221 (commit d31fcd2) was cancelled before results to replace the artifact handling for reruns. Both cancellations are recorded in local SQLite. The replacement is run 49666275996, commit 05a04de.

## Completed replacement

Run 49666275996, source 05a04de44049da80907b829a6cf35f24de5a7635, completed successfully. Aggregate results are in prelim-49666275996-summary.json and both variants are recorded in the local SQLite history. Both reached the time limit. Without symmetry the gap was 7.2497%; with symmetry it was 8.5948%. The action runtime upgrades apply to future runs.
