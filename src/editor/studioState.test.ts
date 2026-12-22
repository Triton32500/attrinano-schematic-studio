import { describe, expect, it } from "vitest";
import { BLOCK_BY_ID } from "../blocks/blockCatalog";
import { EXAMPLE_CIRCUITS } from "../data/examples";
import { Schematic } from "../model/types";
import {
  EMPTY_SCHEMATIC,
  HISTORY_LIMIT,
  StudioState,
  activeDoc,
  blankDocument,
  blockToDocument,
  canRedo,
  canUndo,
  createStudioState,
  exampleToDocument,
  isDirty,
  studioReducer,
} from "./studioState";

function schWith(n: number): Schematic {
  return {
    components: Array.from({ length: n }, (_, i) => ({
      id: `c${i}`,
      type: "R" as const,
      x: 0,
      y: 0,
      rotation: 0,
      value: "1k",
      name: `R${i + 1}`,
    })),
    wires: [],
    texts: [],
  };
}

function baseState(): StudioState {
  return createStudioState(exampleToDocument(EXAMPLE_CIRCUITS[0]));
}

describe("document factories", () => {
  it("builds example documents from deep copies of the schematic", () => {
    const ex = EXAMPLE_CIRCUITS[0];
    const doc = exampleToDocument(ex);
    expect(doc.id).toBe(`ex-${ex.id}`);
    expect(doc.name).toBe(ex.title);
    expect(doc.exampleId).toBe(ex.id);
    expect(doc.process).toBe("generic");
    expect(doc.format).toBe("spice");
    expect(doc.schematic).toEqual(ex.schematic);
    expect(doc.schematic).not.toBe(ex.schematic);
    doc.schematic.components[0].x += 100;
    expect(ex.schematic.components[0].x).not.toBe(doc.schematic.components[0].x);
  });

  it("builds a block document tagged with its block and optional example id", () => {
    const cs = blockToDocument(BLOCK_BY_ID["common-source-amp"]);
    expect(cs.id).toBe("block-common-source-amp");
    expect(cs.blockId).toBe("common-source-amp");
    expect(cs.exampleId).toBe("common-source");
    expect(cs.schematic).toEqual(BLOCK_BY_ID["common-source-amp"].schematic);
    const divider = blockToDocument(BLOCK_BY_ID["resistor-divider"]);
    expect(divider.blockId).toBe("resistor-divider");
    expect(divider.exampleId).toBeUndefined();
    expect(divider.schematic).not.toBe(BLOCK_BY_ID["resistor-divider"].schematic);
  });

  it("creates blank documents with a unique id and empty schematic", () => {
    const a = blankDocument();
    const b = blankDocument("Second");
    expect(a.id).not.toBe(b.id);
    expect(b.name).toBe("Second");
    expect(a.schematic).toEqual(EMPTY_SCHEMATIC);
  });
});

describe("opening and switching documents", () => {
  it("starts with one active clean document", () => {
    const state = baseState();
    const active = activeDoc(state)!;
    expect(state.docs).toHaveLength(1);
    expect(state.activeId).toBe(active.doc.id);
    expect(isDirty(active)).toBe(false);
    expect(active.check).toBeNull();
    expect(canUndo(active)).toBe(false);
    expect(createStudioState([])).toEqual({ docs: [], activeId: null });
  });

  it("opens new documents as active and reuses existing tabs by id", () => {
    let state = baseState();
    const firstId = state.activeId!;
    const blank = blankDocument("Scratch");
    state = studioReducer(state, { type: "open", document: blank });
    expect(state.docs.map((d) => d.doc.id)).toEqual([firstId, blank.id]);
    expect(state.activeId).toBe(blank.id);

    // Re-opening the same example activates the existing tab instead of cloning it.
    state = studioReducer(state, { type: "open", document: exampleToDocument(EXAMPLE_CIRCUITS[0]) });
    expect(state.docs).toHaveLength(2);
    expect(state.activeId).toBe(firstId);
  });

  it("does not clone duplicate example tabs and respects activate:false", () => {
    let state = baseState();
    const bg = blankDocument("Background");
    state = studioReducer(state, { type: "open", document: bg, activate: false });
    expect(state.docs).toHaveLength(2);
    expect(state.activeId).toBe("ex-common-source");
    // Opening an existing id with activate:false leaves the active tab alone.
    state = studioReducer(state, { type: "open", document: blankDocument("X"), activate: false });
    state = studioReducer(state, { type: "open", document: bg, activate: false });
    expect(state.activeId).toBe("ex-common-source");
  });

  it("hydrates saved documents without changing the active tab or duplicating ids", () => {
    let state = baseState();
    const saved = blankDocument("Saved work");
    const dup = exampleToDocument(EXAMPLE_CIRCUITS[0]);
    state = studioReducer(state, { type: "hydrate", documents: [saved, dup] });
    expect(state.docs.map((d) => d.doc.id)).toEqual(["ex-common-source", saved.id]);
    expect(state.activeId).toBe("ex-common-source");
    const again = studioReducer(state, { type: "hydrate", documents: [saved, dup] });
    expect(again).toBe(state);
  });

  it("activates only known documents", () => {
    let state = baseState();
    const blank = blankDocument();
    state = studioReducer(state, { type: "open", document: blank });
    state = studioReducer(state, { type: "activate", id: "ex-common-source" });
    expect(state.activeId).toBe("ex-common-source");
    const same = studioReducer(state, { type: "activate", id: "missing" });
    expect(same.activeId).toBe("ex-common-source");
  });

  it("closing the active tab selects the right neighbour, then the left, then none", () => {
    let state = baseState();
    const a = state.activeId!;
    const b = blankDocument("B");
    const c = blankDocument("C");
    state = studioReducer(state, { type: "open", document: b });
    state = studioReducer(state, { type: "open", document: c });
    // Tabs: [a, b, c], active c. Close c → b (left neighbour, no right one).
    state = studioReducer(state, { type: "close", id: c.id });
    expect(state.activeId).toBe(b.id);
    // Tabs: [a, b], active b. Close b → a.
    state = studioReducer(state, { type: "close", id: b.id });
    expect(state.activeId).toBe(a);
    // Re-add two tabs, activate the first, close it → right neighbour.
    state = studioReducer(state, { type: "open", document: b });
    state = studioReducer(state, { type: "activate", id: a });
    state = studioReducer(state, { type: "close", id: a });
    expect(state.activeId).toBe(b.id);
    // Closing a non-active tab keeps the active one.
    const d = blankDocument("D");
    state = studioReducer(state, { type: "open", document: d });
    state = studioReducer(state, { type: "activate", id: b.id });
    state = studioReducer(state, { type: "close", id: d.id });
    expect(state.activeId).toBe(b.id);
    state = studioReducer(state, { type: "close", id: b.id });
    expect(state).toEqual({ docs: [], activeId: null });
    // Closing an unknown id is a no-op.
    expect(studioReducer(state, { type: "close", id: "nope" })).toBe(state);
  });
});

describe("history and dirty tracking", () => {
  it("commits edits to the undo stack and clears the redo stack", () => {
    let state = baseState();
    const doc0 = activeDoc(state)!;
    const original = doc0.doc.schematic;
    const s1 = schWith(1);
    state = studioReducer(state, { type: "commit", schematic: s1 });
    let active = activeDoc(state)!;
    expect(active.doc.schematic).toBe(s1);
    expect(active.past).toEqual([original]);
    expect(isDirty(active)).toBe(true);
    expect(canUndo(active)).toBe(true);
    expect(canRedo(active)).toBe(false);

    // Committing the same reference is ignored.
    const before = state;
    state = studioReducer(state, { type: "commit", schematic: s1 });
    expect(state).toBe(before);

    state = studioReducer(state, { type: "commit", schematic: schWith(2) });
    state = studioReducer(state, { type: "undo" });
    active = activeDoc(state)!;
    expect(active.doc.schematic).toBe(s1);
    expect(active.future).toHaveLength(1);
    expect(canRedo(active)).toBe(true);

    // A new edit after undo drops the redo stack.
    state = studioReducer(state, { type: "commit", schematic: schWith(3) });
    active = activeDoc(state)!;
    expect(active.future).toEqual([]);
    expect(active.past).toHaveLength(2);
  });

  it("restores the saved state via undo and clears dirty", () => {
    let state = baseState();
    const original = activeDoc(state)!.doc.schematic;
    state = studioReducer(state, { type: "commit", schematic: schWith(1) });
    expect(isDirty(activeDoc(state)!)).toBe(true);
    state = studioReducer(state, { type: "undo" });
    const active = activeDoc(state)!;
    expect(active.doc.schematic).toBe(original);
    expect(isDirty(active)).toBe(false);
    state = studioReducer(state, { type: "redo" });
    expect(activeDoc(state)!.doc.schematic).toEqual(schWith(1));
    expect(isDirty(activeDoc(state)!)).toBe(true);
  });

  it("markSaved clears dirty and records savedAt", () => {
    let state = baseState();
    state = studioReducer(state, { type: "commit", schematic: schWith(1) });
    state = studioReducer(state, { type: "markSaved", savedAt: 1234 });
    let active = activeDoc(state)!;
    expect(isDirty(active)).toBe(false);
    expect(active.doc.savedAt).toBe(1234);
    // Further edits are dirty again, undo back to the saved schematic is clean.
    state = studioReducer(state, { type: "commit", schematic: schWith(2) });
    expect(isDirty(activeDoc(state)!)).toBe(true);
    state = studioReducer(state, { type: "undo" });
    active = activeDoc(state)!;
    expect(isDirty(active)).toBe(false);
    expect(active.doc.savedAt).toBe(1234);
  });

  it("markSaved can target an inactive document and snapshot the saved schematic", () => {
    const first = blankDocument("First");
    const second = blankDocument("Second");
    let state = createStudioState([first, second]);
    state = studioReducer(state, { type: "commit", schematic: schWith(1) });
    const saved = activeDoc(state)!.doc.schematic;
    // Keep editing before the async save completes.
    state = studioReducer(state, { type: "commit", schematic: schWith(2) });
    state = studioReducer(state, { type: "activate", id: second.id });
    state = studioReducer(state, { type: "markSaved", id: first.id, savedAt: 99, schematic: saved });
    const firstDoc = state.docs.find((d) => d.doc.id === first.id)!;
    expect(isDirty(firstDoc)).toBe(true);
    expect(firstDoc.savedSchematic).toBe(saved);
    expect(firstDoc.doc.savedAt).toBe(99);
    // The active document is untouched by a targeted save.
    expect(activeDoc(state)!.doc.id).toBe(second.id);
    expect(activeDoc(state)!.doc.savedAt).toBeUndefined();
    // Without an explicit schematic, the current schematic counts as saved.
    state = studioReducer(state, { type: "markSaved", id: first.id, savedAt: 100 });
    expect(isDirty(state.docs.find((d) => d.doc.id === first.id)!)).toBe(false);
  });

  it("collapses a drag transaction (begin/live/end) into one undo entry", () => {
    let state = baseState();
    const original = activeDoc(state)!.doc.schematic;
    state = studioReducer(state, { type: "begin" });
    state = studioReducer(state, { type: "live", schematic: schWith(1) });
    state = studioReducer(state, { type: "live", schematic: schWith(2) });
    expect(activeDoc(state)!.past).toHaveLength(0);
    expect(isDirty(activeDoc(state)!)).toBe(true);
    state = studioReducer(state, { type: "end" });
    let active = activeDoc(state)!;
    expect(active.past).toEqual([original]);
    expect(active.liveBase).toBeNull();
    expect(active.doc.schematic).toEqual(schWith(2));
    // A second begin/end with no movement adds no history entry.
    state = studioReducer(state, { type: "begin" });
    state = studioReducer(state, { type: "end" });
    expect(activeDoc(state)!.past).toHaveLength(1);
    state = studioReducer(state, { type: "undo" });
    active = activeDoc(state)!;
    expect(active.doc.schematic).toBe(original);
    expect(isDirty(active)).toBe(false);
  });

  it("treats a live update without begin as its own transaction", () => {
    let state = baseState();
    const original = activeDoc(state)!.doc.schematic;
    state = studioReducer(state, { type: "live", schematic: schWith(1) });
    state = studioReducer(state, { type: "live", schematic: schWith(2) });
    state = studioReducer(state, { type: "end" });
    const active = activeDoc(state)!;
    expect(active.past).toEqual([original]);
  });

  it("cancelLive restores the pre-drag schematic without adding history", () => {
    let state = baseState();
    const original = activeDoc(state)!.doc.schematic;
    state = studioReducer(state, { type: "begin" });
    state = studioReducer(state, { type: "live", schematic: schWith(4) });
    state = studioReducer(state, { type: "cancelLive" });
    const active = activeDoc(state)!;
    expect(active.doc.schematic).toBe(original);
    expect(active.past).toEqual([]);
    expect(active.liveBase).toBeNull();
    expect(isDirty(active)).toBe(false);
    // cancelLive with no transaction is a no-op.
    expect(studioReducer(state, { type: "cancelLive" })).toBe(state);
  });

  it("handles empty undo/redo stacks and caps history length", () => {
    let state = baseState();
    expect(studioReducer(state, { type: "undo" })).toBe(state);
    expect(studioReducer(state, { type: "redo" })).toBe(state);
    for (let i = 1; i <= HISTORY_LIMIT + 5; i++) {
      state = studioReducer(state, { type: "commit", schematic: schWith(i) });
    }
    const active = activeDoc(state)!;
    expect(active.past).toHaveLength(HISTORY_LIMIT);
    expect(active.doc.schematic).toEqual(schWith(HISTORY_LIMIT + 5));
  });
});

describe("check state and metadata", () => {
  it("invalidates the circuit check on every edit and records new results", () => {
    let state = baseState();
    const good = { ok: true, errors: [], warnings: [] };
    state = studioReducer(state, { type: "checked", check: good });
    expect(activeDoc(state)!.check).toBe(good);

    state = studioReducer(state, { type: "commit", schematic: schWith(1) });
    expect(activeDoc(state)!.check).toBeNull();

    state = studioReducer(state, { type: "checked", check: good });
    state = studioReducer(state, { type: "begin" });
    state = studioReducer(state, { type: "live", schematic: schWith(2) });
    expect(activeDoc(state)!.check).toBeNull();
    state = studioReducer(state, { type: "end" });
    expect(activeDoc(state)!.check).toBeNull();

    state = studioReducer(state, { type: "checked", check: good });
    state = studioReducer(state, { type: "undo" });
    expect(activeDoc(state)!.check).toBeNull();
    state = studioReducer(state, { type: "checked", check: good });
    state = studioReducer(state, { type: "redo" });
    expect(activeDoc(state)!.check).toBeNull();
  });

  it("renames documents and updates metadata without touching history", () => {
    let state = baseState();
    const before = activeDoc(state)!;
    state = studioReducer(state, { type: "rename", name: "My amplifier" });
    let active = activeDoc(state)!;
    expect(active.doc.name).toBe("My amplifier");
    expect(active.past).toBe(before.past);
    expect(isDirty(active)).toBe(false);
    state = studioReducer(state, { type: "setMeta", patch: { process: "sky130", format: "spectre", description: "d" } });
    active = activeDoc(state)!;
    expect(active.doc.process).toBe("sky130");
    expect(active.doc.format).toBe("spectre");
    expect(active.doc.description).toBe("d");
    expect(active.doc.name).toBe("My amplifier");
    // No active document → actions are ignored.
    const empty: StudioState = { docs: [], activeId: null };
    expect(studioReducer(empty, { type: "rename", name: "x" })).toBe(empty);
    expect(studioReducer(empty, { type: "commit", schematic: schWith(1) })).toBe(empty);
  });

  it("keeps documents independent", () => {
    let state = baseState();
    const firstId = state.activeId!;
    const second = blankDocument("Second");
    state = studioReducer(state, { type: "open", document: second });
    state = studioReducer(state, { type: "commit", schematic: schWith(2) });
    expect(isDirty(activeDoc(state)!)).toBe(true);
    state = studioReducer(state, { type: "activate", id: firstId });
    expect(isDirty(activeDoc(state)!)).toBe(false);
    expect(activeDoc(state)!.past).toHaveLength(0);
  });
});
