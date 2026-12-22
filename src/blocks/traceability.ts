import {
  BlockCategory,
  ChangeEntry,
  DesignBlock,
  Maturity,
  MATURITY_ORDER,
  Requirement,
  RequirementStatus,
  RiskItem,
  VerificationItem,
  VerificationStatus,
} from "./types";

/* ---------------------------- risk evaluation ---------------------------- */

/** Risk priority number: severity × occurrence × detection (1–10 each). */
export function riskPriority(risk: Pick<RiskItem, "severity" | "occurrence" | "detection">): number {
  return risk.severity * risk.occurrence * risk.detection;
}

export type RiskBand = "low" | "medium" | "high";

export function riskBand(rpn: number): RiskBand {
  if (rpn > 100) return "high";
  if (rpn > 40) return "medium";
  return "low";
}

/* --------------------------- traceability matrix --------------------------- */

export type Coverage = "covered" | "partial" | "gap";

export interface MatrixRow {
  requirement: Requirement;
  blocks: DesignBlock[];
  verification?: VerificationItem;
  coverage: Coverage;
}

export function buildMatrix(
  requirements: Requirement[],
  blocks: DesignBlock[],
  verifications: VerificationItem[]
): MatrixRow[] {
  const blockMap = new Map(blocks.map((b) => [b.id, b]));
  const verMap = new Map(verifications.map((v) => [v.id, v]));
  return requirements.map((requirement) => {
    const linked = requirement.blockIds.map((id) => blockMap.get(id)).filter((b): b is DesignBlock => !!b);
    const verification = requirement.verificationId ? verMap.get(requirement.verificationId) : undefined;
    let coverage: Coverage;
    if (!linked.length || !verification || linked.length < requirement.blockIds.length) coverage = "gap";
    else if (verification.status === "passed" && requirement.status === "verified") coverage = "covered";
    else if (verification.status === "failed") coverage = "gap";
    else coverage = "partial";
    return { requirement, blocks: linked, verification, coverage };
  });
}

export type GapKind =
  | "unlinked-requirement"
  | "missing-block"
  | "missing-verification"
  | "failed-verification"
  | "pending-verification"
  | "status-mismatch"
  | "orphan-block"
  | "uncontrolled-high-risk";

export interface TraceGap {
  kind: GapKind;
  /** blocking gaps prevent a clean design review; informational gaps are reminders */
  blocking: boolean;
  message: string;
  requirementId?: string;
  blockId?: string;
}

/**
 * Inspect the design-control records for traceability gaps.
 * Blocking gaps are structural problems (missing links, failed evidence, orphan
 * blocks, unmitigated high risks). Pending verifications and status mismatches
 * are reported as non-blocking open items.
 */
export function findGaps(
  requirements: Requirement[],
  blocks: DesignBlock[],
  verifications: VerificationItem[],
  risks: RiskItem[] = []
): TraceGap[] {
  const gaps: TraceGap[] = [];
  const blockIds = new Set(blocks.map((b) => b.id));
  const verMap = new Map(verifications.map((v) => [v.id, v]));
  const referenced = new Set<string>();

  for (const req of requirements) {
    if (!req.blockIds.length) {
      gaps.push({
        kind: "unlinked-requirement",
        blocking: true,
        requirementId: req.id,
        message: `${req.id} has no implementing block.`,
      });
    }
    for (const id of req.blockIds) {
      referenced.add(id);
      if (!blockIds.has(id)) {
        gaps.push({
          kind: "missing-block",
          blocking: true,
          requirementId: req.id,
          blockId: id,
          message: `${req.id} references unknown block "${id}".`,
        });
      }
    }
    const ver = req.verificationId ? verMap.get(req.verificationId) : undefined;
    if (!req.verificationId || !ver) {
      gaps.push({
        kind: "missing-verification",
        blocking: true,
        requirementId: req.id,
        message: `${req.id} has no verification evidence record.`,
      });
      continue;
    }
    if (ver.status === "failed") {
      gaps.push({
        kind: "failed-verification",
        blocking: true,
        requirementId: req.id,
        message: `${req.id} verification ${ver.id} failed.`,
      });
    } else if (ver.status === "planned") {
      gaps.push({
        kind: "pending-verification",
        blocking: false,
        requirementId: req.id,
        message: `${req.id} awaits verification ${ver.id} (${ver.title}).`,
      });
    } else if (req.status !== "verified") {
      gaps.push({
        kind: "status-mismatch",
        blocking: false,
        requirementId: req.id,
        message: `${req.id} has passing evidence ${ver.id} but is still marked ${req.status}.`,
      });
    }
  }

  for (const block of blocks) {
    if (!referenced.has(block.id)) {
      gaps.push({
        kind: "orphan-block",
        blocking: true,
        blockId: block.id,
        message: `Block "${block.name}" has no requirement tracing to it.`,
      });
    }
  }

  for (const risk of risks) {
    if (riskBand(riskPriority(risk)) === "high" && !risk.mitigation.trim()) {
      gaps.push({
        kind: "uncontrolled-high-risk",
        blocking: true,
        blockId: risk.blockId,
        message: `${risk.id} is a high risk with no mitigation.`,
      });
    }
  }

  return gaps;
}

/* ------------------------------- summary ------------------------------- */

export interface CoverageSummary {
  blocks: number;
  requirements: number;
  userRequirements: number;
  designRequirements: number;
  verifiedRequirements: number;
  coveragePct: number;
  verificationsTotal: number;
  verificationsPassed: number;
  verificationsPlanned: number;
  risksTotal: number;
  openRisks: number;
  highRisks: number;
  maxRpn: number;
  blockingGaps: number;
  openItems: number;
  maturity: Record<Maturity, number>;
}

export function summarize(
  requirements: Requirement[],
  blocks: DesignBlock[],
  verifications: VerificationItem[],
  risks: RiskItem[] = []
): CoverageSummary {
  const matrix = buildMatrix(requirements, blocks, verifications);
  const gaps = findGaps(requirements, blocks, verifications, risks);
  const verified = matrix.filter((r) => r.coverage === "covered").length;
  const maturity = Object.fromEntries(MATURITY_ORDER.map((m) => [m, 0])) as Record<Maturity, number>;
  for (const b of blocks) maturity[b.maturity] = (maturity[b.maturity] ?? 0) + 1;
  const rpns = risks.map(riskPriority);
  return {
    blocks: blocks.length,
    requirements: requirements.length,
    userRequirements: requirements.filter((r) => r.kind === "user").length,
    designRequirements: requirements.filter((r) => r.kind === "design").length,
    verifiedRequirements: verified,
    coveragePct: requirements.length ? Math.round((verified / requirements.length) * 100) : 0,
    verificationsTotal: verifications.length,
    verificationsPassed: verifications.filter((v) => v.status === "passed").length,
    verificationsPlanned: verifications.filter((v) => v.status === "planned").length,
    risksTotal: risks.length,
    openRisks: rpns.filter((v) => riskBand(v) !== "low").length,
    highRisks: rpns.filter((v) => riskBand(v) === "high").length,
    maxRpn: rpns.length ? Math.max(...rpns) : 0,
    blockingGaps: gaps.filter((g) => g.blocking).length,
    openItems: gaps.filter((g) => !g.blocking).length,
    maturity,
  };
}

/* --------------------------- per-block roll-up --------------------------- */

export interface BlockControls {
  block: DesignBlock;
  requirements: Requirement[];
  verifications: VerificationItem[];
  risks: RiskItem[];
  changes: ChangeEntry[];
  maxRpn: number;
  openRisks: number;
  passed: number;
  total: number;
  tracedPct: number;
}

export function rollUpBlock(
  block: DesignBlock,
  requirements: Requirement[],
  verifications: VerificationItem[],
  risks: RiskItem[],
  changes: ChangeEntry[]
): BlockControls {
  const reqs = requirements.filter((r) => r.blockIds.includes(block.id));
  const vers = verifications.filter((v) => v.blockId === block.id);
  const rks = risks.filter((r) => r.blockId === block.id);
  const chgs = changes
    .filter((c) => c.blockId === block.id)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));
  const passed = vers.filter((v) => v.status === "passed").length;
  const linked = reqs.length ? (reqs.filter((r) => r.verificationId).length / reqs.length) * 100 : 0;
  return {
    block,
    requirements: reqs,
    verifications: vers,
    risks: rks,
    changes: chgs,
    maxRpn: rks.length ? Math.max(...rks.map(riskPriority)) : 0,
    openRisks: rks.filter((r) => riskBand(riskPriority(r)) !== "low").length,
    passed,
    total: vers.length,
    tracedPct: Math.round(linked),
  };
}

/* ------------------------------ filtering ------------------------------ */

export function filterBlocks(
  blocks: DesignBlock[],
  opts: { query?: string; category?: BlockCategory | "All"; maturity?: Maturity | "All" } = {}
): DesignBlock[] {
  const q = (opts.query || "").trim().toLowerCase();
  return blocks.filter((b) => {
    if (opts.category && opts.category !== "All" && b.category !== opts.category) return false;
    if (opts.maturity && opts.maturity !== "All" && b.maturity !== opts.maturity) return false;
    if (!q) return true;
    const hay = [b.name, b.summary, b.id, b.category, ...b.tags, ...b.ports.map((p) => p.name)].join(" ").toLowerCase();
    return q.split(/\s+/).every((word) => hay.includes(word));
  });
}

/* ---------------------------- status overrides ---------------------------- */

/** Local edits layered over the built-in design records. */
export interface TraceOverrides {
  requirementStatus: Record<string, RequirementStatus>;
  verificationStatus: Record<string, VerificationStatus>;
  addedRequirements: Requirement[];
}

export const EMPTY_OVERRIDES: TraceOverrides = {
  requirementStatus: {},
  verificationStatus: {},
  addedRequirements: [],
};

export function applyOverrides(
  base: { requirements: Requirement[]; verifications: VerificationItem[] },
  overrides: TraceOverrides
): { requirements: Requirement[]; verifications: VerificationItem[] } {
  const requirements = [...base.requirements, ...(overrides.addedRequirements || [])].map((r) =>
    overrides.requirementStatus?.[r.id] ? { ...r, status: overrides.requirementStatus[r.id] } : r
  );
  const verifications = base.verifications.map((v) =>
    overrides.verificationStatus?.[v.id] ? { ...v, status: overrides.verificationStatus[v.id] } : v
  );
  return { requirements, verifications };
}

/* ------------------------------- exports ------------------------------- */

function csvCell(value: string | number | undefined): string {
  const s = String(value ?? "");
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Requirement traceability matrix as RFC 4180-style CSV for spreadsheets. */
export function exportMatrixCsv(input: Pick<DesignControlInput, "blocks" | "requirements" | "verifications">): string {
  const rows = buildMatrix(input.requirements, input.blocks, input.verifications);
  const header = [
    "Requirement ID",
    "Requirement",
    "Kind",
    "Priority",
    "Status",
    "Blocks",
    "Verification ID",
    "Verification method",
    "Verification status",
    "Coverage",
  ];
  const lines = [header.map(csvCell).join(",")];
  for (const row of rows) {
    lines.push(
      [
        row.requirement.id,
        row.requirement.title,
        row.requirement.kind,
        row.requirement.priority,
        row.requirement.status,
        row.blocks.map((b) => b.name).join("; "),
        row.verification?.id ?? "",
        row.verification?.method ?? "",
        row.verification?.status ?? "",
        row.coverage,
      ]
        .map(csvCell)
        .join(",")
    );
  }
  return lines.join("\n") + "\n";
}

function cell(text: string | number | undefined): string {
  return String(text ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
}

function table(headers: string[], rows: (string | number | undefined)[][]): string[] {
  return [
    `| ${headers.map(cell).join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((r) => `| ${r.map(cell).join(" | ")} |`),
  ];
}

export interface DesignControlInput {
  blocks: DesignBlock[];
  requirements: Requirement[];
  verifications: VerificationItem[];
  risks: RiskItem[];
  changes: ChangeEntry[];
}

/** Render the full design-control report as Markdown for design reviews. */
export function exportTraceabilityMarkdown(input: DesignControlInput): string {
  const { blocks, requirements, verifications, risks, changes } = input;
  const summary = summarize(requirements, blocks, verifications, risks);
  const matrix = buildMatrix(requirements, blocks, verifications);
  const blockName = new Map(blocks.map((b) => [b.id, b.name]));
  const gaps = findGaps(requirements, blocks, verifications, risks);

  const out: string[] = [];
  out.push("# AttriNano Devices — Design Controls & Traceability Report", "");
  out.push("Block library requirements, verification evidence, risk controls, and revisions.", "");

  out.push("## Summary", "");
  out.push(`- Design blocks: ${summary.blocks}`);
  out.push(
    `- Requirements: ${summary.requirements} (${summary.userRequirements} user, ${summary.designRequirements} design)`
  );
  out.push(`- Verified requirements: ${summary.verifiedRequirements} / ${summary.requirements} (${summary.coveragePct}%)`);
  out.push(`- Verification evidence: ${summary.verificationsPassed} passed, ${summary.verificationsPlanned} planned, of ${summary.verificationsTotal}`);
  out.push(`- Risks: ${summary.risksTotal} total, ${summary.openRisks} above low, ${summary.highRisks} high (max RPN ${summary.maxRpn})`);
  out.push(`- Blocking traceability gaps: ${summary.blockingGaps}; open follow-ups: ${summary.openItems}`);
  out.push("");

  out.push("## Requirement Traceability Matrix", "");
  out.push(
    ...table(
      ["Requirement", "Kind", "Priority", "Status", "Blocks", "Verification", "Evidence", "Coverage"],
      matrix.map((row) => [
        `${row.requirement.id} — ${row.requirement.title}`,
        row.requirement.kind,
        row.requirement.priority,
        row.requirement.status,
        row.blocks.map((b) => b.name).join(", ") || "—",
        row.verification ? `${row.verification.id} (${row.verification.method}, ${row.verification.status})` : "—",
        row.verification?.evidence,
        row.coverage,
      ])
    )
  );
  out.push("");

  out.push("## Risk Register", "");
  out.push(
    ...table(
      ["Risk", "Block", "Failure mode", "Effect", "S", "O", "D", "RPN", "Band", "Mitigation"],
      risks.map((r) => {
        const rpn = riskPriority(r);
        return [
          r.id,
          blockName.get(r.blockId) ?? r.blockId,
          r.failureMode,
          r.effect,
          r.severity,
          r.occurrence,
          r.detection,
          rpn,
          riskBand(rpn),
          r.mitigation,
        ];
      })
    )
  );
  out.push("");

  out.push("## Verification Evidence", "");
  out.push(
    ...table(
      ["ID", "Block", "Method", "Title", "Status", "Pass criteria", "Evidence"],
      verifications.map((v) => [
        v.id,
        v.blockId === "catalog" ? "Catalog" : blockName.get(v.blockId) ?? v.blockId,
        v.method,
        v.title,
        v.status,
        v.passCriteria,
        v.evidence,
      ])
    )
  );
  out.push("");

  out.push("## Revision History", "");
  const sorted = changes.slice().sort((a, b) => `${a.blockId}${a.date}`.localeCompare(`${b.blockId}${b.date}`));
  out.push(
    ...table(
      ["Change", "Block", "Revision", "Date", "Summary"],
      sorted.map((c) => [c.id, blockName.get(c.blockId) ?? c.blockId, c.revision, c.date, c.summary])
    )
  );
  out.push("");

  out.push("## Open Traceability Items", "");
  if (!gaps.length) {
    out.push("No open traceability gaps.");
  } else {
    for (const g of gaps) {
      out.push(`- ${g.blocking ? "**Blocking**" : "Follow-up"} (${g.kind}): ${g.message}`);
    }
  }
  out.push("");
  return out.join("\n");
}
