import { describe, expect, it } from "vitest";
import { COMPONENT_DEFS } from "../model/catalog";
import { CompType, ComponentInstance, Schematic, Wire } from "../model/types";
import { generateNetlist, spiceNumber } from "./spiceExport";

function comp(id: string, type: CompType, name: string, x: number, y: number, rotation = 0, value?: string): ComponentInstance {
  return { id, type, name, x, y, rotation, value: value ?? COMPONENT_DEFS[type].defaultValue };
}
const wire = (id: string, ...pts: [number, number][]): Wire => ({ id, points: pts.map(([x, y]) => ({ x, y })) });
const lines = (text: string): string[] => text.split(/\r?\n/).map((l) => l.trim());

/** V1 10 V -> R1 1k -> OUT -> R2 2k -> ground, with ports IN and OUT. */
function divider(): Schematic {
  return {
    components: [
      comp("v1", "V", "V1", 0, 0, 0, "10"),
      comp("p1", "PORT", "IN", 0, -50),
      comp("r1", "R", "R1", 100, -50, 0, "1k"),
      comp("r2", "R", "R2", 140, -10, 3, "2k"),
      comp("p2", "PORT", "OUT", 140, -50),
      comp("g1", "GND", "", 0, 100),
      comp("g2", "GND", "", 140, 60),
    ],
    wires: [wire("w1", [0, -50], [60, -50]), wire("w2", [0, 50], [0, 100]), wire("w3", [140, 30], [140, 60])],
    texts: [],
  };
}

describe("spiceNumber", () => {
  it("normalises engineering values into SPICE literals", () => {
    expect(spiceNumber("10kΩ")).toBe("10k");
    expect(spiceNumber("10 kΩ")).toBe("10k");
    expect(spiceNumber("20µF")).toBe("20u");
    expect(spiceNumber("100nF")).toBe("100n");
    expect(spiceNumber("2M")).toBe("2meg");
    expect(spiceNumber("2 MΩ")).toBe("2meg");
    expect(spiceNumber("1.5V")).toBe("1.5");
    expect(spiceNumber("")).toBe("0");
    expect(spiceNumber("  ", "1k")).toBe("1k");
  });
});

describe("generateNetlist — flat SPICE", () => {
  it("emits the AttriNano header, devices, generic models, analysis, and .end", () => {
    const out = generateNetlist(divider(), { name: "Divider", format: "spice", process: "generic" });
    const ls = lines(out);
    expect(ls).toContain("* AttriNano Devices - Schematic Studio");
    expect(ls).toContain("* Circuit: Divider");
    expect(ls).toContain("* Process: Generic 180 nm (AttriNano reference models)");
    expect(ls).toContain(".title Divider");
    expect(ls).toContain("V1 IN 0 DC 10");
    expect(ls).toContain("R1 IN OUT 1k");
    expect(ls).toContain("R2 OUT 0 2k");
    expect(ls).toContain(".model AN_NMOS NMOS (LEVEL=1 VTO=0.45 KP=170u LAMBDA=0.05)");
    expect(ls).toContain(".tran 1m 10m");
    expect(ls).toContain(".print tran v(*)");
    expect(ls[ls.length - 1]).toBe(".end");
  });

  it("uses the selected foundry models and library header", () => {
    const sky = lines(generateNetlist(divider(), { name: "D", format: "spice", process: "sky130" }));
    expect(sky).toContain(".lib sky130.lib.spice tt");
    expect(sky.some((l) => l.startsWith(".model"))).toBe(false);
    const ihp = lines(generateNetlist(divider(), { name: "D", format: "spice", process: "sg13g2" }));
    expect(ihp).toContain(".lib sg13g2.lib.spice tt");
    expect(ihp.some((l) => l.includes("IHP SG13G2"))).toBe(true);
  });

  it("formats waveform sources and value units", () => {
    const s: Schematic = {
      components: [
        comp("v1", "VPULSE", "VIN", 0, 0, 0, "PULSE(0 5 1k)"),
        comp("p1", "PORT", "IN", 0, -50),
        comp("g1", "GND", "", 0, 90),
        comp("r1", "R", "R1", 100, -50, 0, "10kΩ"),
        comp("c1", "C", "C1", 180, -50, 0, "100nF"),
        comp("g2", "GND", "", 220, -50 + 0),
      ],
      // V+ at (0,-50) already carries PORT IN; V- (0,50) -> GND; R1 and C1 joined at (60..140,-50)? see below
      wires: [wire("w0", [0, -50], [60, -50]), wire("w1", [0, 50], [0, 90]), wire("w2", [180, -50], [220, -50])],
      texts: [],
    };
    // R1 pin2 sits at (140,-50); C1 pin1 sits at (140,-50), so R1 and C1 are in series.
    const ls = lines(generateNetlist(s, { name: "Pulse", format: "spice", process: "generic" }));
    expect(ls.find((l) => l.startsWith("VIN "))).toMatch(/^VIN IN 0 PULSE\(0 5 1k\)$/i);
    expect(ls).toContain("R1 IN N1 10k");
    expect(ls).toContain("C1 N1 0 100n");
  });

  it("scales MOS devices with W/L/M and maps BJTs, diodes and bias sources", () => {
    const s: Schematic = {
      components: [
        comp("m1", "NMOS", "M1", 0, 0, 0, "W=20u L=2u"),
        comp("p1", "PORT", "VIN", -50, 0),
        comp("vdd", "VDD", "", 30, -90),
        comp("g1", "GND", "", 30, 140),
        comp("m2", "PMOS", "M2", 200, 0, 0, "W=40u L=2u M=2"),
        comp("p4", "PORT", "VIN", 150, 0),
        comp("p2", "PORT", "VOUT", 230, -50),
        comp("d1", "D", "D1", 100, 80, 0, ""),
      ],
      wires: [
        wire("w1", [30, -90], [30, -50]),
        wire("w2", [30, 50], [30, 140]),
        wire("w3", [230, 50], [230, 90]),
        wire("w4", [230, 90], [230, 90]),
        wire("w5", [140, 80], [170, 80]),
      ],
      texts: [],
    };
    // Make M2's source and bulk sit on VDD; give the diode real nets through simple wires.
    s.components.push(comp("vdd2", "VDD", "", 230, 90));
    // D1: anode at (60,80), cathode at (140,80) — wire anode to a named port so the node is predictable.
    s.wires.push(wire("w6", [60, 80], [60, 80]), wire("w7", [140, 80], [170, 80]));
    s.components.push(comp("p3", "PORT", "DA", 60, 80), comp("b1", "BIAS", "IB1", 170, 80, 0, "10u"));

    const sky = lines(generateNetlist(s, { name: "Mos", format: "spice", process: "sky130" }));
    expect(sky).toContain("XM1 VDD VIN 0 0 sky130_fd_pr__nfet_01v8 W=20u L=2u");
    expect(sky).toContain("XM2 VOUT VIN VDD VDD sky130_fd_pr__pfet_01v8 W=40u L=2u M=2");
    expect(sky).toContain("D1 DA N1 sky130_fd_pr__diode_pw2nd_05v5");
    expect(sky).toContain("IB1 N1 0 DC 10u");

    const ihp = lines(generateNetlist(s, { name: "Mos", format: "spice", process: "sg13g2" }));
    expect(ihp).toContain("XM1 VDD VIN 0 0 sg13_lv_nmos W=20u L=2u");
    expect(ihp).toContain("XM2 VOUT VIN VDD VDD sg13_lv_pmos W=40u L=2u M=2");

    const gen = lines(generateNetlist(s, { name: "Mos", format: "spice", process: "generic" }));
    expect(gen).toContain("XM1 VDD VIN 0 0 AN_NMOS W=20u L=2u");
    expect(gen).toContain("XM2 VOUT VIN VDD VDD AN_PMOS W=40u L=2u M=2");
  });

  it("wraps an ideal op-amp as an AttriNano subcircuit", () => {
    const s: Schematic = {
      components: [
        comp("u1", "OPAMP", "U1", 0, 0, 0, "A=2e5"),
        comp("p1", "PORT", "INP", -40, 20),
        comp("p2", "PORT", "INN", -40, -20),
        comp("p3", "PORT", "OUT", 40, 0),
      ],
      wires: [],
      texts: [],
    };
    const ls = lines(generateNetlist(s, { name: "Amp", format: "spice", process: "generic" }));
    expect(ls).toContain("XU1 INP INN OUT AN_OPAMP");
    expect(ls).toContain(".subckt AN_OPAMP inp inn out");
    expect(ls).toContain("E1 out 0 inp inn 2e5");
    expect(ls).toContain(".ends AN_OPAMP");
  });
});

describe("generateNetlist — subcircuit and Spectre", () => {
  it("wraps the divider in a named SPICE subcircuit with its ports", () => {
    const ls = lines(generateNetlist(divider(), { name: "Divider", format: "subckt", process: "generic" }));
    expect(ls).toContain(".subckt divider IN OUT");
    expect(ls).toContain(".ends divider");
    expect(ls).toContain("R1 IN OUT 1k");
    expect(ls).toContain("R2 OUT 0 2k");
    expect(ls[ls.length - 1]).toBe(".end");
    expect(ls.some((l) => l.startsWith(".tran"))).toBe(false);
  });

  it("adds VDD and VSS to subcircuit ports when rails are used", () => {
    const s = divider();
    s.components.push(comp("rail", "VDD", "", 500, 0));
    s.components.push(comp("vss", "VSS", "", 540, 0));
    const ls = lines(generateNetlist(s, { name: "Divider Rails", format: "subckt", process: "generic" }));
    expect(ls).toContain(".subckt divider_rails IN OUT VDD VSS");
  });

  it("emits Spectre syntax with source and MOS statements", () => {
    const sc = lines(generateNetlist(divider(), { name: "Divider", format: "spectre", process: "sky130" }));
    expect(sc[0]).toBe("simulator lang=spectre");
    expect(sc).toContain("subckt divider IN OUT");
    expect(sc).toContain("V1 (IN 0) vsource dc=10");
    expect(sc).toContain("R1 (IN OUT) resistor r=1k");
    expect(sc).toContain("R2 (OUT 0) resistor r=2k");
    expect(sc).toContain("ends divider");
    expect(sc).toContain("tran tran stop=10m step=1m");

    const s: Schematic = {
      components: [
        comp("m1", "NMOS", "M1", 0, 0, 0, "W=20u L=2u"),
        comp("p1", "PORT", "VIN", -50, 0),
        comp("g1", "GND", "", 30, 140),
        comp("g2", "GND", "", 30, 100),
      ],
      wires: [wire("w1", [30, 50], [30, 100])],
      texts: [],
    };
    const ms = lines(generateNetlist(s, { name: "Mos", format: "spectre", process: "sg13g2" }));
    expect(ms).toContain("M1 (N1 VIN 0 0) sg13_lv_nmos w=20u l=2u");
  });
});
