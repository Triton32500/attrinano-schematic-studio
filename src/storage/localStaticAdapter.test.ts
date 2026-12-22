import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_OVERRIDES } from "../blocks/traceability";
import { EXAMPLE_CIRCUITS } from "../data/examples";
import { exampleToDocument } from "../editor/studioState";
import {
  DEFAULT_AUTHOR,
  STORAGE_KEYS,
  loadAuthorProfile,
  loadPublishedCircuits,
  loadTraceOverrides,
  publishCircuit,
  saveAuthorProfile,
  saveTraceOverrides,
  unpublishCircuit,
} from "./localStaticAdapter";

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    removeItem: (k: string) => void map.delete(k),
    setItem: (k: string, v: string) => void map.set(k, String(v)),
  };
}

beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("local gallery snapshots", () => {
  it("publishes a deep-copied snapshot and lists newest first", () => {
    const doc = exampleToDocument(EXAMPLE_CIRCUITS[0]);
    const first = publishCircuit(doc, "  Asha  ", 1000);
    expect(first.circuit.schemaVersion).toBe(1);
    expect(first.circuit.author).toBe("Asha");
    expect(first.circuit.title).toBe(doc.name);
    expect(first.circuit.process).toBe("generic");

    // Later edits to the open document do not leak into the snapshot.
    doc.schematic.components[0].x += 500;
    doc.name = "Changed";
    const stored = loadPublishedCircuits();
    expect(stored).toHaveLength(1);
    expect(stored[0].schematic.components[0].x).not.toBe(doc.schematic.components[0].x);
    expect(stored[0].title).toBe(EXAMPLE_CIRCUITS[0].title);

    // Returned snapshot is independent from the stored copy as well.
    stored[0].schematic.components[0].x = -1;
    expect(loadPublishedCircuits()[0].schematic.components[0].x).not.toBe(-1);

    const second = publishCircuit(exampleToDocument(EXAMPLE_CIRCUITS[1]), "", 2000);
    expect(second.circuit.author).toBe(DEFAULT_AUTHOR);
    expect(loadPublishedCircuits().map((c) => c.publishedAt)).toEqual([2000, 1000]);
  });

  it("falls back to a default title and replaces the stored list on unpublish", () => {
    const doc = exampleToDocument(EXAMPLE_CIRCUITS[0]);
    doc.name = "   ";
    const { circuit } = publishCircuit(doc, "Asha", 1234);
    expect(circuit.title).toBe("Untitled circuit");
    expect(loadPublishedCircuits()).toHaveLength(1);
    expect(unpublishCircuit(circuit.id)).toEqual([]);
    expect(loadPublishedCircuits()).toEqual([]);
    expect(unpublishCircuit("missing")).toEqual([]);
  });

  it("ignores corrupt or foreign stored values", () => {
    localStorage.setItem(STORAGE_KEYS.published, "{not json");
    expect(loadPublishedCircuits()).toEqual([]);
    localStorage.setItem(
      STORAGE_KEYS.published,
      JSON.stringify([
        { id: "x", title: "wrong schema", schemaVersion: 2, schematic: { components: [], wires: [] } },
        { id: "y", title: "bad date", schemaVersion: 1, publishedAt: "soon", schematic: { components: [], wires: [] } },
        "junk",
      ])
    );
    expect(loadPublishedCircuits()).toEqual([]);
  });

  it("treats storage failures as empty rather than throwing", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(loadPublishedCircuits()).toEqual([]);
    expect(loadAuthorProfile()).toBe("");
    expect(loadTraceOverrides()).toEqual(EMPTY_OVERRIDES);
    // Publishing still returns the snapshot even if it cannot be persisted.
    const { circuit, circuits } = publishCircuit(exampleToDocument(EXAMPLE_CIRCUITS[0]), "Asha", 5);
    expect(circuits).toHaveLength(1);
    expect(circuit.publishedAt).toBe(5);
  });
});

describe("author profile and trace overrides", () => {
  it("stores and clears the local author profile", () => {
    expect(loadAuthorProfile()).toBe("");
    expect(saveAuthorProfile("  Mira  ")).toBe("Mira");
    expect(loadAuthorProfile()).toBe("Mira");
    expect(saveAuthorProfile("   ")).toBe("");
    expect(loadAuthorProfile()).toBe("");
  });

  it("round-trips design-control overrides and normalizes malformed payloads", () => {
    expect(loadTraceOverrides()).toEqual(EMPTY_OVERRIDES);
    const overrides = {
      requirementStatus: { "UR-002": "approved" as const },
      verificationStatus: { "VER-002": "planned" as const },
      addedRequirements: [
        {
          id: "UR-900",
          title: "Custom",
          statement: "Statement",
          kind: "user" as const,
          priority: "should" as const,
          blockIds: ["rc-lowpass"],
          status: "draft" as const,
        },
      ],
    };
    saveTraceOverrides(overrides);
    expect(loadTraceOverrides()).toEqual(overrides);

    localStorage.setItem(STORAGE_KEYS.traceOverrides, JSON.stringify({ requirementStatus: "oops", addedRequirements: "no" }));
    expect(loadTraceOverrides()).toEqual({ requirementStatus: {}, verificationStatus: {}, addedRequirements: [] });
  });
});
