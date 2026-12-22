/// <reference lib="webworker" />
/**
 * AttriNano Devices — simulation worker shell.
 * The numerical engine lives in `src/sim/engine.ts`; this file only adapts messages.
 *
 *   in : { type: "run", netlist: string }
 *   out: { type: "result", waveforms, stats } | { type: "error", message }
 */
import { runTransient } from "../sim/engine";

interface RunMsg {
  type: "run";
  netlist: string;
}

self.onmessage = (e: MessageEvent<RunMsg>) => {
  const msg = e.data;
  if (!msg || msg.type !== "run") return;
  try {
    const res = runTransient(msg.netlist);
    (self as unknown as Worker).postMessage({ type: "result", ...res });
  } catch (err) {
    (self as unknown as Worker).postMessage({ type: "error", message: err instanceof Error ? err.message : String(err) });
  }
};
