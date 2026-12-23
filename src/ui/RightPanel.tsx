import React, { useEffect, useMemo, useState } from "react";
import type { CircuitDocument, Schematic, Selection } from "../model/types";
import { COMPONENT_DEFS, snapValue, VALUE_TYPES, valuePlaceholder } from "../model/catalog";
import { extractNets, type SchematicCheck } from "../netlist/netExtraction";
import { countPins, FORMATS, PROCESSES, PROCESS_LIST } from "../netlist/spiceExport";
import { EXAMPLE_CIRCUITS } from "../data/examples";
import { getBlock } from "../blocks/blockCatalog";
import type { FormatId, ProcessId } from "../model/types";
import type { SimResult } from "../worker/spiceClient";
import { WaveformPlotter, formatWaveformValue } from "../waveform/WaveformPlotter";
import { useTheme } from "../theme/ThemeContext";
import { getGuide } from "../data/guides";
import { hasAttributeFields } from "../model/params";
import { AttributeFields } from "./AttributeEditor";
import { Icon } from "./icons";

export type RightTab = "netlist" | "inspect" | "study" | "simulate";

export interface SimEntry {
  status: "running" | "ok" | "error";
  result?: SimResult;
  error?: string;
  netlist?: string;
  ranAt?: number;
  /** schematic reference the run started from; used to flag stale results */
  schematic?: Schematic;
}

export interface RightPanelProps {
  doc: CircuitDocument;
  schematic: Schematic;
  check: SchematicCheck;
  /** Generated netlist for the current schematic and settings. */
  netlist: string;
  /** Edited deck for the active document, or null while the generated deck is shown. */
  deckOverride: { text: string; stale: boolean } | null;
  onDeckChange: (text: string | null) => void;
  /** Parse the edited deck and write matching element values back to the schematic. */
  onApplyDeck: () => void;
  tab: RightTab;
  onTab: (tab: RightTab) => void;
  selection: Selection;
  onCommit: (next: Schematic) => void;
  onSetMeta: (patch: Partial<Pick<CircuitDocument, "name" | "process" | "format" | "description">>) => void;
  onSelectComponent: (id: string) => void;
  /** Open the full device-model & attribute dialog for a component. */
  onOpenAttributes?: (id: string) => void;
  onDeleteSelection: () => void;
  onRotateSelection: () => void;
  onCopyNetlist: () => void;
  onDownloadNetlist: () => void;
  sim: SimEntry | null;
  simulating: boolean;
  tranStep: string;
  tranStop: string;
  /** Validation message for the .tran fields, or null when they are usable. */
  tranError?: string | null;
  onTranStep: (v: string) => void;
  onTranStop: (v: string) => void;
  onSimulate: () => void;
  onOpenBlock: (blockId: string) => void;
  onOpenGuide: (exampleId: string) => void;
  onGoGallery: () => void;
  onGoControls: () => void;
}

/* ------------------------- draft-committing fields ------------------------- */

const DraftField: React.FC<{
  id?: string;
  label?: string;
  value: string;
  onCommit: (value: string) => void;
  placeholder?: string;
  mono?: boolean;
  multiline?: boolean;
  rows?: number;
  hint?: string;
}> = ({ id, label, value, onCommit, placeholder, mono, multiline, rows = 3, hint }) => {
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    setDraft(value);
  }, [value]);

  const commit = () => {
    if (draft !== value) onCommit(draft);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !multiline) {
      e.preventDefault();
      e.currentTarget.blur();
    } else if (e.key === "Escape") {
      setDraft(value);
      e.currentTarget.blur();
    }
  };

  return (
    <div className="field">
      {label && (
        <label className="field-label" htmlFor={id}>
          {label}
        </label>
      )}
      {multiline ? (
        <textarea
          id={id}
          className={`input field-input${mono ? " mono" : ""}`}
          value={draft}
          rows={rows}
          placeholder={placeholder}
          spellCheck={false}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={onKeyDown}
        />
      ) : (
        <input
          id={id}
          className={`input field-input${mono ? " mono" : ""}`}
          value={draft}
          placeholder={placeholder}
          spellCheck={false}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={onKeyDown}
        />
      )}
      {hint && <div className="field-hint">{hint}</div>}
    </div>
  );
};

/** Compact inline value editor used by the component table in the Netlist tab. */
const PartValueField: React.FC<{
  value: string;
  placeholder?: string;
  label: string;
  onCommit: (value: string) => void;
}> = ({ value, placeholder, label, onCommit }) => {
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
      className="input input-sm mono part-value-input"
      value={draft}
      placeholder={placeholder}
      spellCheck={false}
      aria-label={label}
      title={`${label} — press Enter to apply, Esc to cancel`}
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

/* --------------------------------- panel --------------------------------- */

const TAB_LABELS: { id: RightTab; label: string }[] = [
  { id: "netlist", label: "Netlist" },
  { id: "inspect", label: "Inspect" },
  { id: "study", label: "Study" },
  { id: "simulate", label: "Simulate" },
];

const MAX_MESSAGES = 6;

export const RightPanel: React.FC<RightPanelProps> = (p) => {
  const { palette } = useTheme();
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [partQuery, setPartQuery] = useState("");

  useEffect(() => {
    setHidden(new Set());
  }, [p.sim?.ranAt]);

  useEffect(() => {
    setPartQuery("");
  }, [p.doc.id]);

  const sel = p.selection;
  const selComp = sel && sel.kind === "component" ? p.schematic.components.find((c) => c.id === sel.id) ?? null : null;
  const selWire = sel && sel.kind === "wire" ? p.schematic.wires.find((w) => w.id === sel.id) ?? null : null;
  const selText = sel && sel.kind === "text" ? p.schematic.texts.find((t) => t.id === sel.id) ?? null : null;

  const connectedPins = useMemo(() => {
    if (!selComp) return [];
    const nets = extractNets(p.schematic);
    return COMPONENT_DEFS[selComp.type].pins.map((pin) => ({
      pin: pin.name,
      net: nets.pinNet.get(`${selComp.id}:${pin.name}`) ?? "—",
    }));
  }, [selComp, p.schematic]);

  const example = p.doc.exampleId ? EXAMPLE_CIRCUITS.find((e) => e.id === p.doc.exampleId) ?? null : null;
  const block = p.doc.blockId ? getBlock(p.doc.blockId) ?? null : null;
  const guide = getGuide(example?.id ?? block?.exampleId);

  const toggleTrace = (name: string) => {
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  /* ------------------------------- netlist ------------------------------- */

  const setComponentValue = (id: string, value: string) => {
    p.onCommit({
      ...p.schematic,
      components: p.schematic.components.map((c) => (c.id === id ? { ...c, value } : c)),
    });
  };

  const renderNetlist = () => {
    const allMessages = [...p.check.errors.map((m) => ({ kind: "error" as const, m })), ...p.check.warnings.map((m) => ({ kind: "warn" as const, m }))];
    const deckText = p.deckOverride ? p.deckOverride.text : p.netlist;
    const edited = !!p.deckOverride;
    const stale = !!p.deckOverride?.stale;
    const canApply = p.doc.format === "spice" || p.doc.format === "subckt";
    const components = p.schematic.components;
    const q = partQuery.trim().toLowerCase();
    const visibleParts = q
      ? components.filter((c) => `${c.name} ${c.type} ${c.value}`.toLowerCase().includes(q))
      : components;
    const selectedId = p.selection?.kind === "component" ? p.selection.id : null;

    return (
      <div className="right-section netlist-section">
        <div className="netlist-tools">
          <label className="mini-field">
            <span>Format</span>
            <select
              className="input input-sm"
              value={p.doc.format}
              onChange={(e) => p.onSetMeta({ format: e.target.value as FormatId })}
              aria-label="Netlist format"
            >
              {FORMATS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <label className="mini-field">
            <span>Process</span>
            <select
              className="input input-sm"
              value={p.doc.process}
              onChange={(e) => p.onSetMeta({ process: e.target.value as ProcessId })}
              aria-label="Process models"
            >
              {PROCESS_LIST.map((proc) => (
                <option key={proc.id} value={proc.id}>
                  {proc.label}
                </option>
              ))}
            </select>
          </label>
          <span className="toolbar-spacer" />
          <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={p.onCopyNetlist} title="Copy netlist to clipboard" aria-label="Copy netlist">
            <Icon name="copy" size={14} />
          </button>
          <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={p.onDownloadNetlist} title="Download netlist file" aria-label="Download netlist">
            <Icon name="download" size={14} />
          </button>
        </div>

        {allMessages.length > 0 ? (
          <div className={`check-banner ${p.check.errors.length ? "is-error" : "is-warn"}`}>
            <div className="check-banner-title">
              <Icon name={p.check.errors.length ? "error" : "warn"} size={14} />
              <span>
                {p.check.errors.length ? "Circuit check found errors" : "Circuit check passed with warnings"} — simulation is blocked only by errors.
              </span>
            </div>
            <ul>
              {allMessages.slice(0, MAX_MESSAGES).map((msg, i) => (
                <li key={i} className={msg.kind === "error" ? "is-error" : "is-warn"}>
                  {msg.m}
                </li>
              ))}
              {allMessages.length > MAX_MESSAGES && <li className="more">+{allMessages.length - MAX_MESSAGES} more…</li>}
            </ul>
          </div>
        ) : (
          <div className="check-banner is-ok">
            <Icon name="check" size={14} />
            <span>Circuit check passed — no errors or warnings. {PROCESSES[p.doc.process].foundry} models · {countPins(p.schematic)} pins.</span>
          </div>
        )}

        <section className="netlist-block" aria-label="Component values">
          <div className="netlist-block-head">
            <div className="netlist-block-title">
              <Icon name="chip" size={13} />
              <span>Component values</span>
            </div>
            <span className="count-chip">{q ? `${visibleParts.length}/${components.length}` : components.length}</span>
          </div>
          {components.length === 0 ? (
            <p className="panel-note">
              <Icon name="info" size={12} />
              <span>No components on the sheet yet. Place parts from the library or click one on the canvas.</span>
            </p>
          ) : (
            <>
              {components.length > 6 && (
                <label className="search-field search-field-sm">
                  <Icon name="search" size={12} />
                  <input
                    type="search"
                    value={partQuery}
                    onChange={(e) => setPartQuery(e.target.value)}
                    placeholder="Filter parts by name, type or value…"
                    aria-label="Filter components"
                  />
                  {partQuery && (
                    <button type="button" className="search-clear" onClick={() => setPartQuery("")} aria-label="Clear filter">
                      <Icon name="close" size={10} />
                    </button>
                  )}
                </label>
              )}
              {visibleParts.length === 0 ? (
                <div className="part-empty">No parts match “{partQuery}”.</div>
              ) : (
                <div className="part-list" role="list">
                  {visibleParts.map((c) => {
                    const def = COMPONENT_DEFS[c.type];
                    const hasValue = VALUE_TYPES.has(c.type);
                    const placeholder = valuePlaceholder(c.type);
                    return (
                      <div key={c.id} role="listitem" className={`part-row${selectedId === c.id ? " is-selected" : ""}`}>
                        <button
                          type="button"
                          className="part-ref"
                          onClick={() => p.onSelectComponent(c.id)}
                          title={`Select ${c.name || def.label} on the canvas`}
                        >
                          {c.name || def.label}
                        </button>
                        <span className="part-type" title={def.hint || def.label}>
                          {c.type}
                        </span>
                        {hasValue ? (
                          <PartValueField
                            value={c.value}
                            placeholder={placeholder}
                            label={`${c.name || def.label} value`}
                            onCommit={(v) => setComponentValue(c.id, v)}
                          />
                        ) : (
                          <span className="part-fixed" title={def.hint || def.label}>
                            {c.type === "PORT" || c.type === "PIN" ? "net name" : "—"}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              <div className="netlist-block-foot">
                <Icon name="select" size={11} />
                <span>Click a reference to select it on the canvas. Edit a value and press Enter to apply it everywhere.</span>
              </div>
            </>
          )}
        </section>

        <section className="netlist-block" aria-label="Editable netlist source">
          <div className="netlist-block-head">
            <div className="netlist-block-title">
              <Icon name="file" size={13} />
              <span>Netlist source</span>
            </div>
            <span className={`badge ${edited ? (stale ? "badge-warn" : "badge-accent") : "badge-neutral"}`}>
              {edited ? (stale ? "Edited · stale" : "Edited") : "Generated"}
            </span>
          </div>
          <textarea
            className="netlist-editor"
            value={deckText}
            spellCheck={false}
            wrap="off"
            rows={16}
            aria-label="Editable netlist source"
            onChange={(e) => p.onDeckChange(e.target.value)}
          />
          {edited && stale && (
            <div className="check-banner is-warn">
              <Icon name="warn" size={14} />
              <span>The schematic changed after this deck was edited. Reset to regenerate, or apply the deck values to the sheet.</span>
            </div>
          )}
          {edited && p.doc.format === "spectre" && (
            <div className="check-banner is-warn">
              <Icon name="warn" size={14} />
              <span>Spectre text is editable for export, but simulation runs SPICE. Switch Format to SPICE to simulate this deck.</span>
            </div>
          )}
          <div className="netlist-actions">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={p.onApplyDeck}
              disabled={!edited || !canApply}
              title={
                canApply
                  ? "Parse R/C/L, source, MOS and op-amp values from the deck and write them to the schematic"
                  : "Value write-back is available in SPICE and SPICE Subcircuit formats"
              }
            >
              <Icon name="save" size={13} /> Apply values to schematic
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => p.onDeckChange(null)}
              disabled={!edited}
              title="Discard the edited deck and show the generated netlist again"
            >
              <Icon name="refresh" size={13} /> Reset to generated
            </button>
          </div>
          <p className="panel-note">
            <Icon name="info" size={12} />
            <span>
              {p.doc.format === "spice"
                ? "This is a live SPICE deck. Edit it directly; Simulate runs the edited text with your .tran settings."
                : p.doc.format === "subckt"
                  ? "The subcircuit text is editable and Apply values writes element values back. Switch Format to SPICE to simulate an edited deck."
                  : "Spectre text is editable for export. Switch Format to SPICE to simulate an edited deck."}
            </span>
          </p>
        </section>
      </div>
    );
  };

  /* ------------------------------- inspect ------------------------------- */

  const renderEmptyInspect = () => {
    const nets = extractNets(p.schematic);
    return (
      <div className="right-section">
        <div className="doc-meta">
          <DraftField id="doc-name" label="Schematic name" value={p.doc.name} onCommit={(v) => p.onSetMeta({ name: v.trim() || "Untitled" })} />
          <DraftField
            id="doc-description"
            label="Description"
            value={p.doc.description}
            onCommit={(v) => p.onSetMeta({ description: v })}
            placeholder="What does this circuit do?"
            multiline
            rows={3}
          />
        </div>
        <div className="stat-grid">
          <div className="stat-card">
            <span className="stat-value">{p.schematic.components.length}</span>
            <span className="stat-label">Components</span>
          </div>
          <div className="stat-card">
            <span className="stat-value">{p.schematic.wires.length}</span>
            <span className="stat-label">Wires</span>
          </div>
          <div className="stat-card">
            <span className="stat-value">{nets.nets.size}</span>
            <span className="stat-label">Nets</span>
          </div>
          <div className="stat-card">
            <span className="stat-value">{countPins(p.schematic)}</span>
            <span className="stat-label">Pins</span>
          </div>
        </div>
        {(example || block) && (
          <div className="linked-card">
            {example && (
              <>
                <div className="linked-card-title">{example.title}</div>
                <div className="linked-card-sub">{example.tagline}</div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => p.onTab("study")}>
                  <Icon name="book" size={13} /> Open breakdown in Study
                </button>
              </>
            )}
            {block && (
              <>
                <div className="linked-card-title">
                  Design block · {block.name} <span className="badge badge-neutral">rev {block.revision}</span>
                </div>
                <div className="linked-card-sub">{block.summary}</div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => p.onOpenBlock(block.id)}>
                  <Icon name="blocks" size={13} /> Open block record
                </button>
              </>
            )}
          </div>
        )}
        <div className="empty-hint">
          <Icon name="select" size={15} />
          <div>
            <strong>Nothing selected.</strong>
            <p>Select a component, wire, or text note on the canvas to edit its properties. Drag components to move them; press R to rotate and Del to delete.</p>
          </div>
        </div>
      </div>
    );
  };

  const renderInspect = () => {
    if (selComp) {
      const def = COMPONENT_DEFS[selComp.type];
      const setRotation = (rotation: number) =>
        p.onCommit({
          ...p.schematic,
          components: p.schematic.components.map((c) => (c.id === selComp.id ? { ...c, rotation: ((rotation % 4) + 4) % 4 } : c)),
        });
      const setName = (name: string) =>
        p.onCommit({
          ...p.schematic,
          components: p.schematic.components.map((c) => (c.id === selComp.id ? { ...c, name } : c)),
        });
      const setValue = (value: string) =>
        p.onCommit({
          ...p.schematic,
          components: p.schematic.components.map((c) => (c.id === selComp.id ? { ...c, value } : c)),
        });
      const setPos = (patch: { x?: number; y?: number }) =>
        p.onCommit({
          ...p.schematic,
          components: p.schematic.components.map((c) => (c.id === selComp.id ? { ...c, ...patch } : c)),
        });

      return (
        <div className="right-section">
          <div className="inspector-head">
            <div>
              <div className="inspector-title">{selComp.name || def.label}</div>
              <div className="inspector-sub">{def.label} · {selComp.type}</div>
            </div>
            <button type="button" className="btn btn-ghost btn-sm btn-danger" onClick={p.onDeleteSelection} title="Delete this component (Del)">
              <Icon name="trash" size={13} /> Delete
            </button>
          </div>

          {hasAttributeFields(selComp.type) ? (
            <>
              <DraftField
                key={`${selComp.id}:name`}
                id="comp-name"
                label={selComp.type === "PORT" || selComp.type === "PIN" ? "Name (net name)" : "Reference designator"}
                value={selComp.name}
                onCommit={(v) => setName(v.trim())}
                mono
              />
              <div className="inspector-block">
                <div className="inspector-block-title">Attributes</div>
                <AttributeFields
                  comp={{ id: selComp.id, type: selComp.type, value: selComp.value }}
                  onChange={setValue}
                  idPrefix="insp"
                />
              </div>
              {p.onOpenAttributes && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm inspector-attr-btn"
                  onClick={() => p.onOpenAttributes?.(selComp.id)}
                  title="Open the full attribute and device-model editor dialog"
                >
                  <Icon name="chip" size={13} /> Open full attribute editor…
                </button>
              )}
            </>
          ) : (
            <div className="field-row">
              <DraftField
                key={`${selComp.id}:name`}
                id="comp-name"
                label={selComp.type === "PORT" || selComp.type === "PIN" ? "Name (net name)" : "Reference designator"}
                value={selComp.name}
                onCommit={(v) => setName(v.trim())}
                mono
                hint={selComp.type === "PORT" ? "Ports name their net in the exported netlist." : undefined}
              />
              <DraftField
                key={`${selComp.id}:value`}
                id="comp-value"
                label="Value"
                value={selComp.value}
                onCommit={(v) => setValue(v.trim())}
                mono
                placeholder={def.defaultValue || "—"}
              />
            </div>
          )}
          {def.hint && <p className="panel-note"><Icon name="info" size={12} /><span>{def.hint}</span></p>}

          <div className="inspector-block">
            <div className="inspector-block-title">Rotation</div>
            <div className="seg-control" role="group" aria-label="Rotation">
              {[0, 1, 2, 3].map((r) => (
                <button
                  key={r}
                  type="button"
                  className={`seg-btn${selComp.rotation === r ? " is-active" : ""}`}
                  onClick={() => setRotation(r)}
                  title={`Rotate to ${r * 90}°`}
                >
                  {r * 90}°
                </button>
              ))}
            </div>
          </div>

          <div className="inspector-block">
            <div className="inspector-block-title">Position (grid units)</div>
            <div className="field-row">
              <DraftField
                key={`${selComp.id}:x:${selComp.x}`}
                label="X"
                value={String(selComp.x)}
                onCommit={(v) => {
                  const n = Number(v);
                  if (Number.isFinite(n)) setPos({ x: snapValue(n) });
                }}
              />
              <DraftField
                key={`${selComp.id}:y:${selComp.y}`}
                label="Y"
                value={String(selComp.y)}
                onCommit={(v) => {
                  const n = Number(v);
                  if (Number.isFinite(n)) setPos({ y: snapValue(n) });
                }}
              />
            </div>
          </div>

          {connectedPins.length > 0 && (
            <div className="inspector-block">
              <div className="inspector-block-title">Pin nets</div>
              <div className="pin-net-list">
                {connectedPins.map((row) => (
                  <span key={row.pin} className="pin-net">
                    <span className="pin-net-pin">{row.pin}</span>
                    <span className="pin-net-name">{row.net}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      );
    }

    if (selWire) {
      return (
        <div className="right-section">
          <div className="inspector-head">
            <div>
              <div className="inspector-title">Wire</div>
              <div className="inspector-sub">
                {selWire.points.length} vertices · {Math.max(0, selWire.points.length - 1)} segment{selWire.points.length - 1 === 1 ? "" : "s"}
              </div>
            </div>
            <button type="button" className="btn btn-ghost btn-sm btn-danger" onClick={p.onDeleteSelection} title="Delete this wire (Del)">
              <Icon name="trash" size={13} /> Delete
            </button>
          </div>
          <div className="wire-points">
            {selWire.points.map((pt, i) => (
              <span key={i} className="wire-point">
                {i + 1}: ({pt.x}, {pt.y})
              </span>
            ))}
          </div>
          <p className="panel-note">
            <Icon name="info" size={12} />
            <span>Wires connect pins and crossing wires that share a grid point or endpoint. Use the Wire tool to draw new nets.</span>
          </p>
        </div>
      );
    }

    if (selText) {
      return (
        <div className="right-section">
          <div className="inspector-head">
            <div>
              <div className="inspector-title">Text note</div>
              <div className="inspector-sub">Annotation · not exported to the netlist</div>
            </div>
            <button type="button" className="btn btn-ghost btn-sm btn-danger" onClick={p.onDeleteSelection} title="Delete this note (Del)">
              <Icon name="trash" size={13} /> Delete
            </button>
          </div>
          <DraftField
            key={`${selText.id}:text`}
            id="note-text"
            label="Note"
            value={selText.text}
            onCommit={(v) =>
              p.onCommit({
                ...p.schematic,
                texts: p.schematic.texts.map((t) => (t.id === selText.id ? { ...t, text: v } : t)),
              })
            }
            multiline
            rows={3}
          />
          <p className="panel-note">
            <Icon name="info" size={12} />
            <span>Drag the note on the canvas to reposition it. Press Esc while editing to abandon your change.</span>
          </p>
        </div>
      );
    }

    return renderEmptyInspect();
  };

  /* -------------------------------- study -------------------------------- */

  const renderStudy = () => {
    if (!example && !block) {
      return (
        <div className="right-section">
          <div className="empty-state">
            <Icon name="book" size={22} />
            <div className="empty-title">No built-in study notes</div>
            <p>Open one of the built-in examples or a reusable design block to read its operating principle, equations, and design tips here.</p>
            <div className="empty-actions">
              <button type="button" className="btn btn-ghost btn-sm" onClick={p.onGoGallery}>
                <Icon name="book" size={13} /> Open Gallery
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={p.onGoControls}>
                <Icon name="blocks" size={13} /> Browse blocks
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="right-section study">
        {example && (
          <>
            <div className="study-head">
              <span className="badge badge-accent">{example.category}</span>
              <h3>{example.title}</h3>
              <p className="study-tagline">{example.tagline}</p>
              {guide && (
                <button type="button" className="btn btn-primary btn-sm" onClick={() => p.onOpenGuide(example.id)}>
                  <Icon name="book" size={13} /> Read the full circuit guide
                </button>
              )}
            </div>

            <section className="study-section">
              <p className="study-overview">{example.breakdown.overview}</p>
            </section>

            <section className="study-section">
              <h4>How it works</h4>
              <ol className="study-list">
                {example.breakdown.principle.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ol>
            </section>

            {example.breakdown.equations.length > 0 && (
              <section className="study-section">
                <h4>Key equations</h4>
                <div className="eq-list">
                  {example.breakdown.equations.map((eq, i) => (
                    <div key={i} className="eq-card">
                      <span className="eq-label">{eq.label}</span>
                      <code className="eq-expr">{eq.expr}</code>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section className="study-section">
              <h4>Where it is used</h4>
              <ul className="study-list">
                {example.breakdown.useCases.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </section>

            <section className="study-section">
              <h4>Trade-offs</h4>
              <ul className="study-list">
                {example.breakdown.drawbacks.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </section>

            <section className="study-section">
              <h4>Design tips</h4>
              <ul className="study-list study-tips">
                {example.breakdown.designTips.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </section>

            {guide && (
              <>
                <section className="study-section">
                  <h4>Applications</h4>
                  <div className="study-apps">
                    {guide.applications.slice(0, 3).map((app) => (
                      <div key={app.title} className="study-app">
                        <strong>{app.title}</strong>
                        <span>{app.body}</span>
                      </div>
                    ))}
                  </div>
                </section>
                <section className="study-section">
                  <h4>Speed &amp; transition limits</h4>
                  <ul className="study-list">
                    {guide.limits.slice(0, 4).map((limit) => (
                      <li key={limit.title}>
                        <strong>{limit.title}.</strong> {limit.body}
                      </li>
                    ))}
                  </ul>
                </section>
                <button type="button" className="btn btn-ghost btn-sm study-guide-btn" onClick={() => p.onOpenGuide(example.id)}>
                  <Icon name="book" size={13} /> Open the full guide — parts, timing, checklist &amp; FAQ
                </button>
              </>
            )}
          </>
        )}

        {block && (
          <section className="study-section study-block">
            <h4>
              Design block record <span className="badge badge-neutral">rev {block.revision}</span>
            </h4>
            <div className="study-block-name">{block.name}</div>
            <p className="study-overview">{block.summary}</p>
            <div className="mini-table-wrap">
              <table className="mini-table">
                <thead>
                  <tr>
                    <th>Port</th>
                    <th>Direction</th>
                    <th>Purpose</th>
                  </tr>
                </thead>
                <tbody>
                  {block.ports.map((port) => (
                    <tr key={port.name}>
                      <td className="mono">{port.name}</td>
                      <td>{port.direction}</td>
                      <td>{port.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="panel-note">
              <Icon name="info" size={12} />
              <span>{block.processNote}</span>
            </p>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => p.onOpenBlock(block.id)}>
              <Icon name="blocks" size={13} /> Open traceability record
            </button>
          </section>
        )}
      </div>
    );
  };

  /* ------------------------------- simulate ------------------------------- */

  const renderSimulate = () => {
    const sim = p.sim;
    const running = p.simulating || sim?.status === "running";
    const stale = sim?.status === "ok" && sim.schematic !== p.schematic;
    return (
      <div className="right-section">
        <div className="sim-settings">
          <label className="mini-field">
            <span>.tran step</span>
            <input
              className="input input-sm mono"
              value={p.tranStep}
              onChange={(e) => p.onTranStep(e.target.value)}
              spellCheck={false}
              aria-label="Transient time step"
              placeholder="1m"
            />
          </label>
          <label className="mini-field">
            <span>.tran stop</span>
            <input
              className="input input-sm mono"
              value={p.tranStop}
              onChange={(e) => p.onTranStop(e.target.value)}
              spellCheck={false}
              aria-label="Transient stop time"
              placeholder="10m"
            />
          </label>
          <button type="button" className="btn btn-primary btn-sm sim-run" onClick={p.onSimulate} disabled={running || !!p.tranError}>
            {running ? <span className="spinner spinner-sm" aria-hidden="true" /> : <Icon name="play" size={13} />}
            <span>{running ? "Solving…" : "Run"}</span>
          </button>
        </div>
        {p.deckOverride && (
          <div className="check-banner is-warn">
            <Icon name="warn" size={14} />
            <span>
              {p.doc.format === "spice"
                ? "The edited netlist will be simulated with these .tran settings. Reset it in the Netlist tab to run the generated deck again."
                : "An edited netlist is active, but only SPICE format can be simulated. Switch Format to SPICE or reset the deck in the Netlist tab."}
            </span>
          </div>
        )}
        {p.tranError && (
          <div className="alert alert-danger" role="alert">
            <Icon name="error" size={15} />
            <div>
              <strong>Check the transient settings</strong>
              <p>{p.tranError}</p>
            </div>
          </div>
        )}
        <p className="panel-note">
          <Icon name="flask" size={12} />
          <span>Always exported as flat SPICE. Defaults: 1 ms step, 10 ms stop. Shortcut: Ctrl+Enter.</span>
        </p>

        {running && (
          <div className="sim-progress" role="status">
            <span className="spinner" aria-hidden="true" />
            <div>
              <strong>Solving in a background worker…</strong>
              <p>Building the companion models and iterating each time step to convergence.</p>
            </div>
          </div>
        )}

        {!running && sim?.status === "error" && (
          <div className="alert alert-danger" role="alert">
            <Icon name="error" size={15} />
            <div>
              <strong>Simulation did not run</strong>
              <p>{sim.error}</p>
            </div>
          </div>
        )}

        {!running && sim?.status === "ok" && sim.result && (
          <>
            {stale && (
              <div className="check-banner is-warn">
                <Icon name="warn" size={14} />
                <span>These waveforms are from the previous version of the schematic. Run again to refresh.</span>
              </div>
            )}
            <div className="sim-stats">
              <span className="sim-stat"><strong>{sim.result.stats.steps}</strong> steps</span>
              <span className="sim-stat"><strong>{sim.result.stats.nodes}</strong> nodes</span>
              <span className="sim-stat"><strong>{sim.result.stats.branches}</strong> branches</span>
              <span className="sim-stat"><strong>{Math.max(1, Math.round(sim.result.stats.elapsedMs))}</strong> ms</span>
            </div>

            <div className="sim-plot">
              <WaveformPlotter waveforms={sim.result.waveforms} hidden={[...hidden]} height={236} />
            </div>

            {sim.result.waveforms.length > 0 && (
              <div className="wave-legend">
                <div className="wave-legend-head">
                  <span>Traces — click to show or hide</span>
                  {hidden.size > 0 && (
                    <button type="button" className="link-btn" onClick={() => setHidden(new Set())}>
                      Show all
                    </button>
                  )}
                </div>
                <div className="wave-legend-list">
                  {sim.result.waveforms.map((wf, i) => {
                    const isHidden = hidden.has(wf.name);
                    const last = wf.v.length ? wf.v[wf.v.length - 1] : NaN;
                    return (
                      <button
                        key={wf.name}
                        type="button"
                        className={`wave-trace${isHidden ? " is-hidden" : ""}`}
                        onClick={() => toggleTrace(wf.name)}
                        aria-pressed={!isHidden}
                        title={isHidden ? `Show ${wf.name}` : `Hide ${wf.name}`}
                      >
                        <span className="wave-swatch" style={{ background: palette.waves[i % palette.waves.length] }} />
                        <span className="wave-trace-name">{wf.name}</span>
                        <span className="wave-trace-value">{Number.isFinite(last) ? formatWaveformValue(last) : "—"}</span>
                        <Icon name={isHidden ? "eyeOff" : "eye"} size={13} />
                      </button>
                    );
                  })}
                </div>
                <div className="wave-legend-foot">Final value at the end of the run. Hover the plot for a time cursor.</div>
              </div>
            )}
          </>
        )}

        {!running && !sim && (
          <div className="empty-state">
            <Icon name="flask" size={22} />
            <div className="empty-title">Testbench ready</div>
            <p>
              Run a transient simulation to see every named node plotted against time. Circuits need a ground reference and at
              least one source to produce meaningful waveforms.
            </p>
          </div>
        )}
      </div>
    );
  };

  /* -------------------------------- render -------------------------------- */

  let body: React.ReactNode;
  switch (p.tab) {
    case "netlist":
      body = renderNetlist();
      break;
    case "inspect":
      body = renderInspect();
      break;
    case "study":
      body = renderStudy();
      break;
    default:
      body = renderSimulate();
  }

  return (
    <aside className="right-panel" aria-label="Side panel: netlist, inspect, study and simulation">
      <div className="panel-tabs" role="tablist" aria-label="Side panel tabs">
        {TAB_LABELS.map((t) => {
          const active = p.tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`panel-tab${active ? " is-active" : ""}`}
              onClick={() => p.onTab(t.id)}
            >
              <span>{t.label}</span>
              {t.id === "simulate" && p.sim && (
                <span
                  className={`panel-tab-dot${p.sim.status === "error" ? " is-error" : p.sim.status === "running" ? " is-running" : " is-ok"}`}
                  aria-hidden="true"
                />
              )}
              {t.id === "study" && (example || block) && <span className="panel-tab-dot is-ok" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      <div className="right-body">{body}</div>
    </aside>
  );
};
