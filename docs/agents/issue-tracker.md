# Issue tracker

This repo has no remote configured and does not publish from this workspace. Work is tracked as local markdown under `.scratch/schematic-studio/` (git-ignored scratch space).

## Layout

- `.scratch/schematic-studio/SPEC.md` — synthesized product spec.
- `.scratch/schematic-studio/issues/NN-slug.md` — tickets in dependency order, one ticket per file.
- Each ticket lists **Blocked by**, **Status**, and **Acceptance criteria** as checkboxes.
- `Status` values: `ready-for-agent` (open, agent-grabbable), `in-progress`, `done`.
- Blocking edges are plain references to ticket numbers/titles.

## Working the queue

Take any `ready-for-agent` ticket whose blockers are all `done`. Mark it `in-progress`, implement it, verify every acceptance criterion, then set it to `done` and check off the criteria. Do not edit a completed ticket's scope; open a new one instead.

## Publishing a clean remote (manual, human-only)

Do not push this workspace to a shared remote. If publishing later, create a fresh repository and push the clean tree; see `scripts/publish-wizard.sh`.
