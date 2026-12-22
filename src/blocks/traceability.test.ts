import { describe, expect, it } from "vitest";
import { BLOCK_BY_ID, DESIGN_BLOCKS } from "./blockCatalog";
import { CHANGE_LOG, REQUIREMENTS, RISKS, VERIFICATIONS } from "./designRecords";
import {
  EMPTY_OVERRIDES,
  applyOverrides,
  buildMatrix,
  exportMatrixCsv,
  exportTraceabilityMarkdown,
  filterBlocks,
  findGaps,
  riskBand,
  riskPriority,
  rollUpBlock,
  summarize,
  TraceOverrides,
} from "./traceability";
import { Requirement, RiskItem, VerificationItem } from "./types";

function risk(s: number, o: number, d: number, mitigation = "Reduce gain."): RiskItem {
  return {
    id: "RISK-T",
    blockId: "common-source-amp",
    failureMode: "mode",
    effect: "effect",
    severity: s,
    occurrence: o,
    detection: d,
    mitigation,
  };
}

describe("risk evaluation", () => {
  it("multiplies severity, occurrence, and detection into an RPN", () => {
    expect(riskPriority({ severity: 6, occurrence: 5, detection: 4 })).toBe(120);
    expect(riskPriority({ severity: 1, occurrence: 1, detection: 1 })).toBe(1);
  });

  it("bands RPN into low, medium, and high", () => {
    expect(riskBand(1)).toBe("low");
    expect(riskBand(40)).toBe("low");
    expect(riskBand(41)).toBe("medium");
    expect(riskBand(100)).toBe("medium");
    expect(riskBand(101)).toBe("high");
    expect(riskBand(1000)).toBe("high");
  });
});

describe("built-in design-control records", () => {
  it("contain no unresolved traceability gaps", () => {
    const gaps = findGaps(REQUIREMENTS, DESIGN_BLOCKS, VERIFICATIONS, RISKS);
    expect(gaps).toEqual([]);
  });

  it("resolve every requirement, block, and verification reference", () => {
    const blockIds = new Set(BLOCK_BY_ID ? Object.keys(BLOCK_BY_ID) : []);
    const verById = new Map(VERIFICATIONS.map((v) => [v.id, v]));
    const reqIds = new Set<string>();
    for (const r of REQUIREMENTS) {
      expect(reqIds.has(r.id), `duplicate requirement ${r.id}`).toBe(false);
      reqIds.add(r.id);
      expect(r.blockIds.length, r.id).toBeGreaterThan(0);
      for (const id of r.blockIds) expect(blockIds.has(id), `${r.id} → ${id}`).toBe(true);
      const ver = verById.get(r.verificationId ?? "");
      expect(ver, `${r.id} verification`).toBeDefined();
      expect(ver!.blockId === "catalog" || r.blockIds.includes(ver!.blockId), `${r.id} ver block`).toBe(true);
      expect(["analysis", "simulation", "inspection", "test"]).toContain(ver!.method);
    }
    for (const v of VERIFICATIONS) {
      expect(["planned", "passed", "failed"]).toContain(v.status);
      expect(v.procedure.length, v.id).toBeGreaterThan(20);
      expect(v.passCriteria.length, v.id).toBeGreaterThan(20);
      expect(v.evidence.length, v.id).toBeGreaterThan(10);
      if (v.status === "passed") expect(v.evidence, v.id).not.toMatch(/^Pending/i);
    }
  });

  it("cover every block, risk entry, and change record with known ids", () => {
    const ids = new Set(BLOCK_BY_ID ? Object.keys(BLOCK_BY_ID) : []);
    expect(new Set(REQUIREMENTS.map((r) => r.id)).size).toBe(REQUIREMENTS.length);
    expect(new Set(VERIFICATIONS.map((v) => v.id)).size).toBe(VERIFICATIONS.length);
    expect(new Set(RISKS.map((r) => r.id)).size).toBe(RISKS.length);
    expect(new Set(CHANGE_LOG.map((c) => c.id)).size).toBe(CHANGE_LOG.length);
    for (const r of RISKS) {
      expect(ids.has(r.blockId), r.id).toBe(true);
      for (const score of [r.severity, r.occurrence, r.detection]) {
        expect(score).toBeGreaterThanOrEqual(1);
        expect(score).toBeLessThanOrEqual(10);
      }
      expect(r.mitigation.length, r.id).toBeGreaterThan(20);
    }
    for (const c of CHANGE_LOG) {
      expect(ids.has(c.blockId), c.id).toBe(true);
      expect(c.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      const block = BLOCK_BY_ID[c.blockId];
      expect(c.revision <= block.revision || block.revision === c.revision, `${c.id} revision`).toBe(true);
    }
    const traced = new Set(REQUIREMENTS.flatMap((r) => r.blockIds));
    for (const b of DESIGN_BLOCKS) expect(traced.has(b.id), `${b.id} is traced`).toBe(true);
    for (const b of DESIGN_BLOCKS) {
      expect(RISKS.some((r) => r.blockId === b.id), `${b.id} has a risk entry`).toBe(true);
      expect(CHANGE_LOG.some((c) => c.blockId === b.id), `${b.id} has a change entry`).toBe(true);
    }
  });

  it("summarises to full coverage with no blocking gaps", () => {
    const summary = summarize(REQUIREMENTS, DESIGN_BLOCKS, VERIFICATIONS, RISKS);
    expect(summary.blocks).toBe(DESIGN_BLOCKS.length);
    expect(summary.requirements).toBe(REQUIREMENTS.length);
    expect(summary.userRequirements + summary.designRequirements).toBe(REQUIREMENTS.length);
    expect(summary.verifiedRequirements).toBe(REQUIREMENTS.length);
    expect(summary.coveragePct).toBe(100);
    expect(summary.verificationsPassed).toBe(summary.verificationsTotal);
    expect(summary.verificationsPlanned).toBe(0);
    expect(summary.blockingGaps).toBe(0);
    expect(summary.openItems).toBe(0);
    expect(summary.risksTotal).toBe(RISKS.length);
    expect(summary.maxRpn).toBe(Math.max(...RISKS.map(riskPriority)));
    expect(summary.highRisks).toBe(RISKS.filter((r) => riskBand(riskPriority(r)) === "high").length);
    expect(Object.values(summary.maturity).reduce((a, b) => a + b, 0)).toBe(DESIGN_BLOCKS.length);
    expect(summary.maturity.verified).toBeGreaterThan(0);
    expect(summary.maturity.simulated).toBeGreaterThan(0);
  });
});

describe("traceability matrix", () => {
  it("marks every built-in requirement as covered", () => {
    const matrix = buildMatrix(REQUIREMENTS, DESIGN_BLOCKS, VERIFICATIONS);
    expect(matrix.length).toBe(REQUIREMENTS.length);
    for (const row of matrix) {
      expect(row.coverage, row.requirement.id).toBe("covered");
      expect(row.blocks.length, row.requirement.id).toBe(row.requirement.blockIds.length);
      expect(row.verification, row.requirement.id).toBeDefined();
    }
  });

  it("detects missing links, failed evidence, and pending evidence", () => {
    const block = BLOCK_BY_ID["rc-lowpass"];
    const ver = VERIFICATIONS.find((v) => v.id === "VER-014")!;
    const base: Requirement = {
      id: "REQ-T1",
      title: "t",
      statement: "s",
      kind: "design",
      priority: "must",
      blockIds: ["rc-lowpass"],
      verificationId: "VER-T1",
      status: "verified",
    };
    const pending: VerificationItem = { ...ver, id: "VER-T1", status: "planned" };
    const passed: VerificationItem = { ...ver, id: "VER-T1", status: "passed" };
    const failed: VerificationItem = { ...ver, id: "VER-T1", status: "failed" };

    expect(buildMatrix([base], [block], [passed])[0].coverage).toBe("covered");
    expect(buildMatrix([base], [block], [pending])[0].coverage).toBe("partial");
    expect(buildMatrix([base], [block], [failed])[0].coverage).toBe("gap");
    expect(buildMatrix([base], [block], [])[0].coverage).toBe("gap");
    expect(buildMatrix([{ ...base, blockIds: ["ghost"] }], [block], [passed])[0].coverage).toBe("gap");
    expect(buildMatrix([{ ...base, status: "approved" }], [block], [passed])[0].coverage).toBe("partial");
  });

  it("reports blocking and non-blocking gaps with distinct kinds", () => {
    const block = BLOCK_BY_ID["rc-lowpass"];
    const ver = VERIFICATIONS.find((v) => v.id === "VER-014")!;
    const req: Requirement = {
      id: "REQ-T1",
      title: "t",
      statement: "s",
      kind: "design",
      priority: "must",
      blockIds: ["rc-lowpass"],
      status: "approved",
    };
    // Unlinked requirement + missing verification + orphan block.
    const gaps = findGaps([{ ...req, blockIds: [] }], [block], [], []);
    const kinds = gaps.map((g) => g.kind).sort();
    expect(kinds).toEqual(["missing-verification", "orphan-block", "unlinked-requirement"]);
    expect(gaps.every((g) => g.blocking)).toBe(true);

    // Unknown block reference.
    const unknown = findGaps(
      [{ ...req, blockIds: ["rc-lowpass", "unknown-block"], verificationId: "VER-T1" }],
      [block],
      [{ ...ver, id: "VER-T1", status: "planned" }],
      []
    );
    expect(unknown.map((g) => g.kind).sort()).toEqual(["missing-block", "pending-verification"]);
    expect(unknown.find((g) => g.kind === "missing-block")!.blocking).toBe(true);

    // Pending verification is a non-blocking follow-up; failed verification blocks.
    const pendingGaps = findGaps(
      [{ ...req, verificationId: "VER-T1" }],
      [block],
      [{ ...ver, id: "VER-T1", status: "planned" }],
      []
    );
    expect(pendingGaps).toHaveLength(1);
    expect(pendingGaps[0]).toMatchObject({ kind: "pending-verification", blocking: false });

    const failedGaps = findGaps(
      [{ ...req, verificationId: "VER-T1" }],
      [block],
      [{ ...ver, id: "VER-T1", status: "failed" }],
      []
    );
    expect(failedGaps[0]).toMatchObject({ kind: "failed-verification", blocking: true });

    // Passing evidence with a non-verified requirement is a status mismatch follow-up.
    const mismatch = findGaps(
      [{ ...req, verificationId: "VER-T1" }],
      [block],
      [{ ...ver, id: "VER-T1", status: "passed" }],
      []
    );
    expect(mismatch[0]).toMatchObject({ kind: "status-mismatch", blocking: false });
  });

  it("flags only high risks that lack a mitigation", () => {
    const base: Requirement = {
      id: "REQ-T1",
      title: "t",
      statement: "s",
      kind: "design",
      priority: "must",
      blockIds: ["common-source-amp"],
      verificationId: "VER-T2",
      status: "verified",
    };
    const ver: VerificationItem = {
      id: "VER-T2",
      blockId: "common-source-amp",
      method: "test",
      title: "t",
      procedure: "p",
      passCriteria: "c",
      status: "passed",
      evidence: "e",
    };
    const blocks = [BLOCK_BY_ID["common-source-amp"]];
    const highUnmitigated = risk(10, 10, 10, "   ");
    const highMitigated = risk(8, 8, 8, "Bias from a mirrored source.");
    const mediumUnmitigated = risk(4, 3, 3, ""); // RPN 36 → low band, empty mitigation allowed
    expect(findGaps([base], blocks, [ver], [highUnmitigated])[0]).toMatchObject({
      kind: "uncontrolled-high-risk",
      blocking: true,
    });
    expect(findGaps([base], blocks, [ver], [highMitigated])).toEqual([]);
    expect(findGaps([base], blocks, [ver], [mediumUnmitigated])).toEqual([]);
  });
});

describe("per-block roll-up and filters", () => {
  it("rolls up requirements, evidence, risks, and history for one block", () => {
    const roll = rollUpBlock(
      BLOCK_BY_ID["nmos-current-mirror"],
      REQUIREMENTS,
      VERIFICATIONS,
      RISKS,
      CHANGE_LOG
    );
    // The four generic user requirements apply to every block; DR-004 is block-specific.
    expect(roll.requirements.map((r) => r.id)).toEqual(["UR-001", "UR-002", "UR-003", "UR-004", "DR-004"]);
    expect(roll.verifications.map((v) => v.id)).toEqual(["VER-013"]);
    expect(roll.passed).toBe(1);
    expect(roll.total).toBe(1);
    expect(roll.tracedPct).toBe(100);
    expect(roll.maxRpn).toBe(riskPriority(RISKS.find((r) => r.blockId === "nmos-current-mirror")!));
    expect(roll.openRisks).toBe(1);
    expect(roll.changes.length).toBe(1);
  });

  it("filters blocks by query, category, and maturity", () => {
    expect(filterBlocks(DESIGN_BLOCKS, { query: "mirror" }).map((b) => b.id)).toEqual(["five-transistor-ota", "nmos-current-mirror"]);
    expect(filterBlocks(DESIGN_BLOCKS, { query: "mirror", category: "References & Biasing" }).map((b) => b.id)).toEqual([
      "nmos-current-mirror",
    ]);
    expect(filterBlocks(DESIGN_BLOCKS, { query: "diode-connected", category: "References & Biasing" }).map((b) => b.id)).toEqual([
      "nmos-current-mirror",
      "diode-bias-reference",
    ]);
    expect(filterBlocks(DESIGN_BLOCKS, { query: "diode-connected" }).every((b) => b.tags.length > 0)).toBe(true);
    expect(filterBlocks(DESIGN_BLOCKS, { category: "Passives & Filters" }).every((b) => b.category === "Passives & Filters")).toBe(true);
    expect(filterBlocks(DESIGN_BLOCKS, { maturity: "verified" }).every((b) => b.maturity === "verified")).toBe(true);
    expect(filterBlocks(DESIGN_BLOCKS, { query: "no-such-block-xyz" })).toEqual([]);
    expect(filterBlocks(DESIGN_BLOCKS, { category: "All", maturity: "All" })).toHaveLength(DESIGN_BLOCKS.length);
  });
});

describe("local status overrides", () => {
  it("layers requirement and verification status overrides without mutating built-ins", () => {
    const overrides: TraceOverrides = {
      requirementStatus: { "DR-001": "approved" },
      verificationStatus: { "VER-010": "failed" },
      addedRequirements: [
        {
          id: "DR-900",
          title: "New requirement",
          statement: "A user-added requirement with no links yet.",
          kind: "design",
          priority: "should",
          blockIds: [],
          status: "draft",
        },
      ],
    };
    const applied = applyOverrides({ requirements: REQUIREMENTS, verifications: VERIFICATIONS }, overrides);
    expect(applied.requirements.find((r) => r.id === "DR-001")!.status).toBe("approved");
    expect(applied.verifications.find((v) => v.id === "VER-010")!.status).toBe("failed");
    expect(applied.requirements.some((r) => r.id === "DR-900")).toBe(true);
    // Built-ins untouched.
    expect(REQUIREMENTS.find((r) => r.id === "DR-001")!.status).toBe("verified");
    expect(VERIFICATIONS.find((v) => v.id === "VER-010")!.status).toBe("passed");

    const gaps = findGaps(applied.requirements, DESIGN_BLOCKS, applied.verifications, RISKS);
    expect(gaps.some((g) => g.kind === "failed-verification" && g.blocking && g.requirementId === "DR-001")).toBe(true);
    expect(gaps.some((g) => g.kind === "unlinked-requirement" && g.requirementId === "DR-900")).toBe(true);
    expect(gaps.every((g) => g.requirementId !== "DR-002")).toBe(true);

    const summary = summarize(applied.requirements, DESIGN_BLOCKS, applied.verifications, RISKS);
    // Blocking: DR-001 failed evidence, DR-900 unlinked and missing verification.
    expect(summary.coveragePct).toBeLessThan(100);
    expect(summary.blockingGaps).toBe(3);
  });

  it("treats empty overrides as the built-in state", () => {
    const applied = applyOverrides({ requirements: REQUIREMENTS, verifications: VERIFICATIONS }, EMPTY_OVERRIDES);
    expect(applied.requirements).toEqual(REQUIREMENTS);
    expect(applied.verifications).toEqual(VERIFICATIONS);
  });
});

describe("exports", () => {
  it("exports a Markdown design-control report with all required sections", () => {
    const md = exportTraceabilityMarkdown({
      blocks: DESIGN_BLOCKS,
      requirements: REQUIREMENTS,
      verifications: VERIFICATIONS,
      risks: RISKS,
      changes: CHANGE_LOG,
    });
    for (const heading of [
      "# AttriNano Devices — Design Controls & Traceability Report",
      "## Summary",
      "## Requirement Traceability Matrix",
      "## Risk Register",
      "## Verification Evidence",
      "## Revision History",
      "## Open Traceability Items",
    ]) {
      expect(md, heading).toContain(heading);
    }
    expect(md).toContain("DR-001 — Common-source gain and headroom");
    expect(md).toContain("VER-010");
    expect(md).toContain("RISK-001");
    expect(md).toContain("CHG-012");
    expect(md).toContain("No open traceability gaps.");
    expect(md).not.toContain("undefined");
    // Pipe characters in cells are escaped so the tables stay well-formed.
    const rows = md.split(/\r?\n/).filter((l) => l.startsWith("|"));
    expect(rows.length).toBeGreaterThan(REQUIREMENTS.length + VERIFICATIONS.length + RISKS.length);
  });

  it("reports open items in Markdown when gaps exist", () => {
    const md = exportTraceabilityMarkdown({
      blocks: DESIGN_BLOCKS,
      requirements: [
        ...REQUIREMENTS,
        {
          id: "DR-901",
          title: "Unlinked",
          statement: "Added locally without links.",
          kind: "design",
          priority: "could",
          blockIds: [],
          status: "draft",
        },
      ],
      verifications: VERIFICATIONS.map((v) => (v.id === "VER-010" ? { ...v, status: "planned" as const } : v)),
      risks: RISKS,
      changes: CHANGE_LOG,
    });
    expect(md).toContain("**Blocking** (unlinked-requirement): DR-901 has no implementing block.");
    expect(md).toContain("Follow-up (pending-verification): DR-001 awaits verification VER-010");
    expect(md).not.toContain("No open traceability gaps.");
  });

  it("exports the traceability matrix as CSV with one row per requirement", () => {
    const csv = exportMatrixCsv({
      blocks: DESIGN_BLOCKS,
      requirements: REQUIREMENTS,
      verifications: VERIFICATIONS,
    });
    const lines = csv.trim().split("\n");
    expect(lines).toHaveLength(REQUIREMENTS.length + 1);
    expect(lines[0]).toBe(
      "Requirement ID,Requirement,Kind,Priority,Status,Blocks,Verification ID,Verification method,Verification status,Coverage"
    );
    expect(lines[1]).toContain("UR-001");
    expect(lines[1]).toContain(",covered");
    // CSV escaping for names containing commas or quotes.
    const tricky: Requirement = {
      id: "REQ-CSV",
      title: 'Gain, "flat" across band',
      statement: "s",
      kind: "design",
      priority: "must",
      blockIds: ["rc-lowpass"],
      verificationId: "VER-014",
      status: "verified",
    };
    const trickyCsv = exportMatrixCsv({ blocks: DESIGN_BLOCKS, requirements: [tricky], verifications: VERIFICATIONS });
    expect(trickyCsv.split("\n")[1]).toContain('"Gain, ""flat"" across band"');
  });
});
