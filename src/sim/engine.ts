/**
 * AttriNano Devices — transient simulation engine.
 *
 * Compact modified-nodal-analysis (MNA) engine for flat SPICE netlists:
 *  - linear R / C / L with backward-Euler companions
 *  - independent DC, SIN, PULSE (shorthand + full SPICE form), PWL and EXP sources
 *  - linear controlled sources: E (VCVS), G (VCCS), F (CCCS), H (CCVS)
 *  - op-amps with finite gain, output resistance (RO) and gain-bandwidth pole (GBW)
 *  - square-law MOSFETs with triode/saturation regions, fixed-point linearised per step
 *  - PN diodes linearised around the previous iterate
 *  - NPN / PNP bipolar transistors (Ebers-Moll transport model, Newton-linearised)
 *  - `.model` cards and per-instance `KEY=value` overrides for device parameters
 *  - passive parasitics (R Cpar/Lser, C Rser/Lser/Rpar, L Rser/Cpar/Rpar)
 *  - dense Gaussian elimination with partial pivoting
 *
 * See docs/adr/0003-compact-transient-engine.md and
 * docs/adr/0008-device-model-and-parameter-editing.md for scope and limits.
 */

import { MODEL_DEFAULTS } from "../model/params";

export interface Waveform {
  name: string;
  t: number[];
  v: number[];
}

export interface SimStats {
  steps: number;
  nodes: number;
  branches: number;
  elapsedMs: number;
  method: string;
}

export interface SimResult {
  waveforms: Waveform[];
  stats: SimStats;
}

/* ----------------------------- parsing ----------------------------- */

type SourceShape =
  | { kind: "dc"; value: number }
  | { kind: "sin"; offset: number; amp: number; freq: number; delay: number; theta: number; phase: number }
  | { kind: "square"; low: number; high: number; freq: number }
  | { kind: "pulse"; low: number; high: number; delay: number; rise: number; fall: number; width: number; period: number }
  | { kind: "pwl"; points: { t: number; v: number }[] }
  | { kind: "exp"; v1: number; v2: number; td1: number; tau1: number; td2: number; tau2: number };

type Element =
  | { kind: "R"; a: string; b: string; value: number }
  | { kind: "C"; a: string; b: string; value: number }
  | { kind: "L"; a: string; b: string; value: number }
  | { kind: "V"; name: string; a: string; b: string; shape: SourceShape }
  | { kind: "I"; a: string; b: string; shape: SourceShape }
  | { kind: "E"; name: string; a: string; b: string; cp: string; cn: string; gain: number }
  | { kind: "G"; a: string; b: string; cp: string; cn: string; gm: number }
  | { kind: "F"; name: string; a: string; b: string; vsrc: string; gain: number }
  | { kind: "H"; name: string; a: string; b: string; vsrc: string; rm: number }
  | {
      kind: "M";
      d: string;
      g: string;
      s: string;
      model: string;
      p: boolean;
      w: number;
      l: number;
      mult: number;
      vto: number;
      kp: number;
      lambda: number;
    }
  | { kind: "D"; a: string; k: string; is: number; n: number }
  | { kind: "Q"; c: string; b: string; e: string; model: string; pnp: boolean; bf: number; is: number; br: number }
  | { kind: "OPAMP"; inp: string; inn: string; out: string; gain: number; ro: number; gbw: number };

const SUFFIX: Record<string, number> = {
  t: 1e12,
  g: 1e9,
  k: 1e3,
  m: 1e-3,
  u: 1e-6,
  n: 1e-9,
  p: 1e-12,
  f: 1e-15,
};

function toNum(raw: string, fallback = 0): number {
  if (!raw) return fallback;
  const s = raw.trim().replace(/[µμ]/g, "u").replace(/Ω|ohms?/gi, "").replace(/\s+/g, "");
  const m = s.match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)([A-Za-z]*)$/);
  if (!m) return fallback;
  let v = parseFloat(m[1]);
  // Drop a trailing unit symbol so "1MHz", "10kΩ" and "100nF" read naturally.
  const suf = m[2].replace(/(Hz|F|H|V|A|s)$/i, "");
  const low = suf.toLowerCase();
  if (low.startsWith("meg")) v *= 1e6;
  // Upper-case M alone means mega in the Studio editor (matching the exporter's
  // `spiceNumber`), while lower-case m is milli.
  else if (suf === "M") v *= 1e6;
  else if (low.length && SUFFIX[low[0]] !== undefined) v *= SUFFIX[low[0]];
  return isFinite(v) ? v : fallback;
}

/** Split `NAME(args…)` or `NAME args…` into a lower-case head and numeric tokens. */
function shapeArgs(rest: string): { head: string; args: string[] } | null {
  const trimmed = rest.trim();
  const paren = trimmed.match(/^([a-z]+)\s*\(([\s\S]*)\)/i);
  if (paren) return { head: paren[1].toLowerCase(), args: paren[2].split(/[\s,]+/).filter(Boolean) };
  const bare = trimmed.match(/^([a-z]+)\s+([\s\S]+)$/i);
  if (bare && /^(sin|pulse|pwl|exp)$/i.test(bare[1])) {
    return { head: bare[1].toLowerCase(), args: bare[2].split(/[\s,]+/).filter(Boolean) };
  }
  return null;
}

function parseShape(rest: string): SourceShape {
  const shaped = shapeArgs(rest);
  if (shaped) {
    const a = shaped.args;
    if (shaped.head === "sin") {
      // SIN(Voff Vamp Freq [Td [Theta [Phi]]]): phase is in degrees.
      return {
        kind: "sin",
        offset: toNum(a[0], 0),
        amp: toNum(a[1], 1),
        freq: Math.max(1e-9, toNum(a[2], 1e3)),
        delay: Math.max(0, toNum(a[3], 0)),
        theta: Math.max(0, toNum(a[4], 0)),
        phase: (toNum(a[5], 0) * Math.PI) / 180,
      };
    }
    if (shaped.head === "pulse") {
      const low = toNum(a[0], 0);
      const high = toNum(a[1], 5);
      if (a.length <= 3) {
        // Studio shorthand: PULSE(low high frequency) is a 50 % square wave.
        const freq = a[2] && !a[2].includes("=") ? Math.max(1e-9, toNum(a[2], 1e3)) : 1e3;
        return { kind: "square", low, high, freq };
      }
      // Full SPICE form: PULSE(V1 V2 [Td [Tr [Tf [Pw [Per]]]]]).
      const period = Math.max(1e-12, toNum(a[6], 1e-3));
      return {
        kind: "pulse",
        low,
        high,
        delay: Math.max(0, toNum(a[2], 0)),
        rise: Math.max(0, toNum(a[3], Math.max(1e-12, period / 1e4))),
        fall: Math.max(0, toNum(a[4], Math.max(1e-12, period / 1e4))),
        width: Math.max(0, toNum(a[5], period / 2)),
        period,
      };
    }
    if (shaped.head === "pwl") {
      const points: { t: number; v: number }[] = [];
      for (let i = 0; i + 1 < a.length; i += 2) points.push({ t: toNum(a[i], 0), v: toNum(a[i + 1], 0) });
      points.sort((p, q) => p.t - q.t);
      return points.length ? { kind: "pwl", points } : { kind: "dc", value: 0 };
    }
    if (shaped.head === "exp") {
      // EXP(V1 V2 Td1 Tau1 Td2 Tau2)
      return {
        kind: "exp",
        v1: toNum(a[0], 0),
        v2: toNum(a[1], 1),
        td1: Math.max(0, toNum(a[2], 0)),
        tau1: Math.max(1e-12, toNum(a[3], 1e-3)),
        td2: Math.max(0, toNum(a[4], 0)),
        tau2: Math.max(1e-12, toNum(a[5], 1e-3)),
      };
    }
  }
  const tokens = rest.replace(/,/g, " ").split(/\s+/).filter(Boolean);
  let value = 0;
  for (let i = 0; i < tokens.length; i++) {
    if (/^dc$/i.test(tokens[i]) && tokens[i + 1]) {
      value = toNum(tokens[i + 1]);
      break;
    }
  }
  if (value === 0 && tokens.length && /^[+-]?[\d.]/i.test(tokens[0])) value = toNum(tokens[0]);
  return { kind: "dc", value };
}

function sourceValue(shape: SourceShape, t: number): number {
  switch (shape.kind) {
    case "dc":
      return shape.value;
    case "sin": {
      const dt = t - shape.delay;
      if (dt < 0) return shape.offset + shape.amp * Math.sin(shape.phase);
      return shape.offset + shape.amp * Math.exp(-dt * shape.theta) * Math.sin(2 * Math.PI * shape.freq * dt + shape.phase);
    }
    case "square": {
      const period = 1 / shape.freq;
      const frac = ((t % period) + period) % period;
      return frac < period * 0.5 ? shape.high : shape.low;
    }
    case "pulse": {
      const dt = t - shape.delay;
      if (dt < 0) return shape.low;
      const period = shape.period;
      const cyc = ((dt % period) + period) % period;
      if (shape.rise > 0 && cyc < shape.rise) {
        return shape.low + ((shape.high - shape.low) * cyc) / shape.rise;
      }
      if (cyc < shape.rise + shape.width) return shape.high;
      const fallEnd = shape.rise + shape.width + shape.fall;
      if (shape.fall > 0 && cyc < fallEnd) {
        return shape.high + ((shape.low - shape.high) * (cyc - shape.rise - shape.width)) / shape.fall;
      }
      return shape.low;
    }
    case "pwl": {
      const pts = shape.points;
      if (t <= pts[0].t) return pts[0].v;
      for (let i = 1; i < pts.length; i++) {
        if (t <= pts[i].t) {
          const span = pts[i].t - pts[i - 1].t;
          if (span <= 0) return pts[i].v;
          return pts[i - 1].v + ((pts[i].v - pts[i - 1].v) * (t - pts[i - 1].t)) / span;
        }
      }
      return pts[pts.length - 1].v;
    }
    case "exp": {
      if (t <= shape.td1) return shape.v1;
      const rise = shape.v1 + (shape.v2 - shape.v1) * (1 - Math.exp(-(t - shape.td1) / shape.tau1));
      if (t <= shape.td2) return rise;
      return rise + (shape.v1 - shape.v2) * (1 - Math.exp(-(t - shape.td2) / shape.tau2));
    }
  }
}

interface ModelCard {
  kind: "mos" | "diode" | "bjt" | "other";
  polarity?: "n" | "p";
  vto?: number;
  kp?: number;
  lambda?: number;
  is?: number;
  n?: number;
  rs?: number;
  bf?: number;
  br?: number;
}

interface ParsedNetlist {
  elements: Element[];
  tstep: number;
  tstop: number;
  printNodes: string[] | "all";
}

function numberOrUndefined(raw: string | undefined): number | undefined {
  if (raw === undefined) return undefined;
  const v = toNum(raw, NaN);
  return Number.isFinite(v) ? v : undefined;
}

/** Parse `KEY=value` assignments out of an instance line tail or model card. */
function paramMap(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([A-Za-z][A-Za-z0-9_]*)\s*=\s*([^\s,;()]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) out[m[1].toUpperCase()] = m[2];
  return out;
}

/** Parse a `.model NAME TYPE (KEY=value ...)` card. Unknown types are kept as "other". */
function parseModelCard(line: string): { name: string; card: ModelCard } | null {
  const m = line.match(/^\.model\s+(\S+)\s+(\S+)\s*(.*)$/i);
  if (!m) return null;
  const name = m[1].toLowerCase();
  const type = m[2].toUpperCase();
  const params = paramMap(m[3] || "");
  const card: ModelCard = { kind: "other" };
  if (/PMOS|PFET/i.test(type)) {
    card.kind = "mos";
    card.polarity = "p";
  } else if (/NMOS|NFET/i.test(type)) {
    card.kind = "mos";
    card.polarity = "n";
  } else if (/^NPN/i.test(type)) {
    card.kind = "bjt";
    card.polarity = "n";
  } else if (/^PNP/i.test(type)) {
    card.kind = "bjt";
    card.polarity = "p";
  } else if (/^D($|_|\d)/i.test(type) || /^DIODE/i.test(type)) {
    card.kind = "diode";
  }
  if (card.kind === "mos") {
    card.vto = numberOrUndefined(params.VTO);
    card.kp = numberOrUndefined(params.KP);
    card.lambda = numberOrUndefined(params.LAMBDA);
  } else if (card.kind === "diode") {
    card.is = numberOrUndefined(params.IS);
    card.n = numberOrUndefined(params.N);
    card.rs = numberOrUndefined(params.RS);
  } else if (card.kind === "bjt") {
    card.bf = numberOrUndefined(params.BF);
    card.is = numberOrUndefined(params.IS);
    card.br = numberOrUndefined(params.BR);
  }
  return { name, card };
}

function isPmosModel(model: string, card?: ModelCard): boolean {
  if (card && card.kind === "mos" && card.polarity) return card.polarity === "p";
  return /p(mos|fet)/i.test(model) || /^p(?=[_-]|$)/i.test(model);
}

function parseNetlist(text: string): ParsedNetlist {
  const joined: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("+") && joined.length) joined[joined.length - 1] += " " + line.slice(1).trim();
    else joined.push(line);
  }

  // First pass: collect `.model` cards and the exported AN_OPAMP macro gain so
  // element lines can be parsed independently of line order.
  const models = new Map<string, ModelCard>();
  let opampMacroGain: number | null = null;
  let scanOpamp = false;
  for (const line of joined) {
    if (line.startsWith("*")) continue;
    const low = line.toLowerCase();
    if (low.startsWith(".subckt")) {
      scanOpamp = /\ban_opamp\b/i.test(line);
      continue;
    }
    if (low.startsWith(".ends")) {
      scanOpamp = false;
      continue;
    }
    if (scanOpamp) {
      if (opampMacroGain === null && /^e\S*\s/i.test(line)) {
        const toks = line.split(/\s+/);
        if (toks.length >= 6) {
          const g = numberOrUndefined(toks[5]);
          if (g !== undefined) opampMacroGain = g;
        }
      }
      continue;
    }
    if (/^\.model\s/i.test(line)) {
      const parsed = parseModelCard(line);
      if (parsed) models.set(parsed.name, parsed.card);
    }
  }

  const elements: Element[] = [];
  let tstep = 1e-3;
  let tstop = 10e-3;
  let printNodes: string[] | "all" = "all";
  // The exported op-amp macro body is skipped: the engine models `X… AN_OPAMP`
  // natively, and the internal `out`/`inp`/`inn` nodes must not collide with
  // circuit nodes of the same name. Other `.subckt` bodies are read as flat.
  let skippingOpamp = false;
  let internalCounter = 0;
  const freshNode = () => `__an${internalCounter++}`;
  const positiveOrNone = (v: number | undefined): number => (v !== undefined && Number.isFinite(v) && v > 0 ? v : 0);

  for (const line of joined) {
    if (line.startsWith("*")) continue;
    const low = line.toLowerCase();
    if (low.startsWith(".ends")) {
      skippingOpamp = false;
      continue;
    }
    if (skippingOpamp) continue;

    if (low.startsWith(".subckt")) {
      skippingOpamp = /\ban_opamp\b/i.test(line);
      continue;
    }
    if (low.startsWith(".tran")) {
      const toks = line.split(/\s+/).slice(1);
      if (toks[0]) tstep = Math.max(1e-9, toNum(toks[0], 1e-3));
      tstop = toks[1] ? Math.max(1e-9, toNum(toks[1], 10e-3)) : tstep * 10;
      continue;
    }
    if (low.startsWith(".print")) {
      const m = line.match(/\.print\s+tran\s+(.+)/i);
      if (m) {
        const names = m[1].trim().split(/\s+/).map((s) => s.toLowerCase());
        if (names.includes("v(*)")) printNodes = "all";
        else {
          const parsed = names
            .map((n) => n.match(/^v\(\s*([^)]+)\s*\)$/))
            .filter((x): x is RegExpMatchArray => !!x)
            .map((x) => x[1].trim().toLowerCase());
          if (parsed.length) printNodes = parsed;
        }
      }
      continue;
    }
    if (low.startsWith(".")) continue;

    // MOS: XM1 d g s b model W=.. L=.. M=..   (5 terminals before the model name).
    // Subcircuit instances may carry any name (e.g. XPU/XPD), so a MOS-family model
    // name in the model position is accepted for any X-prefixed line as well.
    const probe = line.split(/\s+/);
    const isMosLine =
      /^x?m\S*\s/i.test(line) ||
      (/^x\S*\s/i.test(line) && /(nmos|pmos|nfet|pfet)/i.test(probe[5] || "") && !/opamp/i.test(probe[4] || ""));
    if (isMosLine) {
      if (probe.length >= 7) {
        const model = probe[5].toLowerCase();
        const card = models.get(model);
        const isP = isPmosModel(model, card);
        const rest = probe.slice(6).join(" ");
        const p = paramMap(rest);
        const fallback = isP ? MODEL_DEFAULTS.PMOS : MODEL_DEFAULTS.NMOS;
        const cardVto = card?.kind === "mos" ? card.vto : undefined;
        const cardKp = card?.kind === "mos" ? card.kp : undefined;
        const cardLambda = card?.kind === "mos" ? card.lambda : undefined;
        const vto = numberOrUndefined(p.VTO) ?? cardVto ?? fallback.VTO;
        const kpRaw = numberOrUndefined(p.KP) ?? cardKp ?? fallback.KP;
        const lambda = Math.max(0, numberOrUndefined(p.LAMBDA) ?? cardLambda ?? fallback.LAMBDA);
        const w = numberOrUndefined(p.W);
        const l = numberOrUndefined(p.L);
        const multRaw = numberOrUndefined(p.M ?? p.MULT);
        elements.push({
          kind: "M",
          d: probe[1].toLowerCase(),
          g: probe[2].toLowerCase(),
          s: probe[3].toLowerCase(),
          model,
          p: isP,
          w: w !== undefined && w > 0 ? w : 10e-6,
          l: l !== undefined && l > 0 ? l : 1e-6,
          mult: multRaw !== undefined && multRaw >= 1 ? Math.round(multRaw) : 1,
          vto,
          kp: kpRaw > 0 ? kpRaw : fallback.KP,
          lambda,
        });
      }
      continue;
    }
    // Op-amp: XU1 inp inn out AN_OPAMP [A=..] [gain=..] [RO=..] [GBW=..]
    if (/^xu\S*\s/i.test(line)) {
      const toks = line.split(/\s+/);
      if (toks.length >= 5 && /opamp/i.test(toks[4])) {
        const p = paramMap(toks.slice(5).join(" "));
        const ownGain = numberOrUndefined(p.A) ?? numberOrUndefined(p.GAIN);
        const gain = ownGain ?? opampMacroGain ?? MODEL_DEFAULTS.OPAMP.A;
        const ro = numberOrUndefined(p.RO);
        const gbw = numberOrUndefined(p.GBW);
        elements.push({
          kind: "OPAMP",
          inp: toks[1].toLowerCase(),
          inn: toks[2].toLowerCase(),
          out: toks[3].toLowerCase(),
          gain: gain > 0 ? gain : MODEL_DEFAULTS.OPAMP.A,
          ro: ro !== undefined && ro > 0 ? ro : 0,
          gbw: gbw !== undefined && gbw > 0 ? gbw : 0,
        });
      }
      continue;
    }
    if (/^r\S*\s/i.test(line)) {
      const toks = line.split(/\s+/);
      if (toks.length >= 4) {
        const a = toks[1].toLowerCase();
        const b = toks[2].toLowerCase();
        const value = Math.max(1e-6, toNum(toks[3], 1e3));
        const p = paramMap(toks.slice(4).join(" "));
        const cpar = positiveOrNone(numberOrUndefined(p.CPAR ?? p.CP));
        const lser = positiveOrNone(numberOrUndefined(p.LSER ?? p.LS));
        if (lser > 0) {
          const mid = freshNode();
          elements.push({ kind: "L", a, b: mid, value: lser });
          elements.push({ kind: "R", a: mid, b, value });
          if (cpar > 0) elements.push({ kind: "C", a: mid, b, value: cpar });
        } else {
          elements.push({ kind: "R", a, b, value });
          if (cpar > 0) elements.push({ kind: "C", a, b, value: cpar });
        }
      }
      continue;
    }
    if (/^c\S*\s/i.test(line)) {
      const toks = line.split(/\s+/);
      if (toks.length >= 4) {
        const a = toks[1].toLowerCase();
        const b = toks[2].toLowerCase();
        const value = Math.max(0, toNum(toks[3], 1e-9));
        const p = paramMap(toks.slice(4).join(" "));
        const rser = positiveOrNone(numberOrUndefined(p.RSER ?? p.ESR));
        const lser = positiveOrNone(numberOrUndefined(p.LSER ?? p.ESL));
        const rpar = positiveOrNone(numberOrUndefined(p.RPAR ?? p.RP));
        let left = a;
        if (lser > 0) {
          const mid = freshNode();
          elements.push({ kind: "L", a: left, b: mid, value: lser });
          left = mid;
        }
        if (rser > 0) {
          const mid = freshNode();
          elements.push({ kind: "R", a: left, b: mid, value: Math.max(1e-6, rser) });
          left = mid;
        }
        elements.push({ kind: "C", a: left, b, value });
        if (rpar > 0) elements.push({ kind: "R", a: left, b, value: Math.max(1e-6, rpar) });
      }
      continue;
    }
    if (/^l\S*\s/i.test(line)) {
      const toks = line.split(/\s+/);
      if (toks.length >= 4) {
        const a = toks[1].toLowerCase();
        const b = toks[2].toLowerCase();
        const value = Math.max(1e-12, toNum(toks[3], 1e-6));
        const p = paramMap(toks.slice(4).join(" "));
        const rser = positiveOrNone(numberOrUndefined(p.RSER ?? p.DCR));
        const cpar = positiveOrNone(numberOrUndefined(p.CPAR ?? p.CP));
        const rpar = positiveOrNone(numberOrUndefined(p.RPAR ?? p.RP));
        let left = a;
        if (rser > 0) {
          const mid = freshNode();
          elements.push({ kind: "R", a: left, b: mid, value: Math.max(1e-6, rser) });
          left = mid;
        }
        elements.push({ kind: "L", a: left, b, value });
        if (cpar > 0) elements.push({ kind: "C", a: left, b, value: cpar });
        if (rpar > 0) elements.push({ kind: "R", a: left, b, value: Math.max(1e-6, rpar) });
      }
      continue;
    }
    if (/^v\S*\s/i.test(line)) {
      const m = line.match(/^v\S*\s+(\S+)\s+(\S+)\s+(.*)$/i);
      if (m) {
        elements.push({
          kind: "V",
          name: (line.split(/\s+/)[0] || "v").toLowerCase(),
          a: m[1].toLowerCase(),
          b: m[2].toLowerCase(),
          shape: parseShape(m[3]),
        });
      }
      continue;
    }
    if (/^i\S*\s/i.test(line)) {
      const m = line.match(/^i\S*\s+(\S+)\s+(\S+)\s+(.*)$/i);
      if (m) elements.push({ kind: "I", a: m[1].toLowerCase(), b: m[2].toLowerCase(), shape: parseShape(m[3]) });
      continue;
    }
    // Linear controlled sources:
    //   E1 out+ out- ctrl+ ctrl- gain    (VCVS)
    //   G1 out+ out- ctrl+ ctrl- gm      (VCCS)
    //   F1 out+ out- Vctrl gain          (CCCS)
    //   H1 out+ out- Vctrl transres      (CCVS)
    if (/^e\S*\s/i.test(line)) {
      const toks = line.split(/\s+/);
      if (toks.length >= 6) {
        elements.push({
          kind: "E",
          name: toks[0].toLowerCase(),
          a: toks[1].toLowerCase(),
          b: toks[2].toLowerCase(),
          cp: toks[3].toLowerCase(),
          cn: toks[4].toLowerCase(),
          gain: toNum(toks[5], 1),
        });
      }
      continue;
    }
    if (/^g\S*\s/i.test(line)) {
      const toks = line.split(/\s+/);
      if (toks.length >= 6) {
        elements.push({
          kind: "G",
          a: toks[1].toLowerCase(),
          b: toks[2].toLowerCase(),
          cp: toks[3].toLowerCase(),
          cn: toks[4].toLowerCase(),
          gm: toNum(toks[5], 1),
        });
      }
      continue;
    }
    if (/^f\S*\s/i.test(line)) {
      const toks = line.split(/\s+/);
      if (toks.length >= 5) {
        elements.push({
          kind: "F",
          name: toks[0].toLowerCase(),
          a: toks[1].toLowerCase(),
          b: toks[2].toLowerCase(),
          vsrc: toks[3].toLowerCase(),
          gain: toNum(toks[4], 1),
        });
      }
      continue;
    }
    if (/^h\S*\s/i.test(line)) {
      const toks = line.split(/\s+/);
      if (toks.length >= 5) {
        elements.push({
          kind: "H",
          name: toks[0].toLowerCase(),
          a: toks[1].toLowerCase(),
          b: toks[2].toLowerCase(),
          vsrc: toks[3].toLowerCase(),
          rm: toNum(toks[4], 1),
        });
      }
      continue;
    }
    if (/^d\S*\s/i.test(line)) {
      const toks = line.split(/\s+/);
      if (toks.length >= 3) {
        const a = toks[1].toLowerCase();
        const k = toks[2].toLowerCase();
        const hasModel = !!toks[3] && !toks[3].includes("=");
        const model = hasModel ? toks[3].toLowerCase() : "";
        const card = model ? models.get(model) : undefined;
        const p = paramMap(toks.slice(hasModel ? 4 : 3).join(" "));
        const dflt = MODEL_DEFAULTS.D;
        const isRaw = numberOrUndefined(p.IS) ?? (card?.kind === "diode" ? card.is : undefined) ?? dflt.IS;
        const nRaw = numberOrUndefined(p.N) ?? (card?.kind === "diode" ? card.n : undefined) ?? dflt.N;
        const rsRaw = numberOrUndefined(p.RS) ?? (card?.kind === "diode" ? card.rs : undefined) ?? dflt.RS;
        const isVal = isRaw > 0 ? isRaw : dflt.IS;
        const nVal = nRaw > 0 ? nRaw : dflt.N;
        if (rsRaw > 0) {
          // Series resistance: junction anode → internal node → RS → cathode.
          const mid = freshNode();
          elements.push({ kind: "D", a, k: mid, is: isVal, n: nVal });
          elements.push({ kind: "R", a: mid, b: k, value: Math.max(1e-6, rsRaw) });
        } else {
          elements.push({ kind: "D", a, k, is: isVal, n: nVal });
        }
      }
      continue;
    }
    // Bipolar junction transistor: Q1 c b e MODEL (or the exported XQ1 c b e MODEL form).
    if (/^x?q\S*\s/i.test(line)) {
      const toks = line.split(/\s+/);
      if (toks.length >= 5) {
        const model = toks[4].toLowerCase();
        const card = models.get(model);
        const pnp = (card?.kind === "bjt" && card.polarity === "p") || /pnp/i.test(model);
        const p = paramMap(toks.slice(5).join(" "));
        const dflt = pnp ? MODEL_DEFAULTS.PNP : MODEL_DEFAULTS.NPN;
        const bfRaw = numberOrUndefined(p.BF) ?? (card?.kind === "bjt" ? card.bf : undefined) ?? dflt.BF;
        const isRaw = numberOrUndefined(p.IS) ?? (card?.kind === "bjt" ? card.is : undefined) ?? dflt.IS;
        const brRaw = numberOrUndefined(p.BR) ?? (card?.kind === "bjt" ? card.br : undefined) ?? dflt.BR;
        elements.push({
          kind: "Q",
          c: toks[1].toLowerCase(),
          b: toks[2].toLowerCase(),
          e: toks[3].toLowerCase(),
          model,
          pnp,
          bf: bfRaw > 0 ? bfRaw : dflt.BF,
          is: isRaw > 0 ? isRaw : dflt.IS,
          br: brRaw > 0 ? brRaw : dflt.BR,
        });
      }
      continue;
    }
    // Unsupported constructs (other subcircuit instances, switches) are ignored.
  }

  if (tstep > tstop) tstep = tstop / 10;
  return { elements, tstep, tstop, printNodes };
}

/* ----------------------------- linear algebra ----------------------------- */

function zeros(n: number): number[][] {
  return Array.from({ length: n }, () => new Array<number>(n).fill(0));
}

function gaussSolve(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  if (n === 0) return [];
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r;
    }
    if (Math.abs(A[piv][col]) < 1e-16) return null;
    if (piv !== col) {
      [A[piv], A[col]] = [A[col], A[piv]];
      [b[piv], b[col]] = [b[col], b[piv]];
    }
    const diag = A[col][col];
    const rowC = A[col];
    for (let r = col + 1; r < n; r++) {
      const f = A[r][col] / diag;
      if (f === 0) continue;
      const rowR = A[r];
      for (let c = col; c < n; c++) rowR[c] -= f * rowC[c];
      b[r] -= f * b[col];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r];
    const row = A[r];
    for (let c = r + 1; c < n; c++) s -= row[c] * x[c];
    x[r] = s / row[r];
  }
  return x;
}

/* ----------------------------- device constants ----------------------------- */

const GMIN = 1e-9;
const DIODE_VT = 0.026;
const MAX_ITER = 40;

// BJT transport-model thermal voltage and exponential clamp. Per-device BF /
// IS / BR values are parsed from `.model` cards and instance overrides.
const BJT_VT = 0.026;
const BJT_VMAX = 40; // upper clamp for the exponential argument (in Vt units)

/** Junction current and conductance at junction voltage `v`. */
function bjtJunction(v: number, is: number): { i: number; g: number } {
  const x = Math.max(-BJT_VMAX, Math.min(BJT_VMAX, v / BJT_VT));
  const e = Math.exp(x);
  return { i: is * (e - 1), g: (is / BJT_VT) * e };
}

/**
 * SPICE-style junction voltage limiting for Newton iterations. Prevents the
 * exponential from being evaluated at a wildly overshot node voltage so diodes
 * and BJT junctions converge even when driven from a current source.
 */
function pnjlim(vnew: number, vold: number, vt: number, vcrit: number): number {
  if (vnew > vcrit && Math.abs(vnew - vold) > 2 * vt) {
    if (vold > 0) {
      const arg = 1 + (vnew - vold) / vt;
      return arg > 0 ? vold + vt * Math.log(arg) : vcrit;
    }
    return vt * Math.log(vnew / vt);
  }
  return vnew;
}

/**
 * Square-law MOSFET drain current and its small-signal derivatives at the
 * current iterate. `vov` is the effective overdrive (already threshold-shifted)
 * and `vds` the drain-source voltage; current flows from the higher-potential
 * terminal to the lower one in forward operation.
 */
function mosEval(k: number, vov: number, vds: number, lambda: number): { id: number; gm: number; gds: number } {
  if (vov <= 0) return { id: 0, gm: 0, gds: 0 };
  if (vds <= 0) {
    // Zero or reverse drain bias: the channel behaves as a linear resistor.
    return { id: k * vov * vds, gm: k * vds, gds: k * vov };
  }
  if (vds < vov) {
    // Triode region.
    return { id: k * (vov * vds - 0.5 * vds * vds), gm: k * vds, gds: k * (vov - vds) };
  }
  // Saturation with channel-length modulation.
  const lam = 1 + lambda * vds;
  return {
    id: 0.5 * k * vov * vov * lam,
    gm: k * vov * lam,
    gds: 0.5 * k * vov * vov * lambda,
  };
}

/* ----------------------------- simulation core ----------------------------- */

export function runTransient(netlist: string): SimResult {
  const started = performance.now();
  const { elements, tstep, tstop, printNodes } = parseNetlist(netlist);

  const nodeMap = new Map<string, number>();
  const ensure = (name: string): number => {
    if (name === "0") return -1;
    if (!nodeMap.has(name)) nodeMap.set(name, nodeMap.size);
    return nodeMap.get(name)!;
  };
  let hasGround = false;
  const touch = (name: string): void => {
    if (name === "0") hasGround = true;
    else ensure(name);
  };
  for (const el of elements) {
    switch (el.kind) {
      case "R":
      case "C":
      case "L":
      case "V":
      case "I":
      case "F":
      case "H":
        touch(el.a);
        touch(el.b);
        break;
      case "E":
      case "G":
        touch(el.a);
        touch(el.b);
        touch(el.cp);
        touch(el.cn);
        break;
      case "M":
        touch(el.d);
        touch(el.g);
        touch(el.s);
        break;
      case "D":
        touch(el.a);
        touch(el.k);
        break;
      case "Q":
        touch(el.c);
        touch(el.b);
        touch(el.e);
        break;
      case "OPAMP":
        touch(el.inp);
        touch(el.inn);
        touch(el.out);
        break;
    }
  }
  const nodeCount = nodeMap.size;
  if (nodeCount === 0) throw new Error("Netlist has no electrical nodes to simulate.");
  if (!hasGround) throw new Error("Netlist has no ground node (0) — connect a source, load or sink to ground.");

  type BranchRef =
    | { kind: "V"; el: Extract<Element, { kind: "V" }>; bi: number }
    | { kind: "L"; el: Extract<Element, { kind: "L" }>; bi: number }
    | { kind: "E"; el: Extract<Element, { kind: "E" }>; bi: number }
    | { kind: "H"; el: Extract<Element, { kind: "H" }>; bi: number }
    | { kind: "OPAMP"; el: Extract<Element, { kind: "OPAMP" }>; bi: number };
  const branches: BranchRef[] = [];
  const branchByName = new Map<string, number>();
  let size = nodeCount;
  for (const el of elements) {
    if (el.kind === "V") {
      const bi = size++;
      branches.push({ kind: "V", el, bi });
      branchByName.set(el.name, bi);
    } else if (el.kind === "L") {
      branches.push({ kind: "L", el, bi: size++ });
    } else if (el.kind === "E") {
      const bi = size++;
      branches.push({ kind: "E", el, bi });
      branchByName.set(el.name, bi);
    } else if (el.kind === "H") {
      const bi = size++;
      branches.push({ kind: "H", el, bi });
      branchByName.set(el.name, bi);
    } else if (el.kind === "OPAMP") {
      branches.push({ kind: "OPAMP", el, bi: size++ });
    }
  }
  const n = size;
  for (const el of elements) {
    if ((el.kind === "F" || el.kind === "H") && !branchByName.has(el.vsrc)) {
      throw new Error(`Netlist error: ${el.name.toUpperCase()} refers to unknown controlling voltage source "${el.vsrc.toUpperCase()}".`);
    }
  }

  const stepsPerTstop = Math.round(tstop / Math.max(tstep, tstop / 360));
  const totalSteps = Math.max(120, Math.min(400, Math.max(40, Math.min(360, stepsPerTstop)) * 2));
  const h = tstop / totalSteps;

  const stampG = (A: number[][], ia: number, ib: number, g: number) => {
    if (ia >= 0) A[ia][ia] += g;
    if (ib >= 0) A[ib][ib] += g;
    if (ia >= 0 && ib >= 0) {
      A[ia][ib] -= g;
      A[ib][ia] -= g;
    }
  };
  // Current `amps` flows through the element from node ia to node ib.
  const stampI = (b: number[], ia: number, ib: number, amps: number) => {
    if (ia >= 0) b[ia] -= amps;
    if (ib >= 0) b[ib] += amps;
  };

  let xPrev = new Array<number>(n).fill(0);
  const lPrev = new Map<number, number>();
  // Internal ideal-stage output voltage history for op-amps with a GBW pole.
  const vIdealPrev = new Map<number, number>();
  // Previous limited junction voltages for diode / BJT Newton iterations.
  const diodeVdState = new Map<Element, number>();
  const bjtVbeState = new Map<Element, number>();
  const bjtVbcState = new Map<Element, number>();
  const nodeIdx = (name: string): number => nodeMap.get(name) ?? -1;

  const updateOpampState = (row: number[]): void => {
    for (const br of branches) {
      if (br.kind !== "OPAMP") continue;
      const io = nodeIdx(br.el.out);
      const vout = io >= 0 ? row[io] : 0;
      const i = row[br.bi] ?? 0;
      vIdealPrev.set(br.bi, vout - br.el.ro * i);
    }
  };

  const times: number[] = [];
  const history: number[][] = [];

  /**
   * Solve one time point. `initHold` computes the t = 0 state: capacitors hold
   * their initial voltage and inductors their initial current (both zero) while
   * sources take their value at t = 0.
   */
  const solveAt = (t: number, initHold: boolean): number[] => {
    let xIter = xPrev.slice();

    for (let iter = 0; iter < MAX_ITER; iter++) {
      const A = zeros(n);
      const b = new Array<number>(n).fill(0);

      // Tiny diagonal conductance keeps otherwise floating nodes solvable.
      for (let i = 0; i < nodeCount; i++) A[i][i] += GMIN;

      for (const el of elements) {
        switch (el.kind) {
          case "R": {
            stampG(A, nodeIdx(el.a), nodeIdx(el.b), 1 / el.value);
            break;
          }
          case "C": {
            const ia = nodeIdx(el.a);
            const ib = nodeIdx(el.b);
            const g = initHold ? 1e9 : el.value / h;
            if (g > 0) {
              stampG(A, ia, ib, g);
              const vPrev = initHold ? 0 : (ia >= 0 ? xPrev[ia] : 0) - (ib >= 0 ? xPrev[ib] : 0);
              stampI(b, ia, ib, -g * vPrev);
            }
            break;
          }
          case "I": {
            stampI(b, nodeIdx(el.a), nodeIdx(el.b), sourceValue(el.shape, t));
            break;
          }
          case "G": {
            // Current gm·(v(cp) − v(cn)) flows from node a to node b.
            const ia = nodeIdx(el.a);
            const ib = nodeIdx(el.b);
            const icp = nodeIdx(el.cp);
            const icn = nodeIdx(el.cn);
            if (ia >= 0) {
              if (icp >= 0) A[ia][icp] += el.gm;
              if (icn >= 0) A[ia][icn] -= el.gm;
            }
            if (ib >= 0) {
              if (icp >= 0) A[ib][icp] -= el.gm;
              if (icn >= 0) A[ib][icn] += el.gm;
            }
            break;
          }
          case "F": {
            // Current gain·I(Vctrl) flows from node a to node b.
            const cb = branchByName.get(el.vsrc);
            if (cb !== undefined) {
              const ia = nodeIdx(el.a);
              const ib = nodeIdx(el.b);
              if (ia >= 0) A[ia][cb] += el.gain;
              if (ib >= 0) A[ib][cb] -= el.gain;
            }
            break;
          }
          case "M": {
            const iD = nodeIdx(el.d);
            const iG = nodeIdx(el.g);
            const iS = nodeIdx(el.s);
            const isP = el.p;
            const aspect = (el.w / Math.max(1e-12, el.l)) * el.mult;
            const k = el.kp * Math.max(0.01, aspect);
            // Forward current flows from terminal `ia` to terminal `ib`:
            // drain→source for NMOS, source→drain for PMOS.
            //   NMOS: vgs = vg − vb, vds = va − vb
            //   PMOS: vgs = va − vg, vds = va − vb
            const ia = isP ? iS : iD;
            const ib = isP ? iD : iS;
            const va = ia >= 0 ? xIter[ia] : 0;
            const vb = ib >= 0 ? xIter[ib] : 0;
            const vg = iG >= 0 ? xIter[iG] : 0;
            const vgs = isP ? va - vg : vg - vb;
            const vds = va - vb;
            const vth = isP ? Math.abs(el.vto) : el.vto;
            const { id: i0, gm, gds } = mosEval(k, vgs - vth, vds, el.lambda);
            // Linearise I ≈ iEq + cA·va + cB·vb + cG·vg (Newton companion model).
            const cA = (isP ? gm : 0) + gds + GMIN;
            const cB = (isP ? 0 : -gm) - gds - GMIN;
            const cG = isP ? -gm : gm;
            const iEq = i0 - (cA * va + cB * vb + cG * vg);
            // Row ia: current leaves node ia into the device.
            if (ia >= 0) {
              A[ia][ia] += cA;
              if (ib >= 0) A[ia][ib] += cB;
              if (iG >= 0) A[ia][iG] += cG;
              b[ia] -= iEq;
            }
            // Row ib: the same current enters node ib.
            if (ib >= 0) {
              if (ia >= 0) A[ib][ia] -= cA;
              A[ib][ib] -= cB;
              if (iG >= 0) A[ib][iG] -= cG;
              b[ib] += iEq;
            }
            break;
          }
          case "D": {
            const ia = nodeIdx(el.a);
            const ik = nodeIdx(el.k);
            const va = ia >= 0 ? xIter[ia] : 0;
            const vk = ik >= 0 ? xIter[ik] : 0;
            const nVt = Math.max(1e-6, el.n * DIODE_VT);
            const vcrit = nVt * Math.log(nVt / (Math.SQRT2 * el.is));
            const limited = pnjlim(va - vk, diodeVdState.get(el) ?? 0, nVt, vcrit);
            const vd = Math.max(-40 * nVt, Math.min(40 * nVt, limited));
            diodeVdState.set(el, vd);
            const ex = Math.exp(vd / nVt);
            const gd = (el.is / nVt) * ex + GMIN;
            const i0 = el.is * (ex - 1) + GMIN * vd;
            const ieq = i0 - gd * vd;
            stampG(A, ia, ik, gd);
            stampI(b, ia, ik, ieq);
            break;
          }
          case "Q": {
            // Ebers-Moll transport model, Newton-linearised around the last iterate.
            // A PNP is solved as an NPN with every terminal voltage negated; its
            // terminal currents flip sign while the Jacobian entries are unchanged.
            const iC = nodeIdx(el.c);
            const iB = nodeIdx(el.b);
            const iE = nodeIdx(el.e);
            const sgn = el.pnp ? -1 : 1;
            const vC0 = iC >= 0 ? xIter[iC] : 0;
            const vB0 = iB >= 0 ? xIter[iB] : 0;
            const vE0 = iE >= 0 ? xIter[iE] : 0;
            const vcritB = BJT_VT * Math.log(BJT_VT / (Math.SQRT2 * el.is));
            const rawBe = pnjlim(sgn * (vB0 - vE0), bjtVbeState.get(el) ?? 0, BJT_VT, vcritB);
            const rawBc = pnjlim(sgn * (vB0 - vC0), bjtVbcState.get(el) ?? 0, BJT_VT, vcritB);
            const vbe = Math.max(-BJT_VMAX * BJT_VT, Math.min(BJT_VMAX * BJT_VT, rawBe));
            const vbc = Math.max(-BJT_VMAX * BJT_VT, Math.min(BJT_VMAX * BJT_VT, rawBc));
            bjtVbeState.set(el, vbe);
            bjtVbcState.set(el, vbc);
            const jf = bjtJunction(vbe, el.is);
            const jr = bjtJunction(vbc, el.is);
            const bf = el.bf;
            const br = el.br;
            // Terminal currents into the device, in the effective polarity.
            const ic = jf.i - jr.i * (1 + 1 / br);
            const ib = jf.i / bf + jr.i / br;
            const ie = -(ic + ib);
            // Partials with respect to the two junction voltages.
            const icBe = jf.g;
            const icBc = -jr.g * (1 + 1 / br);
            const ibBe = jf.g / bf;
            const ibBc = jr.g / br;
            const ieBe = -(icBe + ibBe);
            const ieBc = -(icBc + ibBc);
            const rows = [iC, iB, iE];
            const cols = [iC, iB, iE];
            // Effective terminal currents: [C, B, E].
            const cur = [ic, ib, ie];
            const dBe = [icBe, ibBe, ieBe];
            const dBc = [icBc, ibBc, ieBc];
            for (let k = 0; k < 3; k++) {
              const r = rows[k];
              if (r < 0) continue;
              // Chain rule: vbe = vb − ve, vbc = vb − vc.
              const dB = dBe[k] + dBc[k];
              const dC = -dBc[k];
              const dE = -dBe[k];
              const d = [dC, dB, dE];
              // Linearise actual terminal current around the limited junction
              // voltages (choose Vb_eval = 0, Ve_eval = −sgn·vbe, Vc_eval = −sgn·vbc).
              const iEq = sgn * (cur[k] + dC * vbc + dE * vbe);
              for (let j = 0; j < 3; j++) {
                if (cols[j] >= 0) A[r][cols[j]] += d[j];
              }
              b[r] -= iEq;
            }
            // High-impedance leakage paths across both junctions.
            stampG(A, iB, iE, GMIN);
            stampG(A, iB, iC, GMIN);
            break;
          }
          default:
            break;
        }
      }

      for (const br of branches) {
        if (br.kind === "V") {
          const ia = nodeIdx(br.el.a);
          const ib = nodeIdx(br.el.b);
          if (ia >= 0) {
            A[ia][br.bi] += 1;
            A[br.bi][ia] += 1;
          }
          if (ib >= 0) {
            A[ib][br.bi] -= 1;
            A[br.bi][ib] -= 1;
          }
          b[br.bi] += sourceValue(br.el.shape, t);
        } else if (br.kind === "L") {
          const ia = nodeIdx(br.el.a);
          const ib = nodeIdx(br.el.b);
          const rL = initHold ? 1e9 : br.el.value / h;
          if (ia >= 0) {
            A[ia][br.bi] += 1;
            A[br.bi][ia] += 1;
          }
          if (ib >= 0) {
            A[ib][br.bi] -= 1;
            A[br.bi][ib] -= 1;
          }
          A[br.bi][br.bi] -= rL;
          b[br.bi] += -rL * (initHold ? 0 : lPrev.get(br.bi) ?? 0);
        } else if (br.kind === "E") {
          const ia = nodeIdx(br.el.a);
          const ib = nodeIdx(br.el.b);
          const icp = nodeIdx(br.el.cp);
          const icn = nodeIdx(br.el.cn);
          if (ia >= 0) {
            A[ia][br.bi] += 1;
            A[br.bi][ia] += 1;
          }
          if (ib >= 0) {
            A[ib][br.bi] -= 1;
            A[br.bi][ib] -= 1;
          }
          if (icp >= 0) A[br.bi][icp] -= br.el.gain;
          if (icn >= 0) A[br.bi][icn] += br.el.gain;
        } else if (br.kind === "H") {
          const ia = nodeIdx(br.el.a);
          const ib = nodeIdx(br.el.b);
          if (ia >= 0) {
            A[ia][br.bi] += 1;
            A[br.bi][ia] += 1;
          }
          if (ib >= 0) {
            A[ib][br.bi] -= 1;
            A[br.bi][ib] -= 1;
          }
          const cb = branchByName.get(br.el.vsrc);
          if (cb !== undefined) A[br.bi][cb] -= br.el.rm;
        } else {
          const ip = nodeIdx(br.el.inp);
          const im = nodeIdx(br.el.inn);
          const io = nodeIdx(br.el.out);
          const gain = br.el.gain;
          const ro = br.el.ro;
          const hasPole = !initHold && br.el.gbw > 0;
          const beta = hasPole ? gain / (2 * Math.PI * br.el.gbw * h) : 0;
          const coeff = 1 + beta;
          // Dominant-pole backward-Euler update with τ = A / (2π·GBW):
          //   (1+β)(Vout − RO·i) − A·Vdiff = β·Videal_prev,  β = τ/h.
          // With no pole (or at t = 0) β = 0 gives the DC relation
          //   Vout − RO·i − A·Vdiff = 0.
          if (io >= 0) {
            A[io][br.bi] += 1;
            A[br.bi][io] += coeff;
          }
          if (ro > 0) A[br.bi][br.bi] -= coeff * ro;
          if (ip >= 0) A[br.bi][ip] -= gain;
          if (im >= 0) A[br.bi][im] += gain;
          if (hasPole) b[br.bi] += beta * (vIdealPrev.get(br.bi) ?? 0);
        }
      }

      const xNew = gaussSolve(A, b);
      if (!xNew) throw new Error("Simulation failed: singular circuit matrix (check for floating nodes or missing ground).");

      let maxDelta = 0;
      let maxMag = 1;
      for (let i = 0; i < n; i++) {
        maxDelta = Math.max(maxDelta, Math.abs(xNew[i] - xIter[i]));
        maxMag = Math.max(maxMag, Math.abs(xNew[i]));
      }
      xIter = xNew;
      if (maxDelta < 1e-8 * maxMag) break;
    }

    return xIter;
  };

  const record = (t: number, row: number[]) => {
    times.push(t);
    history.push(row.slice(0, nodeCount));
  };

  // t = 0: dynamic elements hold their initial state; sources take their value at t = 0.
  const x0 = solveAt(0, true);
  record(0, x0);
  updateOpampState(x0);
  for (let step = 1; step <= totalSteps; step++) {
    const t = step * h;
    xPrev = solveAt(t, false);
    for (const br of branches) {
      if (br.kind === "L") lPrev.set(br.bi, xPrev[br.bi]);
    }
    updateOpampState(xPrev);
    record(t, xPrev);
  }

  const allNames: string[] = [];
  for (const name of nodeMap.keys()) allNames.push(name);
  const isInternal = (nm: string): boolean => nm.startsWith("__");
  const named = allNames.filter((nm) => !isInternal(nm) && !/^n\d+$/.test(nm) && nm !== "vdd" && nm !== "vss");
  const auto = allNames.filter((nm) => !isInternal(nm) && !named.includes(nm) && nm !== "vdd" && nm !== "vss");
  let wanted: string[];
  if (printNodes === "all") {
    wanted = [...named, ...auto].slice(0, 7);
  } else {
    wanted = printNodes.filter((nm) => nodeMap.has(nm)).slice(0, 8);
    if (!wanted.length) wanted = [...named, ...auto].slice(0, 7);
  }

  const waveforms: Waveform[] = wanted.map((nm) => {
    const idx = nodeMap.get(nm)!;
    return {
      name: `v(${nm})`,
      t: times.slice(),
      v: history.map((row) => round6(row[idx])),
    };
  });

  return {
    waveforms,
    stats: {
      steps: totalSteps,
      nodes: nodeCount,
      branches: branches.length,
      elapsedMs: Math.round((performance.now() - started) * 10) / 10,
      method: "Modified Nodal Analysis · Backward Euler · Newton/fixed-point MOS/diode/BJT linearisation",
    },
  };
}

function round6(v: number): number {
  return Math.round(v * 1e6) / 1e6;
}
