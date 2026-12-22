import { COMPONENT_DEFS, GRID, getPinPositions } from "../model/catalog";
import { ComponentInstance, Point, Schematic } from "../model/types";

export interface NetMap {
  /** "compId:pinName" -> net name */
  pinNet: Map<string, string>;
  /** net name -> list of "compId:pinName" */
  nets: Map<string, string[]>;
  /** net name -> ordered list of components touching the net */
  netComponents: Map<string, string[]>;
}

class UnionFind {
  private parent = new Map<string, string>();

  find(x: string): string {
    if (!this.parent.has(x)) this.parent.set(x, x);
    let root = x;
    while (this.parent.get(root) !== root) root = this.parent.get(root)!;
    let cur = x;
    while (this.parent.get(cur) !== root) {
      const next = this.parent.get(cur)!;
      this.parent.set(cur, root);
      cur = next;
    }
    return root;
  }

  union(a: string, b: string): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

export function gridKey(p: Point): string {
  return `${Math.round(p.x / GRID) * GRID},${Math.round(p.y / GRID) * GRID}`;
}

/** Register every grid point along a (usually orthogonal) wire segment. */
function addSegment(uf: UnionFind, a: Point, b: Point): void {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.abs(dx) < 0.01 || Math.abs(dy) < 0.01) {
    const len = Math.max(Math.abs(dx), Math.abs(dy));
    const steps = Math.max(1, Math.round(len / GRID));
    let prev = gridKey(a);
    uf.find(prev);
    for (let i = 1; i <= steps; i++) {
      const p = { x: a.x + (dx * i) / steps, y: a.y + (dy * i) / steps };
      const k = gridKey(p);
      uf.find(k);
      uf.union(prev, k);
      prev = k;
    }
  } else {
    uf.union(gridKey(a), gridKey(b));
  }
}

export function sanitizeNetName(raw: string, fallback: string): string {
  // Trailing polarity marks are meaningful: VIN+ / VIN- must stay distinct in SPICE.
  const cleaned = raw
    .trim()
    .replace(/\+$/, "P")
    .replace(/-$/, "N")
    .replace(/[^A-Za-z0-9_]/g, "_")
    .replace(/^(\d)/, "_$1");
  return cleaned || fallback;
}

export function extractNets(sch: Schematic): NetMap {
  const uf = new UnionFind();

  // register pins
  for (const c of sch.components) {
    if (c.type === "NOCONN") continue;
    for (const p of getPinPositions(c)) uf.find(gridKey(p.pos));
  }

  // register wires, point by point
  for (const w of sch.wires) {
    if (w.points.length === 0) continue;
    uf.find(gridKey(w.points[0]));
    for (let i = 0; i < w.points.length - 1; i++) addSegment(uf, w.points[i], w.points[i + 1]);
  }

  // group pins by electrical root
  const groups = new Map<string, { comp: ComponentInstance; pin: string }[]>();
  for (const c of sch.components) {
    if (c.type === "NOCONN") continue;
    for (const p of getPinPositions(c)) {
      const root = uf.find(gridKey(p.pos));
      if (!groups.has(root)) groups.set(root, []);
      groups.get(root)!.push({ comp: c, pin: p.name });
    }
  }

  // decide a name for each root
  const rootNet = new Map<string, string>();
  const namesInUse = new Set<string>();
  const rawNames = new Map<string, string>();

  /**
   * Explicit names denote global nets: every separate Ground symbol is net 0
   * and every VDD rail is net VDD. Only two *different* source names that
   * sanitise to the same identifier are disambiguated.
   */
  const rawNameToNet = new Map<string, string>();
  const registerName = (rawKey: string, candidate: string): string => {
    const existing = rawNameToNet.get(rawKey);
    if (existing) return existing;
    let name = candidate;
    if (namesInUse.has(name)) {
      let suffix = 2;
      while (namesInUse.has(`${candidate}_${suffix}`)) suffix++;
      name = `${candidate}_${suffix}`;
    }
    rawNameToNet.set(rawKey, name);
    namesInUse.add(name);
    return name;
  };

  const sortedRoots = Array.from(groups.keys());
  // first pass: explicit names (ground, supplies, ports)
  for (const root of sortedRoots) {
    const members = groups.get(root)!;
    const comps = members.map((m) => m.comp);
    let name: string | null = null;
    if (comps.some((c) => c.type === "GND" || c.type === "VSS" || (c.type === "PIN" && /^(0|gnd|vss)$/i.test(c.name)))) {
      name = registerName("ground", "0");
    } else if (comps.some((c) => c.type === "VDD")) {
      name = registerName("vdd", "VDD");
    } else {
      const ports = comps
        .filter((c) => c.type === "PORT" || c.type === "PIN")
        .map((c) => ({ raw: (c.name || c.value || "PORT").trim(), c }))
        .sort((a, b) => a.raw.localeCompare(b.raw));
      for (const p of ports) {
        const registered = registerName(`port:${p.raw}`, sanitizeNetName(p.raw, "PORT"));
        if (name === null) name = registered;
      }
    }
    if (name) {
      rootNet.set(root, name);
      rawNames.set(root, name);
      namesInUse.add(name);
    }
  }
  // second pass: auto names
  let counter = 1;
  for (const root of sortedRoots) {
    if (rootNet.has(root)) continue;
    let name = `N${counter++}`;
    while (namesInUse.has(name)) name = `N${counter++}`;
    namesInUse.add(name);
    rootNet.set(root, name);
  }

  const pinNet = new Map<string, string>();
  const nets = new Map<string, string[]>();
  const netComponents = new Map<string, string[]>();

  for (const root of sortedRoots) {
    const netName = rootNet.get(root)!;
    const members = groups.get(root)!;
    if (!nets.has(netName)) {
      nets.set(netName, []);
      netComponents.set(netName, []);
    }
    for (const m of members) {
      const pid = `${m.comp.id}:${m.pin}`;
      pinNet.set(pid, netName);
      nets.get(netName)!.push(pid);
      const list = netComponents.get(netName)!;
      if (!list.includes(m.comp.id)) list.push(m.comp.id);
    }
  }

  return { pinNet, nets, netComponents };
}

export interface SchematicCheck {
  errors: string[];
  warnings: string[];
  ok: boolean;
}

export function checkSchematic(sch: Schematic): SchematicCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (sch.components.length === 0) {
    return { errors: [], warnings: ["Canvas is empty — place components to begin."], ok: false };
  }
  const net = extractNets(sch);
  const hasGround = Array.from(net.nets.keys()).includes("0");
  if (!hasGround) warnings.push("No ground reference found — add a Ground symbol so SPICE node 0 exists.");

  const comps = sch.components;
  const active = comps.filter((c) => c.type !== "GND" && c.type !== "VDD" && c.type !== "VSS" && c.type !== "NOCONN" && c.type !== "PORT" && c.type !== "PIN");
  if (active.length === 0) warnings.push("No active devices on the canvas.");

  const seenNames = new Map<string, number>();
  for (const c of comps) {
    if (!c.name) continue;
    seenNames.set(c.name, (seenNames.get(c.name) || 0) + 1);
  }
  for (const [name, count] of seenNames) {
    if (count > 1) warnings.push(`Duplicate reference designator "${name}" (${count} instances).`);
  }

  // floating pins: a signal pin alone on its net
  for (const c of comps) {
    const def = COMPONENT_DEFS[c.type];
    if (c.type === "GND" || c.type === "VDD" || c.type === "VSS" || c.type === "NOCONN") continue;
    for (const pd of def.pins) {
      const netName = net.pinNet.get(`${c.id}:${pd.name}`);
      if (!netName) {
        warnings.push(`${c.name || c.type}.${pd.name} is not connected.`);
        continue;
      }
      const members = net.nets.get(netName) || [];
      const selfKey = `${c.id}:${pd.name}`;
      const others = members.filter((m) => m !== selfKey);
      if (others.length === 0) warnings.push(`${c.name || c.type}.${pd.name} is floating (net ${netName}).`);
    }
  }

  // port without a wire
  for (const c of comps) {
    if (c.type === "PORT") {
      const netName = net.pinNet.get(`${c.id}:P`);
      if (!netName || (net.nets.get(netName) || []).length < 2) {
        errors.push(`Port ${c.name || "PORT"} is not wired to anything.`);
      }
    }
  }

  return { errors, warnings, ok: errors.length === 0 && warnings.length === 0 };
}
