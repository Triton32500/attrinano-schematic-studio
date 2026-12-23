import type { CompType } from "./types";
import { COMPONENT_DEFS } from "./catalog";

/**
 * Component value and device-model parameters.
 *
 * A component's `value` string is the single source of truth:
 *  - R / C / L: a base value followed by optional `KEY=value` parasitics
 *    (`10k CPAR=1p LSER=2n`).
 *  - MOS / diode / BJT / op-amp: `KEY=value` assignments (`W=10u L=1u VTO=0.4`,
 *    `IS=1e-14 N=1.05 RS=10`, `BF=200`, `A=1e5 RO=75 GBW=1Meg`). Missing keys
 *    fall back to the process/device-model defaults listed below.
 *  - Sources: a DC value or a SPICE waveform function (`SIN(...)`, `PULSE(...)`).
 *    The attribute editor exposes the waveform arguments as separate fields and
 *    writes the canonical SPICE function text back into `value`.
 *
 * `getValueFields` / `setValueField` are the structured-edit API used by the
 * Inspector, the modal attribute editor and deck write-back.
 */

export type FieldGroup = "value" | "waveform" | "sizing" | "model" | "parasitic";

export interface ValueField {
  key: string;
  label: string;
  group: FieldGroup;
  /** Current text stored in the component value (empty means "use default"). */
  value: string;
  /** Example/default shown when `value` is empty. */
  placeholder: string;
  unit?: string;
  hint?: string;
  /** True when leaving the field empty is valid and means "use default". */
  optional: boolean;
  numeric: boolean;
}

interface FieldSpec {
  key: string;
  label: string;
  group: FieldGroup;
  placeholder: string;
  unit?: string;
  hint?: string;
  optional?: boolean;
  numeric?: boolean;
}

/** Numeric fallbacks used by the built-in transient engine and SPICE export. */
export const MODEL_DEFAULTS = {
  NMOS: { VTO: 0.45, KP: 170e-6, LAMBDA: 0.05 },
  PMOS: { VTO: -0.45, KP: 50e-6, LAMBDA: 0.06 },
  D: { IS: 1e-14, N: 1.05, RS: 0 },
  NPN: { BF: 100, IS: 1e-15, BR: 1 },
  PNP: { BF: 60, IS: 1e-15, BR: 1 },
  OPAMP: { A: 1e5, RO: 0, GBW: 0 },
} as const;

/** Human-readable spelling of the generic reference model defaults. */
export const MODEL_DEFAULTS_TEXT = {
  NMOS: { VTO: "0.45", KP: "170u", LAMBDA: "0.05" },
  PMOS: { VTO: "-0.45", KP: "50u", LAMBDA: "0.06" },
  D: { IS: "1e-14", N: "1.05", RS: "0" },
  NPN: { BF: "100", IS: "1e-15", BR: "1" },
  PNP: { BF: "60", IS: "1e-15", BR: "1" },
  OPAMP: { A: "1e5", RO: "0", GBW: "0" },
} as const;

export const OPAMP_DEFAULTS_TEXT = MODEL_DEFAULTS_TEXT.OPAMP;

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

/**
 * Parse a SPICE-style engineering number such as `10k`, `2.5u`, `1e-14`,
 * `100nF`, `1MHz` or `1M`. An upper-case `M` alone means mega (matching the
 * exporter's `spiceNumber` and the field placeholders), while `m` is milli.
 */
export function parseEngineeringNumber(raw: string): number | null {
  const s = (raw ?? "").trim().replace(/[µμ]/g, "u").replace(/Ω|ohms?/gi, "").replace(/\s+/g, "");
  if (!s) return null;
  const m = s.match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)([A-Za-z]*)$/);
  if (!m) return null;
  let v = parseFloat(m[1]);
  const suf = m[2].replace(/(Hz|F|H|V|A|s)$/i, "");
  const low = suf.toLowerCase();
  if (low.startsWith("meg")) v *= 1e6;
  else if (suf === "M") v *= 1e6;
  else if (low.length && SUFFIX[low[0]] !== undefined) v *= SUFFIX[low[0]];
  return Number.isFinite(v) ? v : null;
}

/** Format a number with common engineering prefixes for derived waveform fields. */
export function formatEngineeringNumber(value: number): string {
  if (!Number.isFinite(value)) return "";
  if (value === 0) return "0";
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  if (abs >= 0.01 && abs < 1000) return `${sign}${Number(value.toPrecision(6))}`;
  const prefixes: [number, string][] = [
    [1e9, "g"],
    [1e6, "meg"],
    [1e3, "k"],
    [1, ""],
    [1e-3, "m"],
    [1e-6, "u"],
    [1e-9, "n"],
    [1e-12, "p"],
    [1e-15, "f"],
  ];
  for (const [scale, suf] of prefixes) {
    if (abs >= scale * 0.9999999) {
      return `${sign}${Number((abs / scale).toPrecision(6))}${suf}`;
    }
  }
  return `${sign}${abs.toExponential(4).replace(/e([+-])0*(\d+)/i, "e$1$2")}`;
}

const SOURCE_SCALAR_TYPES: ReadonlySet<CompType> = new Set<CompType>(["V", "I", "BATTERY", "BIAS"]);
const WAVEFORM_KIND: Partial<Record<CompType, "sin" | "pulse">> = {
  VSIN: "sin",
  ISIN: "sin",
  VPULSE: "pulse",
};

const SOURCE_LABELS: Partial<Record<CompType, { label: string; unit: string }>> = {
  V: { label: "DC voltage", unit: "V" },
  I: { label: "DC current", unit: "A" },
  BATTERY: { label: "Battery voltage", unit: "V" },
  BIAS: { label: "Bias current", unit: "A" },
};

const SIN_KEYS = ["OFFSET", "AMP", "FREQ", "DELAY", "THETA", "PHASE"] as const;
const PULSE_KEYS = ["LOW", "HIGH", "DELAY", "RISE", "FALL", "WIDTH", "PERIOD"] as const;

function sinSpecs(type: CompType): FieldSpec[] {
  const unit = type === "ISIN" ? "A" : "V";
  const ampDefault = type === "ISIN" ? "10u" : "1";
  return [
    { key: "OFFSET", label: "DC offset", group: "waveform", placeholder: "0", unit, optional: true },
    { key: "AMP", label: "Amplitude", group: "waveform", placeholder: ampDefault, unit, optional: true },
    { key: "FREQ", label: "Frequency", group: "waveform", placeholder: "1k", unit: "Hz", optional: true },
    { key: "DELAY", label: "Delay (Td)", group: "waveform", placeholder: "0", unit: "s", optional: true },
    { key: "THETA", label: "Damping (Theta)", group: "waveform", placeholder: "0", unit: "1/s", optional: true },
    { key: "PHASE", label: "Phase (Phi)", group: "waveform", placeholder: "0", unit: "°", optional: true },
  ];
}

const PULSE_SPECS: FieldSpec[] = [
  { key: "LOW", label: "Initial level (V1)", group: "waveform", placeholder: "0", unit: "V", optional: true },
  { key: "HIGH", label: "Pulsed level (V2)", group: "waveform", placeholder: "5", unit: "V", optional: true },
  { key: "DELAY", label: "Delay time (Td)", group: "waveform", placeholder: "0", unit: "s", optional: true },
  { key: "RISE", label: "Rise time (Tr)", group: "waveform", placeholder: "0", unit: "s", optional: true },
  { key: "FALL", label: "Fall time (Tf)", group: "waveform", placeholder: "0", unit: "s", optional: true },
  { key: "WIDTH", label: "Pulse width (Pw)", group: "waveform", placeholder: "500u", unit: "s", optional: true },
  { key: "PERIOD", label: "Period (Per)", group: "waveform", placeholder: "1m", unit: "s", optional: true },
];

const PASSIVE_SPECS: Partial<Record<CompType, FieldSpec[]>> = {
  R: [
    {
      key: "VALUE",
      label: "Resistance",
      group: "value",
      placeholder: COMPONENT_DEFS.R.defaultValue,
      unit: "Ω",
      numeric: true,
      hint: "Base resistance. SPICE prefixes: k, meg, m, u, n, p.",
    },
    {
      key: "CPAR",
      label: "Parallel capacitance (Cpar)",
      group: "parasitic",
      placeholder: "0 (none)",
      unit: "F",
      optional: true,
      hint: "Capacitance in parallel with the resistor.",
    },
    {
      key: "LSER",
      label: "Series inductance (Lser)",
      group: "parasitic",
      placeholder: "0 (none)",
      unit: "H",
      optional: true,
      hint: "Inductance in series with the resistor.",
    },
  ],
  C: [
    {
      key: "VALUE",
      label: "Capacitance",
      group: "value",
      placeholder: COMPONENT_DEFS.C.defaultValue,
      unit: "F",
      numeric: true,
      hint: "Base capacitance. SPICE prefixes: k, meg, m, u, n, p.",
    },
    {
      key: "RSER",
      label: "ESR / series R (Rser)",
      group: "parasitic",
      placeholder: "0 (none)",
      unit: "Ω",
      optional: true,
      hint: "Equivalent series resistance.",
    },
    {
      key: "LSER",
      label: "ESL / series L (Lser)",
      group: "parasitic",
      placeholder: "0 (none)",
      unit: "H",
      optional: true,
      hint: "Equivalent series inductance.",
    },
    {
      key: "RPAR",
      label: "Leakage / parallel R (Rpar)",
      group: "parasitic",
      placeholder: "∞ (none)",
      unit: "Ω",
      optional: true,
      hint: "Parallel leakage resistance. Leave empty for none.",
    },
  ],
  L: [
    {
      key: "VALUE",
      label: "Inductance",
      group: "value",
      placeholder: COMPONENT_DEFS.L.defaultValue,
      unit: "H",
      numeric: true,
      hint: "Base inductance. SPICE prefixes: k, meg, m, u, n, p.",
    },
    {
      key: "RSER",
      label: "DCR / series R (Rser)",
      group: "parasitic",
      placeholder: "0 (none)",
      unit: "Ω",
      optional: true,
      hint: "Winding / series resistance.",
    },
    {
      key: "CPAR",
      label: "Parallel capacitance (Cpar)",
      group: "parasitic",
      placeholder: "0 (none)",
      unit: "F",
      optional: true,
      hint: "Capacitance across the inductor.",
    },
    {
      key: "RPAR",
      label: "Parallel loss (Rpar)",
      group: "parasitic",
      placeholder: "∞ (none)",
      unit: "Ω",
      optional: true,
      hint: "Parallel loss resistance. Leave empty for none.",
    },
  ],
};

function specsFor(type: CompType): FieldSpec[] {
  if (PASSIVE_SPECS[type]) return PASSIVE_SPECS[type]!;
  if (SOURCE_SCALAR_TYPES.has(type)) {
    const meta = SOURCE_LABELS[type] ?? { label: "Value", unit: "" };
    return [
      {
        key: "VALUE",
        label: meta.label,
        group: "value",
        placeholder: COMPONENT_DEFS[type].defaultValue,
        unit: meta.unit || undefined,
        numeric: true,
      },
    ];
  }
  if (WAVEFORM_KIND[type] === "sin") return sinSpecs(type);
  if (WAVEFORM_KIND[type] === "pulse") return PULSE_SPECS;

  const modelHint = "Applies to the built-in reference model unless the deck supplies its own .model card.";
  switch (type) {
    case "NMOS":
    case "PMOS": {
      const d = MODEL_DEFAULTS_TEXT[type];
      return [
        {
          key: "W",
          label: "Width (W)",
          group: "sizing",
          placeholder: "10u",
          unit: "m",
          optional: true,
          hint: "Gate width; empty uses the process default sizing.",
        },
        {
          key: "L",
          label: "Length (L)",
          group: "sizing",
          placeholder: "1u",
          unit: "m",
          optional: true,
          hint: "Gate length; empty uses the process default sizing.",
        },
        { key: "M", label: "Multiplier (M)", group: "sizing", placeholder: "1", unit: "×", optional: true, hint: "Parallel device count." },
        { key: "VTO", label: "Threshold voltage (VTO)", group: "model", placeholder: d.VTO, unit: "V", optional: true, hint: `Level-1 threshold; ${modelHint}` },
        { key: "KP", label: "Transconductance (KP)", group: "model", placeholder: d.KP, unit: "A/V²", optional: true, hint: `Process transconductance; ${modelHint}` },
        { key: "LAMBDA", label: "Channel modulation (LAMBDA)", group: "model", placeholder: d.LAMBDA, unit: "1/V", optional: true, hint: `Channel-length modulation; ${modelHint}` },
      ];
    }
    case "D": {
      const d = MODEL_DEFAULTS_TEXT.D;
      return [
        { key: "IS", label: "Saturation current (IS)", group: "model", placeholder: d.IS, unit: "A", optional: true, hint: `Diode saturation current; ${modelHint}` },
        { key: "N", label: "Ideality factor (N)", group: "model", placeholder: d.N, optional: true, hint: `Emission coefficient; ${modelHint}` },
        { key: "RS", label: "Series resistance (RS)", group: "model", placeholder: d.RS, unit: "Ω", optional: true, hint: "Ohmic series resistance." },
      ];
    }
    case "NPN":
    case "PNP": {
      const d = MODEL_DEFAULTS_TEXT[type];
      return [
        { key: "BF", label: "Forward beta (BF)", group: "model", placeholder: d.BF, optional: true, hint: `Forward current gain; ${modelHint}` },
        { key: "IS", label: "Saturation current (IS)", group: "model", placeholder: d.IS, unit: "A", optional: true, hint: `Transport saturation current; ${modelHint}` },
        { key: "BR", label: "Reverse beta (BR)", group: "model", placeholder: d.BR, optional: true, hint: "Reverse current gain." },
      ];
    }
    case "OPAMP": {
      const d = MODEL_DEFAULTS_TEXT.OPAMP;
      return [
        { key: "A", label: "Open-loop gain (A)", group: "model", placeholder: d.A, unit: "V/V", optional: true, hint: "DC open-loop voltage gain." },
        { key: "RO", label: "Output resistance (RO)", group: "model", placeholder: "0 (ideal)", unit: "Ω", optional: true, hint: "Series output resistance; 0 is ideal." },
        {
          key: "GBW",
          label: "Gain-bandwidth (GBW)",
          group: "model",
          placeholder: "0 (no pole)",
          unit: "Hz",
          optional: true,
          hint: "Unity-gain frequency of one dominant pole; 0 keeps the response frequency-independent.",
        },
      ];
    }
    default:
      return [];
  }
}

/** Whether a component type exposes structured value/model attributes. */
export function hasAttributeFields(type: CompType): boolean {
  return specsFor(type).length > 0;
}

function isSourceType(type: CompType): boolean {
  return SOURCE_SCALAR_TYPES.has(type) || WAVEFORM_KIND[type] !== undefined;
}

export interface ParsedElementValue {
  /** Base scalar value for R/C/L and sources; empty for assignment-only devices. */
  base: string;
  /** Upper-case `KEY` → raw value assignments. */
  params: Record<string, string>;
}

function parseAssignments(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([A-Za-z][A-Za-z0-9_]*)\s*=\s*([^\s,;]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) out[m[1].toUpperCase()] = m[2];
  return out;
}

function normalizeAliases(type: CompType, params: Record<string, string>): void {
  if (type === "NMOS" || type === "PMOS") {
    if (params.MULT !== undefined) {
      if (params.M === undefined) params.M = params.MULT;
      delete params.MULT;
    }
  }
  if (type === "OPAMP") {
    if (params.GAIN !== undefined) {
      if (params.A === undefined) params.A = params.GAIN;
      delete params.GAIN;
    }
  }
  if (type === "R") {
    if (params.CP !== undefined) {
      if (params.CPAR === undefined) params.CPAR = params.CP;
      delete params.CP;
    }
    if (params.LS !== undefined) {
      if (params.LSER === undefined) params.LSER = params.LS;
      delete params.LS;
    }
  }
  if (type === "C") {
    if (params.ESR !== undefined) {
      if (params.RSER === undefined) params.RSER = params.ESR;
      delete params.ESR;
    }
    if (params.ESL !== undefined) {
      if (params.LSER === undefined) params.LSER = params.ESL;
      delete params.ESL;
    }
    if (params.RP !== undefined) {
      if (params.RPAR === undefined) params.RPAR = params.RP;
      delete params.RP;
    }
  }
  if (type === "L") {
    if (params.DCR !== undefined) {
      if (params.RSER === undefined) params.RSER = params.DCR;
      delete params.DCR;
    }
    if (params.CP !== undefined) {
      if (params.CPAR === undefined) params.CPAR = params.CP;
      delete params.CP;
    }
    if (params.RP !== undefined) {
      if (params.RPAR === undefined) params.RPAR = params.RP;
      delete params.RP;
    }
  }
}

/** Split a component value string into its base scalar and parameter assignments. */
export function parseValue(type: CompType, raw: string): ParsedElementValue {
  const text = (raw ?? "").trim();
  if (!text) return { base: "", params: {} };
  if (type === "R" || type === "C" || type === "L") {
    const m = /(?:^|\s)([A-Za-z][A-Za-z0-9_]*)\s*=/.exec(text);
    if (!m) return { base: text, params: {} };
    let keyIndex = m.index;
    if (/\s/.test(text[keyIndex])) keyIndex++;
    const base = text.slice(0, keyIndex).trim();
    const params = parseAssignments(text.slice(keyIndex));
    normalizeAliases(type, params);
    return { base, params };
  }
  if (isSourceType(type)) return { base: text, params: {} };
  const params = parseAssignments(text);
  normalizeAliases(type, params);
  if (Object.keys(params).length === 0) {
    if (type === "NMOS" || type === "PMOS") {
      const x = text.match(/^x(\d+)$/i);
      if (x) params.M = x[1];
    } else if (type === "OPAMP" && parseEngineeringNumber(text) !== null) {
      params.A = text;
    }
  }
  return { base: "", params };
}

/** Serialise a base scalar and parameter assignments into canonical value text. */
export function formatValue(type: CompType, base: string, params: Record<string, string>): string {
  const normalized: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && String(v).trim() !== "") normalized[k.toUpperCase()] = String(v).trim();
  }
  if (isSourceType(type)) return base.trim();
  const specs = specsFor(type);
  const seen = new Set<string>();
  const parts: string[] = [];
  if (type === "R" || type === "C" || type === "L") parts.push(base.trim());
  for (const spec of specs) {
    if (spec.key === "VALUE") continue;
    const v = normalized[spec.key];
    if (v !== undefined) {
      parts.push(`${spec.key}=${v}`);
      seen.add(spec.key);
    }
  }
  for (const [k, v] of Object.entries(normalized)) {
    if (seen.has(k) || k === "VALUE") continue;
    parts.push(`${k}=${v}`);
  }
  return parts.filter(Boolean).join(" ");
}

/* ------------------------------ waveform forms ----------------------------- */

function splitArgs(inner: string): string[] {
  return inner.split(/[\s,]+/).filter(Boolean);
}

function readWaveformArgs(raw: string, head: "sin" | "pulse"): string[] | null {
  const m = (raw ?? "").trim().match(new RegExp(`^${head}\\s*\\(([^)]*)\\)`, "i"));
  if (!m) return null;
  return splitArgs(m[1]);
}

function sinFieldValues(text: string): Record<string, string> | null {
  const args = readWaveformArgs(text, "sin");
  if (!args) return null;
  const out: Record<string, string> = {};
  SIN_KEYS.forEach((key, i) => {
    out[key] = args[i] ?? "";
  });
  return out;
}

function pulseFieldValues(text: string): Record<string, string> | null {
  const args = readWaveformArgs(text, "pulse");
  if (!args) return null;
  if (args.length <= 3 && !args.some((a) => a.includes("="))) {
    const low = args[0] ?? "0";
    const high = args[1] ?? "5";
    const freqRaw = args[2] && !args[2].includes("=") ? args[2] : "1k";
    const freq = parseEngineeringNumber(freqRaw) ?? 1000;
    const period = 1 / Math.max(Math.abs(freq), 1e-9);
    return {
      LOW: low,
      HIGH: high,
      DELAY: "0",
      RISE: "0",
      FALL: "0",
      WIDTH: formatEngineeringNumber(period / 2),
      PERIOD: formatEngineeringNumber(period),
    };
  }
  const periodNum = parseEngineeringNumber(args[6] ?? "") ?? 1e-3;
  const period = Math.max(1e-12, periodNum);
  return {
    LOW: args[0] ?? "0",
    HIGH: args[1] ?? "5",
    DELAY: args[2] ?? "0",
    RISE: args[3] ?? formatEngineeringNumber(period / 1e4),
    FALL: args[4] ?? formatEngineeringNumber(period / 1e4),
    WIDTH: args[5] ?? formatEngineeringNumber(period / 2),
    PERIOD: args[6] ?? formatEngineeringNumber(period),
  };
}

/* ------------------------------ field editing ------------------------------ */

/** Ordered structured fields for a component's value and model parameters. */
export function getValueFields(type: CompType, raw: string): ValueField[] {
  const specs = specsFor(type);
  if (specs.length === 0) return [];

  const kind = WAVEFORM_KIND[type];
  if (kind) {
    const fallback = COMPONENT_DEFS[type].defaultValue || "";
    const text = (raw ?? "").trim() || fallback;
    const values = kind === "sin" ? sinFieldValues(text) : pulseFieldValues(text);
    if (!values) {
      return [
        {
          key: "RAW",
          label: "SPICE value",
          group: "value",
          value: text,
          placeholder: fallback,
          optional: false,
          numeric: false,
          hint: "Unrecognised waveform text — edit it directly or enter SIN(...) / PULSE(...).",
        },
      ];
    }
    return specs.map((s) => ({
      key: s.key,
      label: s.label,
      group: s.group,
      value: values[s.key] ?? "",
      placeholder: s.placeholder,
      unit: s.unit,
      hint: s.hint,
      optional: s.optional ?? true,
      numeric: s.numeric ?? true,
    }));
  }

  if (SOURCE_SCALAR_TYPES.has(type)) {
    const spec = specs[0];
    return [
      {
        key: spec.key,
        label: spec.label,
        group: spec.group,
        value: (raw ?? "").trim(),
        placeholder: spec.placeholder,
        unit: spec.unit,
        hint: spec.hint,
        optional: false,
        numeric: true,
      },
    ];
  }

  const { base, params } = parseValue(type, raw);
  return specs.map((s) => ({
    key: s.key,
    label: s.label,
    group: s.group,
    value: s.key === "VALUE" ? base : params[s.key] ?? "",
    placeholder: s.placeholder,
    unit: s.unit,
    hint: s.hint,
    optional: s.optional ?? false,
    numeric: s.numeric ?? true,
  }));
}

/** Update one structured field and return the new canonical component value string. */
export function setValueField(type: CompType, raw: string, key: string, next: string): string {
  const trimmed = next.trim();
  const kind = WAVEFORM_KIND[type];
  if (kind) {
    const fields = getValueFields(type, raw);
    if (fields.length === 1 && fields[0].key === "RAW") return trimmed;
    const map: Record<string, string> = {};
    for (const f of fields) map[f.key] = f.value;
    if (!(key in map)) return raw;
    map[key] = trimmed;
    if (kind === "sin") {
      const required = SIN_KEYS.slice(0, 3).map((k) => {
        const spec = specsFor(type).find((s) => s.key === k);
        return map[k] || spec?.placeholder || "0";
      });
      const optional = SIN_KEYS.slice(3);
      let last = -1;
      optional.forEach((k, i) => {
        if (map[k]) last = i;
      });
      const tail = last >= 0 ? optional.slice(0, last + 1).map((k) => map[k] || "0") : [];
      return `SIN(${[...required, ...tail].join(" ")})`;
    }
    const specs = specsFor(type);
    const args = PULSE_KEYS.map((k) => map[k] || specs.find((s) => s.key === k)?.placeholder || "0");
    return `PULSE(${args.join(" ")})`;
  }

  if (SOURCE_SCALAR_TYPES.has(type)) {
    return key === "VALUE" ? trimmed : raw;
  }

  const parsed = parseValue(type, raw);
  const params = { ...parsed.params };
  let base = parsed.base;
  if (key === "VALUE") {
    base = trimmed;
  } else if (trimmed === "") {
    delete params[key];
  } else {
    params[key] = trimmed;
  }
  return formatValue(type, base, params);
}

/** True when any device-model field is explicitly overridden away from its default. */
export function hasModelOverrides(type: CompType, raw: string): boolean {
  const modelKeys = specsFor(type)
    .filter((s) => s.group === "model")
    .map((s) => s.key);
  if (modelKeys.length === 0) return false;
  const defaults = (MODEL_DEFAULTS as Record<string, Record<string, number>>)[type];
  const { params } = parseValue(type, raw);
  for (const key of modelKeys) {
    const value = params[key]?.trim();
    if (!value) continue;
    if (defaults && key in defaults) {
      const n = parseEngineeringNumber(value);
      const d = defaults[key];
      if (n !== null && Math.abs(n - d) <= Math.max(1e-18, Math.abs(d) * 1e-9)) continue;
    }
    return true;
  }
  return false;
}

/** Clear all explicit device-model fields while keeping sizing/value/parasitics. */
export function resetModelFields(type: CompType, raw: string): string {
  const modelKeys = new Set(
    specsFor(type)
      .filter((s) => s.group === "model")
      .map((s) => s.key)
  );
  if (modelKeys.size === 0) return raw;
  const parsed = parseValue(type, raw);
  const params = { ...parsed.params };
  for (const key of modelKeys) delete params[key];
  return formatValue(type, parsed.base, params);
}
