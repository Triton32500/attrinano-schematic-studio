export type Point = { x: number; y: number };

export type CompType =
  | "R"
  | "C"
  | "L"
  | "D"
  | "V"
  | "I"
  | "VSIN"
  | "VPULSE"
  | "ISIN"
  | "GND"
  | "VDD"
  | "VSS"
  | "NOCONN"
  | "BATTERY"
  | "BIAS"
  | "PIN"
  | "PORT"
  | "NMOS"
  | "PMOS"
  | "NPN"
  | "PNP"
  | "OPAMP";

export type CategoryId = "transistors" | "passives" | "power" | "sources" | "amplifiers";

export interface PinDef {
  name: string;
  dx: number;
  dy: number;
}

export interface ComponentDef {
  type: CompType;
  label: string;
  category: CategoryId;
  pins: PinDef[];
  /** nominal body extents around the origin, used for hit testing / label placement */
  width: number;
  height: number;
  defaultValue: string;
  refPrefix: string;
  hint?: string;
}

export interface ComponentInstance {
  id: string;
  type: CompType;
  x: number;
  y: number;
  /** quarter turns clockwise */
  rotation: number;
  value: string;
  /** display reference designator, e.g. R1 / M5 / VDD */
  name: string;
}

export interface Wire {
  id: string;
  points: Point[];
}

export interface TextNote {
  id: string;
  x: number;
  y: number;
  text: string;
}

export interface Schematic {
  components: ComponentInstance[];
  wires: Wire[];
  texts: TextNote[];
}

export type Tool =
  | { kind: "select" }
  | { kind: "wire" }
  | { kind: "text" }
  | { kind: "place"; compType: CompType };

export interface Viewport {
  panX: number;
  panY: number;
  zoom: number;
}

export type Selection = { kind: "component" | "wire" | "text"; id: string } | null;

export interface Formula {
  label: string;
  expr: string;
}

export interface Breakdown {
  overview: string;
  principle: string[];
  equations: Formula[];
  useCases: string[];
  drawbacks: string[];
  designTips: string[];
}

export type ProcessId = "sky130" | "sg13g2" | "generic";
export type FormatId = "spice" | "subckt" | "spectre";

export interface ProcessInfo {
  id: ProcessId;
  label: string;
  foundry: string;
  nmosModel: string;
  pmosModel: string;
  diodeModel: string;
  npnModel: string;
  pnpModel: string;
  header: string[];
  defaultSizing: string;
}

export interface ExampleCircuit {
  id: string;
  title: string;
  category: string;
  tagline: string;
  description: string;
  schematic: Schematic;
  breakdown: Breakdown;
  /** Suggested transient testbench settings when the example is opened. */
  sim?: { step: string; stop: string };
  repoLink?: string;
  repoLabel?: string;
}

export interface CircuitDocument {
  id: string;
  name: string;
  schematic: Schematic;
  process: ProcessId;
  format: FormatId;
  description: string;
  exampleId?: string;
  /** design-block library id when the document was opened from a block */
  blockId?: string;
  savedAt?: number;
}

export interface PublishedCircuit {
  id: string;
  schemaVersion: 1;
  title: string;
  author: string;
  description: string;
  process: ProcessId;
  schematic: Schematic;
  publishedAt: number;
}
