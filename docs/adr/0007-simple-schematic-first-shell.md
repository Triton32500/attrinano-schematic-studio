# ADR-0007: Simple, schematic-first studio shell

**Status:** Accepted

## Context

The Studio had grown a full workspace shell around the schematic: it booted into the Gallery, opened with both the parts library and the Netlist side panel visible, and spread secondary actions (profile, sharing, bug report, theme swatches) across the top bar. That is a capable review tool, but it is not the quick draw-and-run loop people expect from a simple online circuit or chip design studio: pick a part, place it, type a value, press Run, see waveforms.

Two friction points mattered most:

1. **Getting to the sheet.** A new visitor landed on a marketing-style Gallery and, after opening a circuit, still had to dismiss or look past two panels before drawing.
2. **Changing a value.** The value fields lived in the side panel; changing a resistor meant selecting it, finding the Inspector or Netlist tab, and typing there instead of on the drawing itself.

## Decision

**The editor is home.** `StudioApp` boots with `view = "editor"` on the first built-in example, so the first screen is a real circuit that can be edited and run immediately. The left library (`libraryOpen`) and right side panel (`rightOpen`) start closed; the canvas gets the full width. The primary navigation is ordered and named for the workflow — **Schematic**, **Examples**, **Guides**, **Blocks** (view ids stay `editor`, `gallery`, `learn`, `controls`, with the contextual `guide` page still highlighting Guides). Clicking the brand returns to the schematic.

**One primary action in the top bar.** The right side of the menu bar holds only the five-swatch theme picker and a primary **Run** button (`Simulate` remains the name of the side-panel tab and the Circuit-menu command). Local profile and Share to Gallery move into the File menu; Report a bug joins Keyboard shortcuts in the View menu. The toolbar keeps the three drawing tools, ten quick parts (`R C L D V I NMOS PMOS GND Port`), undo/redo/rotate/delete, the grid toggle, Check, and labeled **More parts** / **Panel** toggles for the two hidden panels.

**Edit values where the part is.** `SchematicCanvas` owns a compact **quick editor** popover and a right-click **canvas menu**:

- Placing a part opens the quick editor for that part immediately; the value field is focused and selected, so “click the sheet, type the value, press Enter” is one continuous gesture. Focus is claimed on a zero-delay timer so the pointer event that opened the card cannot pull focus back to the canvas.
- Double-clicking a component or text note, or pressing Enter on a selection, opens the same editor. It edits reference and value for value-bearing parts, the net name for ports/terminals, and the text for notes; power flags and no-connects have no edit item.
- The quick editor’s field rules are shared with the Inspector and the Netlist value table through `VALUE_TYPES`, `hasEditableValue`, and `valuePlaceholder` in `src/model/catalog.ts` (no duplicate type list).
- The Text tool creates a draft note editor in place; the note is only committed once it has non-empty text.
- Right-clicking a part, wire, note, or empty sheet opens a context menu (Edit value / Rename, Rotate, Inspect, Delete, or Fit to view). Right-clicking while a drawing tool is active cancels the tool and returns to Select, as in a classic schematic editor.
- `src/ui/popover.ts` is a pure helper that keeps both floating surfaces inside the canvas, flipping and clamping near edges; it is unit-tested.

**Panels open when they are needed.** Run opens the side panel on its **Simulate** tab (waveforms). A circuit Check that finds errors or warnings opens the side panel on the **Netlist** tab so the findings are visible; a clean check stays a status-bar result. Choosing Inspect from the canvas menu opens the **Inspect** tab. Opening an example selects its **Study** tab for whenever the panel is opened, but does not force the panel open. The panel toggle and View menu can open or close the side panel at any time; the Netlist tab still provides the full component value table and editable deck from ADR-0006.

## Consequences

- The first screen is the circuit, ten quick parts, and Run; the two side panels and the full library stay one click away.
- The value-editing rules now have one source of truth in `src/model/catalog.ts`, tested by `catalog.test.ts`.
- Quick-edit popovers and the canvas menu are local canvas state; durable changes still go through `onCommit` and the workspace reducer, so undo/redo, dirty tracking, and checks behave exactly as before.
- A press on the sheet dismisses any open popover, while presses inside the sheet let canvas gestures open the next editor in the same gesture (place part after part with the value card each time).
- The Click/Enter/Escape interactions are verified by the headless browser smoke script rather than DOM unit tests, matching the project's UI testing decision.

## Alternatives considered

- **Keep the Gallery as the landing page and add a “New circuit” shortcut**: rejected because the user asked for an LTspice-simple studio; the working sheet is the product, and Examples is still one click away in the nav.
- **Leave both panels open and let users close them**: rejected because it preserves the clutter the simplification is meant to remove and leaves the canvas cramped on laptop screens.
- **Open a modal “Component” dialog on placement (as classic SPICE front ends do)**: rejected because a floating in-place card keeps the schematic visible and reuses the same quick editor as double-click and Enter.
- **Return to Select automatically after applying a placed part**: rejected for now; staying in place mode matches the classic place-many-then-Esc flow, and Esc or the Select button ends placement.
- **A separate help overlay or onboarding tour**: rejected; the empty-sheet copy, status-bar hint, and one-line quick-edit hints teach the loop without another layer.
