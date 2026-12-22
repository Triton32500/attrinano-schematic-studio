import React, { createContext, useContext, useEffect, useState } from "react";
import type { RenderPalette } from "../render/draw";

export type ThemeId = "white" | "grey" | "dark-red" | "green" | "blue";

export const THEMES: { id: ThemeId; label: string }[] = [
  { id: "white", label: "White" },
  { id: "grey", label: "Grey" },
  { id: "dark-red", label: "Dark Red" },
  { id: "green", label: "Green" },
  { id: "blue", label: "Blue" },
];

/** Representative swatch colour for the theme picker. */
export const THEME_SWATCH: Record<ThemeId, string> = {
  white: "#ffffff",
  grey: "#dfe3e8",
  "dark-red": "#b91c1c",
  green: "#16a34a",
  blue: "#2563eb",
};

/** Resolve a stored theme id; anything unknown (including removed legacy ids) becomes White. */
export function resolveThemeId(saved: string | null | undefined): ThemeId {
  return saved && THEMES.some((t) => t.id === saved) ? (saved as ThemeId) : "white";
}

function readPalette(): RenderPalette {
  const s = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => s.getPropertyValue(name).trim() || fallback;
  return {
    canvasBg: v("--canvas-bg", "#fcfcfa"),
    gridDot: v("--canvas-grid-dot", "#cfd6df"),
    gridMajor: v("--canvas-grid-major", "#b4becb"),
    wire: v("--sch-wire", "#1f2937"),
    wireSelected: v("--sch-wire-selected", "#2563eb"),
    junction: v("--sch-junction", "#1f2937"),
    deviceStroke: v("--sch-device-stroke", "#111827"),
    deviceFill: v("--sch-device-fill", "#ffffff"),
    pin: v("--sch-pin", "#64748b"),
    pinHot: v("--sch-pin-hot", "#2563eb"),
    label: v("--sch-label", "#0f172a"),
    value: v("--sch-value", "#475569"),
    selection: v("--sch-selection", "#2563eb"),
    waves: [
      v("--wave-trace-1", "#2563eb"),
      v("--wave-trace-2", "#dc2626"),
      v("--wave-trace-3", "#0e9f6e"),
      v("--wave-trace-4", "#d97706"),
      v("--wave-trace-5", "#7c3aed"),
      v("--wave-trace-6", "#0891b2"),
    ],
  };
}

interface ThemeCtx {
  theme: ThemeId;
  setTheme: (t: ThemeId) => void;
  palette: RenderPalette;
}

const ThemeContext = createContext<ThemeCtx | null>(null);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<ThemeId>(() => resolveThemeId(localStorage.getItem("an_theme")));
  const [palette, setPalette] = useState<RenderPalette>(() => readPalette());

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("an_theme", theme);
    const raf = requestAnimationFrame(() => setPalette(readPalette()));
    return () => cancelAnimationFrame(raf);
  }, [theme]);

  return <ThemeContext.Provider value={{ theme, setTheme: setThemeState, palette }}>{children}</ThemeContext.Provider>;
};

export function useTheme(): ThemeCtx {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside ThemeProvider");
  return ctx;
}
