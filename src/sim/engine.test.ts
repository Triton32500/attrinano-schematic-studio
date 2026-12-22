import { describe, expect, it } from "vitest";
import { runTransient } from "./engine";

function trace(netlist: string, name: string): { t: number[]; v: number[] } {
  const res = runTransient(netlist);
  const wf = res.waveforms.find((w) => w.name === name);
  if (!wf) throw new Error(`missing waveform ${name}; got ${res.waveforms.map((w) => w.name).join(", ")}`);
  return wf;
}

function valueAt(wf: { t: number[]; v: number[] }, time: number): number {
  let best = 0;
  for (let i = 1; i < wf.t.length; i++) {
    if (Math.abs(wf.t[i] - time) < Math.abs(wf.t[best] - time)) best = i;
  }
  return wf.v[best];
}

describe("runTransient — analytic checks", () => {
  it("RC step response charges to ~63.2 % of the final value at one time constant", () => {
    // τ = R·C = 1 kΩ · 100 nF = 100 µs. Pulse stays high for the whole 1 ms window.
    const netlist = `
* RC step response
V1 IN 0 PULSE(0 5 100)
R1 IN OUT 1k
C1 OUT 0 100n
.tran 50u 1m
.print tran v(OUT)
.end
`;
    const res = runTransient(netlist);
    expect(res.waveforms.map((w) => w.name)).toEqual(["v(out)"]);
    const out = res.waveforms[0];
    const atTau = valueAt(out, 100e-6);
    // Independent analytic reference: 5·(1 − e^−1) ≈ 3.1606. Backward Euler with h = τ/12 lands slightly low.
    expect(atTau).toBeGreaterThan(5 * 0.6);
    expect(atTau).toBeLessThan(5 * 0.645);
    // After 10 τ the capacitor is within 0.1 % of the 5 V rail.
    expect(valueAt(out, 1e-3)).toBeGreaterThan(4.99);
    expect(valueAt(out, 1e-3)).toBeLessThanOrEqual(5.0001);
    expect(res.stats.steps).toBe(120);
    expect(res.stats.elapsedMs).toBeGreaterThanOrEqual(0);
  });

  it("resolves a resistive divider to the analytic DC ratio", () => {
    const netlist = `
V1 IN 0 DC 10
R1 IN OUT 1k
R2 OUT 0 3k
.tran 1m 2m
.print tran v(OUT)
.end
`;
    const out = trace(netlist, "v(out)");
    for (const v of out.v) expect(v).toBeCloseTo(7.5, 2);
  });

  it("tracks a sinusoidal source in both value and phase", () => {
    // 1 kHz, 2 V amplitude: quarter period at 250 µs must be +2 V, half period 0 V, 750 µs −2 V.
    const netlist = `
V1 IN 0 SIN(0 2 1k)
R1 IN 0 1k
.tran 10u 1m
.print tran v(IN)
.end
`;
    const wf = trace(netlist, "v(in)");
    expect(valueAt(wf, 0)).toBeCloseTo(0, 6);
    expect(valueAt(wf, 250e-6)).toBeCloseTo(2, 5);
    expect(valueAt(wf, 500e-6)).toBeCloseTo(0, 5);
    expect(valueAt(wf, 750e-6)).toBeCloseTo(-2, 5);
    expect(Math.max(...wf.v)).toBeCloseTo(2, 3);
  });

  it("follows both levels of a pulse source", () => {
    // 500 Hz → 2 ms period; high for the first 1 ms, low for the second.
    const wf = trace(
      `V1 IN 0 PULSE(1 4 500)
R1 IN 0 1k
.tran 10u 2m
.print tran v(IN)
.end`,
      "v(in)"
    );
    expect(wf.v[0]).toBeCloseTo(4, 6);
    expect(valueAt(wf, 0.5e-3)).toBeCloseTo(4, 6);
    expect(valueAt(wf, 1.5e-3)).toBeCloseTo(1, 6);
    expect(Math.min(...wf.v)).toBeCloseTo(1, 6);
  });

  it("solves a DC operating point through an inductor", () => {
    const wf = trace(
      `V1 IN 0 DC 5
R1 IN OUT 100
L1 OUT 0 1m
.tran 10u 1m
.print tran v(OUT)
.end`,
      "v(out)"
    );
    // An ideal inductor is a short at DC, so the output settles to 0 V.
    expect(valueAt(wf, 1e-3)).toBeCloseTo(0, 3);
  });
});

describe("runTransient — MOS circuits", () => {
  it("switches a CMOS inverter between rails", () => {
    const netlist = `
VDD VDD 0 DC 1.8
VIN IN 0 PULSE(0 1.8 500)
XPU VOUT IN VDD VDD AN_PMOS W=20u L=1u
XPD VOUT IN 0 0 AN_NMOS W=10u L=1u
.tran 10u 2m
.print tran v(VOUT)
.end
`;
    const res = runTransient(netlist);
    const wf = res.waveforms.find((w) => w.name === "v(vout)");
    expect(wf).toBeDefined();
    const high = valueAt(wf!, 0.5e-3);
    const low = valueAt(wf!, 1.5e-3);
    // Input is high first (output low), then low (output high).
    expect(high).toBeLessThan(0.8);
    expect(low).toBeGreaterThan(1.0);
    expect(Math.max(...wf!.v)).toBeLessThanOrEqual(1.8001);
    expect(Math.min(...wf!.v)).toBeGreaterThanOrEqual(-0.0001);
  });

  it("amplifies and inverts a common-source stage", () => {
    const netlist = `
VDD VDD 0 DC 1.8
VIN IN 0 SIN(0.6 0.1 1k)
RD VDD OUT 20k
XM1 OUT IN 0 0 AN_NMOS W=20u L=1u
.tran 10u 1ms
.print tran v(OUT) v(IN)
.end
`;
    const res = runTransient(netlist);
    expect(res.waveforms.map((w) => w.name)).toEqual(["v(out)", "v(in)"]);
    const out = res.waveforms[0];
    const inp = res.waveforms[1];
    const outSwing = Math.max(...out.v) - Math.min(...out.v);
    const inSwing = Math.max(...inp.v) - Math.min(...inp.v);
    expect(inSwing).toBeCloseTo(0.2, 2);
    expect(outSwing).toBeGreaterThan(0.1);
    // Inverting stage: output peaks when the input is at its minimum.
    const iMinIn = inp.v.indexOf(Math.min(...inp.v));
    const iMaxOut = out.v.indexOf(Math.max(...out.v));
    expect(Math.abs(iMinIn - iMaxOut)).toBeLessThanOrEqual(4);
  });
});

describe("runTransient — BJT circuits", () => {
  it("biases an NPN common-emitter stage in forward active", () => {
    // BF = 100, IS = 1e-15: IB ≈ (2 V − 0.72 V)/100 kΩ ≈ 12.8 µA, IC ≈ 1.28 mA, VC ≈ 5 − 1.28 = 3.72 V.
    const netlist = `
VCC vcc 0 DC 5
VIN in 0 DC 2.0
RB in b 100k
RC vcc c 1k
Q1 c b 0 AN_NPN
.tran 1m 1m
.print tran v(c) v(b)
.end
`;
    const res = runTransient(netlist);
    const vc = valueAt(trace(netlist, "v(c)"), 1e-3);
    const vb = valueAt(trace(netlist, "v(b)"), 1e-3);
    expect(vc).toBeGreaterThan(3.2);
    expect(vc).toBeLessThan(4.2);
    expect(vb).toBeGreaterThan(0.6);
    expect(vb).toBeLessThan(0.8);
    expect(res.stats.nodes).toBe(4);
  });

  it("biases a PNP common-emitter stage with the exported XQ model line", () => {
    // BF = 60: IB ≈ (V_B − 3 V)/100 kΩ flowing out of the base, IC ≈ 60·IB ≈ 0.77 mA, VC ≈ +0.77 V.
    const netlist = `
VEE vee 0 DC 5
VBB bb 0 DC 3.0
RB bb b 100k
RC c 0 1k
XQ1 c b vee AN_PNP
.tran 1m 1m
.print tran v(c) v(b)
.end
`;
    const vc = valueAt(trace(netlist, "v(c)"), 1e-3);
    const vb = valueAt(trace(netlist, "v(b)"), 1e-3);
    expect(vc).toBeGreaterThan(0.5);
    expect(vc).toBeLessThan(1.1);
    expect(vb).toBeGreaterThan(4.2);
    expect(vb).toBeLessThan(4.4);
  });

  it("drives an NPN low-side switch into saturation and cutoff from a pulse", () => {
    // 5 V pulse through 10 kΩ into the base, 500 Ω collector load:
    // high → switch on (VCE small); low → switch off (VOUT pulled to 5 V).
    const netlist = `
VCC vcc 0 DC 5
VIN in 0 PULSE(0 5 500)
RB in b 10k
RC vcc out 500
Q1 out b 0 AN_NPN
.tran 10u 2m
.print tran v(out)
.end
`;
    const out = trace(netlist, "v(out)");
    const on = valueAt(out, 0.5e-3);
    const off = valueAt(out, 1.5e-3);
    expect(on).toBeLessThan(0.5);
    expect(off).toBeGreaterThan(4.9);
    expect(Math.max(...out.v)).toBeLessThanOrEqual(5.001);
    expect(Math.min(...out.v)).toBeGreaterThanOrEqual(-0.001);
  });
});

describe("runTransient — controlled sources and shaped waveforms", () => {
  const value = (netlist: string, node: string, time: number) => valueAt(trace(netlist, `v(${node})`), time);

  it("implements a voltage-controlled voltage source (E)", () => {
    const netlist = `
V1 in 0 DC 0.2
E1 out 0 in 0 10
R1 out 0 1k
.tran 10u 1m
.print tran v(out)
.end
`;
    expect(value(netlist, "out", 1e-3)).toBeCloseTo(2, 4);
  });

  it("implements a voltage-controlled current source (G) driving a load", () => {
    const netlist = `
V1 in 0 DC 1
G1 out 0 in 0 2m
R1 out 0 1k
.tran 10u 1m
.print tran v(out)
.end
`;
    // 2 mA is pulled out of the output node through the resistor, so V(out) = −2 V.
    expect(value(netlist, "out", 1e-3)).toBeCloseTo(-2, 4);
  });

  it("implements current-controlled sources (F and H)", () => {
    const netlist = `
V1 in 0 DC 1
R1 in 0 1k
F1 fout 0 V1 2
RF fout 0 1k
H1 hout 0 V1 1k
RH hout 0 1k
.tran 10u 1m
.print tran v(fout) v(hout)
.end
`;
    // I(V1) = −1 mA (the source delivers 1 mA into R1): F gives +2 V, H gives −1 V.
    expect(value(netlist, "fout", 1e-3)).toBeCloseTo(2, 4);
    expect(value(netlist, "hout", 1e-3)).toBeCloseTo(-1, 4);
  });

  it("rejects a current-controlled source with an unknown controlling source", () => {
    const netlist = `
V1 in 0 DC 1
F1 out 0 V9 2
R1 out 0 1k
.tran 10u 1m
.end
`;
    expect(() => runTransient(netlist)).toThrow(/F1.*V9/i);
  });

  it("evaluates the full SPICE PULSE form (delay, rise, width, fall, period)", () => {
    const netlist = `
V1 in 0 PULSE(0 5 0.2m 0.05m 0.05m 0.3m 1m)
R1 in 0 1k
.tran 10u 2m
.print tran v(in)
.end
`;
    expect(value(netlist, "in", 0.1e-3)).toBeCloseTo(0, 6);
    expect(value(netlist, "in", 0.5e-3)).toBeCloseTo(5, 6);
    expect(value(netlist, "in", 0.8e-3)).toBeCloseTo(0, 6);
    expect(value(netlist, "in", 1.5e-3)).toBeCloseTo(5, 6);
    // Mid-rise sample sits halfway up the edge.
    expect(value(netlist, "in", 0.225e-3)).toBeGreaterThan(2);
    expect(value(netlist, "in", 0.225e-3)).toBeLessThan(3);
  });

  it("interpolates a piecewise-linear source (PWL) and holds its end values", () => {
    const netlist = `
V1 in 0 PWL(0 0 0.5m 2 1m 2)
R1 in 0 1k
.tran 10u 1m
.print tran v(in)
.end
`;
    expect(value(netlist, "in", 0.25e-3)).toBeCloseTo(1, 4);
    expect(value(netlist, "in", 0.5e-3)).toBeCloseTo(2, 4);
    expect(value(netlist, "in", 0.9e-3)).toBeCloseTo(2, 4);
  });

  it("evaluates an exponential source (EXP)", () => {
    const netlist = `
V1 in 0 EXP(0 5 0 0.1m 0.5m 0.5m)
R1 in 0 1k
.tran 10u 1.2m
.print tran v(in)
.end
`;
    expect(value(netlist, "in", 0.1e-3)).toBeCloseTo(5 * (1 - Math.exp(-1)), 2);
    expect(value(netlist, "in", 0.4e-3)).toBeCloseTo(5 * (1 - Math.exp(-4)), 2);
    expect(value(netlist, "in", 1e-3)).toBeCloseTo(5 * (1 - Math.exp(-10)) - 5 * (1 - Math.exp(-1)), 2);
  });

  it("supports SIN phase (degrees) and delay", () => {
    const netlist = `
V1 in 0 SIN(0 1 1k 0 0 90)
V2 late 0 SIN(1 2 1k 0.25m)
R1 in 0 1k
R2 late 0 1k
.tran 10u 1m
.print tran v(in) v(late)
.end
`;
    // 90° phase turns the sine into a cosine: 1 V at t = 0, 0 V at a quarter period.
    const phase = trace(netlist, "v(in)");
    expect(phase.v[0]).toBeCloseTo(1, 6);
    expect(value(netlist, "in", 0.25e-3)).toBeCloseTo(0, 4);
    // Delayed sine stays at its offset (1 V) until 0.25 ms, then rises to 3 V at 0.5 ms.
    expect(value(netlist, "late", 0.1e-3)).toBeCloseTo(1, 6);
    expect(value(netlist, "late", 0.5e-3)).toBeCloseTo(3, 4);
  });

  it("ignores the exported AN_OPAMP macro body and solves the op-amp natively", () => {
    const netlist = `
VIN in 0 DC 0.5
XU1 in fb out AN_OPAMP
R1 out fb 1k
R2 fb 0 1k
RLOAD out 0 10k
.subckt AN_OPAMP inp inn out
E1 out 0 inp inn 1e5
.ends AN_OPAMP
.tran 10u 1m
.print tran v(out)
.end
`;
    // Non-inverting gain of 2 → 1.0 V; a leaked macro body would double-drive `out`.
    expect(value(netlist, "out", 1e-3)).toBeGreaterThan(0.99);
    expect(value(netlist, "out", 1e-3)).toBeLessThan(1.01);
  });
});

describe("runTransient — reporting and errors", () => {
  it("caps v(*) output to a readable set of traces and reports stats", () => {
    const netlist = `
V1 A 0 DC 1
R1 A B 1k
R2 B C 1k
R3 C D 1k
R4 D E 1k
R5 E F 1k
R6 F G 1k
R7 G H 1k
R8 H I 1k
R9 I 0 1k
.tran 1m 2m
.print tran v(*)
.end
`;
    const res = runTransient(netlist);
    expect(res.waveforms.length).toBeGreaterThanOrEqual(2);
    expect(res.waveforms.length).toBeLessThanOrEqual(8);
    expect(res.stats.nodes).toBe(9);
    expect(res.stats.method).toMatch(/Nodal/i);
    expect(res.waveforms[0].v[0]).toBeCloseTo(1, 3);
  });

  it("rejects an empty netlist with a clear error", () => {
    expect(() => runTransient(".tran 1m 1m\n.end")).toThrow(/no electrical nodes/i);
  });

  it("rejects a netlist with no ground node", () => {
    expect(() => runTransient("V1 A B DC 5\nR1 A B 1k\n.tran 1m 1m\n.end")).toThrow(/ground/i);
  });

  it("returns fresh arrays that callers may mutate", () => {
    const res = runTransient("V1 A 0 DC 2\nR1 A 0 1k\n.tran 1m 1m\n.print tran v(A)\n.end");
    res.waveforms[0].v[0] = 99;
    const again = runTransient("V1 A 0 DC 2\nR1 A 0 1k\n.tran 1m 1m\n.print tran v(A)\n.end");
    expect(again.waveforms[0].v[0]).toBeCloseTo(2, 6);
  });
});
