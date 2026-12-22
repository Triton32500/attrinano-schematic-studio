import { describe, expect, it } from "vitest";
import { EXAMPLE_CIRCUITS } from "../data/examples";
import { APP_SIGNATURE, FILE_KIND, FILE_VERSION, parseDocument, serializeDocument } from "./documentFile";
import { exampleToDocument } from "./studioState";

describe("document file format", () => {
  it("writes a signed, versioned JSON envelope", () => {
    const doc = exampleToDocument(EXAMPLE_CIRCUITS[0]);
    const text = serializeDocument(doc);
    const raw = JSON.parse(text);
    expect(raw.app).toBe(APP_SIGNATURE);
    expect(raw.kind).toBe(FILE_KIND);
    expect(raw.version).toBe(FILE_VERSION);
    expect(raw.document.id).toBe(doc.id);
    expect(raw.document.schematic.components.length).toBe(doc.schematic.components.length);
  });

  it("round-trips a document through serialize → parse", () => {
    const doc = exampleToDocument(EXAMPLE_CIRCUITS[2]);
    doc.description = "Edited before export";
    const back = parseDocument(serializeDocument(doc));
    expect(back).toEqual(doc);
    expect(back).not.toBe(doc);
    // Parsed output is independent of the input object.
    back.schematic.components[0].x += 10;
    expect(doc.schematic.components[0].x).not.toBe(back.schematic.components[0].x);
  });

  it("accepts a bare document and a legacy bare schematic", () => {
    const bare = {
      id: "doc-1",
      name: "Bare doc",
      process: "sky130",
      format: "spectre",
      description: "From another tab",
      schematic: {
        components: [{ id: "c1", type: "R", x: 10, y: 20, rotation: 0, value: "1k", name: "R1" }],
        wires: [],
        texts: [],
      },
    };
    const parsed = parseDocument(JSON.stringify(bare));
    expect(parsed.id).toBe("doc-1");
    expect(parsed.process).toBe("sky130");
    expect(parsed.format).toBe("spectre");
    expect(parsed.name).toBe("Bare doc");

    const legacy = parseDocument(
      JSON.stringify({
        components: [
          { id: "c1", type: "R", x: 10, y: 20, rotation: 0, value: "1k", name: "R1" },
          { id: "c2", type: "C", x: 100, y: 20, rotation: 1, value: "1n", name: "C1" },
        ],
        wires: [{ id: "w1", points: [{ x: 50, y: 20 }, { x: 60, y: 20 }] }],
      }),
      "Legacy import"
    );
    expect(legacy.name).toBe("Legacy import");
    expect(legacy.id).toMatch(/^doc/);
    expect(legacy.process).toBe("generic");
    expect(legacy.format).toBe("spice");
    expect(legacy.schematic.components).toHaveLength(2);
    expect(legacy.schematic.texts).toEqual([]);
    expect(legacy.schematic.wires[0].points).toHaveLength(2);
  });

  it("normalizes optional fields, invalid process/format, rotations, and duplicate ids", () => {
    const parsed = parseDocument({
      name: "  ",
      process: "not-a-foundry",
      format: "verilog",
      schematic: {
        components: [
          { id: "dup", type: "R", x: 0, y: 0, rotation: 9, value: "1k", name: "R1" },
          { id: "dup", type: "R", x: 0, y: 0, rotation: -1, value: "1k", name: "R2" },
          { type: "C", x: 5, y: 5 },
        ],
      },
    });
    expect(parsed.name).toBe("Imported circuit");
    expect(parsed.process).toBe("generic");
    expect(parsed.format).toBe("spice");
    const [a, b, c] = parsed.schematic.components;
    expect(a.rotation).toBe(1);
    expect(b.rotation).toBe(3);
    expect(c.value).toBe("100n");
    expect(new Set(parsed.schematic.components.map((x) => x.id)).size).toBe(3);
    expect(parsed.schematic.wires).toEqual([]);
    expect(parsed.schematic.texts).toEqual([]);
  });

  it("rejects malformed input with clear messages", () => {
    expect(() => parseDocument("{not json")).toThrow(/not valid JSON/i);
    expect(() => parseDocument("[]")).toThrow(/does not contain a circuit document/i);
    expect(() => parseDocument({ hello: "world" })).toThrow(/does not contain a circuit document/i);
    expect(() => parseDocument({ schematic: { components: "nope", wires: [] } })).toThrow(/components must be an array/i);
    expect(() => parseDocument({ schematic: { components: [{}], wires: [] } })).toThrow(/Unknown component type/i);
    expect(() => parseDocument({ schematic: { components: [{ type: "R", x: "a", y: 0 }], wires: [] } })).toThrow(/finite number/i);
    expect(() =>
      parseDocument({ schematic: { components: [{ type: "R", x: 0, y: 0 }], wires: [{ points: [{ x: 0, y: 0 }] }] } })
    ).toThrow(/at least two points/i);
    expect(() =>
      parseDocument({ kind: FILE_KIND, version: 99, document: { schematic: { components: [], wires: [] } } })
    ).toThrow(/Unsupported document version 99/);
    expect(() => parseDocument({ kind: FILE_KIND, version: 1 })).toThrow(/missing its document/i);
  });
});
