import type { SimResult, SimStats, Waveform } from "../sim/engine";

export type { SimResult, SimStats, Waveform };

export type SimOutcome = { ok: true; result: SimResult } | { ok: false; error: string };

/** Run a flat-SPICE transient simulation inside a fresh Web Worker. */
export function runSpice(netlist: string): Promise<SimOutcome> {
  return new Promise((resolve) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL("./spiceWorker.ts", import.meta.url), { type: "module" });
    } catch (err) {
      resolve({ ok: false, error: err instanceof Error ? err.message : "Unable to start simulation worker." });
      return;
    }
    let settled = false;
    const finish = (outcome: SimOutcome) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      worker.terminate();
      resolve(outcome);
    };
    const timer = setTimeout(() => finish({ ok: false, error: "Simulation timed out after 30 s." }), 30000);
    worker.onmessage = (e: MessageEvent) => {
      const data = e.data;
      if (data?.type === "result") finish({ ok: true, result: { waveforms: data.waveforms, stats: data.stats } });
      else finish({ ok: false, error: data?.message || "Simulation failed." });
    };
    worker.onerror = (err) => finish({ ok: false, error: err.message || "Simulation worker crashed." });
    worker.postMessage({ type: "run", netlist });
  });
}
