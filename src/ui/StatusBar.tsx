import React from "react";
import { Icon } from "./icons";
import type { SchematicCheck } from "../netlist/netExtraction";

export interface StatusCounts {
  components: number;
  wires: number;
  nets: number;
  pins: number;
}

export interface StatusBarProps {
  message: string;
  tone?: "info" | "ok" | "warn" | "error";
  docName?: string | null;
  dirty?: boolean;
  counts?: StatusCounts | null;
  check?: SchematicCheck | null;
  simText?: string | null;
  hint?: string | null;
}

export const StatusBar: React.FC<StatusBarProps> = ({ message, tone = "info", docName, dirty, counts, check, simText, hint }) => (
  <footer className="statusbar" role="status" aria-live="polite">
    <span className={`status-msg tone-${tone}`}>
      <Icon name={tone === "error" ? "error" : tone === "warn" ? "warn" : tone === "ok" ? "check" : "info"} size={12} />
      <span className="status-msg-text">{message}</span>
    </span>
    {dirty && docName && (
      <span className="status-chip status-dirty" title="This schematic has changes that are not saved in this browser">
        <span className="tab-dot" /> Unsaved · {docName}
      </span>
    )}
    <span className="status-spacer" />
    {hint && <span className="status-hint hide-md">{hint}</span>}
    {simText && <span className="status-chip">{simText}</span>}
    {check && (
      <span
        className={`status-chip ${check.ok ? "status-ok" : check.errors.length ? "status-error" : "status-warn"}`}
        title={[...check.errors, ...check.warnings].join("\n") || "Schematic check passed"}
      >
        <Icon name={check.ok ? "check" : check.errors.length ? "error" : "warn"} size={12} />
        {check.ok ? "Check clean" : `${check.errors.length} err · ${check.warnings.length} warn`}
      </span>
    )}
    {counts && (
      <span className="status-chip hide-sm" title="Components · wires · nets · pins">
        {counts.components} parts · {counts.wires} wires · {counts.nets} nets · {counts.pins} pins
      </span>
    )}
    <span className="status-chip status-local" title="All data stays in this browser — the studio makes no network requests">
      Local only
    </span>
  </footer>
);
