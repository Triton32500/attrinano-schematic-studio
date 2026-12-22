import React, { useMemo, useState } from "react";
import { CATEGORIES, COMPONENT_DEFS, COMP_TYPES } from "../model/catalog";
import type { CompType, Tool } from "../model/types";
import { ComponentGlyph } from "./SchematicThumb";
import { Icon } from "./icons";

export interface LibraryPanelProps {
  tool: Tool;
  onTool: (tool: Tool) => void;
}

export const LibraryPanel: React.FC<LibraryPanelProps> = ({ tool, onTool }) => {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const set = new Set<CompType>();
    for (const type of COMP_TYPES) {
      const def = COMPONENT_DEFS[type];
      const hay = `${type} ${def.label} ${def.category} ${def.hint ?? ""} ${def.defaultValue}`.toLowerCase();
      if (!q || q.split(/\s+/).every((word) => hay.includes(word))) set.add(type);
    }
    return set;
  }, [query]);

  const total = COMP_TYPES.length;

  return (
    <aside className="library" aria-label="Component library">
      <div className="library-head">
        <div className="panel-title">
          <Icon name="chip" size={14} />
          <span>Library</span>
          <span className="panel-title-count">{total} parts</span>
        </div>
        <label className="search-field">
          <Icon name="search" size={13} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search parts…"
            aria-label="Search parts"
          />
          {query && (
            <button type="button" className="search-clear" onClick={() => setQuery("")} aria-label="Clear search">
              <Icon name="close" size={11} />
            </button>
          )}
        </label>
      </div>

      <div className="library-scroll">
        {CATEGORIES.map((cat) => {
          const items = COMP_TYPES.filter((t) => COMPONENT_DEFS[t].category === cat.id && filtered.has(t));
          if (!items.length) return null;
          return (
            <section key={cat.id} className="library-section">
              <h3 className="library-cat">{cat.label}</h3>
              <div className="library-grid">
                {items.map((type) => {
                  const def = COMPONENT_DEFS[type];
                  const active = tool.kind === "place" && tool.compType === type;
                  return (
                    <button
                      key={type}
                      type="button"
                      className={`part-tile${active ? " is-active" : ""}`}
                      onClick={() => onTool({ kind: "place", compType: type })}
                      title={def.hint ? `${def.label} — ${def.hint}` : def.label}
                      aria-pressed={active}
                    >
                      <ComponentGlyph type={type} />
                      <span className="part-name">{def.label}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
        {filtered.size === 0 && (
          <div className="library-empty">
            <p>No parts match “{query}”.</p>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setQuery("")}>
              Clear search
            </button>
          </div>
        )}
      </div>

      <div className="library-foot">
        <span>
          Pick a part, then click the canvas to place it. Press <kbd>Esc</kbd> to return to Select.
        </span>
      </div>
    </aside>
  );
};
