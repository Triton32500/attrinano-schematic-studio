import type { DesignBlock } from "../blocks/types";
import type { ExampleCircuit } from "../model/types";
import { newId } from "../model/catalog";
import { CircuitDocument, Schematic } from "../model/types";
import type { SchematicCheck } from "../netlist/netExtraction";

/**
 * Studio document/workspace state.
 *
 * A pure reducer owns the open documents, the active tab, per-document
 * undo/redo stacks, and save/check metadata. React binds to it through
 * `useReducer`; UI code never mutates documents or schematics in place.
 */

export interface DocState {
  doc: CircuitDocument;
  /** Schematic reference that matches the last save; dirty = schematic !== savedSchematic. */
  savedSchematic: Schematic | null;
  past: Schematic[];
  future: Schematic[];
  /** Schematic at the start of an in-progress drag transaction, if any. */
  liveBase: Schematic | null;
  /** Result of the circuit check for the current schematic; null until re-checked. */
  check: SchematicCheck | null;
}

export interface StudioState {
  docs: DocState[];
  activeId: string | null;
}

export type StudioAction =
  | { type: "open"; document: CircuitDocument; activate?: boolean }
  | { type: "hydrate"; documents: CircuitDocument[] }
  | { type: "activate"; id: string }
  | { type: "close"; id: string }
  | { type: "rename"; name: string }
  | { type: "setMeta"; patch: Partial<Pick<CircuitDocument, "process" | "format" | "description" | "name">> }
  | { type: "commit"; schematic: Schematic }
  | { type: "begin" }
  | { type: "live"; schematic: Schematic }
  | { type: "end" }
  | { type: "cancelLive" }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "markSaved"; savedAt?: number; id?: string; schematic?: Schematic }
  | { type: "checked"; check: SchematicCheck };

export const HISTORY_LIMIT = 80;

export const EMPTY_SCHEMATIC: Schematic = { components: [], wires: [], texts: [] };

export function cloneSchematic(s: Schematic): Schematic {
  return {
    components: s.components.map((c) => ({ ...c })),
    wires: s.wires.map((w) => ({ ...w, points: w.points.map((p) => ({ ...p })) })),
    texts: s.texts.map((t) => ({ ...t })),
  };
}

function cloneDocument(d: CircuitDocument): CircuitDocument {
  return { ...d, schematic: cloneSchematic(d.schematic) };
}

function toDocState(doc: CircuitDocument, savedSchematic: Schematic | null = doc.schematic): DocState {
  return { doc, savedSchematic, past: [], future: [], liveBase: null, check: null };
}

/* ------------------------------ factories ------------------------------ */

export function exampleToDocument(example: ExampleCircuit): CircuitDocument {
  return {
    id: `ex-${example.id}`,
    name: example.title,
    schematic: cloneSchematic(example.schematic),
    process: "generic",
    format: "spice",
    description: example.tagline,
    exampleId: example.id,
  };
}

export function blockToDocument(block: DesignBlock): CircuitDocument {
  return {
    id: `block-${block.id}`,
    name: block.name,
    schematic: cloneSchematic(block.schematic),
    process: "generic",
    format: "spice",
    description: block.summary,
    blockId: block.id,
    exampleId: block.exampleId,
  };
}

export function blankDocument(name = "Untitled"): CircuitDocument {
  return {
    id: newId("doc"),
    name,
    schematic: { components: [], wires: [], texts: [] },
    process: "generic",
    format: "spice",
    description: "",
  };
}

/* ------------------------------- selectors ------------------------------- */

export function activeDoc(state: StudioState): DocState | null {
  if (!state.activeId) return null;
  return state.docs.find((d) => d.doc.id === state.activeId) ?? null;
}

export function isDirty(d: DocState): boolean {
  return d.doc.schematic !== d.savedSchematic;
}

export function canUndo(d: DocState): boolean {
  return d.past.length > 0;
}

export function canRedo(d: DocState): boolean {
  return d.future.length > 0;
}

/* -------------------------------- reducer -------------------------------- */

function patchActive(state: StudioState, fn: (d: DocState) => DocState): StudioState {
  if (!state.activeId) return state;
  const idx = state.docs.findIndex((d) => d.doc.id === state.activeId);
  if (idx < 0) return state;
  const next = fn(state.docs[idx]);
  if (next === state.docs[idx]) return state;
  const docs = state.docs.slice();
  docs[idx] = next;
  return { ...state, docs };
}

export function studioReducer(state: StudioState, action: StudioAction): StudioState {
  switch (action.type) {
    case "open": {
      const existing = state.docs.find((d) => d.doc.id === action.document.id);
      if (existing) {
        return action.activate === false ? state : { ...state, activeId: existing.doc.id };
      }
      const ds = toDocState(cloneDocument(action.document));
      const docs = [...state.docs, ds];
      return { docs, activeId: action.activate === false ? state.activeId : ds.doc.id };
    }

    case "hydrate": {
      const known = new Set(state.docs.map((d) => d.doc.id));
      const added = action.documents.filter((d) => !known.has(d.id)).map((d) => toDocState(cloneDocument(d)));
      if (!added.length) return state;
      return { ...state, docs: [...state.docs, ...added] };
    }

    case "activate": {
      if (state.activeId === action.id) return state;
      if (!state.docs.some((d) => d.doc.id === action.id)) return state;
      return { ...state, activeId: action.id };
    }

    case "close": {
      const idx = state.docs.findIndex((d) => d.doc.id === action.id);
      if (idx < 0) return state;
      const docs = state.docs.slice();
      docs.splice(idx, 1);
      let activeId = state.activeId;
      if (state.activeId === action.id) {
        // Prefer the tab that slides into this slot, otherwise the one on the left.
        const neighbour = docs[idx] ?? docs[idx - 1] ?? null;
        activeId = neighbour ? neighbour.doc.id : null;
      }
      return { docs, activeId };
    }

    case "rename": {
      return patchActive(state, (d) =>
        d.doc.name === action.name ? d : { ...d, doc: { ...d.doc, name: action.name } }
      );
    }

    case "setMeta": {
      return patchActive(state, (d) => ({ ...d, doc: { ...d.doc, ...action.patch } }));
    }

    case "commit": {
      return patchActive(state, (d) => {
        const current = d.doc.schematic;
        if (action.schematic === current) return d;
        return {
          ...d,
          doc: { ...d.doc, schematic: action.schematic },
          past: [...d.past, current].slice(-HISTORY_LIMIT),
          future: [],
          liveBase: null,
          check: null,
        };
      });
    }

    case "begin": {
      return patchActive(state, (d) => {
        if (d.liveBase !== null) return d;
        return { ...d, liveBase: d.doc.schematic };
      });
    }

    case "live": {
      return patchActive(state, (d) => {
        if (action.schematic === d.doc.schematic) return d;
        const liveBase = d.liveBase ?? d.doc.schematic;
        return {
          ...d,
          doc: { ...d.doc, schematic: action.schematic },
          liveBase,
          check: null,
        };
      });
    }

    case "end": {
      return patchActive(state, (d) => {
        if (d.liveBase === null) return d;
        if (d.liveBase === d.doc.schematic) return { ...d, liveBase: null };
        return {
          ...d,
          past: [...d.past, d.liveBase].slice(-HISTORY_LIMIT),
          future: [],
          liveBase: null,
        };
      });
    }

    case "cancelLive": {
      return patchActive(state, (d) => {
        if (d.liveBase === null) return d;
        if (d.liveBase === d.doc.schematic) return { ...d, liveBase: null };
        return { ...d, doc: { ...d.doc, schematic: d.liveBase }, liveBase: null, check: null };
      });
    }

    case "undo": {
      return patchActive(state, (d) => {
        if (!d.past.length) return d;
        const prev = d.past[d.past.length - 1];
        return {
          ...d,
          doc: { ...d.doc, schematic: prev },
          past: d.past.slice(0, -1),
          future: [d.doc.schematic, ...d.future].slice(0, HISTORY_LIMIT),
          liveBase: null,
          check: null,
        };
      });
    }

    case "redo": {
      return patchActive(state, (d) => {
        if (!d.future.length) return d;
        const next = d.future[0];
        return {
          ...d,
          doc: { ...d.doc, schematic: next },
          past: [...d.past, d.doc.schematic].slice(-HISTORY_LIMIT),
          future: d.future.slice(1),
          liveBase: null,
          check: null,
        };
      });
    }

    case "markSaved": {
      const targetId = action.id ?? state.activeId;
      if (!targetId) return state;
      const idx = state.docs.findIndex((d) => d.doc.id === targetId);
      if (idx < 0) return state;
      const docs = state.docs.slice();
      const d = docs[idx];
      docs[idx] = {
        ...d,
        // Snapshot the schematic that was actually written to storage. If the
        // user kept editing while the async save was in flight, the document
        // stays dirty instead of losing those edits.
        savedSchematic: action.schematic ?? d.doc.schematic,
        doc: { ...d.doc, savedAt: action.savedAt ?? Date.now() },
      };
      return { ...state, docs };
    }

    case "checked": {
      return patchActive(state, (d) => ({ ...d, check: action.check }));
    }

    default:
      return state;
  }
}

/** Initial workspace: empty document list. The app opens a starter document itself. */
export const INITIAL_STUDIO_STATE: StudioState = { docs: [], activeId: null };

/**
 * Create the initial workspace with one clean starter document (an example,
 * or a blank document when no examples are supplied).
 */
export function createStudioState(initial: CircuitDocument | CircuitDocument[]): StudioState {
  const docs = Array.isArray(initial) ? initial : [initial];
  if (!docs.length) return INITIAL_STUDIO_STATE;
  const states = docs.map((d) => toDocState(cloneDocument(d)));
  return { docs: states, activeId: states[0].doc.id };
}

