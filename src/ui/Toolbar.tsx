import React from "react";
import { Icon } from "./icons";
import type { CompType, Tool } from "../model/types";
import type { SchematicCheck } from "../netlist/netExtraction";

export interface ToolbarProps {
  tool: Tool;
  onTool: (tool: Tool) => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onRotate: () => void;
  onDelete: () => void;
  canSelection: boolean;
  gridOn: boolean;
  onToggleGrid: () => void;
  libraryOpen: boolean;
  onToggleLibrary: () => void;
  rightOpen: boolean;
  onToggleRight: () => void;
  onCheck: () => void;
  check: SchematicCheck | null;
}

const QUICK_PARTS: { type: CompType; label: string; title: string }[] = [
  { type: "R", label: "R", title: "Resistor" },
  { type: "C", label: "C", title: "Capacitor" },
  { type: "L", label: "L", title: "Inductor" },
  { type: "D", label: "D", title: "Diode" },
  { type: "V", label: "V", title: "DC voltage source" },
  { type: "I", label: "I", title: "DC current source" },
  { type: "NMOS", label: "NMOS", title: "NMOS transistor" },
  { type: "PMOS", label: "PMOS", title: "PMOS transistor" },
  { type: "GND", label: "GND", title: "Ground reference" },
  { type: "PORT", label: "Port", title: "Named signal port" },
];

export const Toolbar: React.FC<ToolbarProps> = (p) => {
  const isTool = (kind: Tool["kind"]) => p.tool.kind === kind;
  const isPart = (type: CompType) => p.tool.kind === "place" && p.tool.compType === type;
  const checkLabel = !p.check
    ? "Check"
    : p.check.ok
      ? "Check clean"
      : `${p.check.errors.length} error${p.check.errors.length === 1 ? "" : "s"} · ${p.check.warnings.length} warning${p.check.warnings.length === 1 ? "" : "s"}`;

  return (
    <div className="toolbar" role="toolbar" aria-label="Schematic tools">
      <div className="toolbar-group">
        <button
          type="button"
          className={`tool-btn${isTool("select") ? " is-active" : ""}`}
          onClick={() => p.onTool({ kind: "select" })}
          title="Select and move (V)"
        >
          <Icon name="select" size={15} />
          <span>Select</span>
        </button>
        <button
          type="button"
          className={`tool-btn${isTool("wire") ? " is-active" : ""}`}
          onClick={() => p.onTool({ kind: "wire" })}
          title="Draw wire (W) — click vertices, Enter or click the last point to finish"
        >
          <Icon name="wire" size={15} />
          <span>Wire</span>
        </button>
        <button
          type="button"
          className={`tool-btn${isTool("text") ? " is-active" : ""}`}
          onClick={() => p.onTool({ kind: "text" })}
          title="Add text note (T)"
        >
          <Icon name="text" size={15} />
          <span>Text</span>
        </button>
      </div>

      <div className="toolbar-sep" />

      <div className="toolbar-group quick-parts" aria-label="Quick place">
        {QUICK_PARTS.map((part) => (
          <button
            key={part.type}
            type="button"
            className={`tool-btn tool-btn-compact${isPart(part.type) ? " is-active" : ""}`}
            onClick={() => p.onTool({ kind: "place", compType: part.type })}
            title={`Place ${part.title}`}
          >
            {part.label}
          </button>
        ))}
      </div>

      <div className="toolbar-sep" />

      <div className="toolbar-group">
        <button type="button" className="tool-btn tool-btn-icon" onClick={p.onUndo} disabled={!p.canUndo} title="Undo (Ctrl+Z)" aria-label="Undo">
          <Icon name="undo" size={15} />
        </button>
        <button type="button" className="tool-btn tool-btn-icon" onClick={p.onRedo} disabled={!p.canRedo} title="Redo (Ctrl+Y)" aria-label="Redo">
          <Icon name="redo" size={15} />
        </button>
        <button
          type="button"
          className="tool-btn tool-btn-icon"
          onClick={p.onRotate}
          disabled={!p.canSelection}
          title="Rotate selection clockwise (R)"
          aria-label="Rotate selection"
        >
          <Icon name="rotate" size={15} />
        </button>
        <button
          type="button"
          className="tool-btn tool-btn-icon"
          onClick={p.onDelete}
          disabled={!p.canSelection}
          title="Delete selection (Del)"
          aria-label="Delete selection"
        >
          <Icon name="trash" size={15} />
        </button>
      </div>

      <div className="toolbar-spacer" />

      <div className="toolbar-group">
        <button
          type="button"
          className={`tool-btn tool-btn-icon${p.gridOn ? " is-active" : ""}`}
          onClick={p.onToggleGrid}
          title="Toggle dot grid"
          aria-label="Toggle dot grid"
          aria-pressed={p.gridOn}
        >
          <Icon name="grid" size={15} />
        </button>
        <button
          type="button"
          className="tool-btn"
          onClick={p.onCheck}
          title="Check the schematic for wiring and naming problems"
        >
          <Icon name="shield" size={15} />
          <span>Check</span>
        </button>
        {p.check && (
          <span
            className={`check-chip ${p.check.ok ? "is-ok" : p.check.errors.length ? "is-error" : "is-warn"}`}
            title={[...p.check.errors, ...p.check.warnings].join("\n") || "No problems found"}
          >
            <Icon name={p.check.ok ? "check" : p.check.errors.length ? "error" : "warn"} size={13} />
            <span>{checkLabel}</span>
          </span>
        )}
      </div>

      <div className="toolbar-sep" />

      <div className="toolbar-group">
        <button
          type="button"
          className={`tool-btn${p.libraryOpen ? " is-active" : ""}`}
          onClick={p.onToggleLibrary}
          title="More parts — open the full parts library"
          aria-label="More parts"
          aria-pressed={p.libraryOpen}
        >
          <Icon name="panelLeft" size={15} />
          <span className="hide-sm">More parts</span>
        </button>
        <button
          type="button"
          className={`tool-btn${p.rightOpen ? " is-active" : ""}`}
          onClick={p.onToggleRight}
          title="Open the side panel: Netlist, Inspect, Study and Simulate"
          aria-label="Side panel"
          aria-pressed={p.rightOpen}
        >
          <Icon name="panelRight" size={15} />
          <span className="hide-sm">Panel</span>
        </button>
      </div>
    </div>
  );
};
