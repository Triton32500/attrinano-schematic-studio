import { describe, expect, it } from "vitest";
import { EXAMPLE_CIRCUITS } from "../data/examples";
import { generateNetlist } from "./spiceExport";
import { applyDeckValues, deckNameFor } from "./deckEdit";

const example = (id: string) => {
  const ex = EXAMPLE_CIRCUITS.find((e) => e.id === id);
  if (!ex) throw new Error(`missing example ${id}`);
  return ex;
};

describe("deckNameFor", () => {
  it("mirrors the exporter naming rules", () => {
    const sch = example("common-source").schematic;
    const names = sch.components.map((c) => [c.name, c.type, deckNameFor(c)]);
    expect(names).toContainEqual(["VSUP", "V", "VSUP"]);
    expect(names).toContainEqual(["RD", "R", "RD"]);
    expect(names).toContainEqual(["M1", "NMOS", "XM1"]);
    expect(deckNameFor({ id: "x", type: "R", x: 0, y: 0, rotation: 0, value: "", name: "1k" })).toBe("R1k");
    expect(deckNameFor({ id: "x", type: "GND", x: 0, y: 0, rotation: 0, value: "", name: "" })).toBeNull();
  });
});

describe("applyDeckValues", () => {
  it("round-trips an untouched generated deck without changes", () => {
    for (const ex of EXAMPLE_CIRCUITS) {
      const deck = generateNetlist(ex.schematic, { name: ex.id, format: "spice", process: "generic" });
      const result = applyDeckValues(ex.schematic, deck);
      expect(result.applied, ex.id).toEqual([]);
      expect(result.unmatched, ex.id).toEqual([]);
      expect(result.schematic, ex.id).toBe(ex.schematic);
      expect(result.elementCount).toBeGreaterThan(0);
    }
  });

  it("applies edited R, C, source, MOS and op-amp values", () => {
    const cs = example("common-source");
    const deck = generateNetlist(cs.schematic, { name: cs.id, format: "spice", process: "generic" })
      .replace(/^RD (\S+) (\S+) \S+$/m, "RD $1 $2 33k")
      .replace(/^VSUP (\S+) (\S+) DC \S+$/m, "VSUP $1 $2 DC 2.5")
      .replace(/\bW=20u\b/, "W=40u");
    const result = applyDeckValues(cs.schematic, deck);
    const byName = new Map(result.schematic.components.map((c) => [c.name, c.value]));
    expect(byName.get("RD")).toBe("33k");
    expect(byName.get("VSUP")).toBe("2.5");
    expect(byName.get("M1")).toContain("W=40u");
    expect(result.applied.map((a) => a.name).sort()).toEqual(["M1", "RD", "VSUP"]);
    expect(result.unmatched).toEqual([]);
  });

  it("reads waveforms and full SPICE pulse sources", () => {
    const cs = example("common-source");
    const deck = generateNetlist(cs.schematic, { name: cs.id, format: "spice", process: "generic" }).replace(
      /^VIN (\S+) (\S+) .*$/m,
      "VIN $1 $2 SIN(0.1 0.2 2K)"
    );
    const result = applyDeckValues(cs.schematic, deck);
    expect(result.schematic.components.find((c) => c.name === "VIN")?.value).toBe("SIN(0.1 0.2 2K)");
  });

  it("reads the op-amp gain out of the exported macro", () => {
    const amp = example("two-stage-opamp");
    const deck = generateNetlist(amp.schematic, { name: amp.id, format: "spice", process: "generic" }).replace(
      /^E1 out 0 inp inn \S+$/m,
      "E1 out 0 inp inn 2e5"
    );
    const result = applyDeckValues(amp.schematic, deck);
    const opamps = result.schematic.components.filter((c) => c.type === "OPAMP");
    expect(opamps.length).toBe(2);
    for (const o of opamps) expect(o.value).toBe("A=2e5");
    expect(result.unmatched).toEqual([]);
  });

  it("reports elements that have no schematic counterpart", () => {
    const rc = example("rc-lowpass");
    const deck = `${generateNetlist(rc.schematic, { name: rc.id, format: "spice", process: "generic" })}\nRX N1 0 1k\n`;
    const result = applyDeckValues(rc.schematic, deck);
    expect(result.unmatched).toEqual(["RX"]);
    expect(result.schematic).toBe(rc.schematic);
  });

  it("accepts subcircuit-format decks and ignores comments and directives", () => {
    const rc = example("rc-lowpass");
    const deck = generateNetlist(rc.schematic, { name: rc.id, format: "subckt", process: "generic" });
    expect(deck).toContain(".subckt");
    const edited = deck.replace(/^R1 (\S+) (\S+) \S+$/m, "R1 $1 $2 2k2") + "\n* R9 1 0 99k ; comment\n";
    const result = applyDeckValues(rc.schematic, edited);
    expect(result.schematic.components.find((c) => c.name === "R1")?.value).toBe("2k2");
    expect(result.unmatched).toEqual([]);
  });
});
