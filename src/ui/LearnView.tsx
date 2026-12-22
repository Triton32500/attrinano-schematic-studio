import React, { useMemo, useState } from "react";
import { CIRCUIT_INDEX, INDEX_CATEGORIES, INDEX_LEVELS, type CircuitTopic } from "../data/circuitIndex";
import { Icon } from "./icons";

export interface LearnViewProps {
  onOpenExample: (id: string) => void;
}

function levelClass(level: CircuitTopic["level"]): string {
  if (level === "Intro") return "badge-accent";
  if (level === "Intermediate") return "badge-warn";
  return "badge-neutral";
}

export const LearnView: React.FC<LearnViewProps> = ({ onOpenExample }) => {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("All");
  const [level, setLevel] = useState<string>("All");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CIRCUIT_INDEX.filter((topic) => {
      if (category !== "All" && topic.category !== category) return false;
      if (level !== "All" && topic.level !== level) return false;
      if (!q) return true;
      const hay = `${topic.title} ${topic.category} ${topic.level} ${topic.summary}`.toLowerCase();
      return q.split(/\s+/).every((word) => hay.includes(word));
    });
  }, [query, category, level]);

  const exampleCount = CIRCUIT_INDEX.filter((t) => t.exampleId).length;

  return (
    <div className="page learn-page">
      <header className="page-head">
        <div className="eyebrow">Learn</div>
        <h1>Analog and mixed-signal building blocks</h1>
        <p className="page-lead">
          {CIRCUIT_INDEX.length} original reference notes across {INDEX_CATEGORIES.length} areas of analog design. {exampleCount} topics
          include a worked schematic you can open in the editor, simulate, and study equation by equation.
        </p>
      </header>

      <div className="learn-controls">
        <div className="filter-group">
          <span className="filter-label">Level</span>
          <div className="chip-row">
            {["All", ...INDEX_LEVELS].map((lv) => (
              <button
                key={lv}
                type="button"
                className={`chip${level === lv ? " is-active" : ""}`}
                aria-pressed={level === lv}
                onClick={() => setLevel(lv)}
              >
                {lv}
              </button>
            ))}
          </div>
        </div>
        <label className="search-field search-wide">
          <Icon name="search" size={13} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search topics…"
            aria-label="Search topics"
          />
          {query && (
            <button type="button" className="search-clear" onClick={() => setQuery("")} aria-label="Clear search">
              <Icon name="close" size={11} />
            </button>
          )}
        </label>
      </div>

      <div className="filter-group">
        <span className="filter-label">Area</span>
        <div className="chip-row">
          {["All", ...INDEX_CATEGORIES].map((cat) => (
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
      </div>

      {filtered.length > 0 ? (
        <>
          <div className="result-count">
            Showing {filtered.length} of {CIRCUIT_INDEX.length} topics
          </div>
          <div className="topic-grid">
            {filtered.map((topic) => (
              <article key={topic.id} className="topic-card">
                <div className="card-top">
                  <span className={`badge ${levelClass(topic.level)}`}>{topic.level}</span>
                  <span className="card-meta">{topic.category}</span>
                </div>
                <h3 className="topic-title">{topic.title}</h3>
                <p className="topic-summary">{topic.summary}</p>
                <div className="card-foot">
                  {topic.exampleId ? (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpenExample(topic.exampleId!)}>
                      Open worked example <Icon name="external" size={12} />
                    </button>
                  ) : (
                    <span className="topic-note">Reference note · draw it in the editor to experiment</span>
                  )}
                </div>
              </article>
            ))}
          </div>
        </>
      ) : (
        <div className="empty-panel">
          <Icon name="search" size={20} />
          <strong>No topics match your filters.</strong>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setQuery("");
              setCategory("All");
              setLevel("All");
            }}
          >
            Reset filters
          </button>
        </div>
      )}
    </div>
  );
};
