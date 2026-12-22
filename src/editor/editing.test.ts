import { describe, expect, it } from "vitest";
import { Schematic } from "../model/types";
import {
  deleteSelection,
  moveSelection,
  resetDesignators,
  rotateSelection,
  selectionExists,
  updateComponent,
  updateText,
  updateWire,
} from "./editing";

function sample(): Schematic {
  return {
    components: [
      { id: "r1", type: "R", x: 100, y: 100, rotation: 0, value: "1k", name: "R7" },
      { id: "c1", type: "C", x: 200, y: 100, rotation: 0, value: "1n", name: "C3" },
      { id: "m1", type: "NMOS", x: 300, y: 200, rotation: 3, value: "W=1u L=1u", name: "M7" },
      { id: "r2", type: "R", x: 400, y: 100, rotation: 1, value: "2k", name: "R3" },
      { id: "p1", type: "PORT", x: 80, y: 100, rotation: 2, value: "", name: "VIN" },
      { id: "g1", type: "GND", x: 100, y: 200, rotation: 0, value: "", name: "" },
      { id: "u1", type: "OPAMP", x: 500, y: 200, rotation: 0, value: "A=1e5", name: "U9" },
    ],
    wires: [
      { id: "w1", points: [{ x: 100, y: 100 }, { x: 200, y: 100 }] },
      { id: "w2", points: [{ x: 0, y: 0 }, { x: 50, y: 0 }] },
    ],
    texts: [
      { id: "t1", x: 60, y: 60, text: "Note A" },
      { id: "t2", x: 70, y: 70, text: "Note B" },
    ],
  };
}

describe("selection edits", () => {
  it("deletes the selected component, wire, or text only", () => {
    const s = sample();
    expect(deleteSelection(s, { kind: "component", id: "r1" }).components.map((c) => c.id)).toEqual([
      "c1",
      "m1",
      "r2",
      "p1",
      "g1",
      "u1",
    ]);
    expect(deleteSelection(s, { kind: "wire", id: "w1" }).wires.map((w) => w.id)).toEqual(["w2"]);
    expect(deleteSelection(s, { kind: "text", id: "t1" }).texts.map((t) => t.id)).toEqual(["t2"]);
    // Untouched collections and unknown ids are no-ops (same reference).
    expect(deleteSelection(s, null)).toBe(s);
    expect(deleteSelection(s, { kind: "component", id: "missing" })).toBe(s);
    expect(deleteSelection(s, { kind: "wire", id: "r1" })).toBe(s);
    expect(deleteSelection(s, { kind: "text", id: "missing" })).toBe(s);
    expect(s.components).toHaveLength(7);
  });

  it("rotates a selected component clockwise in quarter turns", () => {
    const s = sample();
    let next = s;
    for (let i = 0; i < 4; i++) {
      next = rotateSelection(next, { kind: "component", id: "r1" });
      expect(next.components.find((c) => c.id === "r1")!.rotation).toBe((i + 1) % 4);
    }
    expect(next.components.find((c) => c.id === "r1")!.rotation).toBe(0);
    expect(rotateSelection(s, { kind: "component", id: "m1" }).components.find((c) => c.id === "m1")!.rotation).toBe(0);
    expect(rotateSelection(s, { kind: "wire", id: "w1" })).toBe(s);
    expect(rotateSelection(s, { kind: "component", id: "missing" })).toBe(s);
    expect(rotateSelection(s, null)).toBe(s);
  });

  it("updates component, wire, and text fields immutably", () => {
    const s = sample();
    const u = updateComponent(s, "r1", { name: "R1", value: "4.7k", x: 140 });
    const r1 = u.components.find((c) => c.id === "r1")!;
    expect(r1).toMatchObject({ name: "R1", value: "4.7k", x: 140, y: 100 });
    expect(s.components.find((c) => c.id === "r1")!.name).toBe("R7");
    expect(updateComponent(s, "missing", { name: "X" })).toBe(s);

    const w = updateWire(s, "w1", { points: [{ x: 0, y: 0 }, { x: 10, y: 0 }] });
    expect(w.wires.find((x) => x.id === "w1")!.points).toHaveLength(2);
    expect(w.wires.find((x) => x.id === "w1")!.points[1].x).toBe(10);
    expect(updateWire(s, "w9", { points: [] })).toBe(s);

    const t = updateText(s, "t1", { text: "Updated" });
    expect(t.texts.find((x) => x.id === "t1")!.text).toBe("Updated");
    expect(updateText(s, "t9", { text: "x" })).toBe(s);
  });

  it("moves components and text notes by a delta", () => {
    const s = sample();
    const moved = moveSelection(s, { kind: "component", id: "r1" }, 20, -10);
    expect(moved.components.find((c) => c.id === "r1")).toMatchObject({ x: 120, y: 90 });
    const movedText = moveSelection(s, { kind: "text", id: "t1" }, 5, 5);
    expect(movedText.texts.find((t) => t.id === "t1")).toMatchObject({ x: 65, y: 65 });
    expect(moveSelection(s, { kind: "wire", id: "w1" }, 10, 10)).toBe(s);
    expect(moveSelection(s, { kind: "component", id: "missing" }, 10, 10)).toBe(s);
    expect(moveSelection(s, null, 10, 10)).toBe(s);
  });

  it("reports whether a selection still exists", () => {
    const s = sample();
    expect(selectionExists(s, { kind: "component", id: "r1" })).toBe(true);
    expect(selectionExists(s, { kind: "wire", id: "w1" })).toBe(true);
    expect(selectionExists(s, { kind: "text", id: "t1" })).toBe(true);
    expect(selectionExists(s, { kind: "component", id: "w1" })).toBe(false);
    expect(selectionExists(s, null)).toBe(false);
  });
});

describe("resetDesignators", () => {
  it("renumbers each reference prefix sequentially while preserving ports and power symbols", () => {
    const out = resetDesignators(sample());
    const byId = Object.fromEntries(out.components.map((c) => [c.id, c.name]));
    expect(byId).toEqual({
      r1: "R1",
      c1: "C1",
      m1: "M1",
      r2: "R2",
      p1: "VIN",
      g1: "",
      u1: "U1",
    });
    // Original schematic is untouched.
    expect(sample().components[0].name).toBe("R7");
  });

  it("leaves already-sequential names as the same object references", () => {
    const clean: Schematic = {
      components: [
        { id: "a", type: "R", x: 0, y: 0, rotation: 0, value: "1k", name: "R1" },
        { id: "b", type: "R", x: 0, y: 0, rotation: 0, value: "1k", name: "R2" },
      ],
      wires: [],
      texts: [],
    };
    const out = resetDesignators(clean);
    expect(out.components[0]).toBe(clean.components[0]);
    expect(out.components[1]).toBe(clean.components[1]);
  });
});
