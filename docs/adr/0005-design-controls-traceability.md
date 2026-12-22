# ADR-0005: Design controls and traceability matrix for reusable blocks

**Status:** Accepted

## Context

The Studio's reusable building blocks (gain stages, mirrors, references, filters, converters) are meant to be reused across projects, not just drawn once. Teams that work under design-history practice — for example medical-device software and hardware under ISO 13485-style controls — need to show, for every block: who owns it, what revision it is at, how mature it is, which requirements it implements, what verification evidence backs those requirements, what can fail, and what changed between revisions. Most of that evidence is naturally produced in a schematic tool: schematics, flat netlists, and simulations.

We want that workflow inside the Studio while keeping the app a local, zero-backend, zero-network tool and without claiming to be a certified quality-management system.

## Decision

Add a fourth top-level view, **Design Controls**, and a domain layer under `src/blocks/`:

- **Blocks** (`blockCatalog.ts`) are controlled records with an id, category, revision, owner, maturity (`concept` → `schematic` → `simulated` → `verified` → `frozen`), summary, schematic, ports, parameters, process note, optional standalone bench source, and tags. Block schematics open in the editor like examples.
- **Records** (`designRecords.ts`) hold requirements (`UR-###` / `DR-###`), verification items (`VE-###`), risk items (severity × occurrence × detection, RPN bands low ≤ 40, medium 41–100, high > 100), and change-history entries. Built-in records ship as read-only data.
- **Traceability** (`traceability.ts`) computes the matrix, coverage (`covered` / `partial` / `gap`), blocking and follow-up gaps, risk bands, per-block roll-ups, summaries, and CSV / Markdown exports through pure functions that are tested directly.
- **Local overrides** (requirement status, verification status, added draft requirements) are layered over built-ins via `applyOverrides`, persisted in `localStorage` under `attrinano_trace_overrides`, and resettable from the view. Built-in records are never mutated.
- **Standalone block simulation** runs the block's own flat SPICE netlist in the worker; a bench source is prepended only for that simulation and never enters the block's schematic or exported netlist.

## Consequences

- Reviewers get one screen that goes from requirement to implementing block to evidence to residual risk, plus downloadable artifacts (`attrinano-design-controls.md`, `attrinano-traceability-matrix.csv`) for design-review records.
- The built-in record set is internally consistent: the matrix for the shipped catalog has zero open items, and tests assert that invariant. Editing a requirement or verification status to `planned` / `draft` must immediately surface the corresponding gap.
- The feature is explicitly a traceability workflow, not a certified QMS; the UI carries a standing disclaimer and does not use certification marks.
- Adding a block means adding its catalog entry and linking it to at least one requirement, otherwise `findGaps` reports it as an uncovered block.
- Traceability logic is pure and lives behind `src/blocks/traceability.ts`, so the view stays a thin renderer.

## Alternatives considered

- Separate QMS/PLM backend: rejected — breaks the local-only, zero-network constraint and adds accounts and servers.
- Free-form notes on blocks instead of structured records: rejected — cannot compute coverage, gaps, or RPN roll-ups.
- Storing overrides in IndexedDB alongside saved projects: workable, but `localStorage` keeps the traceability state readable, synchronous, and easy to reset independently of saved schematics.
