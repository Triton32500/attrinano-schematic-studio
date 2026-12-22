# AttriNano Schematic Studio — Glossary

Domain language for the Studio. Use these terms exactly in code, UI copy, tests, tickets, and docs.

## Schematic capture

- **Schematic** — the electrical drawing of one circuit: its components, wires, and text notes. It carries connectivity, not simulation results.
- **Component definition** — an entry in the component catalog describing one part type (label, category, pins, default value, reference prefix, hint). Never called a "symbol" in code.
- **Component** (or **component instance**) — one placed occurrence of a component definition, with a reference designator, value, position, and rotation. "Part" is acceptable in user-facing copy only.
- **Reference designator** — the display name of a component (`R1`, `M3`, `VOUT`), editable by the user and used in netlists. Components with an empty prefix (rails, grounds, markers) have no designator.
- **Symbol** — the drawn glyph for a component definition on the canvas.
- **Pin** — a named electrical contact on a component definition. Every pin has a grid-aligned position in the schematic. UI copy may call a schematic **Terminal** (`PIN` element) a "Pin"; in code it is a `PIN` component.
- **Wire** — an ordered polyline of grid-aligned vertices. A wire may bend; its vertices and the grid points it passes through are all electrically connected.
- **Vertex** — one point of a wire.
- **Junction dot** — the filled dot drawn where three or more conductors meet, or where a wire meets a pin on a through-wire. It is a visual consequence of connectivity, never stored data.
- **Net** — one electrically connected set of pins, computed from pins and wires. A net is either **named** or **auto-named** (`N1`, `N2`, …).
- **Ground** — the reference net `0`, created by any Ground element (or a VSS rail).
- **Supply net** — `VDD`, created by any VDD rail element. A supply net is an ordinary named net to the simulator.
- **Named net** — a net whose name comes from a Port, Terminal, rail, or ground element. Explicit names win over auto-names.
- **Port** — a named signal entry/exit drawn on the schematic and exported as a subcircuit terminal. In code, the `PORT` component.
- **No-connect marker** — an explicit "leave open" flag drawn on an unused pin; excluded from net extraction.
- **Text note** — free annotation on the schematic with no electrical meaning.
- **Snap grid** — logical 10-unit grid used for placement and wiring; **dot grid** — 20-unit visual guide.

## Documents and workspace

- **Circuit document** (or **document**) — the unit of work: a name, description, schematic, chosen netlist format and process, optional source example, and save timestamp. A **tab** is the editor's view of one open document.
- **Workspace** — the set of open documents and which one is active. The workspace is not itself saved; documents are.
- **Library** (or **shelf**) — the left panel listing the component catalog, grouped by category, with search.
- **Inspector** — the right-panel view for editing the selected component's/note's properties.
- **Netlist panel** — the right-panel tab showing the synthesized netlist for the active document, its format and process, and the circuit-check banner.
- **Inspector** — the right-panel tab for editing the active document's metadata and the selected component's, wire's, or note's properties. (See above.)
- **Study panel** — the right-panel tab showing the engineering breakdown of the active example document or reusable block.
- **Simulate panel** — the right-panel tab holding transient settings (step, stop time), the Run control, run statistics, and the waveform panel.
- **Status bar** — the bottom strip: transient message, save state, document counts (components, wires, nets, pins), circuit-check chip, simulation state, shortcut hint, and the "Local only" badge.
- **View** — one of the top-level destinations: **Gallery**, **Editor**, **Design Controls**, or **Learn**.
- **Project info** — the summary of the active document: counts of components, wires, nets, and pins, plus process, format, and save state.
- **Local profile** — the optional display name stored in this browser for published snapshots. It is not an account.

## Synthesis and verification

- **Net extraction** — deriving the net map from a schematic. It is purely topological.
- **Netlist** — the textual circuit description produced from a schematic and a chosen process and format.
- **Process** — the target technology preset supplying model names, library header, and default device sizing (SKY130, IHP SG13G2, or the generic AttriNano reference models).
- **Format** — the netlist dialect: flat **SPICE**, **SPICE subcircuit**, or **Spectre**.
- **Circuit check** — a static review of the schematic reporting errors (e.g. an unwired port) and warnings (floating pins, missing ground, duplicate designators). A document is **checked** after a review and **not checked** after any schematic edit.
- **Testbench** — the in-browser transient simulation of the active document's flat SPICE netlist. Simulation always runs the flat SPICE dialect, whatever display format the document has chosen.
- **Transient engine** — the MNA solver in the Web Worker: linear R/C/L with backward-Euler companions; independent DC/SIN/PULSE/PWL/EXP sources; linear controlled sources E (VCVS), G (VCCS), F (CCCS) and H (CCVS); ideal op-amps; square-law MOSFETs; PN diodes; and NPN/PNP bipolar transistors (Ebers-Moll transport model). The exported `AN_OPAMP` macro body is skipped because op-amps are solved natively. Scope and limits are recorded in ADR-0003.
- **Simulation run** — one execution of the transient engine producing **waveforms** (time series of node voltages) and run stats. A run is not stored in the document; it is kept per open tab for the session.
- **Waveform panel** — the plot area shown when a simulation run has produced waveforms, with a trace legend that can hide or show individual waveforms.
- **Breakdown** — the original AttriNano engineering study attached to an example: overview, operating principle, key equations, use cases, drawbacks, and design tips.
- **Example circuit** — a built-in, fully wired reference schematic shipped with its breakdown.
- **Circuit index** — the curated learning catalog of analog/mixed-signal topics, each optionally linked to an example circuit.

## Design controls and traceability

The Design Controls view applies design-history practice inspired by ISO 13485 to reusable circuit blocks. It is a traceability workflow for design reviews, not a certified quality-management system.

- **Design block** — a reusable, controlled circuit building block from the block catalog: stable `id`, name, category, revision, owner, maturity, summary, schematic, ports, parameters, process note, optional bench source, and tags.
- **Block maturity** — the controlled stage of a design block, in order: `concept` → `schematic` → `simulated` → `verified` → `frozen`.
- **Bench source** — an optional temporary excitation line used only when a block is simulated standalone from the Design Controls view. It is never part of the exported schematic netlist or the block's own SPICE deck.
- **Requirement** — a testable statement of what a block family must do, with an `id` (`UR-###` user requirement or `DR-###` design requirement), kind, priority (`must` / `should` / `could`), implementing block ids, optional verification id, and status (`draft` / `approved` / `verified`).
- **Verification item** (= verification evidence) — one check that demonstrates a requirement is met: `id` (`VE-###`), owning block, method (test / inspection / analysis …), procedure, pass criteria, evidence trail, and status (`passed` / `planned` / `failed`).
- **Requirement coverage** — `covered` when the requirement is verified and its linked evidence has passed; `partial` when only one of the two holds; `gap` otherwise.
- **Risk item** — a design-FMEA line for a block: failure mode, effect, severity, occurrence, detection, and a mitigation that names its controlling block and evidence.
- **RPN** (risk priority number) — severity × occurrence × detection. **Risk band**: `low` ≤ 40, `medium` 41–100, `high` > 100.
- **Change entry** — revision-history record pairing a block revision with its date and a summary of what changed.
- **Traceability matrix** — requirement-by-requirement rows mapping each requirement to its kind, priority, editable status, implementing blocks, verification evidence, and coverage.
- **Open traceability item** (= gap) — a finding raised by the matrix: missing blocks or evidence, evidence not yet passed, unverified requirements, uncovered blocks, unmitigated high risks, or draft requirements. A gap is **blocking** when it stops a design review from passing, otherwise a **follow-up**.
- **Traceability summary** — the roll-up of requirement coverage, verification pass counts, risk counts (including highest RPN), maturity distribution, blocking gaps and follow-ups, and overall coverage percentage.
- **Local override** — a status edit, verification status change, or added draft requirement layered over the immutable built-in records. Local overrides live only in this browser and can be reset from the Design Controls view.
- **Design-control report** — the Markdown export of blocks, requirements, evidence, risks, and change history; the matrix is also exportable as CSV.

## Publishing

- **Published circuit** — a snapshot of a document that the user shared to the local gallery from this browser, with title, author, description, process, schematic, and publish timestamp.
- **Gallery** — the view presenting built-in example circuits, published snapshots, and saved projects, with previews and entry points to open, study, or remove them.
- **Local only** — the standing promise that the Studio makes no network requests: all data (saves, snapshots, profile, overrides) stays in this browser's storage.
- **Release bundle** — the static site produced by `npm run build` in `dist/` (plus the `dist.zip` archive made by `npm run package`), ready to upload to any static host.
