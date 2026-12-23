import type { FormatId } from "../model/types";

export type StatusTone = "info" | "ok" | "warn" | "error";

export type ModalState =
  | { kind: "publish" }
  | { kind: "profile" }
  | { kind: "close"; id: string }
  | { kind: "shortcuts" }
  | { kind: "bug" }
  | { kind: "attributes"; id: string }
  | null;

const TIME_MULT: Record<string, number> = {
  t: 1e12,
  g: 1e9,
  meg: 1e6,
  k: 1e3,
  m: 1e-3,
  u: 1e-6,
  n: 1e-9,
  p: 1e-12,
  f: 1e-15,
};

/** Parse a positive SPICE-style time such as "1m", "100u", "10n" or "1e-3" into seconds. */
export function parseTime(raw: string): number | null {
  const s = raw.trim().replace(/[µμ]/g, "u");
  const m = s.match(/^([0-9]*\.?[0-9]+(?:[eE][-+]?[0-9]+)?)\s*(meg|[tgkmunpf])?s?$/i);
  if (!m) return null;
  const base = Number(m[1]);
  if (!Number.isFinite(base) || base <= 0) return null;
  const prefix = m[2]?.toLowerCase();
  return base * (prefix ? TIME_MULT[prefix] ?? 1 : 1);
}

/** Apply the user's transient settings to a generated or hand-edited netlist. */
export function applyTran(text: string, format: FormatId, step: string, stop: string): string {
  if (format === "spectre") return text.replace(/^tran tran stop=\S+ step=\S+$/m, `tran tran stop=${stop} step=${step}`);
  if (format !== "spice") return text;
  const line = `.tran ${step} ${stop}`;
  if (/^\.tran\b.*$/m.test(text)) return text.replace(/^\.tran\b.*$/m, line);
  if (/^\.end\b.*$/m.test(text)) return text.replace(/^\.end\b.*$/m, `${line}\n$&`);
  return `${text.trimEnd()}\n${line}\n`;
}

export function fileStem(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "circuit"
  );
}

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}
