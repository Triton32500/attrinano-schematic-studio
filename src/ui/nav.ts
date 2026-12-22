import type { IconName } from "./icons";

export type ViewId = "gallery" | "editor" | "controls" | "learn" | "guide";

export const VIEWS: { id: ViewId; label: string; icon: IconName }[] = [
  { id: "gallery", label: "Gallery", icon: "grid" },
  { id: "editor", label: "Editor", icon: "select" },
  { id: "controls", label: "Design Controls", icon: "blocks" },
  { id: "learn", label: "Learn", icon: "book" },
];
