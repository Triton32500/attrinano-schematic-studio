import React from "react";
import { THEMES, THEME_SWATCH, ThemeId, useTheme } from "./ThemeContext";

/** Five-swatch theme picker: White, Grey, Dark Red, Green, Blue. */
export const ThemeSwitcher: React.FC<{ compact?: boolean }> = ({ compact }) => {
  const { theme, setTheme } = useTheme();
  return (
    <div className={`theme-switcher${compact ? " is-compact" : ""}`} role="group" aria-label="Theme">
      {!compact && <span className="theme-switcher-label">Theme</span>}
      <div className="theme-swatches">
        {THEMES.map((t) => {
          const active = theme === t.id;
          return (
            <button
              key={t.id}
              type="button"
              className={`theme-swatch${active ? " is-active" : ""}`}
              style={{ ["--swatch" as string]: THEME_SWATCH[t.id] }}
              aria-label={`${t.label} theme`}
              aria-pressed={active}
              title={`${t.label} theme`}
              onClick={() => setTheme(t.id as ThemeId)}
            >
              <span className="theme-swatch-dot" aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </div>
  );
};
