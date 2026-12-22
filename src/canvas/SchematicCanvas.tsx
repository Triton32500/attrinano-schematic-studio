import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTheme } from "../theme/ThemeContext";
import {
  COMPONENT_DEFS,
  getPinAt,
  getPinPositions,
  makeComponent,
  newId,
  nextRefName,
  rotatePoint,
  snapPoint,
  snapValue,
} from "../model/catalog";
import { ComponentInstance, Point, Schematic, Selection, TextNote, Tool, Viewport, Wire } from "../model/types";
import { drawSchematic, fitViewToBounds, getSchematicBounds } from "../render/draw";
import { moveSelection } from "../editor/editing";

/**
 * Interactive schematic canvas.
 *
 * The canvas is a controlled view: every durable change goes through the
 * workspace reducer (`onCommit` for one-shot edits, `onBegin`/`onLive`/`onEnd`
 * for a drag transaction, `onCancelLive` when a drag is aborted with Escape).
 * Local state holds only view/gesture UI: viewport, pending wire vertices,
 * and the hovered pin.
 */

export interface SchematicCanvasProps {
  schematic: Schematic;
  tool: Tool;
  selection: Selection;
  showGrid?: boolean;
  onSelectionChange: (selection: Selection) => void;
  onToolChange: (tool: Tool) => void;
  onCommit: (next: Schematic) => void;
  onBegin: () => void;
  onLive: (next: Schematic) => void;
  onEnd: () => void;
  onCancelLive: () => void;
  onAddText: (pos: Point) => void;
  onMessage?: (message: string) => void;
}

interface DragState {
  pointerId: number;
  startClientX: number;
  startClientY: number;
  base: Schematic;
  target: { kind: "component" | "text"; id: string };
  moved: boolean;
}

interface PanState {
  pointerId: number;
  startClientX: number;
  startClientY: number;
  startPanX: number;
  startPanY: number;
}

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4;

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function hitComponent(sch: Schematic, w: Point, tol: number): ComponentInstance | null {
  for (let i = sch.components.length - 1; i >= 0; i--) {
    const c = sch.components[i];
    const def = COMPONENT_DEFS[c.type];
    const rot = ((c.rotation % 4) + 4) % 4;
    const local = rotatePoint({ x: w.x - c.x, y: w.y - c.y }, (4 - rot) % 4);
    if (Math.abs(local.x) <= def.width / 2 + tol && Math.abs(local.y) <= def.height / 2 + tol) return c;
    for (const p of getPinPositions(c)) {
      if (Math.hypot(p.pos.x - w.x, p.pos.y - w.y) <= tol + 4) return c;
    }
  }
  return null;
}

function hitText(sch: Schematic, w: Point): TextNote | null {
  for (let i = sch.texts.length - 1; i >= 0; i--) {
    const t = sch.texts[i];
    const width = t.text.length * 7.2 + 10;
    if (w.x >= t.x - 5 && w.x <= t.x + width && Math.abs(w.y - t.y) <= 11) return t;
  }
  return null;
}

function hitWire(sch: Schematic, w: Point, tol: number): Wire | null {
  for (let i = sch.wires.length - 1; i >= 0; i--) {
    const wire = sch.wires[i];
    for (let j = 0; j < wire.points.length - 1; j++) {
      if (distToSegment(w, wire.points[j], wire.points[j + 1]) <= tol) return wire;
    }
  }
  return null;
}

/** Orthogonal route from the last committed vertex to `b`: one bend, never diagonal. */
function routeFrom(a: Point, b: Point): Point[] {
  if (a.x === b.x || a.y === b.y) return [b];
  if (Math.abs(b.x - a.x) >= Math.abs(b.y - a.y)) return [{ x: b.x, y: a.y }, b];
  return [{ x: a.x, y: b.y }, b];
}

function dedupe(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (!last || last.x !== p.x || last.y !== p.y) out.push(p);
  }
  return out;
}

function withRoute(points: Point[], b: Point): Point[] {
  const a = points[points.length - 1];
  if (!a) return [b];
  if (a.x === b.x && a.y === b.y) return points;
  return [...points, ...routeFrom(a, b)];
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

export const SchematicCanvas: React.FC<SchematicCanvasProps> = ({
  schematic,
  tool,
  selection,
  showGrid = true,
  onSelectionChange,
  onToolChange,
  onCommit,
  onBegin,
  onLive,
  onEnd,
  onCancelLive,
  onAddText,
  onMessage,
}) => {
  const shellRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { palette } = useTheme();

  const [view, setView] = useState<Viewport>({ panX: 0, panY: 0, zoom: 1 });
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [pending, setPending] = useState<Point[] | null>(null);
  const [hover, setHover] = useState<{ point: Point; pin: Point | null } | null>(null);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [panning, setPanning] = useState(false);

  const dragRef = useRef<DragState | null>(null);
  const panRef = useRef<PanState | null>(null);
  const spaceRef = useRef(false);
  const fittedRef = useRef(false);

  /* ------------------------------ viewport ------------------------------ */

  useEffect(() => {
    const el = shellRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setSize({ w: Math.max(0, Math.round(r.width)), h: Math.max(0, Math.round(r.height)) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fitToSchematic = () => {
    const el = shellRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.width < 20 || r.height < 20) return;
    const b = getSchematicBounds(schematic);
    setView(fitViewToBounds(b, r.width, r.height, 64));
  };

  useLayoutEffect(() => {
    if (fittedRef.current || size.w < 20 || size.h < 20) return;
    fittedRef.current = true;
    fitToSchematic();
    // Only the first meaningful layout fits; later edits keep the user's view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size]);

  const zoomAt = (mx: number, my: number, factor: number) => {
    setView((v) => {
      const zoom = clamp(v.zoom * factor, MIN_ZOOM, MAX_ZOOM);
      if (zoom === v.zoom) return v;
      const wx = (mx - v.panX) / v.zoom;
      const wy = (my - v.panY) / v.zoom;
      return { zoom, panX: mx - wx * zoom, panY: my - wy * zoom };
    });
  };

  useEffect(() => {
    const el = shellRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const factor = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.04 : 0.0015));
      zoomAt(mx, my, factor);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  /* ---------------------------- keyboard (local) ---------------------------- */

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || isTypingTarget(e.target)) return;
      const ae = document.activeElement;
      if (ae !== shellRef.current && ae !== document.body) return;
      e.preventDefault();
      if (!spaceRef.current) {
        spaceRef.current = true;
        setSpaceHeld(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space" && spaceRef.current) {
        spaceRef.current = false;
        setSpaceHeld(false);
      }
    };
    const blur = () => {
      spaceRef.current = false;
      setSpaceHeld(false);
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);

  // Leaving the wire / place tool drops any unfinished gesture.
  useEffect(() => {
    if (tool.kind !== "wire") setPending(null);
    if (tool.kind !== "place") setHover((h) => (h && h.pin ? null : h));
    if (tool.kind === "wire") setHover(null);
  }, [tool]);

  /* ------------------------------- gestures ------------------------------- */

  const worldAt = (clientX: number, clientY: number): Point => {
    const el = shellRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    return { x: (clientX - rect.left - view.panX) / view.zoom, y: (clientY - rect.top - view.panY) / view.zoom };
  };

  const wirePointAt = (w: Point): { point: Point; pin: Point | null } => {
    const pin = getPinAt(schematic.components, w.x, w.y, 10 / view.zoom);
    if (pin) return { point: pin.pos, pin: pin.pos };
    return { point: snapPoint(w), pin: null };
  };

  const finishWire = () => {
    if (!pending || pending.length < 2) {
      setPending(null);
      return;
    }
    const pts = dedupe(pending);
    setPending(null);
    if (pts.length < 2) return;
    const wire: Wire = { id: newId("W"), points: pts };
    onCommit({ ...schematic, wires: [...schematic.wires, wire] });
    onSelectionChange({ kind: "wire", id: wire.id });
    const segments = pts.length - 1;
    onMessage?.(`Wire added (${segments} segment${segments === 1 ? "" : "s"}).`);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || document.activeElement !== shellRef.current) return;
      if (e.key === "Escape") {
        const drag = dragRef.current;
        if (drag && drag.moved) {
          dragRef.current = null;
          onCancelLive();
          e.preventDefault();
          return;
        }
        if (pending) {
          setPending(null);
          setHover(null);
          e.preventDefault();
          return;
        }
        if (tool.kind !== "select") {
          onToolChange({ kind: "select" });
          e.preventDefault();
        }
        return;
      }
      if (e.key === "Enter" && pending) {
        finishWire();
        e.preventDefault();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const beginPan = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    panRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPanX: view.panX,
      startPanY: view.panY,
    };
    setPanning(true);
  };

  const releaseCapture = (el: HTMLDivElement, pointerId: number) => {
    try {
      if (el.hasPointerCapture(pointerId)) el.releasePointerCapture(pointerId);
    } catch {
      // pointer capture may already be gone
    }
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    el.focus({ preventScroll: true });

    // Pan: middle mouse, Space + left, or Alt + left. Always available.
    if (e.button === 1 || (e.button === 0 && (spaceRef.current || e.altKey))) {
      e.preventDefault();
      beginPan(e);
      return;
    }
    if (e.button !== 0) return;

    const w = worldAt(e.clientX, e.clientY);

    if (tool.kind === "place") {
      const pt = snapPoint(w);
      const comp = makeComponent(tool.compType, pt.x, pt.y, schematic.components);
      onCommit({ ...schematic, components: [...schematic.components, comp] });
      onSelectionChange({ kind: "component", id: comp.id });
      onMessage?.(`Placed ${comp.name || COMPONENT_DEFS[comp.type].label} at (${pt.x}, ${pt.y}).`);
      return;
    }

    if (tool.kind === "text") {
      onAddText(snapPoint(w));
      return;
    }

    if (tool.kind === "wire") {
      const hit = wirePointAt(w);
      setHover(hit);
      if (!pending || pending.length === 0) {
        setPending([hit.point]);
        onSelectionChange(null);
        return;
      }
      const last = pending[pending.length - 1];
      if (hit.point.x === last.x && hit.point.y === last.y) {
        finishWire();
        return;
      }
      setPending(withRoute(pending, hit.point));
      return;
    }

    // Select tool: components first, then text notes, then wires, then empty canvas.
    const tol = 8 / view.zoom;
    const comp = hitComponent(schematic, w, tol);
    if (comp) {
      onSelectionChange({ kind: "component", id: comp.id });
      el.setPointerCapture(e.pointerId);
      dragRef.current = {
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        base: schematic,
        target: { kind: "component", id: comp.id },
        moved: false,
      };
      return;
    }
    const note = hitText(schematic, w);
    if (note) {
      onSelectionChange({ kind: "text", id: note.id });
      el.setPointerCapture(e.pointerId);
      dragRef.current = {
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        base: schematic,
        target: { kind: "text", id: note.id },
        moved: false,
      };
      return;
    }
    const wire = hitWire(schematic, w, 7 / view.zoom);
    if (wire) {
      onSelectionChange({ kind: "wire", id: wire.id });
      return;
    }
    onSelectionChange(null);
    // Dragging empty canvas pans; a plain click just clears the selection.
    beginPan(e);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pan = panRef.current;
    if (pan && pan.pointerId === e.pointerId) {
      const dx = e.clientX - pan.startClientX;
      const dy = e.clientY - pan.startClientY;
      setView((v) => ({ ...v, panX: pan.startPanX + dx, panY: pan.startPanY + dy }));
      return;
    }

    const w = worldAt(e.clientX, e.clientY);
    const drag = dragRef.current;
    if (drag && drag.pointerId === e.pointerId) {
      const dx = snapValue((e.clientX - drag.startClientX) / view.zoom);
      const dy = snapValue((e.clientY - drag.startClientY) / view.zoom);
      if (!drag.moved) {
        if (dx === 0 && dy === 0) return;
        drag.moved = true;
        onBegin();
      }
      onLive(dx === 0 && dy === 0 ? drag.base : moveSelection(drag.base, drag.target, dx, dy));
      return;
    }

    if (tool.kind === "wire") {
      const hit = wirePointAt(w);
      setHover((prev) => (prev && prev.point.x === hit.point.x && prev.point.y === hit.point.y ? prev : hit));
    } else if (tool.kind === "place") {
      const pt = snapPoint(w);
      setHover((prev) => (prev && prev.point.x === pt.x && prev.point.y === pt.y ? prev : { point: pt, pin: null }));
    } else if (hover) {
      setHover(null);
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const pan = panRef.current;
    if (pan && pan.pointerId === e.pointerId) {
      panRef.current = null;
      setPanning(false);
      releaseCapture(el, e.pointerId);
      return;
    }
    const drag = dragRef.current;
    if (drag && drag.pointerId === e.pointerId) {
      dragRef.current = null;
      releaseCapture(el, e.pointerId);
      if (drag.moved) onEnd();
    }
  };

  const onPointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (panRef.current && panRef.current.pointerId === e.pointerId) {
      panRef.current = null;
      setPanning(false);
    }
    const drag = dragRef.current;
    if (drag && drag.pointerId === e.pointerId) {
      dragRef.current = null;
      if (drag.moved) onCancelLive();
    }
    releaseCapture(el, e.pointerId);
  };

  const onPointerLeave = () => {
    if (!dragRef.current && !panRef.current) setHover(null);
  };

  const onDoubleClick = () => {
    if (tool.kind === "wire" && pending) finishWire();
  };

  /* -------------------------------- drawing -------------------------------- */

  const ghost: ComponentInstance | null =
    tool.kind === "place" && hover
      ? {
          id: "ghost",
          type: tool.compType,
          x: hover.point.x,
          y: hover.point.y,
          rotation: 0,
          value: COMPONENT_DEFS[tool.compType].defaultValue,
          name: nextRefName(schematic.components, tool.compType) || COMPONENT_DEFS[tool.compType].label,
        }
      : null;

  const previewWire: Point[] | null = pending && pending.length ? (hover ? withRoute(pending, hover.point) : pending) : null;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || size.w < 1 || size.h < 1) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pixelW = Math.round(size.w * dpr);
    const pixelH = Math.round(size.h * dpr);
    if (canvas.width !== pixelW || canvas.height !== pixelH) {
      canvas.width = pixelW;
      canvas.height = pixelH;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawSchematic(ctx, schematic, {
      palette,
      panX: view.panX,
      panY: view.panY,
      zoom: view.zoom,
      width: size.w,
      height: size.h,
      grid: showGrid,
      selection,
      hoverPin: tool.kind === "wire" && hover ? hover.pin : null,
      pendingWire: previewWire,
      ghost,
    });
  });

  /* --------------------------------- render --------------------------------- */

  const cursor = panning ? "grabbing" : spaceHeld ? "grab" : tool.kind === "select" ? "default" : "crosshair";
  const isEmpty = schematic.components.length === 0 && schematic.wires.length === 0;

  let hint: string | null = null;
  if (tool.kind === "wire") {
    hint = pending ? "Click to add a vertex · click the last point or press Enter to finish · Esc cancels" : "Click a pin or grid point to start a wire · Esc returns to Select";
  } else if (tool.kind === "place") {
    hint = "Click to place · Space + drag pans · Esc returns to Select";
  } else if (tool.kind === "text") {
    hint = "Click the canvas to add a note · Esc returns to Select";
  }

  return (
    <div
      ref={shellRef}
      className="canvas-shell"
      tabIndex={0}
      role="application"
      aria-label="Schematic canvas"
      style={{ cursor }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onPointerLeave={onPointerLeave}
      onDoubleClick={onDoubleClick}
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
    >
      <canvas ref={canvasRef} className="canvas-surface" style={{ width: "100%", height: "100%" }} />

      {isEmpty && (
        <div className="canvas-empty" aria-hidden="true">
          <div className="canvas-empty-title">Blank sheet</div>
          <div className="canvas-empty-text">
            Pick a part from the library, drop a reusable block from Design Controls, or open a built-in example from the
            Gallery.
          </div>
        </div>
      )}

      {hint && <div className="canvas-hint">{hint}</div>}

      <div className="canvas-zoom" onPointerDown={(e) => e.stopPropagation()}>
        <button type="button" title="Zoom out" aria-label="Zoom out" onClick={() => zoomAt(size.w / 2, size.h / 2, 1 / 1.25)}>
          −
        </button>
        <span className="canvas-zoom-label" title="Reset zoom to 100%" onClick={() => zoomAt(size.w / 2, size.h / 2, 1 / view.zoom)}>
          {Math.round(view.zoom * 100)}%
        </span>
        <button type="button" title="Zoom in" aria-label="Zoom in" onClick={() => zoomAt(size.w / 2, size.h / 2, 1.25)}>
          +
        </button>
        <button type="button" className="canvas-zoom-fit" title="Fit the schematic to the view" onClick={fitToSchematic}>
          Fit
        </button>
      </div>
    </div>
  );
};
