import type { IconName } from "./icons";

export type ViewId = "gallery" | "editor" | "controls" | "learn" | "guide";

/**
 * Primary navigation. The editor ("Schematic") comes first and is the studio's
 * home view; the supporting pages stay one click away but out of the way of
 * drawing and running circuits.
 */
export const VIEWS: { id: ViewId; label: string; icon: IconName }[] = [
  { id: "editor", label: "Schematic", icon: "select" },
  { id: "gallery", label: "Examples", icon: "grid" },
  { id: "learn", label: "Guides", icon: "book" },
  { id: "controls", label: "Blocks", icon: "blocks" },
];
