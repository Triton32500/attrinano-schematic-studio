import React, { useMemo, useState } from "react";
import { EXAMPLE_CATEGORIES, EXAMPLE_CIRCUITS } from "../data/examples";
import { getGuide } from "../data/guides";
import { DESIGN_BLOCKS } from "../blocks/blockCatalog";
import { REQUIREMENTS, RISKS, VERIFICATIONS } from "../blocks/designRecords";
import { summarize } from "../blocks/traceability";
import { COMP_TYPES } from "../model/catalog";
import type { PublishedCircuit } from "../model/types";
import { PROCESSES } from "../netlist/spiceExport";
import type { StoredProject } from "../storage/localStaticAdapter";
import { Icon } from "./icons";
import { SchematicThumb } from "./SchematicThumb";

export interface GalleryViewProps {
  projects: StoredProject[];
  published: PublishedCircuit[];
  onOpenExample: (id: string) => void;
  onOpenPublished: (circuit: PublishedCircuit) => void;
  onOpenSaved: (project: StoredProject) => void;
  onDeleteSaved: (id: string) => void;
  onDeletePublished: (id: string) => void;
  onOpenEditor: () => void;
  onOpenControls: () => void;
  onOpenLearn: () => void;
  onOpenGuide: (exampleId: string) => void;
}

const CONTROLS_SUMMARY = summarize(REQUIREMENTS, DESIGN_BLOCKS, VERIFICATIONS, RISKS);
const FEATURED = EXAMPLE_CIRCUITS.find((e) => e.id === "two-stage-opamp") ?? EXAMPLE_CIRCUITS[0];

function formatDate(ts: number): string {
  try {
    return new Date(ts).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  } catch {
    return "";
  }
}

function formatDateTime(ts: number): string {
  try {
    return new Date(ts).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

export const GalleryView: React.FC<GalleryViewProps> = (p) => {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("All");
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return EXAMPLE_CIRCUITS.filter((ex) => {
      if (category !== "All" && ex.category !== category) return false;
      if (!q) return true;
      const hay = `${ex.title} ${ex.category} ${ex.tagline} ${ex.description}`.toLowerCase();
      return q.split(/\s+/).every((word) => hay.includes(word));
    });
  }, [query, category]);

  return (
    <div className="page gallery-page">
      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow">AttriNano Devices · Schematic Studio</div>
          <h1>Capture, simulate, and trace analog circuits — right in your browser.</h1>
          <p className="hero-lead">
            Draw schematics on a clean sheet, synthesise flat SPICE or Spectre netlists, run transient simulations in a worker,
            and carry reusable design blocks through requirements, verification evidence, and risk controls.
          </p>
          <div className="hero-actions">
            <button type="button" className="btn btn-primary btn-lg" onClick={p.onOpenEditor}>
              <Icon name="select" size={15} /> Open the schematic
            </button>
            <button type="button" className="btn btn-ghost btn-lg" onClick={p.onOpenControls}>
              <Icon name="blocks" size={15} /> Browse design blocks
            </button>
          </div>
          <div className="hero-stats">
            <div className="hero-stat">
              <span className="hero-stat-value">{COMP_TYPES.length}</span>
              <span className="hero-stat-label">parts &amp; symbols</span>
            </div>
            <div className="hero-stat">
              <span className="hero-stat-value">{DESIGN_BLOCKS.length}</span>
              <span className="hero-stat-label">reusable blocks</span>
            </div>
            <div className="hero-stat">
              <span className="hero-stat-value">{CONTROLS_SUMMARY.coveragePct}%</span>
              <span className="hero-stat-label">requirements traced</span>
            </div>
            <div className="hero-stat">
              <span className="hero-stat-value">0</span>
              <span className="hero-stat-label">network calls</span>
            </div>
          </div>
        </div>
        <div className="hero-visual">
          <div className="hero-card">
            <div className="hero-card-bar">
              <span className="hero-card-dots" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span className="hero-card-title">{FEATURED.title}</span>
              <span className="badge badge-neutral">Example</span>
            </div>
            <button type="button" className="hero-thumb-btn" onClick={() => p.onOpenExample(FEATURED.id)} title="Open this example in the editor">
              <SchematicThumb schematic={FEATURED.schematic} height={232} margin={18} alt={`${FEATURED.title} schematic`} />
            </button>
          </div>
          <div className="hero-chip hero-chip-a">
            <Icon name="flask" size={14} /> Transient solver in a Web Worker
          </div>
          <div className="hero-chip hero-chip-b">
            <Icon name="shield" size={14} /> Traceability matrix built in
          </div>
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <div>
            <h2>Built-in examples</h2>
            <p>Open a worked circuit, edit its values or netlist, run it, and read the long-form guide for parts, applications, and timing limits.</p>
          </div>
          <label className="search-field search-wide">
            <Icon name="search" size={13} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search examples…"
              aria-label="Search examples"
            />
            {query && (
              <button type="button" className="search-clear" onClick={() => setQuery("")} aria-label="Clear search">
                <Icon name="close" size={11} />
              </button>
            )}
          </label>
        </div>

        <div className="chip-row" role="group" aria-label="Filter examples by category">
          {["All", ...EXAMPLE_CATEGORIES].map((cat) => (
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

        {filtered.length > 0 ? (
          <div className="card-grid">
            {filtered.map((ex) => {
              return (
                <article key={ex.id} className="example-card">
                  <button type="button" className="card-thumb-btn" onClick={() => p.onOpenExample(ex.id)} aria-label={`Open ${ex.title}`}>
                    <SchematicThumb schematic={ex.schematic} height={170} margin={14} />
                  </button>
                  <div className="card-body">
                    <div className="card-top">
                      <span className="badge badge-accent">{ex.category}</span>
                      <span className="card-meta">
                        {ex.schematic.components.length} parts · {ex.schematic.wires.length} wires
                      </span>
                    </div>
                    <h3 className="card-title">{ex.title}</h3>
                    <div className="card-tagline">{ex.tagline}</div>
                    <p className="card-text">{ex.description}</p>
                    <div className="card-foot">
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => p.onOpenExample(ex.id)}>
                        Open in editor <Icon name="external" size={12} />
                      </button>
                      {getGuide(ex.id) && (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => p.onOpenGuide(ex.id)}>
                          <Icon name="book" size={12} /> Read guide
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="empty-panel">
            <Icon name="search" size={20} />
            <strong>No examples match your filters.</strong>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setQuery("");
                setCategory("All");
              }}
            >
              Reset filters
            </button>
          </div>
        )}
      </section>

      <section className="section">
        <div className="section-head">
          <div>
            <h2>Published in this browser</h2>
            <p>Snapshots you shared to the local gallery. They stay on this device and never touch a server.</p>
          </div>
          <span className="count-chip">{p.published.length}</span>
        </div>
        {p.published.length === 0 ? (
          <div className="empty-panel empty-panel-row">
            <Icon name="share" size={20} />
            <div>
              <strong>Nothing published yet.</strong>
              <span>Open a schematic in the editor and choose “Share to Gallery” to save a snapshot here.</span>
            </div>
          </div>
        ) : (
          <div className="card-grid">
            {p.published.map((c) => (
              <article key={c.id} className="example-card">
                <button type="button" className="card-thumb-btn" onClick={() => p.onOpenPublished(c)} aria-label={`Open ${c.title}`}>
                  <SchematicThumb schematic={c.schematic} height={160} margin={14} />
                </button>
                <div className="card-body">
                  <div className="card-top">
                    <span className="badge badge-accent">{PROCESSES[c.process]?.label ?? c.process}</span>
                    <span className="card-meta">{formatDate(c.publishedAt)}</span>
                  </div>
                  <h3 className="card-title">{c.title}</h3>
                  <div className="card-tagline">Published by {c.author}</div>
                  <p className="card-text">{c.description || "No description provided."}</p>
                  <div className="card-foot">
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => p.onOpenPublished(c)}>
                      Open in editor <Icon name="external" size={12} />
                    </button>
                    {confirmRemove === c.id ? (
                      <span className="confirm-inline">
                        <span>Remove?</span>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm btn-danger"
                          onClick={() => {
                            p.onDeletePublished(c.id);
                            setConfirmRemove(null);
                          }}
                        >
                          Remove
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmRemove(null)}>
                          Keep
                        </button>
                      </span>
                    ) : (
                      <button type="button" className="btn btn-ghost btn-sm btn-danger-ghost" onClick={() => setConfirmRemove(c.id)}>
                        <Icon name="trash" size={12} /> Remove
                      </button>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="section">
        <div className="section-head">
          <div>
            <h2>Saved projects</h2>
            <p>Documents saved to this browser with Ctrl+S. They persist across reloads on this device.</p>
          </div>
          <span className="count-chip">{p.projects.length}</span>
        </div>
        {p.projects.length === 0 ? (
          <div className="empty-panel empty-panel-row">
            <Icon name="save" size={20} />
            <div>
              <strong>No saved projects yet.</strong>
              <span>Use Save (Ctrl+S) in the editor and your schematic will appear here.</span>
            </div>
          </div>
        ) : (
          <div className="saved-list">
            {p.projects.map((proj) => (
              <div key={proj.id} className="saved-row">
                <span className="saved-icon">
                  <Icon name="file" size={16} />
                </span>
                <div className="saved-main">
                  <div className="saved-name">{proj.name}</div>
                  <div className="saved-meta">
                    {proj.document.schematic.components.length} parts · {proj.document.schematic.wires.length} wires · saved{" "}
                    {formatDateTime(proj.updatedAt)}
                  </div>
                </div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => p.onOpenSaved(proj)}>
                  Open
                </button>
                {confirmRemove === proj.id ? (
                  <span className="confirm-inline">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm btn-danger"
                      onClick={() => {
                        p.onDeleteSaved(proj.id);
                        setConfirmRemove(null);
                      }}
                    >
                      Delete
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmRemove(null)}>
                      Keep
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon btn-sm btn-danger-ghost"
                    onClick={() => setConfirmRemove(proj.id)}
                    title="Delete saved project"
                    aria-label={`Delete saved project ${proj.name}`}
                  >
                    <Icon name="trash" size={13} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="gallery-foot">
        <div className="gallery-foot-card">
          <div>
            <h3>New here? Learn the building blocks first.</h3>
            <p>Short, original study notes on amplifiers, references, regulators, data converters, and more — with worked examples you can open and simulate.</p>
          </div>
          <button type="button" className="btn btn-ghost" onClick={p.onOpenLearn}>
            <Icon name="book" size={14} /> Open Learn
          </button>
        </div>
        <p className="gallery-legal">AttriNano Devices — Schematic Studio · MIT licensed · No accounts, no telemetry, no network requests.</p>
      </section>
    </div>
  );
};
