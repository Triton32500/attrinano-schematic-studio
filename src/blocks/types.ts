import { Schematic } from "../model/types";

/** Design-block reuse and design-control vocabulary. See GLOSSARY.md. */

export type BlockCategory = "Amplifiers" | "References & Biasing" | "Passives & Filters" | "Logic & Mixed-Signal";

export const BLOCK_CATEGORIES: BlockCategory[] = [
  "Amplifiers",
  "References & Biasing",
  "Passives & Filters",
  "Logic & Mixed-Signal",
];

/** Lifecycle of a reusable block, from first sketch to release-frozen. */
export type Maturity = "concept" | "schematic" | "simulated" | "verified" | "frozen";
export const MATURITY_ORDER: Maturity[] = ["concept", "schematic", "simulated", "verified", "frozen"];

export type VerificationMethod = "analysis" | "simulation" | "inspection" | "test";
export type VerificationStatus = "planned" | "passed" | "failed";
export type RequirementStatus = "draft" | "approved" | "verified";

export interface BlockPort {
  name: string;
  direction: "input" | "output" | "bidirectional" | "supply" | "ground";
  description: string;
}

export interface BlockParameter {
  name: string;
  value: string;
  unit: string;
  description: string;
}

/** A reusable, versioned electronic design block. */
export interface DesignBlock {
  id: string;
  name: string;
  category: BlockCategory;
  revision: string;
  maturity: Maturity;
  summary: string;
  owner: string;
  tags: string[];
  ports: BlockPort[];
  parameters: BlockParameter[];
  schematic: Schematic;
  /** optional built-in example whose breakdown opens alongside the block */
  exampleId?: string;
  /**
   * Optional SPICE sources injected before `.end` when the block is simulated
   * standalone, for blocks whose inputs are bare ports (e.g. a VDD port that
   * needs a DC source on the bench). Never part of the exported schematic netlist.
   */
  benchSource?: string;
  processNote: string;
}

/** A user or design requirement that must be traced to blocks and evidence. */
export interface Requirement {
  id: string;
  title: string;
  statement: string;
  kind: "user" | "design";
  priority: "must" | "should" | "could";
  blockIds: string[];
  verificationId?: string;
  status: RequirementStatus;
}

/** Verification evidence that a requirement is met. */
export interface VerificationItem {
  id: string;
  blockId: string;
  method: VerificationMethod;
  title: string;
  procedure: string;
  passCriteria: string;
  status: VerificationStatus;
  evidence: string;
}

/** Design-FMEA style risk line. */
export interface RiskItem {
  id: string;
  blockId: string;
  failureMode: string;
  effect: string;
  severity: number;
  occurrence: number;
  detection: number;
  mitigation: string;
}

export interface ChangeEntry {
  id: string;
  blockId: string;
  revision: string;
  date: string;
  summary: string;
}
