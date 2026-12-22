import { describe, expect, it } from "vitest";
import { COMPONENT_DEFS, getPinPositions } from "../model/catalog";
import { CompType, ComponentInstance, Schematic, Wire } from "../model/types";
import { checkSchematic, extractNets } from "./netExtraction";

function comp(id: string, type: CompType, name: string, x: number, y: number, rotation = 0, value?: string): ComponentInstance {
  return { id, type, name, x, y, rotation, value: value ?? COMPONENT_DEFS[type].defaultValue };
}

function wire(id: string, ...pts: [number, number][]): Wire {
  return { id, points: pts.map(([x, y]) => ({ x, y })) };
}

function sch(components: ComponentInstance[], wires: Wire[] = []): Schematic {
  return { components, wires, texts: [] };
}

describe("extractNets — connectivity", () => {
  it("connects two pins that share a grid point", () => {
    // R1 pin 2 sits at (40, 0); R2 placed at (80, 0) has pin 1 at (40, 0).
    const net = extractNets(sch([comp("r1", "R", "R1", 0, 0), comp("r2", "R", "R2", 80, 0)]));
    expect(net.pinNet.get("r1:2")).toBe(net.pinNet.get("r2:1"));
    expect(net.nets.get(net.pinNet.get("r1:2")!)).toEqual(expect.arrayContaining(["r1:2", "r2:1"]));
  });

  it("connects a T-junction wire to both sides of the through wire", () => {
    const s = sch(
      [comp("r1", "R", "R1", 0, 0), comp("g1", "GND", "", 70, 40)],
      [wire("w1", [40, 0], [100, 0]), wire("w2", [70, 0], [70, 40])]
    );
    const net = extractNets(s);
    // R1 pin 2 -> through wire -> T at (70,0) -> down to ground element.
    expect(net.pinNet.get("r1:2")).toBe("0");
    expect(net.pinNet.get("g1:0")).toBe("0");
  });

  it("connects a pin sitting on the interior of a wire", () => {
    // R1 pin 2 at (40, 0). Wire runs (40, 0) -> (100, 0). R2 at (100, 0) has pin 1 at (60, 0), mid-wire.
    const s = sch([comp("r1", "R", "R1", 0, 0), comp("r2", "R", "R2", 100, 0)], [wire("w1", [40, 0], [100, 0])]);
    const net = extractNets(s);
    expect(net.pinNet.get("r1:2")).toBe(net.pinNet.get("r2:1"));
    expect(net.pinNet.get("r1:2")).toMatch(/^N\d+$/);
  });

  it("names a net after a port sitting mid-wire", () => {
    const s = sch(
      [comp("r1", "R", "R1", 0, 0), comp("p1", "PORT", "VOUT", 70, 0)],
      [wire("w1", [40, 0], [100, 0])]
    );
    const net = extractNets(s);
    expect(net.pinNet.get("r1:2")).toBe("VOUT");
    expect(net.pinNet.get("p1:P")).toBe("VOUT");
  });

  it("names rails explicitly: GND wins over VDD, VDD wins over auto names", () => {
    const s = sch(
      [comp("r1", "R", "R1", 0, 0), comp("r2", "R", "R2", 80, 0), comp("g1", "GND", "", 40, 0), comp("v1", "VDD", "", 40, 0)],
      []
    );
    // R1.2 and R2.1 share (40,0) with GND and VDD elements -> ground naming takes precedence.
    const net = extractNets(s);
    expect(net.pinNet.get("r1:2")).toBe("0");
    expect(net.pinNet.get("v1:VDD")).toBe("0");

    const s2 = sch([comp("r1", "R", "R1", 0, 0), comp("v1", "VDD", "", 40, 0)]);
    expect(extractNets(s2).pinNet.get("r1:2")).toBe("VDD");
  });

  it("ignores no-connect markers and leaves an unwired pin unconnected", () => {
    const s = sch([comp("r1", "R", "R1", 0, 0), comp("nc", "NOCONN", "", 40, 0)]);
    const net = extractNets(s);
    // R1 pin 2 is on the same grid point as the marker, but the marker never contributes a net.
    expect(net.pinNet.has("nc:NC")).toBe(false);
    expect(net.pinNet.get("r1:2")).toMatch(/^N\d+$/);
    expect(net.pinNet.get("r1:2")).not.toBe(net.pinNet.get("r1:1"));
  });

  it("keeps distinct nets distinct and assigns unique auto names", () => {
    const s = sch([
      comp("r1", "R", "R1", 0, 0),
      comp("r2", "R", "R2", 200, 0),
    ]);
    const net = extractNets(s);
    expect(net.pinNet.get("r1:1")).not.toBe(net.pinNet.get("r1:2"));
    expect(net.pinNet.get("r2:1")).not.toBe(net.pinNet.get("r2:2"));
    const names = ["r1:1", "r1:2", "r2:1", "r2:2"].map((k) => net.pinNet.get(k));
    // R1's own pins must never short together.
    expect(new Set(names).size).toBeGreaterThanOrEqual(3);
  });

  it("finds every pin position used by components", () => {
    // Guard: the test helper's assumptions about pin coordinates.
    expect(getPinPositions(comp("r", "R", "R", 0, 0)).map((p) => p.pos)).toEqual([
      { x: -40, y: 0 },
      { x: 40, y: 0 },
    ]);
  });
});

describe("checkSchematic", () => {
  it("reports an empty canvas as not ok", () => {
    const res = checkSchematic(sch([]));
    expect(res.ok).toBe(false);
    expect(res.warnings.length).toBeGreaterThan(0);
  });

  it("passes a clean resistor divider with ground", () => {
    const s = sch(
      [
        comp("v1", "V", "V1", 0, 0, 0, "10"),
        comp("r1", "R", "R1", 100, -50, 0, "1k"),
        comp("r2", "R", "R2", 140, -10, 1, "2k"),
        comp("g1", "GND", "", 0, 100),
        comp("g2", "GND", "", 140, 60),
        comp("p1", "PORT", "IN", 0, -50),
        comp("p2", "PORT", "OUT", 140, -50),
      ],
      [wire("w1", [0, -50], [60, -50]), wire("w2", [0, 50], [0, 100]), wire("w3", [140, 30], [140, 60])]
    );
    const res = checkSchematic(s);
    expect(res.errors).toEqual([]);
    expect(res.warnings).toEqual([]);
    expect(res.ok).toBe(true);
  });

  it("flags an unwired port as an error", () => {
    const s = sch([comp("p1", "PORT", "VOUT", 0, 0), comp("g1", "GND", "", 100, 100)]);
    const res = checkSchematic(s);
    expect(res.ok).toBe(false);
    expect(res.errors.join(" ")).toMatch(/VOUT/);
  });

  it("warns about floating pins without ground", () => {
    const s = sch([comp("r1", "R", "R1", 0, 0)]);
    const res = checkSchematic(s);
    expect(res.warnings.join(" ")).toMatch(/ground/i);
    expect(res.warnings.join(" ")).toMatch(/floating/i);
  });

  it("warns about duplicate reference designators", () => {
    const s = sch(
      [comp("r1", "R", "R1", 0, 0), comp("r2", "R", "R1", 100, 0)],
      [wire("w1", [40, 0], [60, 0])]
    );
    const res = checkSchematic(s);
    expect(res.warnings.join(" ")).toMatch(/Duplicate/i);
  });
});
