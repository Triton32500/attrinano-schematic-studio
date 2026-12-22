import { COMPONENT_DEFS, DOT_GRID, getPinPositions } from "../model/catalog";
import { CompType, ComponentInstance, Point, Schematic, Selection } from "../model/types";

export interface RenderPalette {
  canvasBg: string;
  gridDot: string;
  gridMajor: string;
  wire: string;
  wireSelected: string;
  junction: string;
  deviceStroke: string;
  deviceFill: string;
  pin: string;
  pinHot: string;
  label: string;
  value: string;
  selection: string;
  waves: string[];
}

export interface DrawOptions {
  palette: RenderPalette;
  panX: number;
  panY: number;
  zoom: number;
  width: number;
  height: number;
  grid?: boolean;
  selection?: Selection;
  hoverPin?: Point | null;
  /** committed vertices of the wire being drawn, plus live cursor points */
  pendingWire?: Point[] | null;
  ghost?: ComponentInstance | null;
  flat?: boolean;
}

const UI_FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';
const SYMBOL_FONT = '"Cascadia Code", "JetBrains Mono", Consolas, ui-monospace, monospace';

/** Human-friendly value for transistors: W=10u L=1u -> 10u/1u */
export function displayValue(c: ComponentInstance): string {
  if (c.type === "NMOS" || c.type === "PMOS") {
    const v = (c.value || "").trim();
    if (/^x\d+$/i.test(v)) return v.toLowerCase();
    const w = v.match(/W\s*=\s*([^\s]+)/i);
    const l = v.match(/L\s*=\s*([^\s]+)/i);
    if (w && l) return `${w[1]}/${l[1]}`;
    if (w) return `W=${w[1]}`;
    return v;
  }
  return c.value;
}

function font(weight: number | string, size: number, family: string): string {
  return `${weight} ${size}px ${family}`;
}

function tracePath(ctx: CanvasRenderingContext2D, pts: number[][], close = false): void {
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
  if (close) ctx.closePath();
}

/* ------------------------------------------------------------------ */
/*  Component symbols (drawn in local coordinates, origin = centre)    */
/* ------------------------------------------------------------------ */

function drawSymbol(ctx: CanvasRenderingContext2D, type: CompType, p: RenderPalette): void {
  const stroke = p.deviceStroke;
  const lw = 1.7;

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = stroke;
  ctx.fillStyle = p.deviceFill;
  ctx.lineWidth = lw;

  switch (type) {
    case "R": {
      tracePath(ctx, [
        [-40, 0],
        [-26, 0],
      ]);
      ctx.stroke();
      tracePath(ctx, [
        [26, 0],
        [40, 0],
      ]);
      ctx.stroke();
      tracePath(ctx, [
        [-26, 0],
        [-21, -9],
        [-13, 9],
        [-5, -9],
        [3, 9],
        [11, -9],
        [19, 9],
        [26, 0],
      ]);
      ctx.stroke();
      break;
    }
    case "C": {
      tracePath(ctx, [
        [-40, 0],
        [-6, 0],
      ]);
      ctx.stroke();
      tracePath(ctx, [
        [6, 0],
        [40, 0],
      ]);
      ctx.stroke();
      ctx.lineWidth = 2.6;
      tracePath(ctx, [
        [-6, -15],
        [-6, 15],
      ]);
      ctx.stroke();
      tracePath(ctx, [
        [6, -15],
        [6, 15],
      ]);
      ctx.stroke();
      break;
    }
    case "L": {
      tracePath(ctx, [
        [-40, 0],
        [-28, 0],
      ]);
      ctx.stroke();
      tracePath(ctx, [
        [28, 0],
        [40, 0],
      ]);
      ctx.stroke();
      for (let i = 0; i < 4; i++) {
        const cx = -21 + i * 14;
        ctx.beginPath();
        ctx.arc(cx, 0, 7, Math.PI, 0, false);
        ctx.stroke();
      }
      break;
    }
    case "D": {
      tracePath(ctx, [
        [-40, 0],
        [-14, 0],
      ]);
      ctx.stroke();
      tracePath(ctx, [
        [14, 0],
        [40, 0],
      ]);
      ctx.stroke();
      tracePath(ctx, [
        [-14, -11],
        [-14, 11],
        [14, 0],
      ], true);
      ctx.fill();
      ctx.stroke();
      ctx.lineWidth = 2.4;
      tracePath(ctx, [
        [14, -12],
        [14, 12],
      ]);
      ctx.stroke();
      break;
    }
    case "V":
    case "I":
    case "VSIN":
    case "VPULSE":
    case "ISIN":
    case "BATTERY": {
      if (type === "BATTERY") {
        tracePath(ctx, [
          [0, -50],
          [0, -12],
        ]);
        ctx.stroke();
        tracePath(ctx, [
          [0, 12],
          [0, 50],
        ]);
        ctx.stroke();
        ctx.lineWidth = 2.2;
        const rows: [number, number][] = [
          [-12, 18],
          [-6, 9],
          [6, 18],
          [12, 9],
        ];
        for (const [y, hw] of rows) {
          tracePath(ctx, [
            [-hw, y],
            [hw, y],
          ]);
          ctx.stroke();
        }
        // plus sign
        ctx.lineWidth = 1.6;
        tracePath(ctx, [
          [14, -26],
          [24, -26],
        ]);
        ctx.stroke();
        tracePath(ctx, [
          [19, -31],
          [19, -21],
        ]);
        ctx.stroke();
        break;
      }
      tracePath(ctx, [
        [0, -50],
        [0, -20],
      ]);
      ctx.stroke();
      tracePath(ctx, [
        [0, 20],
        [0, 50],
      ]);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (type === "V") {
        ctx.lineWidth = 1.7;
        tracePath(ctx, [
          [-5, -8],
          [5, -8],
        ]);
        ctx.stroke();
        tracePath(ctx, [
          [0, -13],
          [0, -3],
        ]);
        ctx.stroke();
        tracePath(ctx, [
          [-5, 8],
          [5, 8],
        ]);
        ctx.stroke();
      } else if (type === "I") {
        ctx.lineWidth = 1.7;
        tracePath(ctx, [
          [0, -11],
          [0, 10],
        ]);
        ctx.stroke();
        tracePath(ctx, [
          [-4.5, 5],
          [0, 11],
          [4.5, 5],
        ]);
        ctx.stroke();
      } else if (type === "VSIN") {
        ctx.beginPath();
        ctx.moveTo(-12, 0);
        ctx.bezierCurveTo(-8, -14, -4, -14, 0, 0);
        ctx.bezierCurveTo(4, 14, 8, 14, 12, 0);
        ctx.stroke();
      } else if (type === "ISIN") {
        ctx.beginPath();
        ctx.moveTo(-12, 3);
        ctx.bezierCurveTo(-8, -11, -4, -11, 0, 3);
        ctx.bezierCurveTo(4, 17, 8, 17, 12, 3);
        ctx.stroke();
        tracePath(ctx, [
          [0, -14],
          [0, -6],
        ]);
        ctx.stroke();
        tracePath(ctx, [
          [-3.5, -9.5],
          [0, -5],
          [3.5, -9.5],
        ]);
        ctx.stroke();
      } else {
        // pulse
        tracePath(ctx, [
          [-12, 7],
          [-7, 7],
          [-7, -7],
          [1, -7],
          [1, 7],
          [8, 7],
          [8, -7],
          [12, -7],
        ]);
        ctx.stroke();
      }
      break;
    }
    case "GND": {
      tracePath(ctx, [
        [0, 0],
        [0, 12],
      ]);
      ctx.stroke();
      ctx.lineWidth = 2;
      tracePath(ctx, [
        [-16, 12],
        [16, 12],
      ]);
      ctx.stroke();
      tracePath(ctx, [
        [-10, 18],
        [10, 18],
      ]);
      ctx.stroke();
      tracePath(ctx, [
        [-4, 24],
        [4, 24],
      ]);
      ctx.stroke();
      break;
    }
    case "VDD":
    case "VSS": {
      const dir = type === "VDD" ? -1 : 1;
      tracePath(ctx, [
        [0, 0],
        [0, dir * 16],
      ]);
      ctx.stroke();
      ctx.lineWidth = 2.6;
      tracePath(ctx, [
        [-22, dir * 16],
        [22, dir * 16],
      ]);
      ctx.stroke();
      ctx.lineWidth = 1.4;
      ctx.fillStyle = stroke;
      ctx.font = font(600, 10.5, SYMBOL_FONT);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(type === "VDD" ? "VDD" : "VSS", 0, dir * 28);
      break;
    }
    case "NOCONN": {
      ctx.strokeStyle = p.pin;
      ctx.lineWidth = 1.8;
      tracePath(ctx, [
        [-6, -6],
        [6, 6],
      ]);
      ctx.stroke();
      tracePath(ctx, [
        [-6, 6],
        [6, -6],
      ]);
      ctx.stroke();
      break;
    }
    case "BIAS": {
      tracePath(ctx, [
        [0, 0],
        [0, 16],
      ]);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 30, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.lineWidth = 1.6;
      tracePath(ctx, [
        [0, 21],
        [0, 36],
      ]);
      ctx.stroke();
      tracePath(ctx, [
        [-4, 31],
        [0, 37],
        [4, 31],
      ]);
      ctx.stroke();
      break;
    }
    case "PIN": {
      ctx.fillStyle = p.deviceFill;
      ctx.strokeStyle = p.pin;
      ctx.lineWidth = 1.8;
      tracePath(ctx, [
        [-5, -5],
        [5, -5],
        [5, 5],
        [-5, 5],
      ], true);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
      ctx.fillStyle = p.pin;
      ctx.fill();
      break;
    }
    case "PORT": {
      tracePath(ctx, [
        [0, 0],
        [10, -9],
        [38, -9],
        [38, 9],
        [10, 9],
      ], true);
      ctx.fill();
      ctx.stroke();
      break;
    }
    case "NMOS":
    case "PMOS": {
      // gate lead + plate
      tracePath(ctx, [
        [-50, 0],
        [-22, 0],
      ]);
      ctx.stroke();
      ctx.lineWidth = 2.1;
      tracePath(ctx, [
        [-22, -25],
        [-22, 25],
      ]);
      ctx.stroke();
      // channel
      ctx.lineWidth = 2.4;
      tracePath(ctx, [
        [-13, -26],
        [-13, 26],
      ]);
      ctx.stroke();
      // drain / source leads
      ctx.lineWidth = lw;
      tracePath(ctx, [
        [-13, -19],
        [30, -19],
        [30, -50],
      ]);
      ctx.stroke();
      tracePath(ctx, [
        [-13, 19],
        [30, 19],
        [30, 50],
      ]);
      ctx.stroke();
      if (type === "NMOS") {
        ctx.beginPath();
        ctx.moveTo(-1, 19);
        ctx.lineTo(9, 13.5);
        ctx.lineTo(9, 24.5);
        ctx.closePath();
        ctx.fillStyle = stroke;
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(-28, 0, 5, 0, Math.PI * 2);
        ctx.fillStyle = p.canvasBg;
        ctx.fill();
        ctx.stroke();
      }
      break;
    }
    case "NPN":
    case "PNP": {
      tracePath(ctx, [
        [-50, 0],
        [-20, 0],
      ]);
      ctx.stroke();
      ctx.lineWidth = 2.6;
      tracePath(ctx, [
        [-20, -20],
        [-20, 20],
      ]);
      ctx.stroke();
      ctx.lineWidth = lw;
      tracePath(ctx, [
        [-20, -11],
        [20, -34],
        [20, -50],
      ]);
      ctx.stroke();
      tracePath(ctx, [
        [-20, 11],
        [20, 34],
        [20, 50],
      ]);
      ctx.stroke();
      // emitter arrow: NPN points toward the emitter, PNP points toward the base
      const ax = -20;
      const ay = 11;
      const bx = 20;
      const by = 34;
      const dirLen = Math.hypot(bx - ax, by - ay);
      const ux = (bx - ax) / dirLen;
      const uy = (by - ay) / dirLen;
      const sign = type === "NPN" ? 1 : -1;
      const t = type === "NPN" ? 0.84 : 0.34;
      const tx = ax + (bx - ax) * t;
      const ty = ay + (by - ay) * t;
      const baseX = tx - ux * sign * 11;
      const baseY = ty - uy * sign * 11;
      const perpX = -uy * 4.8;
      const perpY = ux * 4.8;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(baseX + perpX, baseY + perpY);
      ctx.lineTo(baseX - perpX, baseY - perpY);
      ctx.closePath();
      ctx.fillStyle = stroke;
      ctx.fill();
      break;
    }
    case "OPAMP": {
      tracePath(ctx, [
        [-32, -32],
        [-32, 32],
        [34, 0],
      ], true);
      ctx.fill();
      ctx.stroke();
      tracePath(ctx, [
        [-40, 20],
        [-32, 20],
      ]);
      ctx.stroke();
      tracePath(ctx, [
        [-40, -20],
        [-32, -20],
      ]);
      ctx.stroke();
      tracePath(ctx, [
        [34, 0],
        [40, 0],
      ]);
      ctx.stroke();
      // + / - marks
      ctx.lineWidth = 1.6;
      const px = -24;
      tracePath(ctx, [
        [px - 4, 20],
        [px + 4, 20],
      ]);
      ctx.stroke();
      tracePath(ctx, [
        [px, 16],
        [px, 24],
      ]);
      ctx.stroke();
      tracePath(ctx, [
        [px - 4, -20],
        [px + 4, -20],
      ]);
      ctx.stroke();
      break;
    }
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/*  Component rendering with rotation + labels                         */
/* ------------------------------------------------------------------ */

function drawComponent(ctx: CanvasRenderingContext2D, c: ComponentInstance, p: RenderPalette): void {
  const def = COMPONENT_DEFS[c.type];
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate((c.rotation * Math.PI) / 2);
  drawSymbol(ctx, c.type, p);
  // pins
  for (const pd of def.pins) {
    if (c.type === "GND" || c.type === "VDD" || c.type === "VSS") continue;
    ctx.beginPath();
    ctx.arc(pd.dx, pd.dy, 2.7, 0, Math.PI * 2);
    ctx.fillStyle = p.pin;
    ctx.fill();
  }
  ctx.restore();

  // labels (drawn un-rotated for legibility)
  ctx.save();
  ctx.textBaseline = "middle";
  const name = c.name;
  const value = displayValue(c);
  const rot = ((c.rotation % 4) + 4) % 4;

  if (c.type === "PORT") {
    ctx.font = font(700, 11.5, SYMBOL_FONT);
    ctx.fillStyle = p.label;
    const text = name || value || "PORT";
    if (rot === 2) {
      ctx.textAlign = "right";
      ctx.fillText(text, c.x - 44, c.y);
    } else if (rot === 1) {
      ctx.textAlign = "center";
      ctx.fillText(text, c.x, c.y - 42);
    } else if (rot === 3) {
      ctx.textAlign = "center";
      ctx.fillText(text, c.x, c.y + 42);
    } else {
      ctx.textAlign = "left";
      ctx.fillText(text, c.x + 44, c.y);
    }
  } else if (c.type === "PIN") {
    ctx.font = font(600, 10.5, SYMBOL_FONT);
    ctx.fillStyle = p.label;
    ctx.textAlign = "center";
    ctx.fillText(name || "PIN", c.x, c.y - 15);
  } else if (c.type === "NOCONN" || c.type === "GND" || c.type === "VDD" || c.type === "VSS") {
    // symbol contains its own text
  } else if (c.type === "R" || c.type === "C" || c.type === "L" || c.type === "D") {
    ctx.font = font(600, 11.5, UI_FONT);
    ctx.fillStyle = p.label;
    if (rot % 2 === 1) {
      ctx.textAlign = "left";
      ctx.fillText(name, c.x + 18, c.y - 8);
      ctx.font = font(500, 10.5, UI_FONT);
      ctx.fillStyle = p.value;
      if (value) ctx.fillText(value, c.x + 18, c.y + 8);
    } else {
      ctx.textAlign = "center";
      ctx.fillText(name, c.x, c.y - 22);
      ctx.font = font(500, 10.5, UI_FONT);
      ctx.fillStyle = p.value;
      if (value) ctx.fillText(value, c.x, c.y + 23);
    }
  } else if (c.type === "V" || c.type === "I" || c.type === "VSIN" || c.type === "VPULSE" || c.type === "ISIN" || c.type === "BATTERY") {
    ctx.font = font(600, 11.5, UI_FONT);
    ctx.fillStyle = p.label;
    ctx.textAlign = "right";
    ctx.fillText(name, c.x - 26, c.y - 8);
    ctx.font = font(500, 10.5, UI_FONT);
    ctx.fillStyle = p.value;
    if (value) ctx.fillText(value, c.x - 26, c.y + 8);
  } else if (c.type === "BIAS") {
    ctx.font = font(600, 11.5, UI_FONT);
    ctx.fillStyle = p.label;
    ctx.textAlign = "left";
    ctx.fillText(name, c.x + 20, c.y + 22);
    ctx.font = font(500, 10.5, UI_FONT);
    ctx.fillStyle = p.value;
    if (value) ctx.fillText(value, c.x + 20, c.y + 38);
  } else if (c.type === "NMOS" || c.type === "PMOS" || c.type === "NPN" || c.type === "PNP") {
    ctx.font = font(600, 11.5, UI_FONT);
    ctx.fillStyle = p.label;
    ctx.textAlign = "right";
    ctx.fillText(name, c.x - 34, c.y - 7);
    ctx.font = font(500, 10.5, UI_FONT);
    ctx.fillStyle = p.value;
    if (value) ctx.fillText(value, c.x - 34, c.y + 8);
  } else if (c.type === "OPAMP") {
    ctx.font = font(600, 11.5, UI_FONT);
    ctx.fillStyle = p.label;
    ctx.textAlign = "center";
    ctx.fillText(name, c.x - 2, c.y - 40);
    ctx.font = font(500, 10.5, UI_FONT);
    ctx.fillStyle = p.value;
    if (value) ctx.fillText(value, c.x + 6, c.y + 46);
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/*  Geometry helpers                                                    */
/* ------------------------------------------------------------------ */

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function grow(b: Bounds, x: number, y: number, pad = 0): void {
  b.minX = Math.min(b.minX, x - pad);
  b.minY = Math.min(b.minY, y - pad);
  b.maxX = Math.max(b.maxX, x + pad);
  b.maxY = Math.max(b.maxY, y + pad);
}

export function getSchematicBounds(sch: Schematic): Bounds {
  const b: Bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const c of sch.components) {
    const def = COMPONENT_DEFS[c.type];
    const hw = def.width / 2 + 24;
    const hh = def.height / 2 + 24;
    grow(b, c.x - hw, c.y - hh, 0);
    grow(b, c.x + hw, c.y + hh, 0);
    for (const p of getPinPositions(c)) grow(b, p.pos.x, p.pos.y, 8);
  }
  for (const w of sch.wires) for (const p of w.points) grow(b, p.x, p.y, 8);
  for (const t of sch.texts) {
    grow(b, t.x, t.y, 10);
    grow(b, t.x + t.text.length * 7, t.y + 18, 0);
  }
  if (!isFinite(b.minX)) return { minX: 0, minY: 0, maxX: 400, maxY: 300 };
  return b;
}

export function fitViewToBounds(b: Bounds, width: number, height: number, margin = 48): { panX: number; panY: number; zoom: number } {
  const bw = Math.max(40, b.maxX - b.minX);
  const bh = Math.max(40, b.maxY - b.minY);
  const zoom = Math.min(2.4, Math.max(0.25, Math.min((width - margin * 2) / bw, (height - margin * 2) / bh)));
  const panX = (width - bw * zoom) / 2 - b.minX * zoom;
  const panY = (height - bh * zoom) / 2 - b.minY * zoom;
  return { panX, panY, zoom };
}

function pointOnSegment(p: Point, a: Point, b: Point, tol = 1.5): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(p.x - a.x, p.y - a.y) <= tol;
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  if (t < 0 || t > 1) return false;
  const px = a.x + t * dx;
  const py = a.y + t * dy;
  return Math.hypot(p.x - px, p.y - py) <= tol;
}

function drawJunctions(ctx: CanvasRenderingContext2D, sch: Schematic, p: RenderPalette): void {
  const pinPts: Point[] = [];
  for (const c of sch.components) {
    if (c.type === "NOCONN") continue;
    for (const pin of getPinPositions(c)) pinPts.push(pin.pos);
  }
  const vertices: Point[] = [];
  for (const w of sch.wires) for (const pt of w.points) vertices.push(pt);
  const dots: Point[] = [];
  const seen = new Set<string>();
  const keyOf = (pt: Point) => `${Math.round(pt.x)},${Math.round(pt.y)}`;

  const isOnWire = (pt: Point) => {
    for (const w of sch.wires) {
      for (let i = 0; i < w.points.length - 1; i++) {
        if (pointOnSegment(pt, w.points[i], w.points[i + 1])) return true;
      }
    }
    return false;
  };

  for (const v of vertices) {
    if (seen.has(keyOf(v))) continue;
    const onPin = pinPts.some((pp) => Math.abs(pp.x - v.x) < 0.6 && Math.abs(pp.y - v.y) < 0.6);
    const touch = isOnWire(v);
    if (onPin && touch) {
      dots.push(v);
      seen.add(keyOf(v));
    } else if (touch) {
      // endpoint of multiple wires or a T junction onto another wire
      let count = 0;
      for (const w of sch.wires) {
        for (let i = 0; i < w.points.length; i++) {
          if (Math.abs(w.points[i].x - v.x) < 0.6 && Math.abs(w.points[i].y - v.y) < 0.6) count++;
        }
        for (let i = 0; i < w.points.length - 1; i++) {
          const a = w.points[i];
          const b = w.points[i + 1];
          if (pointOnSegment(v, a, b) && !(Math.abs(a.x - v.x) < 0.6 && Math.abs(a.y - v.y) < 0.6) && !(Math.abs(b.x - v.x) < 0.6 && Math.abs(b.y - v.y) < 0.6)) {
            count++;
          }
        }
      }
      if (count >= 2) {
        dots.push(v);
        seen.add(keyOf(v));
      }
    }
  }
  // pins sitting on the interior of a wire
  for (const pp of pinPts) {
    if (seen.has(keyOf(pp))) continue;
    if (isOnWire(pp) && vertices.every((v) => keyOf(v) !== keyOf(pp))) {
      dots.push(pp);
      seen.add(keyOf(pp));
    }
  }
  for (const d of dots) {
    ctx.beginPath();
    ctx.arc(d.x, d.y, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = p.junction;
    ctx.fill();
  }
}

/* ------------------------------------------------------------------ */
/*  Main draw entry                                                     */
/* ------------------------------------------------------------------ */

export function drawSchematic(ctx: CanvasRenderingContext2D, sch: Schematic, o: DrawOptions): void {
  const { palette: p, width, height, panX, panY, zoom } = o;

  ctx.save();
  ctx.fillStyle = p.canvasBg;
  ctx.fillRect(0, 0, width, height);

  // grid in world space
  if (o.grid !== false) {
    const step = DOT_GRID;
    const x0 = Math.floor(-panX / zoom / step) * step;
    const y0 = Math.floor(-panY / zoom / step) * step;
    const x1 = x0 + width / zoom + step;
    const y1 = y0 + height / zoom + step;
    ctx.fillStyle = p.gridDot;
    const s = Math.max(1.1, 1.5 / zoom);
    for (let gx = x0; gx < x1; gx += step) {
      for (let gy = y0; gy < y1; gy += step) {
        ctx.fillRect(gx - s / 2, gy - s / 2, s, s);
      }
    }
  }

  ctx.translate(panX, panY);
  ctx.scale(zoom, zoom);

  // wires
  for (const wire of sch.wires) {
    const sel = o.selection?.kind === "wire" && o.selection.id === wire.id;
    ctx.strokeStyle = sel ? p.wireSelected : p.wire;
    ctx.lineWidth = (sel ? 2.6 : 1.9) / Math.max(0.6, Math.min(1.6, zoom));
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    wire.points.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
    ctx.stroke();
  }

  // junction dots
  drawJunctions(ctx, sch, p);

  // annotations
  for (const t of sch.texts) {
    const sel = o.selection?.kind === "text" && o.selection.id === t.id;
    ctx.save();
    ctx.font = font(600, 13, UI_FONT);
    ctx.fillStyle = sel ? p.wireSelected : p.label;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(t.text, t.x, t.y);
    if (sel) {
      const w = ctx.measureText(t.text).width;
      ctx.strokeStyle = p.selection;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(t.x - 5, t.y - 11, w + 10, 22);
    }
    ctx.restore();
  }

  // components
  for (const c of sch.components) {
    const sel = o.selection?.kind === "component" && o.selection.id === c.id;
    drawComponent(ctx, c, sel ? { ...p, deviceStroke: p.wireSelected, label: p.wireSelected } : p);
    if (sel) {
      const def = COMPONENT_DEFS[c.type];
      const hw = def.width / 2 + 12;
      const hh = def.height / 2 + 12;
      ctx.save();
      ctx.strokeStyle = p.selection;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([5, 4]);
      ctx.strokeRect(c.x - hw, c.y - hh, hw * 2, hh * 2);
      ctx.restore();
    }
  }

  // placement ghost
  if (o.ghost) {
    ctx.save();
    ctx.globalAlpha = 0.55;
    drawComponent(ctx, o.ghost, p);
    const def = COMPONENT_DEFS[o.ghost.type];
    ctx.strokeStyle = p.selection;
    ctx.lineWidth = 1.1;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(o.ghost.x - def.width / 2 - 8, o.ghost.y - def.height / 2 - 8, def.width + 16, def.height + 16);
    ctx.restore();
  }

  // wire being drawn
  if (o.pendingWire && o.pendingWire.length) {
    ctx.save();
    ctx.strokeStyle = p.wireSelected;
    ctx.lineWidth = 2.1;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    o.pendingWire.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
    ctx.stroke();
    ctx.setLineDash([]);
    const last = o.pendingWire[o.pendingWire.length - 1];
    ctx.beginPath();
    ctx.arc(last.x, last.y, 4, 0, Math.PI * 2);
    ctx.fillStyle = p.wireSelected;
    ctx.fill();
    ctx.restore();
  }

  // hovered pin highlight
  if (o.hoverPin) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(o.hoverPin.x, o.hoverPin.y, 8, 0, Math.PI * 2);
    ctx.strokeStyle = p.pinHot;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

/** Render a schematic to a standalone PNG data URL (used for gallery cards). */
export function renderSchematicToDataURL(
  sch: Schematic,
  palette: RenderPalette,
  width: number,
  height: number,
  margin = 26
): string {
  const canvas = document.createElement("canvas");
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.scale(dpr, dpr);
  const bounds = getSchematicBounds(sch);
  const view = fitViewToBounds(bounds, width, height, margin);
  drawSchematic(ctx, sch, {
    palette,
    panX: view.panX,
    panY: view.panY,
    zoom: view.zoom,
    width,
    height,
    grid: false,
    flat: true,
  });
  return canvas.toDataURL("image/png");
}
