# AttriNano Devices — Schematic Studio

A simple online chip design studio: browser-based schematic capture, netlist synthesis, transient simulation, and design-control traceability by **AttriNano Devices**.

Everything runs in the browser: there is no backend and no runtime network access. Saves, published snapshots, traceability overrides, and preferences stay on the local device.

## Simple by default

The Studio opens straight on the schematic with a worked amplifier loaded, so the whole loop is: pick a part, click the sheet, type its value, press **Run**, and read the waveforms.

- **Schematic-first shell** — boot view is the editor with the library and side panel closed; the top bar keeps only the five theme swatches and a primary **Run** button. Supporting actions live in the File / Edit / Circuit / View menus. Navigation is **Schematic**, **Examples**, **Guides**, **Blocks**.
- **Place and size in one motion** — ten quick parts (`R C L D V I NMOS PMOS GND Port`) sit on the toolbar; **More parts** opens the full library. Placing a part opens a compact value card in place with the value selected, so you type and press Enter. Double-click any part or note (or press Enter on a selection) to edit it again; right-click for Edit value / Rename, Rotate, Inspect, Delete. The Text tool edits a note in place.
- **Panels when needed** — **Run** opens the side panel on Simulate with waveforms; Check with findings opens Netlist; Inspect opens Inspect; clicking **Panel** or the brand/Examples/Guides/Blocks nav is always available. The full value table and editable deck remain in the Netlist tab.
- **LTspice-style device models** — right-click a part and choose **Attributes…** (or use the quick card / Inspector) to edit every parameter as its own field: MOS `W L M VTO KP LAMBDA`, diode `IS N RS`, BJT `BF IS BR`, op-amp `A RO GBW`, resistor/capacitor/inductor parasitics (`CPAR LSER RSER RPAR`), and every `SIN`/`PULSE` source argument. Empty fields fall back to the built-in model defaults shown as placeholders, and the transient engine actually honours the values.

See `docs/adr/0007-simple-schematic-first-shell.md` and `docs/adr/0008-device-model-and-parameter-editing.md`.

## Capabilities

- **Examples (Gallery)** — built-in reference circuits with live thumbnails, search and category filters, locally published snapshots, saved projects, and entry points to open, read the guide, or study a circuit.
- **Editor shell** — menu bar (File / Edit / Circuit / View), tool ribbon with quick parts, document tabs, collapsible library, collapsible Netlist / Inspect / Study / Simulate side panel, waveform plotter, and status bar.
- **Schematic canvas** — 20 px dot grid with 10 px snap, orthogonal wire routing, drag, rotate, delete, pan/zoom, text notes, live placement preview, an on-canvas quick value editor, and a right-click component menu.
- **Component library** — NMOS/PMOS MOSFETs, NPN/PNP BJTs, diodes, R/C/L passives, DC and waveform sources, supplies, ground, ports, terminals, no-connects, probes, and an ideal op-amp.
- **Device model & parameter editing** — a full attribute editor for every model-bearing part (inline in the Inspector and as a wide dialog from the canvas menu or quick card), backed by `src/model/params.ts`: MOS sizing and `VTO`/`KP`/`LAMBDA`, diode `IS`/`N`/`RS`, BJT `BF`/`IS`/`BR`, op-amp `A`/`RO`/`GBW`, passive parasitics (`CPAR`, `LSER`, `RSER`, `RPAR`), and separate fields for `SIN`/`PULSE` waveform arguments. Values are stored in the component's value text, so they survive save/load, undo/redo, export, deck write-back, and simulation.
- **Netlist synthesis and editing** — grid union-find net extraction, then SPICE (flat), SPICE subcircuit, or Spectre export for SKY130, IHP SG13G2, or generic AttriNano reference models. Non-default device-model and parasitic parameters are appended to element lines; default-only lines are unchanged. The Netlist tab adds a filterable **component value table** for every part on the sheet and an **editable deck** with the generated netlist as its base. "Apply values to schematic" parses edited element values (R, C, L with parasitics, sources and waveforms, MOS `W`/`L`/`M` and model overrides, diode and BJT parameters, op-amp `A`/`RO`/`GBW`) back onto the schematic via `src/netlist/deckEdit.ts`; unmatched deck lines are reported and kept in the edited deck. An edited flat SPICE deck is copied, exported, and simulated directly with the testbench `.tran` settings.
- **Transient simulation** — in-browser modified-nodal-analysis engine in a Web Worker and a multi-trace waveform panel, honoring the edited device and parasitic parameters.
- **Circuit guides** — a long-form reading page for every built-in example: how to read the schematic, a part-by-part role table, step-by-step operation, key equations, real applications, speed/transition/accuracy limits, a design checklist, common mistakes, FAQ, and related topics. The **I2C Open-Drain Bus Driver** guide covers wired-AND sharing, arbitration, pull-up selection, bus-capacitance limits, and rise/fall-time budgets across speed modes.
- **Blocks (Design Controls)** — reusable controlled blocks, requirements, verification evidence, risk items with RPN, change history, a computed traceability matrix, local status overrides, standalone block simulation, and CSV / Markdown exports.
- **Guides (circuit index)** — an AttriNano study catalog covering amplifiers, references, regulators, data converters, memory, and devices, cross-linked to built-in examples and guides.
- **Local-first storage** — IndexedDB for saved documents, `localStorage` for published circuits, profile, theme, and traceability overrides; JSON import/export, PNG export, and netlist download.
- **Five themes** — `white` (default light), `grey` (soft light grey), `dark-red`, `green`, and `blue`. Old saved theme ids fall back to `white`.

## Simulation engine

`runTransient(netlist)` in `src/sim/engine.ts` is the single simulation seam; the Web Worker is a thin adapter around it.

| Element | Support |
| --- | --- |
| Resistors, capacitors, inductors | Linear R/L/C with backward-Euler companions; optional parasitics `CPAR`/`LSER` (R), `RSER`/`LSER`/`RPAR` (C), `RSER`/`CPAR`/`RPAR` (L) expanded around hidden `__` nodes |
| Independent sources (V, I) | `DC`, `SIN(Voff Vamp Freq [Td [Theta [Phi]]])`, `PULSE` (Studio shorthand `PULSE(low high frequency)` and full SPICE `PULSE(V1 V2 [Td [Tr [Tf [Pw [Per]]]]])`), `PWL`, `EXP` |
| Controlled sources | `E` (VCVS), `G` (VCCS), `F` (CCCS), `H` (CCVS) |
| Op-amp | `X… inp inn out AN_OPAMP [A=…] [RO=…] [GBW=…]` solved natively; defaults `A=1e5`, ideal output `RO=0`, no pole `GBW=0`; `GBW>0` adds a dominant pole `f_p = GBW / A` (backward-Euler). The exported `.subckt AN_OPAMP … .ends` macro body is ignored so its internal node names cannot collide with circuit nodes |
| MOSFETs | Square-law NMOS/PMOS with triode and saturation regions, `W`/`L`/`M` sizing, and `VTO`/`KP`/`LAMBDA` from built-in defaults (0.45 V / 170 µA/V² / 0.05 1/V NMOS; −0.45 V / 50 µA/V² / 0.06 1/V PMOS), `.model` card, or instance overrides; fixed-point linearised per time step |
| Diodes | PN junction exponential with `IS`, `N`, `RS` (series resistance expanded as an internal node); Newton-linearised with junction voltage limiting |
| BJTs | NPN/PNP Ebers-Moll transport model honoring `BF`, `IS`, `BR` (defaults: IS = 1e-15, BF = 100 NPN / 60 PNP, BR = 1); Newton-linearised with junction voltage limiting |

Solves a dense system with Gaussian elimination and partial pivoting. `.tran` reads step and stop time; `.print tran v(node)…` selects up to eight traces and `v(*)` selects up to seven named nodes. Empty netlists, missing ground, singular matrices, and current-controlled sources with an unknown controlling source fail with clear messages.

**Scope:** the engine is a compact teaching and design-review simulator. MOS/BJT results are indicative, not silicon-accurate (no transistor parasitic capacitances, base resistance, or Early effect), and foundry model cards outside the listed Level-1 / Ebers-Moll parameters are not interpreted. AC/DC sweep, noise, and harmonic-balance analyses are out of scope. See `docs/adr/0003-compact-transient-engine.md` and `docs/adr/0008-device-model-and-parameter-editing.md`.

## Design controls and traceability

The **Design Controls** view applies design-history practice inspired by ISO 13485 to reusable circuit blocks under `src/blocks/`:

- **11 controlled blocks** with revision, owner, maturity (`concept` → `schematic` → `simulated` → `verified` → `frozen`), ports, parameters, process note, optional standalone bench source, and schematic.
- **Records** — 15 requirements (`UR-###` / `DR-###`), 15 verification items (`VE-###`), 11 risk items with severity × occurrence × detection, and 12 change-history entries.
- **Traceability** — `buildMatrix`, `findGaps`, `summarize`, and `rollUpBlock` compute coverage (`covered` / `partial` / `gap`), blocking findings, follow-ups, risk bands, and maturity distribution. The shipped catalog has zero open items, asserted by tests.
- **Local overrides** — requirement status, verification status, and added draft requirements are layered over immutable built-ins, persisted under `attrinano_trace_overrides`, and resettable.
- **Exports** — design-control report (`attrinano-design-controls.md`) and matrix CSV (`attrinano-traceability-matrix.csv`).

This is a traceability workflow for design reviews, not a certified quality-management system. See `docs/adr/0005-design-controls-traceability.md`.

## Development

Requires Node 20+.

```
npm install
npm run dev        # local dev server
npm run typecheck  # strict TypeScript, no emit
npm test           # Vitest suite
npm run verify     # typecheck + tests + production build
npm run release    # verify + package the static site zip
npm run preview    # serve dist/ locally
```

Output goes to `dist/`. The build emits `404.html` and `.nojekyll` for static hosting, and `npm run release` writes a deterministic archive to `release/attrinano-schematic-studio-<version>.zip`.

## Publishing

- **GitHub Pages** — `.github/workflows/deploy-gh-pages.yml` runs typecheck, tests, build, and deploys `dist/` on every push to `main` (also runnable manually).
- **Human-run wizard** — `bash scripts/publish-wizard.sh <owner>/<repo>` verifies the release, creates a **fresh** repository with the GitHub CLI, pushes `main`, and enables Pages. The agent sandbox cannot create accounts or hold credentials.
- **Any static host** — upload the contents of `dist/` or the release zip.
- **Repository hygiene** — publish into a clean repository with a single fresh history. Never push this tree onto a repository that still carries earlier, incompatible license history.

## Architecture

| Path | Responsibility |
| --- | --- |
| `src/model/` | Domain types, component catalog, geometry helpers, shared value-editing contract, device-model parameter schemas and field editing (`params.ts`) |
| `src/render/` | Canvas glyph drawing |
| `src/canvas/` | Controlled interactive schematic canvas |
| `src/netlist/` | Topological net extraction, circuit check, SPICE/Spectre export |
| `src/sim/` | Transient MNA engine and tests |
| `src/worker/` | Web Worker adapter and async client |
| `src/editor/` | Pure workspace reducer, editing commands, document file format |
| `src/storage/` | IndexedDB/localStorage adapters, publish and download helpers |
| `src/blocks/` | Design blocks, design records, traceability functions |
| `src/data/` | Built-in examples (7), circuit index, and long-form circuit guides |
| `src/theme/`, `src/styles/` | Theme providers, tokens, and stylesheets |
| `src/ui/`, `src/app/` | React views, panels, modals, floating-UI placement helper, and the app shell |

Domain vocabulary lives in `GLOSSARY.md`; decisions are recorded in `docs/adr/`.

## License

MIT © 2026 AttriNano Devices. See [LICENSE](./LICENSE).
