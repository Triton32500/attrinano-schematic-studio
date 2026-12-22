import React from "react";
import { THEMES, ThemeId, useTheme } from "./ThemeContext";

export const ThemeSwitcher: React.FC<{ compact?: boolean }> = ({ compact }) => {
  const { theme, setTheme } = useTheme();
  return (
    <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--ui-text-muted)" }}>
      {!compact && <span>Theme</span>}
      <select
        aria-label="Theme"
        value={theme}
        onChange={(e) => setTheme(e.target.value as ThemeId)}
        style={{ height: 26, padding: "0 6px", fontSize: 11.5 }}
      >
        {THEMES.map((t) => (
          <option key={t.id} value={t.id}>
            {t.label}
          </option>
        ))}
      </select>
    </label>
  );
};
