# ADR-0008: Device model and parameter editing

**Status:** Accepted

## Context

The Studio could place MOSFETs, diodes, BJTs, op-amps, and passives, but their editable value was essentially a free-text string. Only MOS `W`/`L`/`M` and op-amp gain were understood by the exporter, and the transient engine ignored them: every MOSFET ran on hard-coded threshold/transconductance/modulation constants, every diode and BJT used fixed model constants, every op-amp was ideal, and passive parts had no parasitics. A designer used to LTspice-style workflows could not type `VTO=0.3` on a device, give an op-amp a finite output resistance or gain-bandwidth, add ESR to a capacitor, or add `IS=1e-15 BF=200` to a BJT and see the waveform change. The `.model` cards emitted in the generic deck were also decorative — the engine never read them.

The goal is a simple, schematic-first chip design studio, so the new capability has to stay out of the way: the schematic remains the source of truth, the default draw-type-run loop is unchanged, and the same edits must flow through the sheet, the component value table, the editable netlist, export, and simulation without a second database of parameters.

## Decision

**The component's `value` string remains the single source of truth.** A new deep module, `src/model/params.ts`, owns the schema and the text encoding of every editable parameter:

- **Passives** — a base value followed by optional `KEY=value` parasitics: R `CPAR`, `LSER`; C `RSER`, `LSER`, `RPAR`; L `RSER`, `CPAR`, `RPAR` (with friendly aliases such as `ESR`, `ESL`, `DCR`, `RP`/`CP` normalised on parse). Only edited, non-empty parameters are stored, in a canonical key order (`10k CPAR=1p LSER=2n`).
- **MOS** — `W L M VTO KP LAMBDA`; **diode** — `IS N RS`; **BJT** — `BF IS BR`; **op-amp** — `A RO GBW`. Missing keys fall back to `MODEL_DEFAULTS` / `MODEL_DEFAULTS_TEXT` (NMOS 0.45 V / 170 µA/V² / 0.05 1/V, PMOS −0.45 V / 50 µA/V² / 0.06 1/V; diode 1e-14 A / 1.05 / 0 Ω; NPN BF 100, PNP BF 60, IS 1e-15 A, BR 1; op-amp A 1e5, RO 0 ideal, GBW 0 no pole). A bare number on an op-amp and `x4` on a MOS are normalised to `A=` and `M=` so older documents keep working.
- **Sources** — `SIN` and `PULSE` arguments are exposed as separate fields. `SIN` writes the canonical `SIN(offset amp freq [delay [theta [phase]]])` form with trailing defaults trimmed; `PULSE` shorthand `PULSE(low high freq)` is expanded into full `PULSE(V1 V2 Td Tr Tf Pw Per)` fields (period `1/f`, width half a period) when edited. Unrecognised waveform text falls back to a single raw field.

`getValueFields(type, raw)` and `setValueField(type, raw, key, next)` are the structured-edit seam; `hasAttributeFields`, `hasModelOverrides`, and `resetModelFields` support the UI. Parsing and formatting live only here so the Inspector, dialog, exporter, deck write-back, and engine agree on syntax.

**UI — attribute editor without a new workspace.** `src/ui/AttributeEditor.tsx` renders grouped fields (Value, Waveform, Sizing, Device model, Parasitics) with the stored value, the default as placeholder, unit suffixes, numeric validation feedback, and a **Reset model** action that clears model overrides while keeping sizing/parasitics.

- The **Inspector** embeds the structured fields inline for any part with attribute fields instead of a single raw value box, plus an **Open full attribute editor…** button.
- The **canvas menu** gains **Attributes…** for those parts, and the on-canvas **quick editor** gains an **Attributes…** button (the card widens slightly to fit it). Both open the wide **attribute dialog**, which edits the reference designator, shows the canonical deck value, and displays full per-field hints.
- Every edit commits through the existing workspace reducer (`commit`), so undo/redo, dirty tracking, circuit checks, and netlist regeneration behave exactly as for any other value edit. Empty fields show defaults; no modal is required to place or run a circuit.

**Export keeps defaults implicit.** `generateNetlist` appends only non-default explicit parameters to element lines:

- SPICE: `VTO= KP= LAMBDA=` on MOS, `IS= N= RS=` on diodes, `BF= IS= BR=` on BJTs, `A= RO= GBW=` on the op-amp call (the `AN_OPAMP` macro body still carries the first op-amp's gain), and `CPAR/LSER/RSER/RPAR` on passives.
- Spectre: the same parameters in lowercase (`cpar= lser=`, `vto= kp= lambda=`, `gain= ro= gbw=`, …).

Lines with only default parameters stay byte-identical to the previous release, which keeps existing decks, example round-trips, and the deck-edit round-trip test stable. `src/netlist/deckEdit.ts` parses the appended parameters back into component values (including `D`, `NPN`, and `PNP` element lines and passive parasitics), so editing a deck by hand and choosing **Apply values to schematic** populates the same fields the attribute editor shows.

**The transient engine honours the parameters.** `runTransient` in `src/sim/engine.ts` now:

- Collects `.model` cards in a first pass and resolves each instance as *built-in defaults ← matching `.model` card ← instance `KEY=value`*. PMOS is detected from the model name (or `.model` type) rather than the old `/p/.test` heuristic, so `sky130_fd_pr__nfet_01v8` is no longer mistaken for a PMOS.
- MOSFETs use per-element `VTO` (PMOS threshold magnitude), `KP`, `LAMBDA`, `W`, `L`, `M` in the triode/saturation drain-current equations.
- Diodes use `IS` and `N` (`n·V_T`, thermal voltage 26 mV) with a series resistance when `RS > 0`, expanded into an internal anode node between the junction and `RS` to the cathode node.
- BJTs use `IS`, forward `BF`, and reverse `BR` in the Ebers-Moll transport currents.
- Op-amps keep the native ideal-gain branch but add series output resistance `RO` and, when `GBW > 0`, a single dominant pole at `GBW / A` discretised with backward Euler in the ideal-stage voltage history. `RO = 0, GBW = 0` reproduces the old ideal behaviour.
- Passive parasitics are expanded into ideal primitives around internal `__` nodes: resistor `CPAR` in parallel and `LSER` in series; capacitor `RSER`/`LSER` in series and `RPAR` in parallel; inductor `RSER` in series, `CPAR`/`RPAR` in parallel. Internal nodes are excluded from waveform lists and from auto-selected `v(*)` output.
- Newton iterations for diodes and BJTs use SPICE-style junction voltage limiting (`pnjlim`) so exponential junctions converge reliably with overridden `IS`/`N`/`BF` (previously stiff current-driven junctions could diverge).

## Consequences

- A designer can edit every device parameter from the canvas, the Inspector, or the dialog, and the same values appear in the netlist, survive save/load and undo/redo, and change simulated waveforms. Behaviour is covered by `params.test.ts`, `engine.test.ts`, `spiceExport.test.ts`, and `deckEdit.test.ts`.
- Existing documents remain valid: unknown keys are preserved, old shorthand (`x4`, bare op-amp gain) is normalised, default-only netlists are unchanged, and `.model` cards are additive rather than replacing instance lines.
- Parameter text is stored as written (aside from alias/order canonicalisation), so `10k` and `1e4` both round-trip and the UI shows the engineer's own spelling. Suffix parsing in the engine (`toNum`) and in `params.ts` (`parseEngineeringNumber`) shares one rule that matches the exporter's `spiceNumber`: a trailing unit symbol is ignored, `meg` is mega, a lone upper-case `M` is mega (so `GBW=1M` means 1 MHz and `RPAR=2M` means 2 MΩ), and lower-case `m` is milli. Plain SPICE would read a bare `M` as milli; the Studio's editor convention is chosen deliberately so typed values and the exported deck agree.
- The engine's two-pass `.model` handling means generic and user-supplied cards now affect the built-in simulation; foundry library files themselves are still not read (only inline `.model` cards in the deck).
- The op-amp pole is a single-pole approximation using backward Euler at the testbench step; it is not intended for loop-stability or phase-margin sign-off, matching the engine's existing teaching-simulator scope (ADR-0003).
- Junction voltage limiting is stateful per element across Newton iterations and time steps; it applies only to diode/BJT junctions and does not change linear circuit results.

## Alternatives considered

- **Store model parameters as a new structured field on `ComponentInstance`**: rejected because it splits the source of truth, breaks existing documents, the deck editor, and the value table, and would require parallel change tracking in every reducer path.
- **Parse `.model` cards only, no per-instance overrides**: rejected because LTspice-style quick edits live on the placed device; per-instance `KEY=value` is also the standard SPICE mechanism and already round-trips through deck text.
- **Always emit all parameters on every element line**: rejected because it bloats decks and breaks the untouched-deck round-trip contract; emitting only non-default explicit values keeps generated output stable while remaining explicit and re-importable.
- **A separate “Device Model” documents database**: rejected as unnecessary for a single-context browser studio; `.model` cards in the deck plus instance overrides are enough, and the built-in reference model defaults stay in one module.
- **A permanent side-panel-only attribute form**: rejected for the same reason as ADR-0007 — parameter editing should be reachable from the part itself (canvas menu and quick card), while the Inspector stays the detailed view.
- **BJT Early effect, transistor junction capacitances, and noise**: deferred; they widen the solver and calibration surface without serving the studio's core edit-and-see loop yet.
