import { describe, expect, it } from "vitest";
import { CIRCUIT_INDEX, INDEX_CATEGORIES, INDEX_LEVELS } from "./circuitIndex";
import { EXAMPLE_CATEGORIES, EXAMPLE_CIRCUITS } from "./examples";
import { CIRCUIT_GUIDES, getGuide } from "./guides";
import { checkSchematic } from "../netlist/netExtraction";
import { runTransient } from "../sim/engine";
import { generateNetlist } from "../netlist/spiceExport";

describe("built-in example circuits", () => {
  it("ships seven reference circuits with unique ids", () => {
    expect(EXAMPLE_CIRCUITS.length).toBe(7);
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

describe("circuit guides", () => {
  const POWER = new Set(["GND", "VDD", "VSS", "NOCONN"]);

  it("has exactly one complete guide per built-in example", () => {
    expect(CIRCUIT_GUIDES.length).toBe(EXAMPLE_CIRCUITS.length);
    expect(new Set(CIRCUIT_GUIDES.map((g) => g.exampleId)).size).toBe(CIRCUIT_GUIDES.length);
    for (const example of EXAMPLE_CIRCUITS) expect(getGuide(example.id), example.id).not.toBeNull();
  });

  for (const guide of CIRCUIT_GUIDES) {
    it(`${guide.exampleId}: guide covers anatomy, operation, applications, limits and FAQ`, () => {
      const example = EXAMPLE_CIRCUITS.find((e) => e.id === guide.exampleId);
      expect(example, guide.exampleId).toBeTruthy();
      if (!example) return;
      expect(guide.readingTime.length).toBeGreaterThan(3);
      expect(guide.tags.length).toBeGreaterThanOrEqual(2);
      expect(guide.anatomy.length).toBeGreaterThanOrEqual(2);
      for (const p of guide.anatomy) expect(p.length).toBeGreaterThan(40);
      expect(guide.signalPath.length).toBeGreaterThanOrEqual(3);
      expect(guide.applications.length).toBeGreaterThanOrEqual(2);
      for (const app of guide.applications) {
        expect(app.title.length).toBeGreaterThan(3);
        expect(app.body.length).toBeGreaterThan(30);
      }
      expect(guide.limits.length).toBeGreaterThanOrEqual(3);
      for (const limit of guide.limits) {
        expect(limit.title.length).toBeGreaterThan(3);
        expect(limit.body.length).toBeGreaterThan(30);
      }
      expect(guide.checklist.length).toBeGreaterThanOrEqual(4);
      expect(guide.mistakes.length).toBeGreaterThanOrEqual(2);
      expect(guide.faq.length).toBeGreaterThanOrEqual(2);
      for (const entry of guide.faq) {
        expect(entry.q.length).toBeGreaterThan(5);
        expect(entry.a.length).toBeGreaterThan(30);
      }
      const topicIds = new Set(CIRCUIT_INDEX.map((t) => t.id));
      expect(guide.related.length).toBeGreaterThanOrEqual(2);
      for (const id of guide.related) expect(topicIds.has(id), `related ${id}`).toBe(true);
      for (const c of example.schematic.components) {
        if (POWER.has(c.type)) continue;
        expect(guide.partNotes[c.name], `${guide.exampleId} part note for ${c.name}`).toBeTruthy();
      }
    });
  }

  it("documents the I2C open-drain limits with a speed-mode table and rise-time analysis", () => {
    const guide = getGuide("i2c-open-drain");
    expect(guide).not.toBeNull();
    if (!guide) return;
    expect(guide.limitsTable).toBeTruthy();
    expect(guide.limitsTable!.rows.length).toBeGreaterThanOrEqual(4);
    const tableText = guide.limitsTable ? guide.limitsTable.rows.flat().join(" ") : "";
    const text = `${guide.anatomy.join(" ")} ${guide.signalPath.join(" ")} ${guide.limits.map((l) => `${l.title} ${l.body}`).join(" ")} ${tableText}`;
    expect(text).toMatch(/open-drain/i);
    expect(text).toMatch(/rise time/i);
    expect(text).toMatch(/100 kbit\/s|400 kbit\/s/);
    expect(text).toMatch(/RPU/);
  });

  it("ships a clean, settled I2C example with a fast fall and RC rise", () => {
    const ex = EXAMPLE_CIRCUITS.find((e) => e.id === "i2c-open-drain")!;
    expect(ex.sim).toEqual({ step: "100n", stop: "20u" });
    const deck = generateNetlist(ex.schematic, { name: ex.id, format: "spice", process: "generic" }).replace(
      /^\.tran .*$/m,
      ".tran 100n 20u"
    );
    const result = runTransient(deck);
    expect(result.waveforms.length).toBeGreaterThan(0);
    const sda = result.waveforms.find((w) => w.name.toLowerCase() === "v(sda)");
    expect(sda, "SDA waveform").toBeTruthy();
    if (!sda) return;
    const vs = sda.v;
    const vmax = Math.max(...vs);
    const vmin = Math.min(...vs);
    expect(vmax).toBeGreaterThan(2.8);
    expect(vmin).toBeLessThan(0.6);
    // The rising edge is set by RPU*CBUS = 470 ns, so the 30-70 % rise should
    // land near 0.847*470 ns ~ 400 ns (within the 100 ns step resolution).
    const times = sda.t;
    const cross = (level: number, from: number): number => {
      for (let i = Math.max(1, from); i < vs.length; i++) {
        if (vs[i - 1] < level && vs[i] >= level) {
          const f = (level - vs[i - 1]) / (vs[i] - vs[i - 1]);
          return times[i - 1] + f * (times[i] - times[i - 1]);
        }
      }
      return NaN;
    };
    const t30 = cross(0.3 * vmax, 1);
    const t70 = cross(0.7 * vmax, 1);
    expect(t30).toBeGreaterThan(0);
    expect(t70).toBeGreaterThan(t30);
    expect(t70 - t30).toBeGreaterThan(250e-9);
    expect(t70 - t30).toBeLessThan(650e-9);
  });
});
