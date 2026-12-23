# ADR-0006: Editable SPICE deck, five named themes, and bundled circuit guides

**Status:** Accepted

## Context

The Studio's primary idea is to move through a circuit — read it, change it, simulate it, understand why it behaves the way it does. Three gaps blocked that loop:

1. The Netlist tab was read-only. Changing a part value meant hunting for the part on the canvas, and there was no way to try a hand-edited SPICE deck without leaving the app.
2. The theme set carried four bespoke names and palettes from the early prototype. Users asked for plain colours (white, slight grey, dark red, green, blue) with recognisable labels.
3. Study content consisted of a short breakdown card. It explained the principle and equations but did not teach how to read the drawing, what each part does, where the circuit is used, or what limits its speed and edges — particularly for interface circuits such as I2C open-drain buses.

## Decision

**Editable netlist view.** The Netlist tab now has two editable surfaces:

- A **component value table** listing every part with reference, type, and inline value editor. Clicking a reference selects the part on the canvas; committing a value goes through the same reducer `commit` path as an Inspector edit, so undo/redo and dirty tracking keep working.
- An **editable deck** seeded from the generated netlist. The override is stored per open document in `StudioApp` as `{ text, base }` and is ephemeral (dropped when the document closes). `stale` is derived as `base !== generated`, so schematic or testbench changes after editing raise a warning rather than silently discarding text.
- **Apply values to schematic** uses `applyDeckValues` in `src/netlist/deckEdit.ts`: a pure parser over joined SPICE lines that mirrors exporter naming (`deckNameFor`), extracts values for R/C/L, independent and waveform sources, MOS `W`/`L`/`M`, and op-amp gain (including the exported `AN_OPAMP` macro), compares existing waveform values case-insensitively, writes changed components through one commit, and reports unmatched element names instead of dropping them.
- **Simulation** prefers the edited deck when the document format is flat SPICE: the engine receives the edited text with the testbench `.tran` applied and the schematic check gate is skipped because the deck is self-contained. Copy, download, and the Simulate-tab status also use the override.

**Five themes.** `ThemeId` is `white | grey | dark-red | green | blue`, with labels White, Grey, Dark Red, Green, Blue and default `white`. `src/styles/themes.css` defines complete UI, canvas, schematic, and waveform tokens for all five; the picker is a five-swatch control with accessible labels. Saved unknown theme ids (including the removed prototype ids) fall back to `white`.

**Circuit guides.** `src/data/guides.ts` stores one `CircuitGuide` per built-in example: reading time, tags, anatomy paragraphs, part notes keyed by designator, signal-path steps, applications, limits, optional limits table, checklist, mistakes, FAQ, and related topic ids. `GuideView` is a dedicated full-page reader rendered by the `guide` view with a sticky table of contents, live schematic figure via `SchematicThumb`, part table that joins the catalog and schematic values, and print styling hooks. Guide content is original, bundled, and contains no external links or assets. Example cards, Guides topics, and the Study panel link to guides and back into the editor. (The primary view labels were later renamed by ADR-0007: Gallery → Examples, Learn → Guides, Editor → Schematic, Design Controls → Blocks.)

To demonstrate the guide format on an interface circuit, a seventh built-in example — **I2C Open-Drain Bus Driver** — models one shared bus line with a pull-up resistor, open-drain NMOS, and lumped bus capacitance, with transient testbench `100n / 20u`. Its guide covers wired-AND behaviour, arbitration, clock stretching, pull-up selection, bus-capacitance ceilings, and rise/fall-time budgets across standard, fast, fast-mode-plus, and high-speed modes.

## Consequences

- The circuit can be edited from the canvas, the Netlist value table, or the deck text, with the schematic remaining the single source of truth for generated netlists and simulation when no override applies.
- Deck overrides are intentionally not persisted in documents or JSON exports; they are a working scratchpad. Applying values migrates edits into the document; notes can point to this if users ask for persistence.
- Deck-format elements that have no schematic component (for example an extra `RX`) are simulatable and exportable while the override is active, but cannot survive a reset to generated text.
- Removing old theme ids means users who had a prototype theme saved start on White; no migration table is kept.
- Guides must stay in sync with example schematics; a test fails the build if an example lacks a guide, a non-power component lacks a part note, or a related-topic id does not resolve.

## Alternatives considered

- **Two-way sync between deck text and schematic on every keystroke**: rejected because arbitrary SPICE edits (new elements, changed topology) cannot always be represented by the schematic, and live rewriting would fight the user's cursor. Explicit "Apply values" plus "Reset to generated" is predictable.
- **Persisting overrides in `CircuitDocument`**: deferred; saved documents and JSON files stay in the existing schema.
- **Keeping old theme ids as aliases**: rejected to satisfy the request to remove the old names and ids completely.
- **Third-party documentation or markdown rendering dependency**: rejected to keep the bundle small, original, and dependency-free; the guide schema is typed data rendered with existing primitives.
