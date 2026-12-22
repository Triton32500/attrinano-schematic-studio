import { COMPONENT_DEFS } from "../model/catalog";
import { ComponentInstance, FormatId, ProcessId, ProcessInfo, Schematic } from "../model/types";
import { extractNets, NetMap, sanitizeNetName } from "./netExtraction";

export const PROCESSES: Record<ProcessId, ProcessInfo> = {
  sky130: {
    id: "sky130",
    label: "SKY130",
    foundry: "SkyWater 130 nm",
    nmosModel: "sky130_fd_pr__nfet_01v8",
    pmosModel: "sky130_fd_pr__pfet_01v8",
    diodeModel: "sky130_fd_pr__diode_pw2nd_05v5",
    npnModel: "sky130_fd_pr__npn_05v5_W1p00L1p00",
    pnpModel: "sky130_fd_pr__pnp_05v5_W0p68L0p68",
    header: [".lib sky130.lib.spice tt"],
    defaultSizing: "W=1u L=0.15u",
  },
  sg13g2: {
    id: "sg13g2",
    label: "IHP SG13G2",
    foundry: "IHP 130 nm BiCMOS",
    nmosModel: "sg13_lv_nmos",
    pmosModel: "sg13_lv_pmos",
    diodeModel: "diode",
    npnModel: "npn13G2",
    pnpModel: "pnp13G2",
    header: [".lib sg13g2.lib.spice tt"],
    defaultSizing: "W=0.15u L=0.13u",
  },
  generic: {
    id: "generic",
    label: "Generic 180 nm",
    foundry: "AttriNano reference models",
    nmosModel: "AN_NMOS",
    pmosModel: "AN_PMOS",
    diodeModel: "AN_D",
    npnModel: "AN_NPN",
    pnpModel: "AN_PNP",
    header: [],
    defaultSizing: "W=10u L=1u",
  },
};

export const PROCESS_LIST: ProcessInfo[] = [PROCESSES.sky130, PROCESSES.sg13g2, PROCESSES.generic];

export const FORMATS: { id: FormatId; label: string }[] = [
  { id: "spice", label: "SPICE" },
  { id: "subckt", label: "SPICE Subcircuit" },
  { id: "spectre", label: "Spectre" },
];

const GENERIC_MODELS = [
  ".model AN_NMOS NMOS (LEVEL=1 VTO=0.45 KP=170u LAMBDA=0.05)",
  ".model AN_PMOS PMOS (LEVEL=1 VTO=-0.45 KP=50u LAMBDA=0.06)",
  ".model AN_D D (IS=1e-14 N=1.05)",
  ".model AN_NPN NPN (BF=100 IS=1e-15)",
  ".model AN_PNP PNP (BF=60 IS=1e-15)",
];

/** Normalise a component value into a SPICE numeric literal (strips units, unifies micro). */
export function spiceNumber(raw: string, fallback = "0"): string {
  let t = (raw || "").trim();
  if (!t) return fallback;
  t = t.replace(/[µμ]/g, "u").replace(/\s+/g, "");
  // Drop trailing unit symbols/words; the engineering prefix (if any) stays.
  t = t.replace(/(ohms?|Ω|Hz|F|H|V|A|s)$/i, "");
  // SPICE reads a bare "M" as milli, so an upper-case M suffix means mega.
  t = t.replace(/MEG$/i, "meg");
  t = t.replace(/^([0-9]*\.?[0-9]+)M$/, "$1meg");
  return t || fallback;
}

interface ParsedMos {
  w: string;
  l: string;
  m: string;
}

function parseSizing(proc: ProcessInfo, value: string, type: "NMOS" | "PMOS"): ParsedMos {
  const defW = (proc.defaultSizing.match(/W\s*=\s*([^\s]+)/i) || [])[1] || (type === "NMOS" ? "1u" : "2u");
  const defL = (proc.defaultSizing.match(/L\s*=\s*([^\s]+)/i) || [])[1] || "0.15u";
  const v = (value || "").trim();
  const m = v.match(/^x(\d+)$/i);
  if (m) return { w: defW, l: defL, m: m[1] };
  const w = (v.match(/W\s*=\s*([^\s]+)/i) || [])[1];
  const l = (v.match(/L\s*=\s*([^\s]+)/i) || [])[1];
  const mult = (v.match(/(?:M|mult)\s*=\s*(\d+)/i) || [])[1];
  return { w: w ? spiceNumber(w) : defW, l: l ? spiceNumber(l) : defL, m: mult || "1" };
}

function gainValue(c: ComponentInstance): string {
  const m = (c.value || "").match(/A\s*=\s*([^\s]+)/i);
  return m ? spiceNumber(m[1], "1e5") : "1e5";
}

function elName(c: ComponentInstance, letter: string, fallback: string): string {
  const base = (c.name || "").trim() || fallback;
  if (base[0]?.toUpperCase() === letter.toUpperCase()) return base;
  return letter + base;
}

function netOf(net: NetMap, c: ComponentInstance, pin: string): string {
  return net.pinNet.get(`${c.id}:${pin}`) ?? "0";
}

function portsOf(sch: Schematic, net: NetMap): string[] {
  const out: string[] = [];
  for (const c of sch.components) {
    if (c.type === "PORT" || c.type === "PIN") {
      const n = netOf(net, c, "P");
      if (n && n !== "0" && !out.includes(n)) out.push(n);
    }
  }
  return out;
}

function usedSupply(sch: Schematic, type: "VDD" | "VSS"): boolean {
  return sch.components.some((c) => c.type === type);
}

function opampSubckt(gain: string): string[] {
  return [`* Ideal op-amp macro (AttriNano Devices)`, `.subckt AN_OPAMP inp inn out`, `E1 out 0 inp inn ${gain}`, `.ends AN_OPAMP`];
}

/* ----------------------------- SPICE ----------------------------- */

function spiceDeviceLines(sch: Schematic, net: NetMap, proc: ProcessInfo): string[] {
  const lines: string[] = [];
  for (const c of sch.components) {
    switch (c.type) {
      case "R":
        lines.push(`${elName(c, "R", "R")} ${netOf(net, c, "1")} ${netOf(net, c, "2")} ${spiceNumber(c.value, "1k")}`);
        break;
      case "C":
        lines.push(`${elName(c, "C", "C")} ${netOf(net, c, "1")} ${netOf(net, c, "2")} ${spiceNumber(c.value, "1p")}`);
        break;
      case "L":
        lines.push(`${elName(c, "L", "L")} ${netOf(net, c, "1")} ${netOf(net, c, "2")} ${spiceNumber(c.value, "1n")}`);
        break;
      case "D":
        lines.push(`${elName(c, "D", "D")} ${netOf(net, c, "A")} ${netOf(net, c, "K")} ${proc.diodeModel}`);
        break;
      case "V":
        lines.push(`${elName(c, "V", "V")} ${netOf(net, c, "+")} ${netOf(net, c, "-")} DC ${spiceNumber(c.value, "0")}`);
        break;
      case "I":
        lines.push(`${elName(c, "I", "I")} ${netOf(net, c, "+")} ${netOf(net, c, "-")} DC ${spiceNumber(c.value, "0")}`);
        break;
      case "VSIN":
        lines.push(`${elName(c, "V", "V")} ${netOf(net, c, "+")} ${netOf(net, c, "-")} ${(c.value || "SIN(0 1 1k)").toUpperCase().replace(/^SIN/i, "SIN")}`);
        break;
      case "VPULSE":
        lines.push(`${elName(c, "V", "V")} ${netOf(net, c, "+")} ${netOf(net, c, "-")} ${(c.value || "PULSE(0 5 1k)").toUpperCase().replace(/^PULSE/i, "PULSE")}`);
        break;
      case "ISIN":
        lines.push(`${elName(c, "I", "I")} ${netOf(net, c, "+")} ${netOf(net, c, "-")} ${(c.value || "SIN(0 10u 1k)").toUpperCase().replace(/^SIN/i, "SIN")}`);
        break;
      case "BATTERY":
        lines.push(`${elName(c, "V", "BT")} ${netOf(net, c, "+")} ${netOf(net, c, "-")} DC ${spiceNumber(c.value, "1.5")}`);
        break;
      case "BIAS":
        lines.push(`${elName(c, "I", "IB")} ${netOf(net, c, "B")} 0 DC ${spiceNumber(c.value, "10u")}`);
        break;
      case "NMOS": {
        const s = parseSizing(proc, c.value, "NMOS");
        lines.push(`X${(c.name || "M").replace(/^X/i, "")} ${netOf(net, c, "D")} ${netOf(net, c, "G")} ${netOf(net, c, "S")} 0 ${proc.nmosModel} W=${s.w} L=${s.l}${s.m !== "1" ? ` M=${s.m}` : ""}`);
        break;
      }
      case "PMOS": {
        const s = parseSizing(proc, c.value, "PMOS");
        lines.push(`X${(c.name || "M").replace(/^X/i, "")} ${netOf(net, c, "D")} ${netOf(net, c, "G")} ${netOf(net, c, "S")} VDD ${proc.pmosModel} W=${s.w} L=${s.l}${s.m !== "1" ? ` M=${s.m}` : ""}`);
        break;
      }
      case "NPN":
        lines.push(`X${(c.name || "Q").replace(/^X/i, "")} ${netOf(net, c, "C")} ${netOf(net, c, "B")} ${netOf(net, c, "E")} ${proc.npnModel}`);
        break;
      case "PNP":
        lines.push(`X${(c.name || "Q").replace(/^X/i, "")} ${netOf(net, c, "C")} ${netOf(net, c, "B")} ${netOf(net, c, "E")} ${proc.pnpModel}`);
        break;
      case "OPAMP":
        lines.push(`X${(c.name || "U").replace(/^X/i, "")} ${netOf(net, c, "IN+")} ${netOf(net, c, "IN-")} ${netOf(net, c, "OUT")} AN_OPAMP`);
        break;
      default:
        break;
    }
  }
  return lines;
}

/* ----------------------------- Spectre ---------------------------- */

function spectreDeviceLines(sch: Schematic, net: NetMap, proc: ProcessInfo): string[] {
  const lines: string[] = [];
  const n = (c: ComponentInstance, p: string) => netOf(net, c, p);
  for (const c of sch.components) {
    switch (c.type) {
      case "R":
        lines.push(`${elName(c, "R", "R")} (${n(c, "1")} ${n(c, "2")}) resistor r=${spiceNumber(c.value, "1k")}`);
        break;
      case "C":
        lines.push(`${elName(c, "C", "C")} (${n(c, "1")} ${n(c, "2")}) capacitor c=${spiceNumber(c.value, "1p")}`);
        break;
      case "L":
        lines.push(`${elName(c, "L", "L")} (${n(c, "1")} ${n(c, "2")}) inductor l=${spiceNumber(c.value, "1n")}`);
        break;
      case "D":
        lines.push(`${elName(c, "D", "D")} (${n(c, "A")} ${n(c, "K")}) ${proc.diodeModel}`);
        break;
      case "V":
        lines.push(`${elName(c, "V", "V")} (${n(c, "+")} ${n(c, "-")}) vsource dc=${spiceNumber(c.value, "0")}`);
        break;
      case "I":
        lines.push(`${elName(c, "I", "I")} (${n(c, "+")} ${n(c, "-")}) isource dc=${spiceNumber(c.value, "0")}`);
        break;
      case "VSIN": {
        const m = (c.value || "SIN(0 1 1k)").match(/SIN\(\s*([^\s]+)\s+([^\s]+)\s+([^\s)]+)\s*\)/i);
        lines.push(`${elName(c, "V", "V")} (${n(c, "+")} ${n(c, "-")}) vsource type=sine dc=${m ? m[1] : "0"} ampl=${m ? m[2] : "1"} freq=${m ? m[3] : "1k"}`);
        break;
      }
      case "VPULSE": {
        const m = (c.value || "PULSE(0 5 1k)").match(/PULSE\(\s*([^\s]+)\s+([^\s]+)\s+([^\s)]+)\s*\)/i);
        const freq = m ? m[3] : "1k";
        lines.push(`${elName(c, "V", "V")} (${n(c, "+")} ${n(c, "-")}) vsource type=pulse val0=${m ? m[1] : "0"} val1=${m ? m[2] : "5"} period=${freq}`);
        break;
      }
      case "ISIN": {
        const m = (c.value || "SIN(0 10u 1k)").match(/SIN\(\s*([^\s]+)\s+([^\s]+)\s+([^\s)]+)\s*\)/i);
        lines.push(`${elName(c, "I", "I")} (${n(c, "+")} ${n(c, "-")}) isource type=sine dc=${m ? m[1] : "0"} ampl=${m ? m[2] : "10u"} freq=${m ? m[3] : "1k"}`);
        break;
      }
      case "BATTERY":
        lines.push(`${elName(c, "V", "BT")} (${n(c, "+")} ${n(c, "-")}) vsource dc=${spiceNumber(c.value, "1.5")}`);
        break;
      case "BIAS":
        lines.push(`${elName(c, "I", "IB")} (${n(c, "B")} 0) isource dc=${spiceNumber(c.value, "10u")}`);
        break;
      case "NMOS": {
        const s = parseSizing(proc, c.value, "NMOS");
        lines.push(`${(c.name || "M").replace(/^X/i, "XM")} (${n(c, "D")} ${n(c, "G")} ${n(c, "S")} 0) ${proc.nmosModel} w=${s.w} l=${s.l}${s.m !== "1" ? ` m=${s.m}` : ""}`);
        break;
      }
      case "PMOS": {
        const s = parseSizing(proc, c.value, "PMOS");
        lines.push(`${(c.name || "M").replace(/^X/i, "XM")} (${n(c, "D")} ${n(c, "G")} ${n(c, "S")} VDD) ${proc.pmosModel} w=${s.w} l=${s.l}${s.m !== "1" ? ` m=${s.m}` : ""}`);
        break;
      }
      case "NPN":
        lines.push(`${(c.name || "Q").replace(/^X/i, "XQ")} (${n(c, "C")} ${n(c, "B")} ${n(c, "E")}) ${proc.npnModel}`);
        break;
      case "PNP":
        lines.push(`${(c.name || "Q").replace(/^X/i, "XQ")} (${n(c, "C")} ${n(c, "B")} ${n(c, "E")}) ${proc.pnpModel}`);
        break;
      case "OPAMP":
        lines.push(`${(c.name || "U").replace(/^X/i, "XU")} (${n(c, "IN+")} ${n(c, "IN-")} ${n(c, "OUT")}) AN_OPAMP gain=${gainValue(c)}`);
        break;
      default:
        break;
    }
  }
  return lines;
}

export interface NetlistOptions {
  name: string;
  format: FormatId;
  process: ProcessId;
  header?: string;
}

export function generateNetlist(sch: Schematic, opts: NetlistOptions): string {
  const proc = PROCESSES[opts.process];
  const net = extractNets(sch);
  const ports = portsOf(sch, net);
  const hasOpamp = sch.components.some((c) => c.type === "OPAMP");
  const title = sanitizeNetName(opts.name || "circuit", "circuit").toLowerCase();
  const lines: string[] = [];

  if (opts.format === "spectre") {
    lines.push("simulator lang=spectre");
    lines.push(`// AttriNano Devices - Schematic Studio`);
    lines.push(`// Circuit: ${opts.name}`);
    lines.push(`// Process: ${proc.label} (${proc.foundry})`);
    if (opts.header) lines.push(...opts.header.split("\n").map((l) => `// ${l}`));
    lines.push("");
    if (hasOpamp) {
      const gain = gainValue(sch.components.find((c) => c.type === "OPAMP")!);
      lines.push("subckt AN_OPAMP inp inn out");
      lines.push(`E1 (out 0 inp inn) vcvs gain=${gain}`);
      lines.push("ends AN_OPAMP");
      lines.push("");
    }
    if (opts.format === "spectre" && ports.length) {
      lines.push(`subckt ${title} ${ports.join(" ")}`);
      lines.push(...spectreDeviceLines(sch, net, proc));
      lines.push(`ends ${title}`);
    } else {
      lines.push(...spectreDeviceLines(sch, net, proc));
    }
    lines.push("");
    lines.push("tran tran stop=10m step=1m");
    return lines.join("\n");
  }

  lines.push("* AttriNano Devices - Schematic Studio");
  lines.push(`* Circuit: ${opts.name}`);
  lines.push(`* Process: ${proc.label} (${proc.foundry})`);
  if (opts.header) lines.push(...opts.header.split("\n").map((l) => `* ${l}`));
  lines.push("");
  if (opts.format === "subckt") {
    const allPorts = [...ports];
    if (usedSupply(sch, "VDD") && !allPorts.includes("VDD")) allPorts.push("VDD");
    if (usedSupply(sch, "VSS") && !allPorts.includes("VSS")) allPorts.push("VSS");
    lines.push(`.subckt ${title}${allPorts.length ? " " + allPorts.join(" ") : ""}`);
    lines.push(...spiceDeviceLines(sch, net, proc));
    lines.push(`.ends ${title}`);
  } else {
    lines.push(`.title ${opts.name}`);
    if (proc.header.length) lines.push(...proc.header);
    lines.push(...spiceDeviceLines(sch, net, proc));
  }
  lines.push("");
  if (hasOpamp) lines.push(...opampSubckt(gainValue(sch.components.find((c) => c.type === "OPAMP")!)), "");
  if (proc.id === "generic") lines.push(...GENERIC_MODELS, "");
  if (opts.format === "spice") {
    lines.push(".tran 1m 10m");
    lines.push(".print tran v(*)");
  }
  lines.push(".end");
  return lines.join("\n");
}

/** All electrical nodes of the schematic, for inspection views. */
export function exportSpice(sch: Schematic, name = "circuit", process: ProcessId = "generic"): string {
  return generateNetlist(sch, { name, format: "spice", process });
}

/** All electrical nodes of the schematic, for inspection views. */
export function listNets(sch: Schematic): { name: string; pins: string[] }[] {
  const net = extractNets(sch);
  const byId = new Map(sch.components.map((c) => [c.id, c]));
  const pretty = (pid: string): string => {
    const [cid, pin] = pid.split(":");
    const comp = byId.get(cid);
    return `${comp ? comp.name || comp.type : cid}.${pin}`;
  };
  return Array.from(net.nets.entries())
    .map(([name, pins]) => ({ name, pins: pins.map(pretty) }))
    .sort((a, b) => (a.name === "0" ? 1 : b.name === "0" ? -1 : a.name.localeCompare(b.name, undefined, { numeric: true })));
}

export function countPins(sch: Schematic): number {
  return sch.components.reduce((n, c) => n + COMPONENT_DEFS[c.type].pins.length, 0);
}
