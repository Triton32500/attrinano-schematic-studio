import { COMPONENT_DEFS, newId } from "../model/catalog";
import {
  CircuitDocument,
  CompType,
  ComponentInstance,
  FormatId,
  Point,
  ProcessId,
  Schematic,
  TextNote,
  Wire,
} from "../model/types";

/** JSON document file format used by Export JSON / Import JSON. */

export const APP_SIGNATURE = "AttriNano Devices — Schematic Studio";
export const FILE_KIND = "circuit-document";
export const FILE_VERSION = 1;

export interface DocumentEnvelope {
  app: string;
  kind: typeof FILE_KIND;
  version: typeof FILE_VERSION;
  document: CircuitDocument;
}

const PROCESS_IDS: ProcessId[] = ["sky130", "sg13g2", "generic"];
const FORMAT_IDS: FormatId[] = ["spice", "subckt", "spectre"];

function fail(message: string): never {
  throw new Error(message);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function num(v: unknown, label: string): number {
  if (typeof v !== "number" || !Number.isFinite(v)) fail(`Invalid ${label}: expected a finite number.`);
  return v;
}

function normalizePoint(raw: unknown, label: string): Point {
  if (!isRecord(raw)) fail(`Invalid ${label}: expected {x, y}.`);
  return { x: num(raw.x, `${label}.x`), y: num(raw.y, `${label}.y`) };
}

function normalizeSchematic(raw: unknown): Schematic {
  if (!isRecord(raw)) fail("Invalid schematic: expected an object with components and wires.");
  if (!Array.isArray(raw.components)) fail("Invalid schematic: components must be an array.");
  if (raw.wires !== undefined && !Array.isArray(raw.wires)) fail("Invalid schematic: wires must be an array.");
  if (raw.texts !== undefined && !Array.isArray(raw.texts)) fail("Invalid schematic: texts must be an array.");

  const components: ComponentInstance[] = raw.components.map((c, i) => {
    if (!isRecord(c)) fail(`Invalid component at index ${i}.`);
    const type = c.type;
    if (typeof type !== "string" || !(type in COMPONENT_DEFS)) {
      fail(`Unknown component type "${String(type)}" at index ${i}.`);
    }
    const compType = type as CompType;
    const def = COMPONENT_DEFS[compType];
    const rotationRaw = typeof c.rotation === "number" && Number.isFinite(c.rotation) ? Math.round(c.rotation) : 0;
    return {
      id: typeof c.id === "string" && c.id ? c.id : newId("C"),
      type: compType,
      x: num(c.x, `component ${i} x`),
      y: num(c.y, `component ${i} y`),
      rotation: ((rotationRaw % 4) + 4) % 4,
      value: typeof c.value === "string" ? c.value : def.defaultValue,
      name: typeof c.name === "string" ? c.name : "",
    };
  });

  const wiresRaw = Array.isArray(raw.wires) ? raw.wires : [];
  const wires: Wire[] = wiresRaw.map((w, i) => {
    if (!isRecord(w) || !Array.isArray(w.points) || w.points.length < 2) {
      fail(`Invalid wire at index ${i}: expected at least two points.`);
    }
    return {
      id: typeof w.id === "string" && w.id ? w.id : newId("W"),
      points: w.points.map((p, j) => normalizePoint(p, `wire ${i} point ${j}`)),
    };
  });

  const textsRaw = Array.isArray(raw.texts) ? raw.texts : [];
  const texts: TextNote[] = textsRaw.map((t, i) => {
    if (!isRecord(t) || typeof t.text !== "string") fail(`Invalid text note at index ${i}.`);
    return {
      id: typeof t.id === "string" && t.id ? t.id : newId("T"),
      x: num(t.x, `text ${i} x`),
      y: num(t.y, `text ${i} y`),
      text: t.text,
    };
  });

  // Duplicate ids would break selection and undo; repair them deterministically.
  const seen = new Set<string>();
  const uniqueId = (id: string, prefix: string): string => {
    let next = id;
    let n = 1;
    while (seen.has(next)) next = `${id}-${prefix}${n++}`;
    seen.add(next);
    return next;
  };
  for (const c of components) c.id = uniqueId(c.id, "c");
  for (const w of wires) w.id = uniqueId(w.id, "w");
  for (const t of texts) t.id = uniqueId(t.id, "t");

  return { components, wires, texts };
}

/** Serialize a document as a pretty-printed JSON envelope. */
export function serializeDocument(doc: CircuitDocument): string {
  const envelope: DocumentEnvelope = {
    app: APP_SIGNATURE,
    kind: FILE_KIND,
    version: FILE_VERSION,
    document: doc,
  };
  return JSON.stringify(envelope, null, 2);
}

/**
 * Parse an exported envelope, a bare CircuitDocument, or a legacy bare
 * schematic ({ components, wires }) into a fresh CircuitDocument.
 * Throws an Error with a user-readable message on invalid input.
 */
export function parseDocument(input: unknown, fallbackName = "Imported circuit"): CircuitDocument {
  let raw: unknown = input;
  if (typeof input === "string") {
    try {
      raw = JSON.parse(input);
    } catch {
      fail("File is not valid JSON.");
    }
  }
  if (!isRecord(raw)) fail("File does not contain a circuit document.");

  let candidate: Record<string, unknown>;
  if (raw.kind === FILE_KIND) {
    if (typeof raw.version === "number" && raw.version > FILE_VERSION) {
      fail(`Unsupported document version ${raw.version}; this build reads version ${FILE_VERSION}.`);
    }
    if (!isRecord(raw.document)) fail("Document envelope is missing its document.");
    candidate = raw.document;
  } else if (isRecord(raw.document) && !Array.isArray(raw.components)) {
    candidate = raw.document;
  } else if (isRecord(raw.schematic)) {
    candidate = raw;
  } else if (Array.isArray(raw.components)) {
    // Legacy bare schematic.
    candidate = { schematic: raw };
  } else {
    fail("File does not contain a circuit document (no schematic found).");
  }

  const schematic = normalizeSchematic(candidate.schematic ?? candidate);
  const process = PROCESS_IDS.includes(candidate.process as ProcessId) ? (candidate.process as ProcessId) : "generic";
  const format = FORMAT_IDS.includes(candidate.format as FormatId) ? (candidate.format as FormatId) : "spice";
  const doc: CircuitDocument = {
    id: typeof candidate.id === "string" && candidate.id ? candidate.id : newId("doc"),
    name: typeof candidate.name === "string" && candidate.name.trim() ? candidate.name : fallbackName,
    schematic,
    process,
    format,
    description: typeof candidate.description === "string" ? candidate.description : "",
  };
  if (typeof candidate.exampleId === "string") doc.exampleId = candidate.exampleId;
  if (typeof candidate.blockId === "string") doc.blockId = candidate.blockId;
  return doc;
}
