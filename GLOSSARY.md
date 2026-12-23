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
- **Quick editor** — the floating canvas card that edits a component's reference designator and value (or a port's net name) or a text note in place. It opens when a part is placed, on double-click, on Enter for the selection, or from the canvas menu; Enter applies and Escape closes.
- **Canvas menu** — the right-click context menu on the schematic: Edit value / Rename, Attributes… (for parts with structured parameters), Rotate, Inspect, Delete, and Fit to view. Right-clicking while a drawing tool is active returns to Select.
- **Quick parts** — the ten common parts pinned to the toolbar (`R`, `C`, `L`, `D`, `V`, `I`, `NMOS`, `PMOS`, `GND`, `Port`). **More parts** opens the full library.
- **Value-editing contract** — `VALUE_TYPES`, `hasEditableValue`, and `valuePlaceholder` in `src/model/catalog.ts`, shared by the quick editor, Inspector, and component value table so every surface agrees on which parts carry a value.
- **Attribute editor** — the structured per-part editor for a component's base value, source waveform arguments, MOS sizing, device-model overrides, and passive parasitics, built on the shared field API in `src/model/params.ts` (`getValueFields`, `setValueField`, `hasModelOverrides`, `resetModelFields`). It renders inline in the Inspector and as the **attribute dialog** opened from the canvas menu's Attributes… action or the quick editor. Fields commit on Enter or blur; an empty optional field means "use the model default" and shows that default as its placeholder.
- **Device model parameters** (or **model overrides**) — per-instance overrides of the built-in reference device models, stored as `KEY=value` tokens in the component's value string (MOS `W L M VTO KP LAMBDA`, diode `IS N RS`, BJT `BF IS BR`, op-amp `A RO GBW`). Built-in defaults (`MODEL_DEFAULTS`): NMOS `VTO=0.45`, `KP=170u`, `LAMBDA=0.05`; PMOS `VTO=-0.45`, `KP=50u`, `LAMBDA=0.06`; diode `IS=1e-14`, `N=1.05`, `RS=0`; NPN `BF=100`, `IS=1e-15`, `BR=1`; PNP `BF=60`, `IS=1e-15`, `BR=1`; op-amp `A=1e5`, `RO=0` (ideal output), `GBW=0` (no dominant pole). In simulation a `.model` card overrides the built-in defaults, instance parameters override the card, and the attribute editor's **Reset model** action clears explicit overrides.
- **Parasitics** — optional ideal internal elements attached to a passive part: resistor `CPAR` (parallel C) and `LSER` (series L); capacitor `RSER` (ESR), `LSER` (ESL), and `RPAR` (leakage); inductor `RSER` (DCR), `CPAR` and `RPAR`. They are stored after the base value in the component value (`10k CPAR=1p LSER=2n`) and exported only when non-zero; the transient engine expands them around internal `__` nodes that never appear in waveform output.
- **Deck parameter export** — non-default model and parasitic parameters are appended to device lines in SPICE (`VTO=0.3 KP=100u`) and Spectre (`vto=0.3 kp=100u`) formats; lines with only default parameters stay unchanged. Deck write-back reads those parameters back into the component value.
- **Snap grid** — logical 10-unit grid used for placement and wiring; **dot grid** — 20-unit visual guide.

## Documents and workspace

- **Circuit document** (or **document**) — the unit of work: a name, description, schematic, chosen netlist format and process, optional source example, and save timestamp. A **tab** is the editor's view of one open document.
- **Workspace** — the set of open documents and which one is active. The workspace is not itself saved; documents are.
- **Library** (or **shelf**) — the left panel listing the component catalog, grouped by category, with search. It starts closed and is toggled by **More parts** or the View menu.
- **Schematic-first shell** — the default editor boot: the schematic fills the workspace with the library and side panel closed, and the top bar keeps only the theme swatches and the **Run** button.
- **Run** — the primary top-bar action (also Circuit → Run simulation and `Ctrl+Enter`). It opens the side panel on its **Simulate** tab and runs the transient testbench.
- **Netlist panel** — the right-panel tab showing the synthesized netlist for the active document, its format and process, the circuit-check banner, the editable **component value table**, and the **deck editor**. A circuit check with errors or warnings opens this tab.
- **Component value table** — the list of the active schematic's components in the Netlist panel, with reference, type, and an inline value editor per part. Choosing a reference selects that component on the canvas.
- **Editable deck** (or **deck override**) — hand-edited netlist text for an open document. The generated netlist remains its base; the override is ephemeral (cleared when the document closes) and is flagged **stale** when the schematic or testbench settings change after editing. It is copied, exported, and — in flat SPICE format — simulated in place of the generated deck.
- **Apply values to schematic** — parsing the edited deck's element lines (`src/netlist/deckEdit.ts`) and writing matching R/C/L values and parasitics, source/waveform text, MOS `W`/`L`/`M` and model overrides, diode `IS`/`N`/`RS`, BJT `BF`/`IS`/`BR`, and op-amp `A`/`RO`/`GBW` back onto the schematic. Deck elements with no schematic counterpart are reported in the **unmatched** list and remain in the edited deck only.
- **Inspector** — the right-panel tab for editing the active document's metadata and the selected component's, wire's, or note's properties; the canvas menu's Inspect action opens it. For value- and model-bearing parts it embeds the **attribute editor** and links to the full attribute dialog.
- **Study panel** — the right-panel tab showing the engineering breakdown of the active example document or reusable block, with a link to its full circuit guide. Opening an example selects this tab without forcing the side panel open.
- **Circuit guide** — the long-form reading page for a built-in example: schematic anatomy, part-by-part roles, step-by-step operation, equations, applications, speed and transition limits, design checklist, common mistakes, FAQ, and related topics. Guides are bundled original content (`src/data/guides.ts`) with no network assets.
- **Simulate panel** — the right-panel tab holding transient settings (step, stop time), the Run control, run statistics, and the waveform panel.
- **Status bar** — the bottom strip: transient message, save state, document counts (components, wires, nets, pins), circuit-check chip, simulation state, shortcut hint, and the "Local only" badge.
- **View** — one of the top-level destinations: **Schematic** (`editor`, the default), **Examples** (`gallery`), **Guides** (`learn`), **Blocks** (`controls`), or the contextual **Circuit guide** page (`guide`, highlighted under Guides).
- **Theme** — one of five palettes: **White** (default), **Grey**, **Dark Red**, **Green**, or **Blue**. CSS variables drive both chrome and canvas. Stored under `an_theme`; an unknown saved id falls back to White.
- **Project info** — the summary of the active document: counts of components, wires, nets, and pins, plus process, format, and save state.
- **Local profile** — the optional display name stored in this browser for published snapshots. It is not an account.

## Synthesis and verification

- **Net extraction** — deriving the net map from a schematic. It is purely topological.
- **Netlist** — the textual circuit description produced from a schematic and a chosen process and format.
- **Process** — the target technology preset supplying model names, library header, and default device sizing (SKY130, IHP SG13G2, or the generic AttriNano reference models).
- **Format** — the netlist dialect: flat **SPICE**, **SPICE subcircuit**, or **Spectre**.
- **Circuit check** — a static review of the schematic reporting errors (e.g. an unwired port) and warnings (floating pins, missing ground, duplicate designators). A document is **checked** after a review and **not checked** after any schematic edit.
- **Testbench** — the in-browser transient simulation of the active document's flat SPICE netlist. Simulation always runs the flat SPICE dialect, whatever display format the document has chosen. When an edited deck is active in flat SPICE format, that deck is simulated (with the testbench `.tran` applied) instead of the generated text.
- **Transient engine** — the MNA solver in the Web Worker: linear R/C/L with backward-Euler companions (plus optional passive parasitics); independent DC/SIN/PULSE/PWL/EXP sources; linear controlled sources E (VCVS), G (VCCS), F (CCCS) and H (CCVS); native op-amps with finite gain, output resistance, and optional single-pole gain-bandwidth roll-off; square-law MOSFETs honoring `VTO`/`KP`/`LAMBDA`/`W`/`L`/`M`; PN diodes honoring `IS`/`N`/`RS`; and NPN/PNP bipolar transistors (Ebers-Moll transport model honoring `BF`/`IS`/`BR`). Device and instance parameters are resolved from built-in defaults, then deck `.model` cards, then instance `KEY=value` overrides. The exported `AN_OPAMP` macro body is skipped because op-amps are solved natively. Scope and limits are recorded in ADR-0003 and ADR-0008.
- **Simulation run** — one execution of the transient engine producing **waveforms** (time series of node voltages) and run stats. A run is not stored in the document; it is kept per open tab for the session.
- **Waveform panel** — the plot area shown when a simulation run has produced waveforms, with a trace legend that can hide or show individual waveforms.
- **Breakdown** — the original AttriNano engineering study attached to an example: overview, operating principle, key equations, use cases, drawbacks, and design tips.
- **Example circuit** — a built-in, fully wired reference schematic shipped with its breakdown (and, for all seven built-ins, a circuit guide). The **I2C open-drain bus driver** example models one shared bus line with its pull-up and lumped bus capacitance.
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
- **Examples** (the **Gallery** view, `gallery`) — the view presenting built-in example circuits, published snapshots, and saved projects, with previews and entry points to open, study, or remove them.
- **Local only** — the standing promise that the Studio makes no network requests: all data (saves, snapshots, profile, overrides) stays in this browser's storage.
- **Release bundle** — the static site produced by `npm run build` in `dist/` (plus the `dist.zip` archive made by `npm run package`), ready to upload to any static host.
