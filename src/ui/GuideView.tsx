import React from "react";
import { EXAMPLE_CIRCUITS } from "../data/examples";
import { getGuide } from "../data/guides";
import { CIRCUIT_INDEX } from "../data/circuitIndex";
import { COMPONENT_DEFS } from "../model/catalog";
import { displayValue } from "../render/draw";
import { Icon, type IconName } from "./icons";
import { SchematicThumb } from "./SchematicThumb";

export interface GuideViewProps {
  guideId: string;
  onBack: () => void;
  onOpenExample: (id: string) => void;
  onOpenGuide: (id: string) => void;
}

const POWER_TYPES = new Set(["GND", "VDD", "VSS", "NOCONN"]);

const SECTION_LINKS: { id: string; label: string; icon: IconName }[] = [
  { id: "anatomy", label: "Schematic anatomy", icon: "select" },
  { id: "operation", label: "How it works", icon: "activity" },
  { id: "equations", label: "Key equations", icon: "file" },
  { id: "applications", label: "Applications", icon: "blocks" },
  { id: "limits", label: "Speed & transition limits", icon: "clock" },
  { id: "checklist", label: "Design checklist", icon: "check" },
  { id: "mistakes", label: "Common mistakes", icon: "warn" },
  { id: "faq", label: "Questions & answers", icon: "help" },
  { id: "related", label: "Related guides", icon: "link" },
];

/**
 * Long-form circuit guide: a crafted reading page that explains the drawing,
 * the operating mechanism, real applications, and the speed/transition limits.
 */
export const GuideView: React.FC<GuideViewProps> = ({ guideId, onBack, onOpenExample, onOpenGuide }) => {
  const example = EXAMPLE_CIRCUITS.find((e) => e.id === guideId) ?? null;
  const guide = getGuide(guideId);

  if (!example || !guide) {
    return (
      <div className="page guide-page">
        <div className="empty-panel">
          <Icon name="book" size={22} />
          <strong>That circuit guide is not available.</strong>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
            <Icon name="undo" size={13} /> Back to Guides
          </button>
        </div>
      </div>
    );
  }

  const parts = example.schematic.components.filter((c) => !POWER_TYPES.has(c.type));
  const jump = (id: string) => {
    document.getElementById(`guide-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const related = guide.related
    .map((id) => CIRCUIT_INDEX.find((t) => t.id === id))
    .filter((t): t is NonNullable<typeof t> => !!t);

  return (
    <div className="page guide-page">
      <div className="guide-topbar">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
          <Icon name="undo" size={13} /> All guides
        </button>
        <span className="guide-crumb">Guides / Circuit guides / {example.title}</span>
        <div className="guide-topbar-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => window.print()} title="Print or save this guide as PDF">
            <Icon name="file" size={13} /> Print
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenExample(example.id)}>
            <Icon name="select" size={13} /> Open in editor
          </button>
        </div>
      </div>

      <header className="guide-hero">
        <div className="guide-hero-copy">
          <div className="eyebrow">Circuit guide · {example.category}</div>
          <h1>{example.title}</h1>
          <p className="guide-subtitle">{example.tagline}</p>
          <p className="guide-intro">{example.breakdown.overview}</p>
          <div className="guide-meta">
            <span className="guide-meta-item">
              <Icon name="clock" size={13} /> {guide.readingTime}
            </span>
            <span className="guide-meta-item">
              <Icon name="chip" size={13} /> {parts.length} parts
            </span>
            {guide.tags.map((tag) => (
              <span key={tag} className="guide-tag">
                {tag}
              </span>
            ))}
          </div>
        </div>
        <figure className="guide-hero-figure">
          <SchematicThumb schematic={example.schematic} height={286} margin={22} alt={`${example.title} schematic`} />
          <figcaption>
            {example.title} as drawn in the editor. Open it in the editor to inspect values, edit the netlist, or run it.
          </figcaption>
        </figure>
      </header>

      <div className="guide-layout">
        <aside className="guide-toc" aria-label="On this page">
          <div className="guide-toc-title">On this page</div>
          <nav className="guide-toc-nav">
            {SECTION_LINKS.map((s, i) => (
              <button key={s.id} type="button" className="guide-toc-link" onClick={() => jump(s.id)}>
                <span className="guide-toc-num">{String(i + 1).padStart(2, "0")}</span>
                <span>{s.label}</span>
              </button>
            ))}
          </nav>
          <div className="guide-toc-foot">
            <strong>Try it while you read</strong>
            <p>Open the example in the editor, switch to the Netlist tab to change a value, then run the simulation to see the effect.</p>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpenExample(example.id)}>
              <Icon name="flask" size={13} /> Open &amp; experiment
            </button>
          </div>
        </aside>

        <article className="guide-article">
          <section id="guide-anatomy" className="guide-section">
            <div className="guide-section-head">
              <span className="guide-section-num">01</span>
              <h2>How to read this schematic</h2>
            </div>
            {guide.anatomy.map((p, i) => (
              <p key={i} className="guide-p">
                {p}
              </p>
            ))}
            <div className="guide-table-wrap">
              <table className="guide-table">
                <caption>Parts on the sheet and what each one does here.</caption>
                <thead>
                  <tr>
                    <th scope="col">Ref</th>
                    <th scope="col">Type</th>
                    <th scope="col">Value</th>
                    <th scope="col">Role in this circuit</th>
                  </tr>
                </thead>
                <tbody>
                  {parts.map((c) => {
                    const def = COMPONENT_DEFS[c.type];
                    return (
                      <tr key={c.id}>
                        <td className="mono guide-ref">{c.name || def.label}</td>
                        <td>{def.label}</td>
                        <td className="mono">{displayValue(c) || "—"}</td>
                        <td>{guide.partNotes[c.name] || def.hint || "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section id="guide-operation" className="guide-section">
            <div className="guide-section-head">
              <span className="guide-section-num">02</span>
              <h2>How it works, step by step</h2>
            </div>
            <ol className="guide-steps">
              {guide.signalPath.map((step, i) => (
                <li key={i}>
                  <span className="guide-step-num">{i + 1}</span>
                  <p>{step}</p>
                </li>
              ))}
            </ol>
          </section>

          {example.breakdown.equations.length > 0 && (
            <section id="guide-equations" className="guide-section">
              <div className="guide-section-head">
                <span className="guide-section-num">03</span>
                <h2>Key equations</h2>
              </div>
              <p className="guide-p">
                These are the first-order relationships that drive hand design. They are deliberately simple: use them to choose
                starting values, then confirm with a simulation that includes the load and parasitics.
              </p>
              <div className="guide-eq-grid">
                {example.breakdown.equations.map((eq, i) => (
                  <div key={i} className="guide-eq-card">
                    <span className="eq-label">{eq.label}</span>
                    <code className="eq-expr">{eq.expr}</code>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section id="guide-applications" className="guide-section">
            <div className="guide-section-head">
              <span className="guide-section-num">04</span>
              <h2>Where this circuit is used</h2>
            </div>
            <p className="guide-p">
              The same topology appears in many systems once you recognise its core function. These are the most common places you
              will meet it in real designs.
            </p>
            <div className="guide-card-grid">
              {guide.applications.map((app) => (
                <div key={app.title} className="guide-card">
                  <h3>{app.title}</h3>
                  <p>{app.body}</p>
                </div>
              ))}
            </div>
            <div className="guide-callout is-info">
              <Icon name="info" size={15} />
              <div>
                <strong>Also seen in</strong>
                <ul>
                  {example.breakdown.useCases.map((u, i) => (
                    <li key={i}>{u}</li>
                  ))}
                </ul>
              </div>
            </div>
          </section>

          <section id="guide-limits" className="guide-section">
            <div className="guide-section-head">
              <span className="guide-section-num">05</span>
              <h2>Speed, transition and accuracy limits</h2>
            </div>
            <p className="guide-p">
              A circuit that works at DC can still fail at speed. These are the physical limits that bound bandwidth, edge rates,
              settling and accuracy — and the trade-offs you make when pushing on one of them.
            </p>
            <div className="guide-limit-list">
              {guide.limits.map((limit) => (
                <div key={limit.title} className="guide-limit">
                  <h3>
                    <Icon name="activity" size={14} /> {limit.title}
                  </h3>
                  <p>{limit.body}</p>
                </div>
              ))}
            </div>
            {guide.limitsTable && (
              <div className="guide-table-wrap">
                <table className="guide-table">
                  <caption>{guide.limitsTable.caption}</caption>
                  <thead>
                    <tr>
                      {guide.limitsTable.columns.map((col) => (
                        <th key={col} scope="col">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {guide.limitsTable.rows.map((row, i) => (
                      <tr key={i}>
                        {row.map((cell, j) => (
                          <td key={j} className={j === 0 ? "mono guide-ref" : undefined}>
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="guide-callout is-warn">
              <Icon name="warn" size={15} />
              <div>
                <strong>Trade-offs to keep in mind</strong>
                <ul>
                  {example.breakdown.drawbacks.map((d, i) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              </div>
            </div>
          </section>

          <section id="guide-checklist" className="guide-section">
            <div className="guide-section-head">
              <span className="guide-section-num">06</span>
              <h2>Design checklist</h2>
            </div>
            <p className="guide-p">Walk through these points before you commit a design to layout or release it to simulation.</p>
            <ul className="guide-checklist">
              {[...guide.checklist, ...example.breakdown.designTips].map((item, i) => (
                <li key={i}>
                  <Icon name="check" size={13} />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </section>

          <section id="guide-mistakes" className="guide-section">
            <div className="guide-section-head">
              <span className="guide-section-num">07</span>
              <h2>Common mistakes</h2>
            </div>
            <div className="guide-card-grid">
              {guide.mistakes.map((m) => (
                <div key={m.title} className="guide-card guide-card-warn">
                  <h3>
                    <Icon name="warn" size={14} /> {m.title}
                  </h3>
                  <p>{m.body}</p>
                </div>
              ))}
            </div>
          </section>

          <section id="guide-faq" className="guide-section">
            <div className="guide-section-head">
              <span className="guide-section-num">08</span>
              <h2>Questions &amp; answers</h2>
            </div>
            <div className="guide-faq-list">
              {guide.faq.map((f, i) => (
                <details key={i} className="guide-faq" open={i === 0}>
                  <summary>{f.q}</summary>
                  <p>{f.a}</p>
                </details>
              ))}
            </div>
          </section>

          <section id="guide-related" className="guide-section">
            <div className="guide-section-head">
              <span className="guide-section-num">09</span>
              <h2>Related guides</h2>
            </div>
            <div className="guide-related-grid">
              {related.map((topic) => (
                <button
                  key={topic.id}
                  type="button"
                  className="guide-related-card"
                  onClick={() => (topic.exampleId ? onOpenGuide(topic.exampleId) : onBack())}
                >
                  <span className={`badge ${topic.level === "Intro" ? "badge-accent" : topic.level === "Intermediate" ? "badge-warn" : "badge-neutral"}`}>
                    {topic.level}
                  </span>
                  <strong>{topic.title}</strong>
                  <span>{topic.summary}</span>
                </button>
              ))}
            </div>
            <div className="guide-end-actions">
              <button type="button" className="btn btn-primary" onClick={() => onOpenExample(example.id)}>
                <Icon name="select" size={14} /> Open {example.title} in the editor
              </button>
              <button type="button" className="btn btn-ghost" onClick={onBack}>
                <Icon name="book" size={14} /> More guides
              </button>
            </div>
          </section>
        </article>
      </div>
    </div>
  );
};
