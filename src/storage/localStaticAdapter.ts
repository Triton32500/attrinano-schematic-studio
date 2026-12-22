/// <reference types="vite/client" />
/**
 * AttriNano Devices — local persistence adapter.
 *
 * Everything the studio remembers lives in this browser:
 *  - saved projects in IndexedDB (`attrinano_studio_db` / `projects`),
 *  - published gallery snapshots, the local author profile, and design-control
 *    overrides in `localStorage` under `attrinano_*` keys.
 *
 * No function in this module performs a network request.
 */
import type { CircuitDocument, PublishedCircuit } from "../model/types";
import type { TraceOverrides } from "../blocks/traceability";
import { EMPTY_OVERRIDES } from "../blocks/traceability";

export interface StoredProject {
  id: string;
  name: string;
  updatedAt: number;
  /** deep-copied document snapshot taken when the project was saved */
  document: CircuitDocument;
}

export const DB_NAME = "attrinano_studio_db";
export const STORE_NAME = "projects";
const DB_VERSION = 1;

export const STORAGE_KEYS = {
  published: "attrinano_published_circuits",
  profile: "attrinano_author_profile",
  traceOverrides: "attrinano_trace_overrides",
} as const;

export const DEFAULT_AUTHOR = "Local designer";

/* ------------------------------ IndexedDB ------------------------------ */

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("Local project storage is not available in this browser."));
      return;
    }
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (err) {
      reject(err instanceof Error ? err : new Error("Unable to open local project storage."));
      return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Unable to open local project storage."));
    req.onblocked = () => reject(new Error("Local project storage is blocked by another tab."));
  });
}

function requestToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Local project storage request failed."));
  });
}

function cloneDocument(doc: CircuitDocument): CircuitDocument {
  return JSON.parse(JSON.stringify(doc)) as CircuitDocument;
}

/** Save (or overwrite) a project snapshot. Returns the stored record. */
export async function saveProjectLocal(doc: CircuitDocument): Promise<StoredProject> {
  const record: StoredProject = {
    id: doc.id,
    name: doc.name,
    updatedAt: Date.now(),
    document: cloneDocument(doc),
  };
  const db = await openDB();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Unable to save the project."));
      tx.onabort = () => reject(tx.error ?? new Error("Saving the project was aborted."));
    });
  } finally {
    db.close();
  }
  return record;
}

/** List saved projects, most recently updated first. */
export async function listProjectsLocal(): Promise<StoredProject[]> {
  let db: IDBDatabase;
  try {
    db = await openDB();
  } catch {
    return [];
  }
  try {
    const req = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll();
    const rows = (await requestToPromise(req)) as StoredProject[];
    return rows
      .filter((r) => r && typeof r.id === "string" && r.document && typeof r.document === "object")
      .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  } catch {
    return [];
  } finally {
    db.close();
  }
}

/** Delete a saved project. Resolves even when the id is unknown. */
export async function deleteProjectLocal(id: string): Promise<void> {
  const db = await openDB();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Unable to delete the project."));
    });
  } finally {
    db.close();
  }
}

/* ------------------------------ localStorage ------------------------------ */

function storage(): Storage | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

function readJson(key: string): unknown {
  const raw = storage()?.getItem(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    storage()?.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or disabled — the in-memory state still works for this session.
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/* --------------------------- published gallery --------------------------- */

function isPublishedCircuit(v: unknown): v is PublishedCircuit {
  if (!isRecord(v)) return false;
  if (v.schemaVersion !== 1) return false;
  if (typeof v.id !== "string" || typeof v.title !== "string") return false;
  if (typeof v.author !== "string" || typeof v.description !== "string") return false;
  if (typeof v.publishedAt !== "number") return false;
  if (!isRecord(v.schematic)) return false;
  return Array.isArray(v.schematic.components) && Array.isArray(v.schematic.wires);
}

/** Local gallery snapshots, newest first. Never touches the network. */
export function loadPublishedCircuits(): PublishedCircuit[] {
  const raw = readJson(STORAGE_KEYS.published);
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isPublishedCircuit)
    .map((p) => ({ ...p, schematic: JSON.parse(JSON.stringify(p.schematic)) as PublishedCircuit["schematic"] }))
    .sort((a, b) => b.publishedAt - a.publishedAt);
}

/**
 * Publish a deep-copied snapshot of a document to the local gallery.
 * Editing the document afterwards cannot change the stored snapshot.
 */
export function publishCircuit(
  doc: CircuitDocument,
  author: string,
  publishedAt = Date.now()
): { circuit: PublishedCircuit; circuits: PublishedCircuit[] } {
  const snapshot = cloneDocument(doc);
  const circuit: PublishedCircuit = {
    id: `pub-${publishedAt.toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    schemaVersion: 1,
    title: snapshot.name.trim() || "Untitled circuit",
    author: author.trim() || DEFAULT_AUTHOR,
    description: snapshot.description.trim(),
    process: snapshot.process,
    schematic: snapshot.schematic,
    publishedAt,
  };
  const circuits = [circuit, ...loadPublishedCircuits().filter((p) => p.id !== circuit.id)];
  writeJson(STORAGE_KEYS.published, circuits);
  return { circuit, circuits };
}

export function unpublishCircuit(id: string): PublishedCircuit[] {
  const circuits = loadPublishedCircuits().filter((p) => p.id !== id);
  writeJson(STORAGE_KEYS.published, circuits);
  return circuits;
}

/* ------------------------------ author profile ------------------------------ */

export function loadAuthorProfile(): string {
  const raw = storage()?.getItem(STORAGE_KEYS.profile);
  return raw && raw.trim() ? raw.trim() : "";
}

export function saveAuthorProfile(name: string): string {
  const clean = name.trim().slice(0, 60);
  try {
    if (clean) storage()?.setItem(STORAGE_KEYS.profile, clean);
    else storage()?.removeItem(STORAGE_KEYS.profile);
  } catch {
    // ignore storage failures
  }
  return clean;
}

/* --------------------------- design-control overrides --------------------------- */

function normalizeOverrides(raw: unknown): TraceOverrides {
  if (!isRecord(raw)) return { ...EMPTY_OVERRIDES, requirementStatus: {}, verificationStatus: {}, addedRequirements: [] };
  const reqStatus = isRecord(raw.requirementStatus) ? (raw.requirementStatus as TraceOverrides["requirementStatus"]) : {};
  const verStatus = isRecord(raw.verificationStatus) ? (raw.verificationStatus as TraceOverrides["verificationStatus"]) : {};
  const added = Array.isArray(raw.addedRequirements) ? (raw.addedRequirements as TraceOverrides["addedRequirements"]) : [];
  return { requirementStatus: { ...reqStatus }, verificationStatus: { ...verStatus }, addedRequirements: added.filter(isRecord) as unknown as TraceOverrides["addedRequirements"] };
}

export function loadTraceOverrides(): TraceOverrides {
  return normalizeOverrides(readJson(STORAGE_KEYS.traceOverrides));
}

export function saveTraceOverrides(overrides: TraceOverrides): void {
  writeJson(STORAGE_KEYS.traceOverrides, overrides);
}

/* ------------------------------ file helpers ------------------------------ */

export function downloadText(filename: string, text: string, mime = "text/plain;charset=utf-8"): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function downloadJson(filename: string, data: unknown): void {
  downloadText(filename, JSON.stringify(data, null, 2), "application/json;charset=utf-8");
}

export function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result ?? ""));
    r.onerror = () => reject(r.error ?? new Error("Unable to read the file."));
    r.readAsText(file);
  });
}

export async function readFileAsJson(file: File): Promise<unknown> {
  return JSON.parse(await readFileAsText(file));
}
