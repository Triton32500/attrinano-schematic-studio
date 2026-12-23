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

describe("runTransient — device model and parameter overrides", () => {
  const final = (netlist: string, node: string, time = 1e-3) => valueAt(trace(netlist, `v(${node})`), time);

  it("honours MOS threshold, transconductance, channel modulation and sizing overrides", () => {
    const stage = (extra: string) => final(
      `VDD vdd 0 DC 5
VIN in 0 DC 1
RD vdd out 1k
XM1 out in 0 0 AN_NMOS W=10u L=1u ${extra}
.tran 1m 1m
.print tran v(out)
.end`,
      "out"
    );
    const base = stage("");
    expect(base).toBeGreaterThan(4.5);
    expect(base).toBeLessThan(4.9);
    // Higher threshold reduces the overdrive current; a value above VGS turns the device off.
    const highVto = stage("VTO=1.2");
    expect(highVto).toBeGreaterThan(base + 0.15);
    expect(highVto).toBeCloseTo(5, 2);
    const lowVto = stage("VTO=0.2");
    expect(lowVto).toBeLessThan(base - 0.2);
    // Higher KP increases the drain current, pulling the drain lower.
    const highKp = stage("KP=1.5m");
    expect(highKp).toBeLessThan(base - 0.8);
    // Doubling W or M doubles the aspect ratio just like doubling KP.
    expect(stage("W=20u")).toBeLessThan(base - 0.3);
    expect(stage("M=2")).toBeLessThan(base - 0.3);

    // LAMBDA raises the saturation current as VDS grows.
    const lam = (l: string) => final(
      `VDD vdd 0 DC 5
VIN in 0 DC 1.2
RD vdd out 10k
XM1 out in 0 0 AN_NMOS W=10u L=10u LAMBDA=${l}
.tran 1m 1m
.print tran v(out)
.end`,
      "out"
    );
    expect(lam("0.5")).toBeLessThan(lam("0.05") - 0.4);
  });

  it("recognises NMOS/PMOS model names without matching nfet devices as PMOS", () => {
    const stage = (model: string, extra = "") => final(
      `VDD vdd 0 DC 5
VIN in 0 DC 1
RD vdd out 1k
XM1 out in 0 0 ${model} W=10u L=1u ${extra}
.tran 1m 1m
.print tran v(out)
.end`,
      "out"
    );
    const an = stage("AN_NMOS");
    expect(stage("sky130_fd_pr__nfet_01v8")).toBeCloseTo(an, 3);
    expect(stage("sky130_fd_pr__pfet_01v8")).toBeCloseTo(stage("AN_PMOS"), 3);

    const p = (model: string) => final(
      `VDD vdd 0 DC 5
VIN in 0 DC 4
RD out 0 1k
XM1 out in vdd vdd ${model} W=10u L=1u
.tran 1m 1m
.print tran v(out)
.end`,
      "out"
    );
    expect(p("sky130_fd_pr__pfet_01v8")).toBeCloseTo(p("AN_PMOS"), 3);
  });

  it("honours diode IS, N, RS and .model card overrides", () => {
    const diode = (extra: string, card = "") => final(
      `V1 in 0 DC 5
R1 in d 1k
D1 d 0 AN_D ${extra}
${card}
.tran 1m 1m
.print tran v(d)
.end`,
      "d"
    );
    const base = diode("");
    expect(base).toBeGreaterThan(0.5);
    expect(base).toBeLessThan(0.9);
    // Larger IS lowers the forward drop; larger N raises it; series R adds ohmic drop.
    expect(diode("IS=1e-9")).toBeLessThan(base - 0.15);
    expect(diode("N=2")).toBeGreaterThan(base + 0.3);
    expect(diode("RS=1k")).toBeGreaterThan(base + 1.5);

    const cardOverride = diode("", ".model AN_D D (IS=1e-9 N=1.0)");
    expect(cardOverride).toBeLessThan(base - 0.15);
    // Instance parameters take precedence over the .model card.
    const instanceOverride = diode("IS=1e-9 N=1.0", ".model AN_D D (IS=1e-13 N=2)");
    expect(instanceOverride).toBeLessThan(cardOverride + 0.05);
  });

  it("honours BJT forward beta, saturation current and reverse beta", () => {
    const commonEmitter = (extra: string) => final(
      `VCC vcc 0 DC 5
VIN in 0 DC 2
RB in b 100k
RC vcc c 1k
Q1 c b 0 AN_NPN ${extra}
.tran 1m 1m
.print tran v(c)
.end`,
      "c"
    );
    const base = commonEmitter("");
    expect(base).toBeGreaterThan(3.2);
    expect(base).toBeLessThan(4.2);
    expect(commonEmitter("BF=200")).toBeLessThan(base - 0.5);
    expect(commonEmitter("BF=20")).toBeGreaterThan(base + 0.5);

    // Current-driven base: VBE is set by the junction saturation current.
    const junction = (extra: string) => {
      const netlist = `VCC vcc 0 DC 5
IB 0 b DC 10u
RC vcc c 1k
Q1 c b 0 AN_NPN ${extra}
.tran 1m 1m
.print tran v(b) v(c)
.end`;
      return { vb: final(netlist, "b"), vc: final(netlist, "c") };
    };
    const lo = junction("");
    const hi = junction("IS=1e-13");
    expect(lo.vc).toBeGreaterThan(3.5);
    expect(lo.vc).toBeLessThan(4.5);
    expect(hi.vb).toBeLessThan(lo.vb - 0.08);

    // Reverse-active operation: the emitter node supplies βR·IB through RC.
    const reverse = (br: string) => final(
      `VCC vcc 0 DC 5
IB 0 b DC 10u
RC vcc e 1k
Q1 0 b e AN_NPN BR=${br}
.tran 1m 1m
.print tran v(e)
.end`,
      "e"
    );
    expect(reverse("1")).toBeGreaterThan(4.9);
    expect(reverse("100")).toBeLessThan(4.2);
  });

  it("honours op-amp finite gain, output resistance and gain-bandwidth", () => {
    const amplifier = (extra: string) => final(
      `VIN in 0 DC 0.5
XU1 in fb out AN_OPAMP ${extra}
R1 out fb 1k
R2 fb 0 1k
RLOAD out 0 10k
.tran 10u 1m
.print tran v(out)
.end`,
      "out"
    );
    // Non-inverting gain 2 with finite A: Vout = Vin · A / (1 + A/2).
    expect(amplifier("A=1e5")).toBeCloseTo(1.0, 3);
    expect(amplifier("A=10")).toBeCloseTo(0.5 * (10 / 6), 3);

    // Open-loop output resistance forms a divider with the load.
    const roOut = (extra: string) => final(
      `VIN in 0 DC 0.5
XU1 in 0 out AN_OPAMP ${extra}
RLOAD out 0 1k
.tran 10u 1m
.print tran v(out)
.end`,
      "out"
    );
    expect(roOut("A=1")).toBeCloseTo(0.5, 3);
    expect(roOut("A=1 RO=1k")).toBeCloseTo(0.25, 3);
    expect(roOut("A=1 RO=1k").valueOf()).toBeLessThan(roOut("A=1") - 0.2);

    // One-pole roll-off: non-inverting gain 2 with GBW=10 kHz has ~5 kHz closed-loop bandwidth.
    const amplitudeAt = (freq: string) => {
      const wf = trace(
        `VIN in 0 SIN(0 0.5 ${freq})
XU1 in fb out AN_OPAMP A=1e5 GBW=10k
R1 out fb 1k
R2 fb 0 1k
.tran 1u 1m
.print tran v(out)
.end`,
        "v(out)"
      );
      const tail = wf.v.slice(Math.floor(wf.v.length * 0.2));
      return (Math.max(...tail) - Math.min(...tail)) / 2;
    };
    const low = amplitudeAt("1k");
    const high = amplitudeAt("10k");
    expect(low).toBeGreaterThan(0.8);
    expect(low).toBeLessThan(1.1);
    expect(high).toBeLessThan(low * 0.7);
    expect(high).toBeGreaterThan(0.25);
  });

  it("expands passive parasitics and hides their internal nodes from waveforms", () => {
    const wave = (body: string, tstep = "10u", tstop = "2m") =>
      trace(`${body}\n.tran ${tstep} ${tstop}\n.print tran v(out)\n.end`, "v(out)");

    // Resistor parallel capacitance: output starts at the input step, then settles to the divider.
    const rCpar = wave(`V1 in 0 PULSE(0 5 100)
R1 in out 1k CPAR=100n
R2 out 0 1k`);
    expect(rCpar.v[0]).toBeCloseTo(5, 2);
    expect(valueAt(rCpar, 5e-6)).toBeGreaterThan(3.2);
    expect(valueAt(rCpar, 2e-3)).toBeCloseTo(2.5, 2);

    // Resistor series inductance blocks the initial step.
    const rLser = wave(`V1 in 0 PULSE(0 5 100)
R1 in out 1k LSER=1m
R2 out 0 1k`);
    expect(rLser.v[0]).toBeCloseTo(0, 2);
    expect(valueAt(rLser, 2e-3)).toBeCloseTo(2.5, 2);

    // Capacitor ESR forms an instantaneous divider with the source resistance.
    const rc = (extra: string) => valueAt(
      trace(
        `V1 in 0 PULSE(0 5 100)
R1 in out 1k
C1 out 0 100n ${extra}
.tran 10u 1m
.print tran v(out)
.end`,
        "v(out)"
      ),
      10e-6
    );
    expect(rc("RSER=1k")).toBeGreaterThan(2.2);
    expect(rc("RSER=1k")).toBeLessThan(3.0);
    expect(rc("RSER=1k")).toBeGreaterThan(rc("") + 1.0);
    expect(rc("")).toBeLessThan(1.0);

    // Capacitor series inductance rings with the source resistance (overshoot above the rail).
    const cLser = wave(
      `V1 in 0 PULSE(0 5 100)
R1 in out 10
C1 out 0 1u LSER=10m`,
      "1u",
      "2m"
    );
    expect(Math.max(...cLser.v)).toBeGreaterThan(5.2);
    const cPlain = wave(
      `V1 in 0 PULSE(0 5 100)
R1 in out 10
C1 out 0 1u`,
      "1u",
      "2m"
    );
    expect(Math.max(...cPlain.v)).toBeLessThanOrEqual(5.001);

    // Capacitor parallel leakage forms a divider with the source resistance.
    const cRpar = wave(
      `V1 in 0 PULSE(0 5 100)
R1 in out 1k
C1 out 0 1u RPAR=1k`,
      "10u",
      "4m"
    );
    expect(valueAt(cRpar, 4e-3)).toBeGreaterThan(2.45);
    expect(valueAt(cRpar, 4e-3)).toBeLessThan(2.55);

    // Inductor series resistance drops DC voltage in a divider.
    const lRser = final(
      `V1 in 0 DC 5
L1 in out 1m RSER=100
R2 out 0 100
.tran 10u 1m
.print tran v(out)
.end`,
      "out"
    );
    expect(lRser).toBeCloseTo(2.5, 2);

    // Inductor parallel capacitance forces the initial output to zero (capacitor holds 0 V).
    const lCpar = wave(
      `V1 in 0 PULSE(0 5 100)
R1 in out 10
L1 out 0 100u CPAR=1u`,
      "1u",
      "1m"
    );
    expect(lCpar.v[0]).toBeCloseTo(0, 2);
    expect(Math.max(...lCpar.v)).toBeGreaterThan(2);

    // Inductor parallel loss initially forms a divider before the inductor shorts it at DC.
    const lRpar = wave(
      `V1 in 0 PULSE(0 5 100)
R1 in out 1k
L1 out 0 100m RPAR=1k`,
      "10u",
      "5m"
    );
    expect(lRpar.v[0]).toBeCloseTo(2.5, 2);
    expect(valueAt(lRpar, 5e-3)).toBeLessThan(0.1);

    // Internal nodes created by parasitics never appear in waveform output.
    const listed = runTransient(`V1 in 0 DC 5
R1 in out 1k CPAR=1n LSER=1u
C1 out 0 1n RSER=10 LSER=1u RPAR=1Meg
.tran 1m 1m
.print tran v(*)
.end`);
    expect(listed.waveforms.some((w) => w.name.includes("__"))).toBe(false);
    expect(listed.waveforms.map((w) => w.name)).toContain("v(out)");
  });

  it("reads upper-case M as mega and strips unit symbols in values and parameters", () => {
    const divider = (r: string) => final(
      `V1 in 0 DC 5\nR1 in out ${r}\nR2 out 0 1k\n.tran 10u 100u\n.print tran v(out)\n.end`,
      "out",
      1e-4
    );
    // 1M is 1 MΩ (output nearly grounded); 1m is 1 mΩ (output nearly at the 5 V rail).
    expect(divider("1M")).toBeCloseTo(divider("1meg"), 6);
    expect(divider("1M")).toBeLessThan(0.01);
    expect(divider("1m")).toBeGreaterThan(4.99);

    // Step the input so the op-amp's dominant pole is observable over 1 ms.
    const amp = (gbw: string) => final(
      `VIN in 0 PULSE(0 0.5 0 1u 1u 10m 20m)\nXU1 in fb out AN_OPAMP A=1e5 GBW=${gbw}\nR1 out fb 1k\nR2 fb 0 1k\n.tran 10u 1m\n.print tran v(out)\n.end`,
      "out",
      1e-3
    );
    // 1M means 1 MHz here: far above the 1 kHz closed-loop bandwidth, so the output settles to gain 2.
    expect(amp("1M")).toBeCloseTo(1.0, 2);
    // 1m (1 mHz) gives an extremely slow op-amp that cannot respond in 1 ms.
    expect(amp("1m")).toBeLessThan(0.5);
  });

  it("applies .model card values to instances and lets instance parameters win", () => {
    const mosOut = (card: string, extra = "") => final(
      `VDD vdd 0 DC 5
VIN in 0 DC 1
RD vdd out 1k
XM1 out in 0 0 AN_NMOS W=10u L=1u ${extra}
${card}
.tran 1m 1m
.print tran v(out)
.end`,
      "out"
    );
    const defaultOut = mosOut("");
    expect(mosOut(".model AN_NMOS NMOS (LEVEL=1 VTO=1.2)")).toBeGreaterThan(4.9);
    expect(mosOut(".model AN_NMOS NMOS (LEVEL=1 VTO=1.2)", "VTO=0.3")).toBeLessThan(defaultOut - 0.1);
    // Malformed/unknown model cards do not disturb matching.
    expect(mosOut(".model OTHER D (IS=1e-9)")).toBeCloseTo(defaultOut, 5);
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
