import { COMPONENT_DEFS } from "../model/catalog";
import { ComponentInstance, Schematic, Selection, TextNote, Wire } from "../model/types";

/** Pure schematic edit helpers used by the editor shell and Inspector. */

export function deleteSelection(sch: Schematic, sel: Selection): Schematic {
  if (!sel) return sch;
  if (sel.kind === "component") {
    if (!sch.components.some((c) => c.id === sel.id)) return sch;
    return { ...sch, components: sch.components.filter((c) => c.id !== sel.id) };
  }
  if (sel.kind === "wire") {
    if (!sch.wires.some((w) => w.id === sel.id)) return sch;
    return { ...sch, wires: sch.wires.filter((w) => w.id !== sel.id) };
  }
  if (!sch.texts.some((t) => t.id === sel.id)) return sch;
  return { ...sch, texts: sch.texts.filter((t) => t.id !== sel.id) };
}

export function rotateSelection(sch: Schematic, sel: Selection): Schematic {
  if (!sel || sel.kind !== "component") return sch;
  const target = sch.components.find((c) => c.id === sel.id);
  if (!target) return sch;
  return {
    ...sch,
    components: sch.components.map((c) =>
      c.id === sel.id ? { ...c, rotation: (((c.rotation + 1) % 4) + 4) % 4 } : c
    ),
  };
}

export function updateComponent(
  sch: Schematic,
  id: string,
  patch: Partial<Pick<ComponentInstance, "name" | "value" | "rotation" | "x" | "y">>
): Schematic {
  if (!sch.components.some((c) => c.id === id)) return sch;
  return { ...sch, components: sch.components.map((c) => (c.id === id ? { ...c, ...patch } : c)) };
}

export function updateWire(sch: Schematic, id: string, patch: Partial<Pick<Wire, "points">>): Schematic {
  if (!sch.wires.some((w) => w.id === id)) return sch;
  return { ...sch, wires: sch.wires.map((w) => (w.id === id ? { ...w, ...patch } : w)) };
}

export function updateText(sch: Schematic, id: string, patch: Partial<Pick<TextNote, "text" | "x" | "y">>): Schematic {
  if (!sch.texts.some((t) => t.id === id)) return sch;
  return { ...sch, texts: sch.texts.map((t) => (t.id === id ? { ...t, ...patch } : t)) };
}

/** Move the selected component or text note by a grid-snapped delta. */
export function moveSelection(sch: Schematic, sel: Selection, dx: number, dy: number): Schematic {
  if (!sel) return sch;
  if (sel.kind === "component") {
    if (!sch.components.some((c) => c.id === sel.id)) return sch;
    return {
      ...sch,
      components: sch.components.map((c) => (c.id === sel.id ? { ...c, x: c.x + dx, y: c.y + dy } : c)),
    };
  }
  if (sel.kind === "text") {
    if (!sch.texts.some((t) => t.id === sel.id)) return sch;
    return { ...sch, texts: sch.texts.map((t) => (t.id === sel.id ? { ...t, x: t.x + dx, y: t.y + dy } : t)) };
  }
  return sch;
}

/**
 * Renumber reference designators in visual order: R1, R2, C1, M1, V1, ...
 * Ports, pins, and power symbols keep their names (ports are net names).
 */
export function resetDesignators(sch: Schematic): Schematic {
  const counters = new Map<string, number>();
  const components = sch.components.map((c) => {
    const def = COMPONENT_DEFS[c.type];
    const prefix = def.refPrefix;
    if (!prefix || c.type === "PORT" || c.type === "PIN") return c;
    const n = (counters.get(prefix) ?? 0) + 1;
    counters.set(prefix, n);
    const name = `${prefix}${n}`;
    return c.name === name ? c : { ...c, name };
  });
  return { ...sch, components };
}

/** Schematic bounds in world units for a selection, or null if the selection is gone. */
export function selectionExists(sch: Schematic, sel: Selection): boolean {
  if (!sel) return false;
  if (sel.kind === "component") return sch.components.some((c) => c.id === sel.id);
  if (sel.kind === "wire") return sch.wires.some((w) => w.id === sel.id);
  return sch.texts.some((t) => t.id === sel.id);
}
