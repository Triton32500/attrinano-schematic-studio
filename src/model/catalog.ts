import { CategoryId, CompType, ComponentDef, ComponentInstance, Point } from "./types";

/** Logical snap grid in schematic units. */
export const GRID = 10;
/** Visual dot spacing. */
export const DOT_GRID = 20;

export const CATEGORIES: { id: CategoryId; label: string }[] = [
  { id: "transistors", label: "Transistors" },
  { id: "passives", label: "Passives" },
  { id: "amplifiers", label: "Amplifiers" },
  { id: "power", label: "Power and Ports" },
  { id: "sources", label: "Sources" },
];

export const COMPONENT_DEFS: Record<CompType, ComponentDef> = {
  NMOS: {
    type: "NMOS",
    label: "NMOS",
    category: "transistors",
    pins: [
      { name: "D", dx: 30, dy: -50 },
      { name: "G", dx: -50, dy: 0 },
      { name: "S", dx: 30, dy: 50 },
    ],
    width: 76,
    height: 100,
    defaultValue: "W=10u L=1u",
    refPrefix: "M",
    hint: "N-channel MOSFET (4-terminal device, bulk tied to VSS)",
  },
  PMOS: {
    type: "PMOS",
    label: "PMOS",
    category: "transistors",
    pins: [
      { name: "D", dx: 30, dy: -50 },
      { name: "G", dx: -50, dy: 0 },
      { name: "S", dx: 30, dy: 50 },
    ],
    width: 76,
    height: 100,
    defaultValue: "W=10u L=1u",
    refPrefix: "M",
    hint: "P-channel MOSFET (4-terminal device, bulk tied to VDD)",
  },
  NPN: {
    type: "NPN",
    label: "NPN",
    category: "transistors",
    pins: [
      { name: "C", dx: 20, dy: -50 },
      { name: "B", dx: -50, dy: 0 },
      { name: "E", dx: 20, dy: 50 },
    ],
    width: 76,
    height: 100,
    defaultValue: "",
    refPrefix: "Q",
    hint: "NPN bipolar junction transistor",
  },
  PNP: {
    type: "PNP",
    label: "PNP",
    category: "transistors",
    pins: [
      { name: "C", dx: 20, dy: -50 },
      { name: "B", dx: -50, dy: 0 },
      { name: "E", dx: 20, dy: 50 },
    ],
    width: 76,
    height: 100,
    defaultValue: "",
    refPrefix: "Q",
    hint: "PNP bipolar junction transistor",
  },
  R: {
    type: "R",
    label: "Res",
    category: "passives",
    pins: [
      { name: "1", dx: -40, dy: 0 },
      { name: "2", dx: 40, dy: 0 },
    ],
    width: 80,
    height: 24,
    defaultValue: "10k",
    refPrefix: "R",
    hint: "Ideal resistor",
  },
  C: {
    type: "C",
    label: "Cap",
    category: "passives",
    pins: [
      { name: "1", dx: -40, dy: 0 },
      { name: "2", dx: 40, dy: 0 },
    ],
    width: 80,
    height: 28,
    defaultValue: "100n",
    refPrefix: "C",
    hint: "Ideal capacitor",
  },
  L: {
    type: "L",
    label: "Ind",
    category: "passives",
    pins: [
      { name: "1", dx: -40, dy: 0 },
      { name: "2", dx: 40, dy: 0 },
    ],
    width: 80,
    height: 28,
    defaultValue: "1u",
    refPrefix: "L",
    hint: "Ideal inductor",
  },
  D: {
    type: "D",
    label: "Diode",
    category: "passives",
    pins: [
      { name: "A", dx: -40, dy: 0 },
      { name: "K", dx: 40, dy: 0 },
    ],
    width: 80,
    height: 28,
    defaultValue: "",
    refPrefix: "D",
    hint: "PN junction diode",
  },
  OPAMP: {
    type: "OPAMP",
    label: "Op-Amp",
    category: "amplifiers",
    pins: [
      { name: "IN+", dx: -40, dy: 20 },
      { name: "IN-", dx: -40, dy: -20 },
      { name: "OUT", dx: 40, dy: 0 },
    ],
    width: 80,
    height: 64,
    defaultValue: "A=1e5",
    refPrefix: "U",
    hint: "Ideal voltage-controlled voltage source",
  },
  VDD: {
    type: "VDD",
    label: "VDD",
    category: "power",
    pins: [{ name: "VDD", dx: 0, dy: 0 }],
    width: 44,
    height: 30,
    defaultValue: "",
    refPrefix: "",
    hint: "Positive supply rail",
  },
  VSS: {
    type: "VSS",
    label: "VSS Rail",
    category: "power",
    pins: [{ name: "VSS", dx: 0, dy: 0 }],
    width: 44,
    height: 30,
    defaultValue: "",
    refPrefix: "",
    hint: "Negative supply rail",
  },
  GND: {
    type: "GND",
    label: "Ground",
    category: "power",
    pins: [{ name: "0", dx: 0, dy: 0 }],
    width: 32,
    height: 30,
    defaultValue: "",
    refPrefix: "",
    hint: "Ground reference (net 0)",
  },
  NOCONN: {
    type: "NOCONN",
    label: "NoConn",
    category: "power",
    pins: [{ name: "NC", dx: 0, dy: 0 }],
    width: 24,
    height: 24,
    defaultValue: "",
    refPrefix: "",
    hint: "No-connect marker",
  },
  BATTERY: {
    type: "BATTERY",
    label: "Battery",
    category: "power",
    pins: [
      { name: "+", dx: 0, dy: -50 },
      { name: "-", dx: 0, dy: 50 },
    ],
    width: 44,
    height: 100,
    defaultValue: "9",
    refPrefix: "BT",
    hint: "DC battery source",
  },
  BIAS: {
    type: "BIAS",
    label: "Bias",
    category: "power",
    pins: [{ name: "B", dx: 0, dy: 0 }],
    width: 40,
    height: 40,
    defaultValue: "10u",
    refPrefix: "IB",
    hint: "Bias current sink to ground",
  },
  PIN: {
    type: "PIN",
    label: "Pin",
    category: "power",
    pins: [{ name: "P", dx: 0, dy: 0 }],
    width: 24,
    height: 24,
    defaultValue: "",
    refPrefix: "P",
    hint: "Circuit terminal",
  },
  PORT: {
    type: "PORT",
    label: "Port",
    category: "power",
    pins: [{ name: "P", dx: 0, dy: 0 }],
    width: 46,
    height: 22,
    defaultValue: "",
    refPrefix: "PORT",
    hint: "Named signal port",
  },
  V: {
    type: "V",
    label: "V DC",
    category: "sources",
    pins: [
      { name: "+", dx: 0, dy: -50 },
      { name: "-", dx: 0, dy: 50 },
    ],
    width: 44,
    height: 100,
    defaultValue: "5",
    refPrefix: "V",
    hint: "Independent DC voltage source",
  },
  I: {
    type: "I",
    label: "I DC",
    category: "sources",
    pins: [
      { name: "+", dx: 0, dy: -50 },
      { name: "-", dx: 0, dy: 50 },
    ],
    width: 44,
    height: 100,
    defaultValue: "10u",
    refPrefix: "I",
    hint: "Independent DC current source",
  },
  VSIN: {
    type: "VSIN",
    label: "V Sine",
    category: "sources",
    pins: [
      { name: "+", dx: 0, dy: -50 },
      { name: "-", dx: 0, dy: 50 },
    ],
    width: 44,
    height: 100,
    defaultValue: "SIN(0 1 1k)",
    refPrefix: "V",
    hint: "Sinusoidal voltage source: SIN(offset amplitude frequency)",
  },
  VPULSE: {
    type: "VPULSE",
    label: "V Pulse",
    category: "sources",
    pins: [
      { name: "+", dx: 0, dy: -50 },
      { name: "-", dx: 0, dy: 50 },
    ],
    width: 44,
    height: 100,
    defaultValue: "PULSE(0 5 1k)",
    refPrefix: "V",
    hint: "Square-wave voltage source: PULSE(low high frequency)",
  },
  ISIN: {
    type: "ISIN",
    label: "I Sine",
    category: "sources",
    pins: [
      { name: "+", dx: 0, dy: -50 },
      { name: "-", dx: 0, dy: 50 },
    ],
    width: 44,
    height: 100,
    defaultValue: "SIN(0 10u 1k)",
    refPrefix: "I",
    hint: "Sinusoidal current source: SIN(offset amplitude frequency)",
  },
};

export const COMP_TYPES = Object.keys(COMPONENT_DEFS) as CompType[];

export function getDef(type: CompType): ComponentDef {
  return COMPONENT_DEFS[type];
}

/** Rotate a local point clockwise by r quarter turns. */
export function rotatePoint(p: Point, r: number): Point {
  let { x, y } = p;
  const turns = ((r % 4) + 4) % 4;
  for (let i = 0; i < turns; i++) {
    const nx = y;
    const ny = -x;
    x = nx;
    y = ny;
  }
  return { x, y };
}

export function getPinPositions(c: ComponentInstance): { name: string; pos: Point }[] {
  const def = COMPONENT_DEFS[c.type];
  return def.pins.map((pd) => {
    const rp = rotatePoint({ x: pd.dx, y: pd.dy }, c.rotation);
    return { name: pd.name, pos: { x: c.x + rp.x, y: c.y + rp.y } };
  });
}

export function getPinAt(
  components: ComponentInstance[],
  x: number,
  y: number,
  tol = 8
): { compId: string; pinName: string; pos: Point } | null {
  for (const c of components) {
    for (const p of getPinPositions(c)) {
      if (Math.hypot(p.pos.x - x, p.pos.y - y) <= tol) {
        return { compId: c.id, pinName: p.name, pos: p.pos };
      }
    }
  }
  return null;
}

export function snapValue(v: number): number {
  return Math.round(v / GRID) * GRID;
}

export function snapPoint(p: Point): Point {
  return { x: snapValue(p.x), y: snapValue(p.y) };
}

let idCounter = 1;
export function newId(prefix = "n"): string {
  return `${prefix}${Date.now().toString(36)}${(idCounter++).toString(36)}`;
}

/** Generate the next reference designator for a component type (R1, R2, ...). */
export function nextRefName(components: ComponentInstance[], type: CompType): string {
  const def = COMPONENT_DEFS[type];
  if (!def.refPrefix) return "";
  if (type === "OPAMP") return "U" + (countPrefix(components, "U") + 1);
  const rx = new RegExp(`^${def.refPrefix}(\\d+)$`);
  let max = 0;
  for (const c of components) {
    const m = c.name.match(rx);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${def.refPrefix}${max + 1}`;
}

function countPrefix(components: ComponentInstance[], prefix: string): number {
  return components.filter((c) => c.name.startsWith(prefix)).length;
}

export function makeComponent(type: CompType, x: number, y: number, components: ComponentInstance[]): ComponentInstance {
  const def = COMPONENT_DEFS[type];
  let name = nextRefName(components, type);
  if (type === "PORT" || type === "PIN") name = name || def.refPrefix;
  return {
    id: newId(type === "PORT" ? "P" : "C"),
    type,
    x: snapValue(x),
    y: snapValue(y),
    rotation: 0,
    value: def.defaultValue,
    name,
  };
}

/**
 * Component types whose `value` field maps onto an exported netlist parameter.
 * Shared by the Inspector, the Netlist value table, and the on-canvas quick
 * editor so the three surfaces agree on what is editable.
 */
export const VALUE_TYPES: ReadonlySet<CompType> = new Set<CompType>([
  "R",
  "C",
  "L",
  "D",
  "NPN",
  "PNP",
  "V",
  "I",
  "VSIN",
  "VPULSE",
  "ISIN",
  "BATTERY",
  "BIAS",
  "NMOS",
  "PMOS",
  "OPAMP",
]);

export function hasEditableValue(type: CompType): boolean {
  return VALUE_TYPES.has(type);
}

/** Example/placeholder value shown in inline value editors for a component type. */
export function valuePlaceholder(type: CompType): string {
  if (type === "NMOS" || type === "PMOS") return "W=10u L=1u";
  if (type === "OPAMP") return "A=1e5";
  if (type === "D") return "IS=1e-14 N=1.05";
  if (type === "NPN") return "BF=100 IS=1e-15";
  if (type === "PNP") return "BF=60 IS=1e-15";
  if (type === "R" || type === "C" || type === "L") return `${COMPONENT_DEFS[type].defaultValue}`;
  return COMPONENT_DEFS[type].defaultValue || "—";
}
