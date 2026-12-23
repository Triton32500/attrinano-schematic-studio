import { formatValue, parseValue } from "../model/params";
import type { ComponentInstance, Schematic } from "../model/types";

/**
 * Editing a displayed deck directly.
 *
 * `applyDeckValues` maps element values from a flat SPICE deck (SPICE or
 * subcircuit format) back onto the matching schematic components, so the
 * canvas, the generated netlist and the simulation stay in sync. Lines that
 * have no schematic counterpart are reported, never silently dropped.
 */

export interface DeckApplyResult {
  schematic: Schematic;
  /** Components whose value changed, with the new value text. */
  applied: { name: string; value: string }[];
  /** Components found in the deck whose value already matched. */
  unchanged: string[];
  /** Elements present in the deck with no matching schematic component. */
  unmatched: string[];
  /** Number of electrical element lines read from the deck. */
  elementCount: number;
}

interface DeckLine {
  name: string;
  tokens: string[];
}

function joinDeckLines(text: string): string[] {
  const joined: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("+") && joined.length) joined[joined.length - 1] += " " + line.slice(1).trim();
    else joined.push(line);
  }
  return joined;
}

function stripComment(line: string): string {
  const semi = line.indexOf(";");
  return (semi >= 0 ? line.slice(0, semi) : line).trim();
}

/** Parse element lines, skipping comments, directives and the exported op-amp macro. */
function parseDeck(text: string): { lines: Map<string, DeckLine>; opampGain: string | null; elementCount: number } {
  const lines = new Map<string, DeckLine>();
  let opampGain: string | null = null;
  let elementCount = 0;
  let inOpampMacro = false;
  let inDirective = false;

  for (const raw of joinDeckLines(text)) {
    const line = stripComment(raw);
    if (!line || line.startsWith("*")) continue;
    const low = line.toLowerCase();

    if (low.startsWith(".ends")) {
      inOpampMacro = false;
      inDirective = false;
      continue;
    }
    if (low.startsWith(".subckt")) {
      inOpampMacro = /\ban_opamp\b/i.test(line);
      inDirective = false;
      continue;
    }
    if (low.startsWith(".end")) {
      inDirective = false;
      continue;
    }
    if (inOpampMacro) {
      const tokens = line.split(/\s+/);
      if (/^e\S*/i.test(tokens[0] || "") && tokens.length >= 6 && !opampGain) opampGain = tokens[5];
      continue;
    }
    if (low.startsWith(".")) {
      inDirective = low.startsWith(".control");
      continue;
    }
    if (inDirective) continue;

    const tokens = line.split(/\s+/);
    const name = tokens[0];
    if (!name) continue;
    lines.set(name.toUpperCase(), { name, tokens });
    elementCount++;
  }
  return { lines, opampGain, elementCount };
}

/**
 * Element name the exporter assigns to a component. Mirrors the naming rules
 * in `spiceExport.ts` so `R1`, `RD`, `VIN`, `M1`, `XQ1` and `XU1` all resolve.
 */
export function deckNameFor(c: ComponentInstance): string | null {
  const name = (c.name || "").trim();
  const prefixed = (letter: string, fallback: string): string => {
    if (!name) return fallback;
    return name[0]?.toUpperCase() === letter ? name : letter + name;
  };
  switch (c.type) {
    case "R":
      return prefixed("R", "R");
    case "C":
      return prefixed("C", "C");
    case "L":
      return prefixed("L", "L");
    case "D":
      return prefixed("D", "D");
    case "V":
    case "VSIN":
    case "VPULSE":
    case "BATTERY":
      return prefixed("V", "V");
    case "I":
    case "ISIN":
    case "BIAS":
      return prefixed("I", "I");
    case "NMOS":
    case "PMOS":
    case "NPN":
    case "PNP":
    case "OPAMP":
      return name ? `X${name.replace(/^X/i, "")}` : null;
    default:
      return null;
  }
}

/** Extract the editable component value from one element line, or null when the line carries none. */
function valueFromLine(c: ComponentInstance, line: DeckLine, opampGain: string | null): string | null {
  const t = line.tokens;
  switch (c.type) {
    case "R":
    case "C":
    case "L": {
      if (!t[3]) return null;
      const parsed = parseValue(c.type, t.slice(3).join(" "));
      return formatValue(c.type, parsed.base, parsed.params);
    }
    case "V":
    case "VSIN":
    case "VPULSE":
    case "BATTERY":
    case "I":
    case "ISIN":
    case "BIAS": {
      const rest = t.slice(3);
      if (!rest.length) return null;
      if (rest[0].toLowerCase() === "dc") return rest[1] ?? null;
      return rest.join(" ");
    }
    case "NMOS":
    case "PMOS": {
      const parsed = parseValue(c.type, t.slice(6).join(" "));
      const p = parsed.params;
      if (!p.W || !p.L) return null;
      const out: Record<string, string> = { W: p.W, L: p.L };
      if (p.M && p.M !== "1") out.M = p.M;
      for (const key of ["VTO", "KP", "LAMBDA"]) if (p[key]) out[key] = p[key];
      return formatValue(c.type, "", out);
    }
    case "D": {
      const hasModel = !!t[3] && !t[3].includes("=");
      const parsed = parseValue("D", t.slice(hasModel ? 4 : 3).join(" "));
      return formatValue("D", "", parsed.params);
    }
    case "NPN":
    case "PNP": {
      const parsed = parseValue(c.type, t.slice(5).join(" "));
      return formatValue(c.type, "", parsed.params);
    }
    case "OPAMP": {
      const parsed = parseValue("OPAMP", t.slice(5).join(" "));
      const p = parsed.params;
      const out: Record<string, string> = {};
      const g = p.A ?? opampGain;
      if (g) out.A = g;
      if (p.RO) out.RO = p.RO;
      if (p.GBW) out.GBW = p.GBW;
      return Object.keys(out).length ? formatValue("OPAMP", "", out) : null;
    }
    default:
      return null;
  }
}

/** Apply element values from an edited SPICE deck back onto the schematic. */
export function applyDeckValues(sch: Schematic, text: string): DeckApplyResult {
  const { lines, opampGain, elementCount } = parseDeck(text);
  const matched = new Set<string>();
  const applied: { name: string; value: string }[] = [];
  const unchanged: string[] = [];

  const components = sch.components.map((c) => {
    const deckName = deckNameFor(c);
    if (!deckName) return c;
    const key = deckName.toUpperCase();
    const line = lines.get(key);
    if (!line) return c;
    matched.add(key);
    const value = valueFromLine(c, line, opampGain);
    if (value === null) return c;
    // The exporter upper-cases waveform text (SIN(0 1 1K)); treat that as unchanged
    // so an untouched deck never rewrites a schematic value just to change its case.
    if (value === c.value || value.trim().toLowerCase() === c.value.trim().toLowerCase()) {
      unchanged.push(c.name || c.type);
      return c;
    }
    applied.push({ name: c.name || c.type, value });
    return { ...c, value };
  });

  const unmatched = Array.from(lines.keys()).filter((k) => !matched.has(k));
  return {
    schematic: applied.length ? { ...sch, components } : sch,
    applied,
    unchanged,
    unmatched,
    elementCount,
  };
}
