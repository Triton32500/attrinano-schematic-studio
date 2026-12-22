import { describe, expect, it } from "vitest";
import { BLOCK_BY_ID, DESIGN_BLOCKS, blockSchematic, blockSpiceNetlist } from "./blockCatalog";
import { BLOCK_CATEGORIES, MATURITY_ORDER } from "./types";
import { checkSchematic } from "../netlist/netExtraction";
import { generateNetlist } from "../netlist/spiceExport";
import { runTransient, SimResult, Waveform } from "../sim/engine";

function sample(res: SimResult, name: string, time: number): number {
  const wf: Waveform | undefined = res.waveforms.find((w) => w.name === name);
  if (!wf) throw new Error(`missing waveform ${name}; got ${res.waveforms.map((w) => w.name).join(", ")}`);
  let best = 0;
  for (let i = 1; i < wf.t.length; i++) {
    if (Math.abs(wf.t[i] - time) < Math.abs(wf.t[best] - time)) best = i;
  }
  return wf.v[best];
}

function simBlock(id: string, tran: string): SimResult {
  return runTransient(blockSpiceNetlist(BLOCK_BY_ID[id], { tran }));
}

describe("design block catalog — metadata", () => {
  it("every block carries complete design-control metadata", () => {
    expect(DESIGN_BLOCKS.length).toBeGreaterThanOrEqual(10);
    const ids = DESIGN_BLOCKS.map((b) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const b of DESIGN_BLOCKS) {
      expect(b.name.length, b.id).toBeGreaterThan(3);
      expect(b.revision, b.id).toMatch(/^\d+\.\d+$/);
      expect(b.owner.length, b.id).toBeGreaterThan(2);
      expect(b.summary.length, b.id).toBeGreaterThan(30);
      expect(b.tags.length, b.id).toBeGreaterThanOrEqual(2);
      expect(b.ports.length, b.id).toBeGreaterThanOrEqual(2);
      expect(b.parameters.length, b.id).toBeGreaterThanOrEqual(1);
      expect(b.processNote.length, b.id).toBeGreaterThan(20);
      expect(BLOCK_CATEGORIES, b.id).toContain(b.category);
      expect(MATURITY_ORDER, b.id).toContain(b.maturity);
      expect(BLOCK_BY_ID[b.id], b.id).toBe(b);
      for (const p of b.ports) {
        expect(p.name.length, b.id).toBeGreaterThan(0);
        expect(p.description.length, b.id).toBeGreaterThan(5);
      }
      for (const p of b.parameters) {
        expect(p.name.length, b.id).toBeGreaterThan(0);
        expect(p.value.length, b.id).toBeGreaterThan(0);
      }
    }
  });

  it("covers every category and exposes an immutable catalog copy", () => {
    for (const cat of BLOCK_CATEGORIES) {
      expect(DESIGN_BLOCKS.some((b) => b.category === cat), `category ${cat}`).toBe(true);
    }
    const original = BLOCK_BY_ID["rc-lowpass"].schematic.components.length;
    const copy = blockSchematic("rc-lowpass")!;
    copy.components.length = 0;
    expect(BLOCK_BY_ID["rc-lowpass"].schematic.components.length).toBe(original);
    expect(blockSchematic("does-not-exist")).toBeUndefined();
  });

  it("every block has unique component, wire, and text ids", () => {
    for (const b of DESIGN_BLOCKS) {
      const ids = [
        ...b.schematic.components.map((c) => c.id),
        ...b.schematic.wires.map((w) => w.id),
        ...b.schematic.texts.map((t) => t.id),
      ];
      expect(new Set(ids).size, b.id).toBe(ids.length);
    }
  });
});

describe("design block catalog — check, netlist, and simulation", () => {
  for (const block of DESIGN_BLOCKS) {
    it(`${block.name}: checks clean and exports a flat SPICE netlist`, () => {
      const check = checkSchematic(block.schematic);
      expect(check.errors, `${block.id} errors`).toEqual([]);
      expect(check.warnings, `${block.id} warnings`).toEqual([]);
      expect(check.ok).toBe(true);
      const nl = generateNetlist(block.schematic, { name: block.name, format: "spice", process: "generic" });
      const deviceLines = nl.split(/\r?\n/).filter((l) => /^[A-Z]/.test(l) && !l.startsWith("*") && !l.startsWith(".") && l !== nl.split(/\r?\n/)[0]);
      expect(deviceLines.length, block.id).toBeGreaterThanOrEqual(2);
      expect(nl).toMatch(/^\.end$/m);
    });
  }

  for (const block of DESIGN_BLOCKS) {
    it(`${block.name}: simulates to finite waveforms`, () => {
      const res = runTransient(blockSpiceNetlist(block));
      expect(res.waveforms.length, block.id).toBeGreaterThanOrEqual(1);
      for (const wf of res.waveforms) {
        expect(wf.v.length, `${block.id} ${wf.name}`).toBeGreaterThan(10);
        for (const v of wf.v) expect(Number.isFinite(v), `${block.id} ${wf.name}`).toBe(true);
      }
    });
  }

  it("common-source gain stage amplifies and inverts within its headroom", () => {
    const res = simBlock("common-source-amp", ".tran 10u 1m");
    // Input peaks: 0.70 V at 250 µs (output driven low), 0.50 V at 750 µs (output driven high).
    const outAtHighIn = sample(res, "v(vout)", 250e-6);
    const outAtLowIn = sample(res, "v(vout)", 750e-6);
    expect(outAtLowIn).toBeGreaterThan(outAtHighIn + 1.0);
    const gain = (outAtLowIn - outAtHighIn) / 0.2;
    expect(gain).toBeGreaterThan(3);
    expect(outAtLowIn).toBeLessThan(1.75);
    expect(outAtHighIn).toBeGreaterThan(0.1);
    expect(outAtLowIn).toBeGreaterThan(0.1);
  });

  it("two-stage op-amp amplifies by three into the 2 pF load", () => {
    const res = simBlock("two-stage-opamp", ".tran 10u 2m");
    const vinPos = sample(res, "v(n1)", 250e-6);
    const voutPos = sample(res, "v(vout)", 250e-6);
    const vinNeg = sample(res, "v(n1)", 750e-6);
    const voutNeg = sample(res, "v(vout)", 750e-6);
    expect(vinPos).toBeCloseTo(0.5, 2);
    expect(vinNeg).toBeCloseTo(-0.5, 2);
    expect(voutPos / vinPos).toBeGreaterThan(2.85);
    expect(voutPos / vinPos).toBeLessThan(3.15);
    expect(voutNeg / vinNeg).toBeGreaterThan(2.85);
    expect(voutNeg / vinNeg).toBeLessThan(3.15);
    expect(Math.abs(voutPos)).toBeLessThanOrEqual(1.6);
    expect(Math.abs(voutNeg)).toBeLessThanOrEqual(1.6);
  });

  it("OTA netlist keeps matched pairs and the diode-connected mirror load", () => {
    const nl = blockSpiceNetlist(BLOCK_BY_ID["five-transistor-ota"]);
    expect(nl).toMatch(/^XM1 N1 VINP N2 0 AN_NMOS W=10u L=1u$/m);
    expect(nl).toMatch(/^XM2 VOUT VINN N2 0 AN_NMOS W=10u L=1u$/m);
    expect(nl).toMatch(/^XM3 N1 N1 VDD VDD AN_PMOS W=20u L=1u$/m);
    expect(nl).toMatch(/^XM4 VOUT N1 VDD VDD AN_PMOS W=20u L=1u$/m);
    expect(nl).toMatch(/^XM5 N2 VBIAS 0 0 AN_NMOS W=20u L=1u$/m);
    expect(nl).toMatch(/^VSUP VDD 0 DC 1\.8$/m);
  });

  it("current mirror copies the reference current", () => {
    const res = simBlock("nmos-current-mirror", ".tran 10u 1m");
    const vdd = 3.3;
    const vref = sample(res, "v(n1)", 1e-3);
    const vout = sample(res, "v(vout)", 1e-3);
    const iref = (vdd - vref) / 10_000;
    const iout = (vdd - vout) / 10_000;
    expect(vout).toBeGreaterThanOrEqual(0.6);
    expect(vref).toBeGreaterThan(0.6);
    expect(iref).toBeGreaterThan(100e-6);
    expect(Math.abs(iout / iref - 1)).toBeLessThan(0.05);
  });

  it("RC low-pass step response: one time constant and end of high phase", () => {
    const res = simBlock("rc-lowpass", ".tran 10u 1m");
    const atTau = sample(res, "v(vout)", 100e-6);
    const analytic = 5 * (1 - Math.exp(-1));
    expect(Math.abs(atTau / analytic - 1)).toBeLessThan(0.03);
    expect(sample(res, "v(vout)", 490e-6)).toBeGreaterThanOrEqual(4.95);
    expect(sample(res, "v(vout)", 490e-6)).toBeLessThanOrEqual(5.0001);
  });

  it("RC high-pass couples both edges and decays on the flat top", () => {
    const res = simBlock("rc-highpass", ".tran 10u 1m");
    const atTau = sample(res, "v(vout)", 100e-6);
    // 5 V · e^−1 ≈ 1.84 V one time constant into the high phase.
    expect(atTau).toBeGreaterThan(1.75);
    expect(atTau).toBeLessThan(1.95);
    const endHigh = sample(res, "v(vout)", 490e-6);
    expect(endHigh).toBeGreaterThan(0);
    expect(endHigh).toBeLessThan(0.1);
    // Negative step of −5 V at the half period passes through the capacitor.
    const afterEdge = sample(res, "v(vout)", 510e-6);
    expect(afterEdge).toBeLessThan(-4.0);
    expect(afterEdge).toBeGreaterThan(-5.0);
  });

  it("CMOS inverter switches between the rails", () => {
    const res = simBlock("cmos-inverter", ".tran 10u 2m");
    const vout = res.waveforms.find((w) => w.name === "v(vout)")!;
    const vin = res.waveforms.find((w) => w.name === "v(n1)")!;
    expect(sample(res, "v(n1)", 0.25e-3)).toBeGreaterThan(1.7);
    expect(sample(res, "v(vout)", 0.25e-3)).toBeLessThan(0.1);
    expect(sample(res, "v(n1)", 0.75e-3)).toBeLessThan(0.1);
    expect(sample(res, "v(vout)", 0.75e-3)).toBeGreaterThan(1.7);
    expect(Math.max(...vout.v)).toBeLessThanOrEqual(1.8001);
    expect(Math.min(...vout.v)).toBeGreaterThanOrEqual(-0.0001);
    expect(Math.max(...vin.v)).toBeLessThanOrEqual(1.8001);
  });

  it("resistive divider settles to half supply", () => {
    const res = simBlock("resistor-divider", ".tran 10u 1m");
    const vout = sample(res, "v(vout)", 1e-3);
    expect(Math.abs(vout / 1.65 - 1)).toBeLessThan(0.02);
    expect(sample(res, "v(vsup)", 1e-3)).toBeCloseTo(3.3, 2);
  });

  it("diode-connected bias settles in the expected voltage window", () => {
    const res = simBlock("diode-bias-reference", ".tran 10u 1m");
    const vbias = sample(res, "v(vbias)", 1e-3);
    expect(vbias).toBeGreaterThan(0.55);
    expect(vbias).toBeLessThan(0.95);
  });

  it("source follower drops one gate-source voltage", () => {
    const res = simBlock("source-follower-buffer", ".tran 10u 1m");
    const vgsHigh = sample(res, "v(vin)", 250e-6) - sample(res, "v(vout)", 250e-6);
    const vgsLow = sample(res, "v(vin)", 750e-6) - sample(res, "v(vout)", 750e-6);
    for (const vgs of [vgsHigh, vgsLow]) {
      expect(vgs).toBeGreaterThan(0.38);
      expect(vgs).toBeLessThan(0.68);
    }
    expect(Math.abs(vgsHigh - vgsLow)).toBeLessThan(0.05);
  });

  it("op-amp integrator follows the expected time constant", () => {
    const res = simBlock("opamp-integrator", ".tran 10u 1m");
    const atQuarter = sample(res, "v(vout)", 250e-6);
    const nearPeak = sample(res, "v(vout)", 490e-6);
    // Vout = −(A / ωRC)·(1 − cos ωt) with A = 0.5 V, ωRC = 0.6283 → peak −1.59 V.
    expect(atQuarter).toBeGreaterThan(-0.89);
    expect(atQuarter).toBeLessThan(-0.71);
    expect(nearPeak).toBeGreaterThan(-1.67);
    expect(nearPeak).toBeLessThan(-1.51);
    const vout = res.waveforms.find((w) => w.name === "v(vout)")!;
    expect(Math.max(...vout.v.map(Math.abs))).toBeLessThanOrEqual(1.8);
  });
});
