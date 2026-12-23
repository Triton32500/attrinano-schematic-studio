import React, { useEffect, useState } from "react";
import type { CircuitDocument } from "../model/types";
import { downloadText } from "../storage/localStaticAdapter";
import { copyText } from "./clipboard";
import { Icon } from "./icons";
import { SchematicThumb } from "./SchematicThumb";

/* --------------------------------- base --------------------------------- */

export const Modal: React.FC<{
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
}> = ({ title, subtitle, onClose, children, footer, wide }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`modal-card${wide ? " modal-wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <div>
            <h2 className="modal-title">{title}</h2>
            {subtitle && <p className="modal-subtitle">{subtitle}</p>}
          </div>
          <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label="Close dialog">
            <Icon name="close" size={15} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
};

/* ------------------------------- publish ------------------------------- */

export interface PublishDialogProps {
  doc: CircuitDocument;
  author: string;
  onCancel: () => void;
  onConfirm: (input: { title: string; description: string; author: string }) => void;
}

export const PublishDialog: React.FC<PublishDialogProps> = ({ doc, author, onCancel, onConfirm }) => {
  const [title, setTitle] = useState(doc.name);
  const [description, setDescription] = useState(doc.description);
  const [name, setName] = useState(author);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirm({ title: title.trim() || "Untitled circuit", description: description.trim(), author: name.trim() });
  };

  return (
    <Modal
      title="Share to Gallery"
      subtitle="Save a snapshot of this schematic to the gallery stored in this browser."
      onClose={onCancel}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" form="publish-form" className="btn btn-primary">
            <Icon name="share" size={14} /> Publish snapshot
          </button>
        </>
      }
    >
      <form id="publish-form" className="form-stack" onSubmit={submit}>
        <div className="publish-preview">
          <SchematicThumb schematic={doc.schematic} height={168} margin={14} alt={`Preview of ${title || "schematic"}`} />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="publish-title">
            Title
          </label>
          <input id="publish-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} autoFocus />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="publish-desc">
            Short description
          </label>
          <textarea
            id="publish-desc"
            className="input"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What should other designers know about this circuit?"
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="publish-author">
            Published by
          </label>
          <input id="publish-author" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Local designer" maxLength={60} />
        </div>
        <p className="modal-note">
          <Icon name="info" size={13} />
          <span>
            The snapshot keeps its own copy of the schematic, so later edits never change the card. This studio has no server:
            published circuits live only in this browser and can be removed from the Gallery at any time.
          </span>
        </p>
      </form>
    </Modal>
  );
};

/* ------------------------------- profile ------------------------------- */

export const ProfileDialog: React.FC<{ current: string; onCancel: () => void; onSave: (name: string) => void }> = ({ current, onCancel, onSave }) => {
  const [name, setName] = useState(current);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(name.trim());
  };
  return (
    <Modal
      title={current ? "Local profile" : "Sign in to this browser"}
      subtitle="A display name for circuits you publish to the local gallery."
      onClose={onCancel}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" form="profile-form" className="btn btn-primary">
            <Icon name="user" size={14} /> Save profile
          </button>
        </>
      }
    >
      <form id="profile-form" className="form-stack" onSubmit={submit}>
        <div className="field">
          <label className="field-label" htmlFor="profile-name">
            Display name
          </label>
          <input
            id="profile-name"
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Analog design team"
            maxLength={60}
            autoFocus
          />
          <div className="field-hint">Leave empty and save to clear the profile.</div>
        </div>
        <p className="modal-note">
          <Icon name="info" size={13} />
          <span>
            There are no accounts or passwords. The name is kept in this browser's local storage and only labels your published
            snapshots.
          </span>
        </p>
      </form>
    </Modal>
  );
};

/* ---------------------------- confirm close ---------------------------- */

export const ConfirmCloseDialog: React.FC<{ name: string; onCancel: () => void; onDiscard: () => void; onSave: () => void }> = ({
  name,
  onCancel,
  onDiscard,
  onSave,
}) => (
  <Modal
    title="Close schematic?"
    subtitle={`“${name}” has changes that are not saved in this browser.`}
    onClose={onCancel}
    footer={
      <>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="btn btn-ghost btn-danger" onClick={onDiscard}>
          Discard changes
        </button>
        <button type="button" className="btn btn-primary" onClick={onSave}>
          <Icon name="save" size={14} /> Save and close
        </button>
      </>
    }
  >
    <p className="modal-text">
      Saving stores the schematic as a local project, so you can reopen it from the Gallery later. Discarding closes the tab and
      drops the changes made since the last save.
    </p>
  </Modal>
);

/* ------------------------------- shortcuts ------------------------------- */

const SHORTCUTS: { keys: string; action: string }[] = [
  { keys: "Double-click a part", action: "Edit its reference and value on the sheet" },
  { keys: "Enter (with a part selected)", action: "Edit the selected component or note" },
  { keys: "Right-click", action: "Component menu: edit value, attributes, rotate, inspect or delete" },
  { keys: "V", action: "Select / move tool" },
  { keys: "W", action: "Wire tool — click pins or grid points, Enter or click the last point to finish" },
  { keys: "T", action: "Text note tool — click the sheet, type the label, press Enter" },
  { keys: "R", action: "Rotate the selected component clockwise" },
  { keys: "Del / Backspace", action: "Delete the selected component, wire, or note" },
  { keys: "Esc", action: "Close the quick editor, cancel the wire in progress, or return to Select" },
  { keys: "Space + drag / middle-drag / Alt + drag", action: "Pan the canvas" },
  { keys: "Mouse wheel", action: "Zoom around the pointer" },
  { keys: "Ctrl + Z / Ctrl + Y", action: "Undo / redo (Ctrl + Shift + Z also redoes)" },
  { keys: "Ctrl + S", action: "Save the active schematic to this browser" },
  { keys: "Ctrl + N", action: "New blank schematic" },
  { keys: "Ctrl + Enter", action: "Run a transient simulation and show the waveforms" },
];

export const ShortcutsDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <Modal
    title="Keyboard shortcuts"
    subtitle="Everything on the canvas has a key."
    onClose={onClose}
    wide
    footer={
      <button type="button" className="btn btn-primary" onClick={onClose}>
        Done
      </button>
    }
  >
    <div className="shortcut-grid">
      {SHORTCUTS.map((s) => (
        <React.Fragment key={s.keys}>
          <div className="shortcut-keys">
            {s.keys.split(" / ").map((k, i) => (
              <React.Fragment key={i}>
                {i > 0 && <span className="shortcut-or">/</span>}
                <kbd>{k}</kbd>
              </React.Fragment>
            ))}
          </div>
          <div className="shortcut-action">{s.action}</div>
        </React.Fragment>
      ))}
    </div>
    <p className="modal-note">
      <Icon name="info" size={13} />
      <span>Shortcuts are ignored while you are typing in a text field. From the wire tool, clicking the same point again finishes the wire.</span>
    </p>
  </Modal>
);

/* ------------------------------ bug report ------------------------------ */

export const BugReportDialog: React.FC<{ diagnostics: string; onClose: () => void }> = ({ diagnostics, onClose }) => {
  const [copied, setCopied] = useState<"idle" | "ok" | "fail">("idle");
  const copy = async () => {
    const ok = await copyText(diagnostics);
    setCopied(ok ? "ok" : "fail");
    setTimeout(() => setCopied("idle"), 2200);
  };
  return (
    <Modal
      title="Report a bug"
      subtitle="A diagnostic snapshot you can hand to the studio maintainers."
      onClose={onClose}
      wide
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={() => downloadText("attrinano-bug-report.txt", diagnostics)}>
            <Icon name="download" size={14} /> Download report
          </button>
          <button type="button" className="btn btn-primary" onClick={copy}>
            <Icon name={copied === "ok" ? "check" : "copy"} size={14} /> {copied === "ok" ? "Copied" : "Copy report"}
          </button>
        </>
      }
    >
      <p className="modal-text">
        The report below describes your current workspace and browser. It contains no personal data and is never sent
        automatically — copy or download it and attach it wherever your team tracks issues.
      </p>
      <pre className="bug-report" tabIndex={0}>
        {diagnostics}
      </pre>
      {copied === "fail" && <p className="field-hint is-error">Clipboard access was blocked — select the text above or download the report instead.</p>}
    </Modal>
  );
};
