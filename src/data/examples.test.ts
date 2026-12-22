import { describe, expect, it } from "vitest";
import { CIRCUIT_INDEX, INDEX_CATEGORIES, INDEX_LEVELS } from "./circuitIndex";
import { EXAMPLE_CATEGORIES, EXAMPLE_CIRCUITS } from "./examples";
import { checkSchematic } from "../netlist/netExtraction";

describe("built-in example circuits", () => {
  it("ships six reference circuits with unique ids", () => {
    expect(EXAMPLE_CIRCUITS.length).toBe(6);
    const ids = EXAMPLE_CIRCUITS.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  for (const example of EXAMPLE_CIRCUITS) {
    it(`${example.title}: every pin is wired and the check is clean`, () => {
      const check = checkSchematic(example.schematic);
      expect(check.errors, `errors for ${example.id}`).toEqual([]);
      expect(check.warnings, `warnings for ${example.id}`).toEqual([]);
      expect(check.ok).toBe(true);
    });

    it(`${example.title}: has a complete original breakdown`, () => {
      expect(example.title.length).toBeGreaterThan(3);
      expect(example.tagline.length).toBeGreaterThan(8);
      expect(example.description.length).toBeGreaterThan(40);
      expect(example.breakdown.overview.length).toBeGreaterThan(40);
      expect(example.breakdown.principle.length).toBeGreaterThanOrEqual(3);
      expect(example.breakdown.equations.length).toBeGreaterThanOrEqual(3);
      expect(example.breakdown.useCases.length).toBeGreaterThanOrEqual(3);
      expect(example.breakdown.drawbacks.length).toBeGreaterThanOrEqual(3);
      expect(example.breakdown.designTips.length).toBeGreaterThanOrEqual(3);
      for (const eq of example.breakdown.equations) {
        expect(eq.label.length).toBeGreaterThan(2);
        expect(eq.expr.length).toBeGreaterThan(2);
      }
    });

    it(`${example.title}: has unique component and wire ids`, () => {
      const ids = [
        ...example.schematic.components.map((c) => c.id),
        ...example.schematic.wires.map((w) => w.id),
        ...example.schematic.texts.map((t) => t.id),
      ];
      expect(new Set(ids).size).toBe(ids.length);
    });
  }

  it("exposes the expected categories", () => {
    expect(EXAMPLE_CATEGORIES.length).toBeGreaterThanOrEqual(4);
  });
});

describe("circuit index", () => {
  it("has unique ids and valid categories and levels", () => {
    const ids = CIRCUIT_INDEX.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(CIRCUIT_INDEX.length).toBeGreaterThanOrEqual(30);
    for (const topic of CIRCUIT_INDEX) {
      expect(INDEX_CATEGORIES).toContain(topic.category as (typeof INDEX_CATEGORIES)[number]);
      expect(INDEX_LEVELS).toContain(topic.level as (typeof INDEX_LEVELS)[number]);
      expect(topic.summary.length).toBeGreaterThan(30);
    }
  });

  it("links every example circuit and resolves every exampleId", () => {
    const exampleIds = new Set(EXAMPLE_CIRCUITS.map((e) => e.id));
    const linked = CIRCUIT_INDEX.filter((t) => t.exampleId);
    expect(linked.length).toBe(EXAMPLE_CIRCUITS.length);
    for (const topic of CIRCUIT_INDEX) {
      if (topic.exampleId) expect(exampleIds.has(topic.exampleId)).toBe(true);
    }
  });

  it("covers every index category", () => {
    for (const cat of INDEX_CATEGORIES) {
      expect(CIRCUIT_INDEX.some((t) => t.category === cat), `category ${cat}`).toBe(true);
    }
  });
});
