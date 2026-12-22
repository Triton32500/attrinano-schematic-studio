import React, { useEffect, useRef, useState } from "react";
import { Icon, type IconName } from "./icons";
import { VIEWS, type ViewId } from "./nav";
import { ThemeSwitcher } from "../theme/ThemeSwitcher";

export interface MenuBarProps {
  view: ViewId;
  onView: (view: ViewId) => void;
  canEdit: boolean;
  simulating: boolean;
  onSimulate: () => void;
  onPublish: () => void;
  onProfile: () => void;
  onReportBug: () => void;
  onHelp: () => void;
  author: string;
  onNew: () => void;
  onSave: () => void;
  onExportJson: () => void;
  onImportJson: () => void;
  onExportNetlist: () => void;
  onCopyNetlist: () => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onDelete: () => void;
  onRotate: () => void;
  canSelection: boolean;
  onTidy: () => void;
  onCheck: () => void;
  gridOn: boolean;
  onToggleGrid: () => void;
  libraryOpen: boolean;
  onToggleLibrary: () => void;
  rightOpen: boolean;
  onToggleRight: () => void;
}

const MenuItem: React.FC<{
  icon?: IconName;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  checked?: boolean;
  onClick: () => void;
}> = ({ icon, label, shortcut, disabled, checked, onClick }) => (
  <button type="button" role="menuitem" className="menu-item" disabled={disabled} onClick={onClick}>
    {icon ? (
      <Icon name={icon} size={14} />
    ) : checked !== undefined ? (
      <Icon name="check" size={14} className={checked ? "" : "invisible"} />
    ) : (
      <span className="menu-icon-pad" />
    )}
    <span className="menu-item-label">{label}</span>
    {shortcut && <span className="menu-shortcut">{shortcut}</span>}
  </button>
);

export const MenuBar: React.FC<MenuBarProps> = (p) => {
  const [open, setOpen] = useState<string | null>(null);
  const barRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) setOpen(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Any menu closes when the active document disappears.
  useEffect(() => {
    if (!p.canEdit) setOpen(null);
  }, [p.canEdit]);

  const run = (fn: () => void) => () => {
    setOpen(null);
    fn();
  };

  const group = (id: string, label: string, children: React.ReactNode) => (
    <div className="menu-root">
      <button
        type="button"
        className={`menubar-link${open === id ? " is-open" : ""}`}
        aria-haspopup="menu"
        aria-expanded={open === id}
        onClick={() => setOpen(open === id ? null : id)}
        onPointerEnter={() => {
          if (open && open !== id) setOpen(id);
        }}
      >
        {label}
      </button>
      {open === id && (
        <div className="menu-pop" role="menu" aria-label={label}>
          {children}
        </div>
      )}
    </div>
  );

  return (
    <header className="menubar" ref={barRef}>
      <button type="button" className="brand" onClick={() => p.onView("gallery")} title="AttriNano Devices — Schematic Studio">
        <span className="brand-mark" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 32 32" fill="none">
            <rect width="32" height="32" rx="8" fill="currentColor" opacity="0.12" />
            <path d="M8 23 16 8l8 15M11 18.5h10" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <span className="brand-text">
          <span className="brand-name">AttriNano Devices</span>
          <span className="brand-sub">Schematic Studio</span>
        </span>
      </button>

      <nav className="main-nav" aria-label="Primary">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            className={`nav-btn${p.view === v.id || (p.view === "guide" && v.id === "learn") ? " is-active" : ""}`}
            aria-current={p.view === v.id || (p.view === "guide" && v.id === "learn") ? "page" : undefined}
            onClick={() => p.onView(v.id)}
            title={v.label}
          >
            <Icon name={v.icon} size={14} />
            <span>{v.label}</span>
          </button>
        ))}
      </nav>

      <div className="menu-strip" role="menubar" aria-label="Application menu">
        {group(
          "file",
          "File",
          <>
            <MenuItem icon="plus" label="New schematic" shortcut="Ctrl+N" onClick={run(p.onNew)} />
            <MenuItem icon="save" label="Save to this browser" shortcut="Ctrl+S" disabled={!p.canEdit} onClick={run(p.onSave)} />
            <div className="menu-sep" />
            <MenuItem icon="upload" label="Import document JSON…" onClick={run(p.onImportJson)} />
            <MenuItem icon="download" label="Export document JSON" disabled={!p.canEdit} onClick={run(p.onExportJson)} />
            <div className="menu-sep" />
            <MenuItem icon="file" label="Export netlist" disabled={!p.canEdit} onClick={run(p.onExportNetlist)} />
            <MenuItem icon="copy" label="Copy netlist" disabled={!p.canEdit} onClick={run(p.onCopyNetlist)} />
            <div className="menu-sep" />
            <MenuItem icon="share" label="Share to Gallery…" disabled={!p.canEdit} onClick={run(p.onPublish)} />
          </>
        )}
        {group(
          "edit",
          "Edit",
          <>
            <MenuItem icon="undo" label="Undo" shortcut="Ctrl+Z" disabled={!p.canUndo} onClick={run(p.onUndo)} />
            <MenuItem icon="redo" label="Redo" shortcut="Ctrl+Y" disabled={!p.canRedo} onClick={run(p.onRedo)} />
            <div className="menu-sep" />
            <MenuItem icon="rotate" label="Rotate selection" shortcut="R" disabled={!p.canSelection} onClick={run(p.onRotate)} />
            <MenuItem icon="trash" label="Delete selection" shortcut="Del" disabled={!p.canSelection} onClick={run(p.onDelete)} />
            <div className="menu-sep" />
            <MenuItem icon="refresh" label="Tidy designators" disabled={!p.canEdit} onClick={run(p.onTidy)} />
          </>
        )}
        {group(
          "circuit",
          "Circuit",
          <>
            <MenuItem icon="shield" label="Check schematic" disabled={!p.canEdit} onClick={run(p.onCheck)} />
            <MenuItem
              icon="play"
              label={p.simulating ? "Simulation running…" : "Run transient simulation"}
              shortcut="Ctrl+Enter"
              disabled={!p.canEdit || p.simulating}
              onClick={run(p.onSimulate)}
            />
            <div className="menu-sep" />
            <MenuItem icon="blocks" label="Open design blocks" onClick={run(() => p.onView("controls"))} />
          </>
        )}
        {group(
          "view",
          "View",
          <>
            <MenuItem label="Dot grid" checked={p.gridOn} disabled={!p.canEdit} onClick={run(p.onToggleGrid)} />
            <MenuItem label="Library panel" checked={p.libraryOpen} disabled={!p.canEdit} onClick={run(p.onToggleLibrary)} />
            <MenuItem label="Netlist and testbench panel" checked={p.rightOpen} disabled={!p.canEdit} onClick={run(p.onToggleRight)} />
            <div className="menu-sep" />
            <MenuItem icon="help" label="Keyboard shortcuts" onClick={run(p.onHelp)} />
          </>
        )}
      </div>

      <div className="menubar-right">
        <ThemeSwitcher compact />
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={p.onProfile}
          title={p.author ? `Local profile: ${p.author}` : "Set up a local profile"}
        >
          <Icon name="user" size={14} />
          <span className="hide-sm">{p.author || "Sign in"}</span>
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={p.onPublish}
          disabled={!p.canEdit}
          title="Publish a snapshot of the active schematic to the local gallery"
        >
          <Icon name="share" size={14} />
          <span className="hide-md">Share to Gallery</span>
        </button>
        <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={p.onReportBug} title="Report a bug" aria-label="Report a bug">
          <Icon name="bug" size={15} />
        </button>
        <button
          type="button"
          className="btn btn-primary btn-sm menubar-sim"
          onClick={p.onSimulate}
          disabled={!p.canEdit || p.simulating}
          title="Run a transient simulation of the active schematic (Ctrl+Enter)"
        >
          {p.simulating ? <span className="spinner spinner-sm" aria-hidden="true" /> : <Icon name="play" size={13} />}
          <span>{p.simulating ? "Running…" : "Simulate"}</span>
        </button>
      </div>
    </header>
  );
};
