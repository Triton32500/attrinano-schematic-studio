import { describe, expect, it } from "vitest";
import { resolveThemeId, THEMES } from "./ThemeContext";

describe("theme set", () => {
  it("ships exactly five named themes", () => {
    expect(THEMES.map((t) => t.id)).toEqual(["white", "grey", "dark-red", "green", "blue"]);
    expect(THEMES.map((t) => t.label)).toEqual(["White", "Grey", "Dark Red", "Green", "Blue"]);
  });

  it("keeps every known saved theme id", () => {
    for (const t of THEMES) expect(resolveThemeId(t.id)).toBe(t.id);
  });

  it("falls back to White for empty or removed legacy ids", () => {
    expect(resolveThemeId(null)).toBe("white");
    expect(resolveThemeId(undefined)).toBe("white");
    expect(resolveThemeId("")).toBe("white");
    expect(resolveThemeId("legacy-theme")).toBe("white");
    expect(resolveThemeId("unknown-dark")).toBe("white");
  });
});
