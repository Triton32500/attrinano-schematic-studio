import React from "react";
import { Icon } from "./icons";

export interface TabInfo {
  id: string;
  name: string;
  dirty: boolean;
}

export interface TabStripProps {
  tabs: TabInfo[];
  activeId: string | null;
  onActivate: (id: string) => void;
  onClose: (id: string) => void;
  onNew: () => void;
}

export const TabStrip: React.FC<TabStripProps> = ({ tabs, activeId, onActivate, onClose, onNew }) => (
  <div className="tabstrip" role="tablist" aria-label="Open schematics">
    <div className="tabstrip-scroll">
      {tabs.map((tab) => {
        const active = tab.id === activeId;
        return (
          <div
            key={tab.id}
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            className={`tab${active ? " is-active" : ""}${tab.dirty ? " is-dirty" : ""}`}
            onClick={() => onActivate(tab.id)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onActivate(tab.id);
              }
            }}
            onAuxClick={(e) => {
              // Middle-click closes, like a browser tab.
              if (e.button === 1) {
                e.preventDefault();
                onClose(tab.id);
              }
            }}
            title={`${tab.name}${tab.dirty ? " — unsaved changes" : ""}`}
          >
            {tab.dirty && <span className="tab-dot" aria-label="Unsaved changes" />}
            <span className="tab-name">{tab.name}</span>
            <button
              type="button"
              className="tab-close"
              aria-label={`Close ${tab.name}`}
              title="Close tab"
              onClick={(e) => {
                e.stopPropagation();
                onClose(tab.id);
              }}
            >
              <Icon name="close" size={11} />
            </button>
          </div>
        );
      })}
      <button type="button" className="tab-new" onClick={onNew} title="New blank schematic (Ctrl+N)" aria-label="New blank schematic">
        <Icon name="plus" size={14} />
      </button>
    </div>
  </div>
);
