import React, { useMemo, useState } from "react";
import {
  BLOCK_CATEGORIES,
  MATURITY_ORDER,
  type BlockCategory,
  type DesignBlock,
  type Maturity,
  type Requirement,
  type RequirementStatus,
  type RiskItem,
  type VerificationItem,
  type VerificationStatus,
} from "../blocks/types";
import { BLOCK_BY_ID, DESIGN_BLOCKS, blockSpiceNetlist } from "../blocks/blockCatalog";
import { CHANGE_LOG, REQUIREMENTS, RISKS, VERIFICATIONS } from "../blocks/designRecords";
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
  type TraceOverrides,
} from "../blocks/traceability";
import type { SimResult } from "../worker/spiceClient";
import { runSpice } from "../worker/spiceClient";
import { downloadText, loadTraceOverrides, saveTraceOverrides } from "../storage/localStaticAdapter";
import { WaveformPlotter } from "../waveform/WaveformPlotter";
import { Icon } from "./icons";
import { SchematicThumb } from "./SchematicThumb";

/**
 * Design Controls view — reusable design-block library plus a traceability
 * matrix inspired by ISO 13485 design-history practice. Built-in records are
 * immutable; local status edits and added requirements layer on top through
 * `TraceOverrides` and persist in this browser only.
 */

export interface DesignControlsViewProps {
  onOpenBlock: (blockId: string) => void;
}

type DcTab = "blocks" | "matrix" | "risks" | "evidence" | "history";

const MATURITY_LABELS: Record<Maturity, string> = {
  concept: "Concept",
  schematic: "Schematic",
  simulated: "Simulated",
  verified: "Verified",
  frozen: "Frozen",
};

const DC_TABS: { id: DcTab; label: string }[] = [
  { id: "blocks", label: "Block library" },
  { id: "matrix", label: "Traceability matrix" },
  { id: "risks", label: "Risk register" },
  { id: "evidence", label: "Verification evidence" },
  { id: "history", label: "Change history" },
];

interface BlockSim {
  status: "running" | "ok" | "error";
  result?: SimResult;
  error?: string;
}

function blockName(id: string): string {
  if (id === "catalog") return "Block catalog";
  return BLOCK_BY_ID[id]?.name ?? id;
}

function nextRequirementId(kind: "user" | "design", existing: Requirement[]): string {
  const prefix = kind === "user" ? "UR" : "DR";
  const rx = new RegExp(`^${prefix}-(\\d+)$`);
  let max = 0;
  for (const r of existing) {
    const m = r.id.match(rx);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${prefix}-${String(max + 1).padStart(3, "0")}`;
}

const EMPTY_FORM = {
  title: "",
  statement: "",
  kind: "design" as "user" | "design",
  priority: "should" as "must" | "should" | "could",
  blockIds: [] as string[],
  verificationId: "",
};

export const DesignControlsView: React.FC<DesignControlsViewProps> = ({ onOpenBlock }) => {
  const [overrides, setOverrides] = useState<TraceOverrides>(() => loadTraceOverrides());
  const [tab, setTab] = useState<DcTab>("blocks");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<BlockCategory | "All">("All");
  const [maturity, setMaturity] = useState<Maturity | "All">("All");
  const [selectedBlockId, setSelectedBlockId] = useState<string>(DESIGN_BLOCKS[0]?.id ?? "");
  const [blockSims, setBlockSims] = useState<Record<string, BlockSim>>({});
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [notice, setNotice] = useState<string | null>(null);

  const flashNotice = (text: string) => {
    setNotice(text);
    window.setTimeout(() => setNotice((cur) => (cur === text ? null : cur)), 4500);
  };

  const persist = (next: TraceOverrides) => {
    setOverrides(next);
    saveTraceOverrides(next);
  };

  const effective = useMemo(
    () => applyOverrides({ requirements: REQUIREMENTS, verifications: VERIFICATIONS }, overrides),
    [overrides]
  );
  const requirements = effective.requirements;
  const verifications = effective.verifications;

  const summary = useMemo(() => summarize(requirements, DESIGN_BLOCKS, verifications, RISKS), [requirements, verifications]);
  const gaps = useMemo(() => findGaps(requirements, DESIGN_BLOCKS, verifications, RISKS), [requirements, verifications]);
  const matrix = useMemo(() => buildMatrix(requirements, DESIGN_BLOCKS, verifications), [requirements, verifications]);
  const visibleBlocks = useMemo(() => filterBlocks(DESIGN_BLOCKS, { query, category, maturity }), [query, category, maturity]);

  const selectedBlock: DesignBlock = DESIGN_BLOCKS.find((b) => b.id === selectedBlockId) ?? DESIGN_BLOCKS[0];
  const rollup = useMemo(
    () => rollUpBlock(selectedBlock, requirements, verifications, RISKS, CHANGE_LOG),
    [selectedBlock, requirements, verifications]
  );
  const selectedSim = blockSims[selectedBlock.id];

  const localChanges =
    Object.keys(overrides.requirementStatus).length +
    Object.keys(overrides.verificationStatus).length +
    overrides.addedRequirements.length;

  const setReqStatus = (id: string, status: RequirementStatus) =>
    persist({ ...overrides, requirementStatus: { ...overrides.requirementStatus, [id]: status } });
  const setVerStatus = (id: string, status: VerificationStatus) =>
    persist({ ...overrides, verificationStatus: { ...overrides.verificationStatus, [id]: status } });

  const runBlock = async (block: DesignBlock) => {
    setBlockSims((prev) => ({ ...prev, [block.id]: { status: "running" } }));
    const outcome = await runSpice(blockSpiceNetlist(block));
    if (outcome.ok) {
      setBlockSims((prev) => ({ ...prev, [block.id]: { status: "ok", result: outcome.result } }));
    } else {
      setBlockSims((prev) => ({ ...prev, [block.id]: { status: "error", error: outcome.error } }));
    }
  };

  const exportMarkdown = () => {
    const md = exportTraceabilityMarkdown({
      blocks: DESIGN_BLOCKS,
      requirements,
      verifications,
      risks: RISKS,
      changes: CHANGE_LOG,
    });
    downloadText("attrinano-design-controls.md", md, "text/markdown;charset=utf-8");
    flashNotice("Design-control report downloaded as attrinano-design-controls.md.");
  };

  const exportCsv = () => {
    const csv = exportMatrixCsv({ blocks: DESIGN_BLOCKS, requirements, verifications });
    downloadText("attrinano-traceability-matrix.csv", csv, "text/csv;charset=utf-8");
    flashNotice("Traceability matrix downloaded as attrinano-traceability-matrix.csv.");
  };

  const toggleFormBlock = (id: string) => {
    setForm((f) => ({
      ...f,
      blockIds: f.blockIds.includes(id) ? f.blockIds.filter((x) => x !== id) : [...f.blockIds, id],
    }));
  };

  const submitRequirement = (e: React.FormEvent) => {
    e.preventDefault();
    const title = form.title.trim();
    const statement = form.statement.trim();
    if (!title || !statement) return;
    const id = nextRequirementId(form.kind, requirements);
    const req: Requirement = {
      id,
      title,
      statement,
      kind: form.kind,
      priority: form.priority,
      blockIds: [...form.blockIds],
      ...(form.verificationId ? { verificationId: form.verificationId } : {}),
      status: "draft",
    };
    persist({ ...overrides, addedRequirements: [...overrides.addedRequirements, req] });
    setForm(EMPTY_FORM);
    setFormOpen(false);
    setTab("matrix");
    flashNotice(`${id} added as draft. Review its coverage and open traceability items below.`);
  };

  const nextIdPreview = nextRequirementId(form.kind, requirements);
  const maxRisk = useMemo(() => {
    if (!RISKS.length) return null;
    return RISKS.reduce((best, r) => (riskPriority(r) > riskPriority(best) ? r : best), RISKS[0]);
  }, []);
  const riskCounts = useMemo(() => {
    const counts = { low: 0, medium: 0, high: 0 };
    for (const r of RISKS) counts[riskBand(riskPriority(r))]++;
    return counts;
  }, []);
  const sortedRisks = useMemo(() => RISKS.slice().sort((a, b) => riskPriority(b) - riskPriority(a)), []);
  const sortedChanges = useMemo(
    () => CHANGE_LOG.slice().sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)),
    []
  );

  /* ------------------------------ blocks tab ------------------------------ */

  const renderBlocks = () => (
    <div className="dc-blocks-layout">
      <div className="dc-blocks-list">
        <div className="dc-filter-row">
          <label className="search-field">
            <Icon name="search" size={13} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search blocks, ports, tags…"
              aria-label="Search design blocks"
            />
            {query && (
              <button type="button" className="search-clear" onClick={() => setQuery("")} aria-label="Clear search">
                <Icon name="close" size={11} />
              </button>
            )}
          </label>
          <select
            className="input input-sm dc-maturity-select"
            value={maturity}
            onChange={(e) => setMaturity(e.target.value as Maturity | "All")}
            aria-label="Filter by maturity"
          >
            <option value="All">All maturities</option>
            {MATURITY_ORDER.map((m) => (
              <option key={m} value={m}>
                {MATURITY_LABELS[m]}
              </option>
            ))}
          </select>
        </div>
        <div className="chip-row">
          {(["All", ...BLOCK_CATEGORIES] as (BlockCategory | "All")[]).map((cat) => (
            <button
              key={cat}
              type="button"
              className={`chip${category === cat ? " is-active" : ""}`}
              aria-pressed={category === cat}
              onClick={() => setCategory(cat)}
            >
              {cat}
            </button>
          ))}
        </div>

        {visibleBlocks.length === 0 ? (
          <div className="empty-panel">
            <Icon name="blocks" size={20} />
            <strong>No blocks match your filters.</strong>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setQuery("");
                setCategory("All");
                setMaturity("All");
              }}
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="dc-block-cards">
            {visibleBlocks.map((b) => {
              const ru = rollUpBlock(b, requirements, verifications, RISKS, CHANGE_LOG);
              const selected = b.id === selectedBlock.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  className={`dc-block-card${selected ? " is-selected" : ""}`}
                  aria-pressed={selected}
                  onClick={() => setSelectedBlockId(b.id)}
                >
                  <div className="dc-block-card-top">
                    <span className="dc-block-name">{b.name}</span>
                    <span className={`badge badge-maturity mat-${b.maturity}`}>{MATURITY_LABELS[b.maturity]}</span>
                  </div>
                  <div className="dc-block-card-sub">
                    {b.category} · rev {b.revision} · {b.owner}
                  </div>
                  <p className="dc-block-card-summary">{b.summary}</p>
                  <div className="dc-block-card-foot">
                    <span className="mini-stat">
                      {ru.requirements.length} req{ru.requirements.length === 1 ? "" : "s"}
                    </span>
                    <span className="mini-stat">
                      {ru.passed}/{ru.total} evidence
                    </span>
                    <span className="mini-stat">max RPN {ru.maxRpn}</span>
                    <span className="dc-port-chips">
                      {b.ports.slice(0, 4).map((port) => (
                        <span key={port.name} className="port-chip">
                          {port.name}
                        </span>
                      ))}
                      {b.ports.length > 4 && <span className="port-chip port-chip-more">+{b.ports.length - 4}</span>}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <aside className="dc-detail" aria-label={`${selectedBlock.name} design record`}>
        <div className="dc-detail-head">
          <div>
            <div className="dc-detail-eyebrow">
              {selectedBlock.category} · rev {selectedBlock.revision}
            </div>
            <h2>{selectedBlock.name}</h2>
          </div>
          <span className={`badge badge-maturity mat-${selectedBlock.maturity}`}>{MATURITY_LABELS[selectedBlock.maturity]}</span>
        </div>
        <p className="dc-detail-summary">{selectedBlock.summary}</p>
        <div className="dc-detail-meta">
          <span>
            Owner <strong>{selectedBlock.owner}</strong>
          </span>
          <span>
            Schematic <strong>{selectedBlock.schematic.components.length} parts</strong>
          </span>
          <span>
            Traced <strong>{rollup.tracedPct}%</strong>
          </span>
        </div>

        <div className="dc-detail-thumb">
          <SchematicThumb schematic={selectedBlock.schematic} height={176} margin={18} alt={`${selectedBlock.name} schematic`} />
        </div>
        <div className="dc-detail-actions">
          <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenBlock(selectedBlock.id)}>
            <Icon name="select" size={13} /> Open in editor
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => runBlock(selectedBlock)}
            disabled={selectedSim?.status === "running"}
            title="Simulate this block standalone with an automatic bench source where needed"
          >
            {selectedSim?.status === "running" ? <span className="spinner spinner-sm" aria-hidden="true" /> : <Icon name="play" size={12} />}
            {selectedSim?.status === "running" ? "Solving…" : "Simulate block"}
          </button>
        </div>

        {selectedSim?.status === "running" && (
          <div className="sim-progress sim-progress-sm" role="status">
            <span className="spinner spinner-sm" aria-hidden="true" />
            <span>Running the standalone transient bench…</span>
          </div>
        )}
        {selectedSim?.status === "error" && (
          <div className="alert alert-danger" role="alert">
            <Icon name="error" size={15} />
            <div>
              <strong>Simulation failed</strong>
              <p>{selectedSim.error}</p>
            </div>
          </div>
        )}
        {selectedSim?.status === "ok" && selectedSim.result && (
          <div className="dc-block-sim">
            <WaveformPlotter waveforms={selectedSim.result.waveforms} height={190} />
            <div className="sim-stats">
              <span className="sim-stat">
                <strong>{selectedSim.result.stats.steps}</strong> steps
              </span>
              <span className="sim-stat">
                <strong>{selectedSim.result.stats.nodes}</strong> nodes
              </span>
              <span className="sim-stat">
                <strong>{Math.max(1, Math.round(selectedSim.result.stats.elapsedMs))}</strong> ms
              </span>
            </div>
            <p className="panel-note">
              <Icon name="info" size={12} />
              <span>
                {selectedBlock.benchSource
                  ? "Standalone bench adds a temporary excitation that is never part of the exported schematic netlist."
                  : "Simulated directly from the block schematic using the flat SPICE netlist."}
              </span>
            </p>
          </div>
        )}
        {selectedBlock.benchSource && <div className="dc-bench">Bench source: <code>{selectedBlock.benchSource}</code></div>}

        <h4 className="dc-h4">Ports</h4>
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
              {selectedBlock.ports.map((port) => (
                <tr key={port.name}>
                  <td className="mono">{port.name}</td>
                  <td>{port.direction}</td>
                  <td>{port.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h4 className="dc-h4">Parameters</h4>
        <div className="mini-table-wrap">
          <table className="mini-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Value</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              {selectedBlock.parameters.map((param) => (
                <tr key={param.name}>
                  <td className="mono">{param.name}</td>
                  <td className="mono">
                    {param.value}
                    {param.unit ? ` ${param.unit}` : ""}
                  </td>
                  <td>{param.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="panel-note">
          <Icon name="info" size={12} />
          <span>{selectedBlock.processNote}</span>
        </p>

        {selectedBlock.tags.length > 0 && (
          <div className="tag-row">
            {selectedBlock.tags.map((tag) => (
              <span key={tag} className="tag">
                {tag}
              </span>
            ))}
          </div>
        )}

        <h4 className="dc-h4">Block traceability</h4>

        <div className="dc-trace-block">
          <div className="dc-trace-label">Requirements ({rollup.requirements.length})</div>
          {rollup.requirements.map((r) => (
            <div key={r.id} className="dc-trace-item">
              <code>{r.id}</code>
              <span className="dc-trace-text">{r.title}</span>
              <span className={`badge badge-neutral`}>{r.status}</span>
            </div>
          ))}
        </div>

        <div className="dc-trace-block">
          <div className="dc-trace-label">
            Verification evidence ({rollup.passed}/{rollup.total} passed)
          </div>
          {rollup.verifications.map((v) => (
            <div key={v.id} className="dc-trace-item dc-trace-item-col">
              <div className="dc-trace-line">
                <code>{v.id}</code>
                <span className="dc-trace-text">{v.title}</span>
                <span className={`badge ver-${v.status}`}>{v.status}</span>
              </div>
              <div className="dc-trace-evidence">{v.evidence}</div>
            </div>
          ))}
        </div>

        <div className="dc-trace-block">
          <div className="dc-trace-label">Risk controls ({rollup.risks.length})</div>
          {rollup.risks.map((r) => {
            const rpn = riskPriority(r);
            return (
              <div key={r.id} className="dc-trace-item dc-trace-item-col">
                <div className="dc-trace-line">
                  <span className="dc-trace-text">{r.failureMode}</span>
                  <span className={`rpn-pill rpn-${riskBand(rpn)}`}>RPN {rpn}</span>
                </div>
                <div className="dc-trace-evidence">Mitigation: {r.mitigation}</div>
              </div>
            );
          })}
        </div>

        <div className="dc-trace-block">
          <div className="dc-trace-label">Revision history ({rollup.changes.length})</div>
          {rollup.changes.map((c) => (
            <div key={c.id} className="dc-trace-item dc-trace-item-col">
              <div className="dc-trace-line">
                <code>{c.revision}</code>
                <span className="dc-trace-text">{c.summary}</span>
                <span className="dc-trace-date">{c.date}</span>
              </div>
            </div>
          ))}
        </div>
      </aside>
    </div>
  );

  /* ------------------------------ matrix tab ------------------------------ */

  const renderMatrix = () => (
    <div className="dc-panel">
      <div className="dc-panel-head">
        <div>
          <h3>Requirement traceability matrix</h3>
          <p>
            Every requirement links to implementing blocks and verification evidence. Coverage reads <strong>covered</strong> when
            evidence has passed and the requirement is marked verified; anything missing shows up under open items.
          </p>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFormOpen((v) => !v)} aria-expanded={formOpen}>
          <Icon name={formOpen ? "close" : "plus"} size={13} /> {formOpen ? "Close form" : "Add requirement"}
        </button>
      </div>

      {formOpen && (
        <form className="dc-add-form" onSubmit={submitRequirement}>
          <div className="dc-add-grid">
            <div className="field">
              <label className="field-label" htmlFor="new-req-title">
                Title
              </label>
              <input
                id="new-req-title"
                className="input"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g. Output swings within 0.2 V of both rails"
                maxLength={90}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="new-req-kind">
                Kind
              </label>
              <select
                id="new-req-kind"
                className="input"
                value={form.kind}
                onChange={(e) => setForm({ ...form, kind: e.target.value as "user" | "design" })}
              >
                <option value="user">User requirement</option>
                <option value="design">Design requirement</option>
              </select>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="new-req-priority">
                Priority
              </label>
              <select
                id="new-req-priority"
                className="input"
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value as "must" | "should" | "could" })}
              >
                <option value="must">Must</option>
                <option value="should">Should</option>
                <option value="could">Could</option>
              </select>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="new-req-ver">
                Verification evidence
              </label>
              <select
                id="new-req-ver"
                className="input"
                value={form.verificationId}
                onChange={(e) => setForm({ ...form, verificationId: e.target.value })}
              >
                <option value="">None yet (flags missing evidence)</option>
                {verifications.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.id} — {v.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="field dc-add-wide">
              <label className="field-label" htmlFor="new-req-statement">
                Statement
              </label>
              <textarea
                id="new-req-statement"
                className="input"
                rows={2}
                value={form.statement}
                onChange={(e) => setForm({ ...form, statement: e.target.value })}
                placeholder="What must be true, and how will we know?"
              />
            </div>
            <div className="field dc-add-wide">
              <span className="field-label">Implementing blocks</span>
              <div className="check-grid">
                {DESIGN_BLOCKS.map((b) => (
                  <label key={b.id} className={`check-pill${form.blockIds.includes(b.id) ? " is-checked" : ""}`}>
                    <input type="checkbox" checked={form.blockIds.includes(b.id)} onChange={() => toggleFormBlock(b.id)} />
                    <span>{b.name}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
          <div className="dc-add-actions">
            <span className="field-hint">
              New requirements start as <strong>draft</strong>. Anything left without a block or evidence is reported as an open
              traceability item immediately.
            </span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFormOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={!form.title.trim() || !form.statement.trim()}>
              <Icon name="plus" size={13} /> Add {nextIdPreview}
            </button>
          </div>
        </form>
      )}

      <div className="table-wrap">
        <table className="dc-table">
          <thead>
            <tr>
              <th>Requirement</th>
              <th>Kind</th>
              <th>Priority</th>
              <th>Status</th>
              <th>Implementing blocks</th>
              <th>Verification evidence</th>
              <th>Coverage</th>
            </tr>
          </thead>
          <tbody>
            {matrix.map((row) => (
              <tr key={row.requirement.id}>
                <td className="dc-cell-req">
                  <div className="dc-req-id">
                    {row.requirement.id}
                    {overrides.addedRequirements.some((r) => r.id === row.requirement.id) && <span className="badge badge-accent">local</span>}
                  </div>
                  <div className="dc-req-title">{row.requirement.title}</div>
                  <div className="dc-req-statement">{row.requirement.statement}</div>
                </td>
                <td>{row.requirement.kind}</td>
                <td>
                  <span className={`badge prio-${row.requirement.priority}`}>{row.requirement.priority}</span>
                </td>
                <td>
                  <select
                    className="input input-sm"
                    value={row.requirement.status}
                    onChange={(e) => setReqStatus(row.requirement.id, e.target.value as RequirementStatus)}
                    aria-label={`Status for ${row.requirement.id}`}
                  >
                    <option value="draft">draft</option>
                    <option value="approved">approved</option>
                    <option value="verified">verified</option>
                  </select>
                </td>
                <td>
                  {row.blocks.length ? (
                    <div className="dc-cell-chips">
                      {row.blocks.map((b) => (
                        <span key={b.id} className="port-chip">
                          {b.name}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="muted">None linked</span>
                  )}
                </td>
                <td>
                  {row.verification ? (
                    <>
                      <div className="dc-trace-line">
                        <code>{row.verification.id}</code>
                        <span className={`badge ver-${row.verification.status}`}>{row.verification.status}</span>
                      </div>
                      <div className="dc-ver-title">{row.verification.title}</div>
                      <div className="dc-ver-method">{row.verification.method}</div>
                    </>
                  ) : (
                    <span className="muted">No evidence linked</span>
                  )}
                </td>
                <td>
                  <span className={`badge coverage-${row.coverage}`}>{row.coverage}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="dc-gaps">
        <h4 className="dc-h4">
          Open traceability items <span className="count-chip">{gaps.length}</span>
        </h4>
        {gaps.length === 0 ? (
          <div className="check-banner is-ok">
            <Icon name="check" size={14} />
            <span>No open items — every requirement is covered by passing evidence and every block traces to a requirement.</span>
          </div>
        ) : (
          <ul className="gap-list">
            {gaps.map((g, i) => (
              <li key={i} className={`gap-item ${g.blocking ? "is-blocking" : "is-followup"}`}>
                <Icon name={g.blocking ? "error" : "warn"} size={14} />
                <span className="gap-kind">
                  {g.blocking ? "Blocking" : "Follow-up"} · {g.kind.replace(/-/g, " ")}
                </span>
                <span className="gap-msg">{g.message}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );

  /* ------------------------------- risks tab ------------------------------- */

  const renderRisks = () => (
    <div className="dc-panel">
      <div className="dc-panel-head">
        <div>
          <h3>Design risk register</h3>
          <p>
            Design-FMEA style lines scored Severity × Occurrence × Detection. RPN ≤ 40 is low, 41–100 medium, and above 100 high. Every
            medium or high line carries a mitigation that names its controlling block and evidence.
          </p>
        </div>
        <div className="dc-risk-chips">
          <span className="rpn-pill rpn-high">{riskCounts.high} high</span>
          <span className="rpn-pill rpn-medium">{riskCounts.medium} medium</span>
          <span className="rpn-pill rpn-low">{riskCounts.low} low</span>
        </div>
      </div>
      <div className="table-wrap">
        <table className="dc-table dc-table-risks">
          <thead>
            <tr>
              <th>Risk</th>
              <th>Block</th>
              <th>Failure mode</th>
              <th>Effect</th>
              <th className="num">S</th>
              <th className="num">O</th>
              <th className="num">D</th>
              <th className="num">RPN</th>
              <th>Band</th>
              <th>Mitigation</th>
            </tr>
          </thead>
          <tbody>
            {sortedRisks.map((r) => {
              const rpn = riskPriority(r);
              const band = riskBand(rpn);
              return (
                <tr key={r.id}>
                  <td className="mono">{r.id}</td>
                  <td>{blockName(r.blockId)}</td>
                  <td>
                    <strong>{r.failureMode}</strong>
                  </td>
                  <td>{r.effect}</td>
                  <td className="num">{r.severity}</td>
                  <td className="num">{r.occurrence}</td>
                  <td className="num">{r.detection}</td>
                  <td className="num">
                    <strong>{rpn}</strong>
                  </td>
                  <td>
                    <span className={`rpn-pill rpn-${band}`}>{band}</span>
                  </td>
                  <td>{r.mitigation}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {maxRisk && (
        <p className="panel-note">
          <Icon name="info" size={12} />
          <span>
            Highest residual risk: <strong>{maxRisk.id}</strong> ({blockName(maxRisk.blockId)}) at RPN {riskPriority(maxRisk)} —{" "}
            {maxRisk.failureMode.toLowerCase()}.
          </span>
        </p>
      )}
    </div>
  );

  /* ----------------------------- evidence tab ----------------------------- */

  const renderEvidence = () => (
    <div className="dc-panel">
      <div className="dc-panel-head">
        <div>
          <h3>Verification evidence</h3>
          <p>
            Each verification item records its method, pass criteria, and evidence trail. Built-in items point at reproduced
            simulations and automated checks. Local status changes let you rehearse a review — for example, mark an item{" "}
            <strong>planned</strong> to see its requirements drop to open items.
          </p>
        </div>
        <div className="dc-risk-chips">
          <span className="badge ver-passed">{summary.verificationsPassed} passed</span>
          <span className="badge ver-planned">{summary.verificationsPlanned} planned</span>
          <span className="badge ver-failed">
            {summary.verificationsTotal - summary.verificationsPassed - summary.verificationsPlanned} failed
          </span>
        </div>
      </div>
      <div className="table-wrap">
        <table className="dc-table dc-table-evidence">
          <thead>
            <tr>
              <th>ID</th>
              <th>Block</th>
              <th>Method</th>
              <th>Verification &amp; procedure</th>
              <th>Pass criteria</th>
              <th>Evidence</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {verifications.map((v) => (
              <tr key={v.id}>
                <td className="mono">
                  {v.id}
                  {overrides.verificationStatus[v.id] && <span className="badge badge-accent">local</span>}
                </td>
                <td>{blockName(v.blockId)}</td>
                <td>
                  <span className="badge badge-neutral">{v.method}</span>
                </td>
                <td>
                  <div className="dc-ver-title">{v.title}</div>
                  <div className="dc-req-statement">{v.procedure}</div>
                </td>
                <td>{v.passCriteria}</td>
                <td>
                  <div className="evidence-text">{v.evidence}</div>
                </td>
                <td>
                  <select
                    className="input input-sm"
                    value={v.status}
                    onChange={(e) => setVerStatus(v.id, e.target.value as VerificationStatus)}
                    aria-label={`Status for ${v.id}`}
                  >
                    <option value="passed">passed</option>
                    <option value="planned">planned</option>
                    <option value="failed">failed</option>
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  /* ------------------------------ history tab ------------------------------ */

  const renderHistory = () => (
    <div className="dc-panel">
      <div className="dc-panel-head">
        <div>
          <h3>Change history</h3>
          <p>
            Revision history for every controlled block. Each entry pairs a block revision with the change that produced it, so a
            reviewer can follow how a block reached its current maturity and which requirements and evidence were affected.
          </p>
        </div>
        <span className="count-chip">{CHANGE_LOG.length} entries</span>
      </div>
      <div className="table-wrap">
        <table className="dc-table">
          <thead>
            <tr>
              <th>Change</th>
              <th>Block</th>
              <th>Revision</th>
              <th>Date</th>
              <th>Summary</th>
            </tr>
          </thead>
          <tbody>
            {sortedChanges.map((c) => (
              <tr key={c.id}>
                <td className="mono">{c.id}</td>
                <td>{blockName(c.blockId)}</td>
                <td>
                  <span className="badge badge-neutral mono">{c.revision}</span>
                </td>
                <td className="mono">{c.date}</td>
                <td>{c.summary}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  /* -------------------------------- render -------------------------------- */

  const tabCount = (id: DcTab): string => {
    switch (id) {
      case "blocks":
        return String(DESIGN_BLOCKS.length);
      case "matrix":
        return String(requirements.length);
      case "risks":
        return String(RISKS.length);
      case "evidence":
        return String(verifications.length);
      default:
        return String(CHANGE_LOG.length);
    }
  };

  let body: React.ReactNode;
  switch (tab) {
    case "matrix":
      body = renderMatrix();
      break;
    case "risks":
      body = renderRisks();
      break;
    case "evidence":
      body = renderEvidence();
      break;
    case "history":
      body = renderHistory();
      break;
    default:
      body = renderBlocks();
  }

  return (
    <div className="page dc-page">
      <header className="page-head dc-head">
        <div>
          <div className="eyebrow">Design controls · Traceability</div>
          <h1>Every reusable block, traced from requirement to evidence.</h1>
          <p className="page-lead">
            A lightweight design-history workflow inspired by ISO 13485-style traceability practice: block revisions, owners, and
            maturity sit alongside requirements, verification evidence, risk controls, and change history — exportable for design
            reviews.
          </p>
        </div>
        <div className="dc-head-actions">
          <button type="button" className="btn btn-primary" onClick={exportMarkdown} title="Download the full design-control report as Markdown">
            <Icon name="download" size={14} /> Export report (.md)
          </button>
          <button type="button" className="btn btn-ghost" onClick={exportCsv} title="Download the traceability matrix as CSV">
            <Icon name="download" size={14} /> Matrix (.csv)
          </button>
        </div>
      </header>

      {notice && (
        <div className="dc-notice" role="status">
          <Icon name="check" size={14} />
          <span>{notice}</span>
        </div>
      )}

      <section className="dc-stats" aria-label="Design control readiness">
        <div className="dc-stat-card">
          <div className="dc-stat-label">Requirement coverage</div>
          <div className="dc-stat-value">
            {summary.verifiedRequirements}
            <span className="dc-stat-of">/ {summary.requirements}</span>
          </div>
          <div className="dc-bar" aria-hidden="true">
            <span className="dc-bar-fill" style={{ width: `${summary.coveragePct}%` }} />
          </div>
          <div className="dc-stat-sub">
            {summary.coveragePct}% traced to passing evidence · {summary.userRequirements} user · {summary.designRequirements} design
          </div>
        </div>
        <div className="dc-stat-card">
          <div className="dc-stat-label">Verification evidence</div>
          <div className="dc-stat-value">
            {summary.verificationsPassed}
            <span className="dc-stat-of">/ {summary.verificationsTotal}</span>
          </div>
          <div className="dc-bar" aria-hidden="true">
            <span className="dc-bar-fill is-ok" style={{ width: `${summary.verificationsTotal ? Math.round((summary.verificationsPassed / summary.verificationsTotal) * 100) : 0}%` }} />
          </div>
          <div className="dc-stat-sub">
            passed · {summary.verificationsPlanned} planned ·{" "}
            {summary.verificationsTotal - summary.verificationsPassed - summary.verificationsPlanned} failed
          </div>
        </div>
        <div className="dc-stat-card">
          <div className="dc-stat-label">Risk controls</div>
          <div className="dc-stat-value">
            {summary.maxRpn}
            <span className="dc-stat-of"> max RPN</span>
          </div>
          <div className="dc-bar" aria-hidden="true">
            <span className="dc-bar-fill is-warn" style={{ width: `${Math.min(100, Math.round((summary.maxRpn / 1000) * 100))}%` }} />
          </div>
          <div className="dc-stat-sub">
            {summary.highRisks} high · {summary.openRisks} above low · {summary.risksTotal} assessed
          </div>
        </div>
        <div className={`dc-stat-card${summary.blockingGaps ? " is-danger" : " is-ok"}`}>
          <div className="dc-stat-label">Traceability gaps</div>
          <div className="dc-stat-value">
            {summary.blockingGaps}
            <span className="dc-stat-of"> blocking</span>
          </div>
          <div className={`dc-gap-state ${summary.blockingGaps ? "is-danger" : "is-ok"}`}>
            <Icon name={summary.blockingGaps ? "error" : "shield"} size={14} />
            <span>{summary.blockingGaps ? "Needs attention before review" : "Ready for design review"}</span>
          </div>
          <div className="dc-stat-sub">{summary.openItems} open follow-up{summary.openItems === 1 ? "" : "s"}</div>
        </div>
      </section>

      <div className="dc-pipeline" aria-label="Block maturity pipeline">
        <span className="dc-pipeline-label">Block maturity</span>
        {MATURITY_ORDER.map((m, i) => (
          <React.Fragment key={m}>
            {i > 0 && <span className="dc-pipeline-arrow" aria-hidden="true">→</span>}
            <span className={`dc-stage stage-${m}`}>
              <span className="dc-stage-count">{summary.maturity[m] ?? 0}</span>
              <span className="dc-stage-label">{MATURITY_LABELS[m]}</span>
            </span>
          </React.Fragment>
        ))}
        <span className="toolbar-spacer" />
        {localChanges > 0 && (
          <span className="dc-local">
            <Icon name="info" size={13} />
            <span>
              {localChanges} local change{localChanges === 1 ? "" : "s"} layered on the built-in records
            </span>
            <button type="button" className="link-btn" onClick={() => persist({ ...EMPTY_OVERRIDES, requirementStatus: {}, verificationStatus: {}, addedRequirements: [] })}>
              Reset local changes
            </button>
          </span>
        )}
      </div>

      <div className="dc-tabs" role="tablist" aria-label="Design control sections">
        {DC_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`dc-tab${tab === t.id ? " is-active" : ""}`}
            onClick={() => setTab(t.id)}
          >
            <span>{t.label}</span>
            <span className="dc-tab-count">{tabCount(t.id)}</span>
          </button>
        ))}
      </div>

      {body}

      <p className="dc-disclaimer">
        <Icon name="info" size={13} />
        <span>
          These design controls are a traceability-matrix-inspired workflow for design reviews, not a certified quality-management
          system. Built-in records are fixed in the app; status edits and added requirements stay in this browser — export the
          Markdown report to archive a review record.
        </span>
      </p>
    </div>
  );
};

/* Keep the RiskItem / VerificationItem imports referenced for downstream type narrowing. */
export type { RiskItem, VerificationItem };
