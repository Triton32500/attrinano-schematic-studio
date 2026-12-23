import React, { useEffect, useState } from "react";
import { COMPONENT_DEFS } from "../model/catalog";
import {
  getValueFields,
  hasModelOverrides,
  parseEngineeringNumber,
  resetModelFields,
  setValueField,
  type FieldGroup,
  type ValueField,
} from "../model/params";
import type { ComponentInstance } from "../model/types";
import { Icon } from "./icons";
import { Modal } from "./Modals";

/**
 * Device model & parameter editor.
 *
 * LTspice-style part attributes without leaving the studio: every editable
 * parameter is exposed as its own labelled field (base value, source waveform
 * arguments, MOS sizing, device model overrides, passive parasitics) and is
 * written back into the component's `value` text through `model/params.ts`.
 * Empty fields mean "use the built-in model default" and show that default as
 * the placeholder.
 */

const GROUP_ORDER: FieldGroup[] = ["value", "waveform", "sizing", "model", "parasitic"];

const GROUP_LABELS: Record<FieldGroup, string> = {
  value: "Value",
  waveform: "Waveform",
  sizing: "Sizing",
  model: "Device model",
  parasitic: "Parasitics",
};

const GROUP_HINTS: Partial<Record<FieldGroup, string>> = {
  model: "Overrides the built-in reference model; the SPICE deck also emits them on the instance line.",
  parasitic: "Adds ideal internal elements around the part. Empty means none.",
};

interface FieldGroupBlock {
  id: FieldGroup;
  fields: ValueField[];
}

function groupFields(fields: ValueField[]): FieldGroupBlock[] {
  const blocks: FieldGroupBlock[] = [];
  for (const id of GROUP_ORDER) {
    const inGroup = fields.filter((f) => f.group === id);
    if (inGroup.length) blocks.push({ id, fields: inGroup });
  }
  // Defensive: keep any unexpected group visible rather than dropping it.
  const known = new Set<string>(GROUP_ORDER);
  const rest = fields.filter((f) => !known.has(f.group));
  if (rest.length) blocks.push({ id: "value", fields: rest });
  return blocks;
}

/* ------------------------------ draft input ------------------------------ */

const AttributeInput: React.FC<{
  id: string;
  value: string;
  placeholder: string;
  label: string;
  invalid?: boolean;
  onCommit: (next: string) => void;
}> = ({ id, value, placeholder, label, invalid, onCommit }) => {
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    setDraft(value);
  }, [value]);

  const commit = () => {
    const next = draft.trim();
    if (next !== value) onCommit(next);
  };

  return (
    <input
      id={id}
      className={`input input-sm mono attr-input${invalid ? " is-invalid" : ""}`}
      value={draft}
      placeholder={placeholder}
      spellCheck={false}
      aria-label={label}
      aria-invalid={invalid || undefined}
      autoComplete="off"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.blur();
        } else if (e.key === "Escape") {
          setDraft(value);
          e.currentTarget.blur();
        }
      }}
    />
  );
};

/* --------------------------- structured fields --------------------------- */

export interface AttributeFieldsProps {
  comp: Pick<ComponentInstance, "id" | "type" | "value">;
  onChange: (value: string) => void;
  /** Show each field's hint under the input (used in the modal dialog). */
  showHints?: boolean;
  /** Optional prefix so panel and modal inputs keep unique DOM ids. */
  idPrefix?: string;
}

export const AttributeFields: React.FC<AttributeFieldsProps> = ({ comp, onChange, showHints, idPrefix = "attr" }) => {
  const fields = getValueFields(comp.type, comp.value);
  const blocks = groupFields(fields);
  const canReset = hasModelOverrides(comp.type, comp.value);

  const setField = (key: string, next: string) => {
    const updated = setValueField(comp.type, comp.value, key, next);
    if (updated !== comp.value) onChange(updated);
  };

  return (
    <div className="attr-editor">
      {blocks.map((block) => (
        <section key={block.id} className="attr-group" aria-label={GROUP_LABELS[block.id]}>
          <div className="attr-group-head">
            <span className="attr-group-title">{GROUP_LABELS[block.id]}</span>
            {block.id === "model" && canReset && (
              <button
                type="button"
                className="btn btn-ghost btn-sm attr-reset"
                onClick={() => onChange(resetModelFields(comp.type, comp.value))}
                title="Clear the device-model overrides and fall back to the built-in reference defaults"
              >
                <Icon name="refresh" size={12} /> Reset model
              </button>
            )}
          </div>
          {GROUP_HINTS[block.id] && showHints && <p className="attr-group-hint">{GROUP_HINTS[block.id]}</p>}
          <div className={`attr-grid${block.fields.length === 1 ? " is-single" : ""}`}>
            {block.fields.map((f) => {
              const inputId = `${idPrefix}-${comp.id}-${f.key}`;
              const invalid = f.numeric && f.value.trim() !== "" && parseEngineeringNumber(f.value) === null;
              return (
                <div className="attr-field" key={f.key}>
                  <label className="attr-label" htmlFor={inputId} title={f.hint || undefined}>
                    {f.label}
                  </label>
                  <span className="attr-control">
                    <AttributeInput
                      id={inputId}
                      value={f.value}
                      placeholder={f.placeholder}
                      label={f.label}
                      invalid={invalid}
                      onCommit={(next) => setField(f.key, next)}
                    />
                    {f.unit && <span className="attr-unit">{f.unit}</span>}
                  </span>
                  {invalid ? (
                    <span className="attr-hint is-error">Enter a number such as 10k, 2.5u or 1e-14.</span>
                  ) : (
                    (showHints || f.key === "RAW") && f.hint && <span className="attr-hint">{f.hint}</span>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}
      <p className="attr-note">
        <Icon name="info" size={12} />
        <span>
          {fields.some((f) => f.optional)
            ? "Leave a field empty to use its default (shown as a placeholder). Values update the sheet, netlist and simulation."
            : "Changes update the sheet, netlist and simulation as soon as you press Enter or leave the field."}
        </span>
      </p>
    </div>
  );
};

/* ------------------------------- modal form ------------------------------- */

export interface AttributeEditorDialogProps {
  comp: ComponentInstance;
  onChange: (value: string) => void;
  onRename: (name: string) => void;
  onClose: () => void;
}

export const AttributeEditorDialog: React.FC<AttributeEditorDialogProps> = ({ comp, onChange, onRename, onClose }) => {
  const def = COMPONENT_DEFS[comp.type];
  const [name, setName] = useState(comp.name);
  useEffect(() => {
    setName(comp.name);
  }, [comp.id, comp.name]);

  const commitName = () => {
    const next = name.trim();
    if (next !== comp.name) onRename(next);
  };

  return (
    <Modal
      title={`${comp.name || def.label} — Attributes`}
      subtitle={`${def.label} · ${comp.type}`}
      onClose={onClose}
      wide
      footer={
        <button type="button" className="btn btn-primary" onClick={onClose}>
          Done
        </button>
      }
    >
      <div className="attr-dialog-meta">
        <div className="field attr-ref-field">
          <label className="field-label" htmlFor="attr-ref-name">
            {comp.type === "PORT" || comp.type === "PIN" ? "Name (net name)" : "Reference designator"}
          </label>
          <input
            id="attr-ref-name"
            className="input input-sm mono"
            value={name}
            spellCheck={false}
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                e.currentTarget.blur();
              } else if (e.key === "Escape") {
                setName(comp.name);
                e.currentTarget.blur();
              }
            }}
          />
        </div>
        <div className="attr-code">
          <span className="attr-code-label">Value in deck</span>
          <code className="attr-code-text">{comp.value.trim() || "(default)"}</code>
        </div>
      </div>
      {def.hint && <p className="modal-note"><Icon name="info" size={13} /><span>{def.hint}</span></p>}
      <AttributeFields comp={comp} onChange={onChange} showHints idPrefix="modal-attr" />
    </Modal>
  );
};
