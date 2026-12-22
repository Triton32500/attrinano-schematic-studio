import React, { useEffect, useRef, useState } from "react";
import { useTheme } from "../theme/ThemeContext";
import type { Waveform } from "../worker/spiceClient";

/**
 * Transient waveform plotter.
 * Draws the visible traces on shared axes with engineering-unit ticks and a
 * hover readout (time cursor + per-trace values). Trace visibility is passed in
 * as a list of hidden names so each trace keeps its color from the full list.
 */

interface Props {
  waveforms: Waveform[];
  hidden?: string[];
  height?: number;
}

const FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';

function niceStep(span: number, target: number): number {
  if (!(span > 0) || !isFinite(span)) return 1;
  const raw = span / Math.max(1, target);
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const candidates = [1, 2, 2.5, 5, 10];
  const step = candidates.find((c) => c >= norm - 1e-9) ?? 10;
  return step * mag;
}

function formatVoltage(v: number): string {
  const a = Math.abs(v);
  if (a === 0) return "0";
  if (a >= 1000) return v.toExponential(1);
  if (a >= 100) return v.toFixed(0);
  if (a >= 10) return v.toFixed(1);
  if (a >= 1) return v.toFixed(2);
  if (a >= 0.01) return v.toFixed(3);
  return v.toExponential(1);
}

function formatTime(t: number): string {
  const a = Math.abs(t);
  if (a === 0) return "0";
  if (a >= 1) return `${Number(t.toFixed(2))} s`;
  if (a >= 1e-3) return `${Number((t * 1e3).toPrecision(4))} ms`;
  if (a >= 1e-6) return `${Number((t * 1e6).toPrecision(4))} µs`;
  if (a >= 1e-9) return `${Number((t * 1e9).toPrecision(4))} ns`;
  return `${Number((t * 1e12).toPrecision(4))} ps`;
}

function formatValue(v: number): string {
  return `${formatVoltage(v)} V`;
}

function nearestIndex(times: number[], t: number): number {
  if (times.length <= 1) return 0;
  let lo = 0;
  let hi = times.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) lo = mid;
    else hi = mid;
  }
  return Math.abs(times[lo] - t) <= Math.abs(times[hi] - t) ? lo : hi;
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

export const WaveformPlotter: React.FC<Props> = ({ waveforms, hidden = [], height = 230 }) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { palette } = useTheme();
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => setWidth(Math.round(el.getBoundingClientRect().width));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    setHover(null);
  }, [waveforms]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || width < 40) return;
    const h = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pw = Math.round(width * dpr);
    const ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = palette.canvasBg;
    ctx.fillRect(0, 0, width, h);

    const hiddenSet = new Set(hidden);
    const series = waveforms.map((w, i) => ({ w, color: palette.waves[i % palette.waves.length] }));
    const active = series.filter((s) => !hiddenSet.has(s.w.name) && s.w.t.length > 0 && s.w.v.length > 0);

    if (!active.length) {
      ctx.fillStyle = palette.label;
      ctx.font = `600 12.5px ${FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(waveforms.length ? "All traces are hidden" : "No waveforms yet", width / 2, h / 2 - 8);
      ctx.fillStyle = palette.value;
      ctx.font = `400 11.5px ${FONT}`;
      ctx.fillText(
        waveforms.length ? "Enable a trace below to plot it." : "Run a simulation to plot node voltages over time.",
        width / 2,
        h / 2 + 12
      );
      return;
    }

    const padL = 54;
    const padR = 14;
    const padT = 14;
    const padB = 30;
    const plotW = Math.max(10, width - padL - padR);
    const plotH = Math.max(10, h - padT - padB);

    let tMin = Infinity;
    let tMax = -Infinity;
    let vMin = Infinity;
    let vMax = -Infinity;
    for (const { w: wf } of active) {
      for (let i = 0; i < wf.t.length; i++) {
        const tv = wf.t[i];
        if (tv < tMin) tMin = tv;
        if (tv > tMax) tMax = tv;
      }
      for (let i = 0; i < wf.v.length; i++) {
        const vv = wf.v[i];
        if (!Number.isFinite(vv)) continue;
        if (vv < vMin) vMin = vv;
        if (vv > vMax) vMax = vv;
      }
    }
    if (!isFinite(tMin) || !isFinite(vMin)) return;
    if (tMax - tMin < 1e-15) tMax = tMin + 1e-6;
    if (vMax - vMin < 1e-9) {
      const c = (vMax + vMin) / 2;
      vMin = c - 1;
      vMax = c + 1;
    } else {
      const pad = (vMax - vMin) * 0.08;
      vMin -= pad;
      vMax += pad;
    }

    const xOf = (t: number) => padL + ((t - tMin) / (tMax - tMin)) * plotW;
    const yOf = (v: number) => padT + (1 - (v - vMin) / (vMax - vMin)) * plotH;

    // Slightly elevated plot area behind the grid.
    ctx.fillStyle = palette.deviceFill;
    ctx.globalAlpha = 0.5;
    ctx.fillRect(padL, padT, plotW, plotH);
    ctx.globalAlpha = 1;

    ctx.font = `400 10.5px ${FONT}`;
    ctx.lineWidth = 1;

    // Horizontal grid + Y labels.
    const vStep = niceStep(vMax - vMin, 4);
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (let v = Math.ceil((vMin - 1e-12) / vStep) * vStep; v <= vMax + 1e-12; v += vStep) {
      const y = Math.round(yOf(v)) + 0.5;
      const zero = Math.abs(v) < vStep * 1e-6;
      ctx.strokeStyle = zero ? palette.deviceStroke : palette.gridMajor;
      ctx.globalAlpha = zero ? 0.32 : 0.45;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = palette.value;
      ctx.fillText(formatVoltage(zero ? 0 : v), padL - 8, y);
    }

    // Vertical grid + X labels.
    const tStep = niceStep(tMax - tMin, Math.max(2, Math.floor(plotW / 78)));
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (let i = 0; i * tStep <= tMax - tMin + tStep * 0.5; i++) {
      const t = tMin + i * tStep;
      const x = Math.round(xOf(t)) + 0.5;
      ctx.strokeStyle = palette.gridMajor;
      ctx.globalAlpha = 0.38;
      ctx.beginPath();
      ctx.moveTo(x, padT);
      ctx.lineTo(x, padT + plotH);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = palette.value;
      const snapped = i === 0 ? 0 : Number(t.toPrecision(6));
      ctx.fillText(formatTime(snapped), x, padT + plotH + 7);
    }

    // Axes frame.
    ctx.strokeStyle = palette.gridMajor;
    ctx.lineWidth = 1;
    ctx.strokeRect(padL + 0.5, padT + 0.5, plotW - 1, plotH - 1);

    // Traces.
    ctx.save();
    ctx.beginPath();
    ctx.rect(padL, padT, plotW, plotH);
    ctx.clip();
    for (const { w: wf, color } of active) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.7;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.beginPath();
      const n = Math.min(wf.t.length, wf.v.length);
      let started = false;
      for (let j = 0; j < n; j++) {
        const v = wf.v[j];
        if (!Number.isFinite(v)) {
          started = false;
          continue;
        }
        const x = xOf(wf.t[j]);
        const y = yOf(v);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
    }
    ctx.restore();

    // Hover readout.
    if (hover && hover.x >= padL && hover.x <= padL + plotW && hover.y >= padT && hover.y <= padT + plotH) {
      const first = active[0].w;
      const tHover = tMin + ((hover.x - padL) / plotW) * (tMax - tMin);
      const snappedT = first.t[nearestIndex(first.t, tHover)];
      const cursorX = xOf(snappedT);

      // Dashed time cursor + sample dots.
      ctx.strokeStyle = palette.pin;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(cursorX, padT);
      ctx.lineTo(cursorX, padT + plotH);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;

      const rows = active.map(({ w: wf, color }) => {
        const sampleIdx = nearestIndex(wf.t, snappedT);
        const v = wf.v[sampleIdx];
        if (v !== undefined && Number.isFinite(v)) {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(xOf(wf.t[sampleIdx]), yOf(v), 2.8, 0, Math.PI * 2);
          ctx.fill();
        }
        return { name: wf.name, value: v, color };
      });

      // Tooltip box.
      const lineH = 14;
      const headerH = 17;
      const maxRows = Math.min(rows.length, 8);
      ctx.font = `600 10.5px ${FONT}`;
      let boxW = ctx.measureText(formatTime(snappedT)).width;
      ctx.font = `500 10.5px ${FONT}`;
      for (let i = 0; i < maxRows; i++) {
        const text = `${rows[i].name}  ${rows[i].value !== undefined && Number.isFinite(rows[i].value) ? formatValue(rows[i].value) : "—"}`;
        boxW = Math.max(boxW, ctx.measureText(text).width + 14);
      }
      boxW += 16;
      const boxH = headerH + maxRows * lineH + (rows.length > maxRows ? lineH : 0) + 6;
      let bx = cursorX + 10;
      if (bx + boxW > padL + plotW - 2) bx = cursorX - boxW - 10;
      bx = Math.max(padL + 4, bx);
      const by = padT + 6;

      ctx.fillStyle = palette.deviceFill;
      ctx.strokeStyle = palette.gridMajor;
      ctx.lineWidth = 1;
      roundedRect(ctx, bx, by, boxW, boxH, 6);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = palette.label;
      ctx.font = `600 10.5px ${FONT}`;
      ctx.fillText(formatTime(snappedT), bx + 8, by + headerH / 2 + 1);
      ctx.font = `500 10.5px ${FONT}`;
      for (let i = 0; i < maxRows; i++) {
        const y = by + headerH + i * lineH + lineH / 2 + 1;
        ctx.fillStyle = rows[i].color;
        ctx.beginPath();
        ctx.arc(bx + 11, y, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = palette.label;
        const text = `${rows[i].name}  ${rows[i].value !== undefined && Number.isFinite(rows[i].value) ? formatValue(rows[i].value) : "—"}`;
        ctx.fillText(text, bx + 19, y);
      }
      if (rows.length > maxRows) {
        ctx.fillStyle = palette.value;
        ctx.fillText(`+${rows.length - maxRows} more`, bx + 19, by + headerH + maxRows * lineH + lineH / 2 + 1);
      }
    }
  });

  const handleMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setHover({ x: e.clientX - r.left, y: e.clientY - r.top });
  };

  return (
    <div ref={wrapRef} className="wave-wrap" style={{ height }}>
      <canvas
        ref={canvasRef}
        className="wave-canvas"
        style={{ width: "100%", height, display: "block", cursor: waveforms.length ? "crosshair" : "default" }}
        onPointerMove={handleMove}
        onPointerLeave={() => setHover(null)}
      />
    </div>
  );
};

export { formatValue as formatWaveformValue, formatTime as formatWaveformTime };
