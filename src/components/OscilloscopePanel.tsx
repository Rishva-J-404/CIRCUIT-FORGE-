import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { formatSI } from '@/core/units';
import { ScopeTraceData, SimFrameSnapshot } from '@/engine/worker/SimEngine';
import { sharedSimClient } from '@/engine/worker/simClient';
import { useCircuitStore } from '@/store/circuitStore';

const WINDOW_PRESETS = [0.001, 0.005, 0.01, 0.02, 0.05, 0.1, 0.25, 0.5, 1];

export function OscilloscopePanel() {
  const probes = useCircuitStore((s) => s.doc.probes);
  const removeProbe = useCircuitStore((s) => s.removeProbe);
  const [frame, setFrame] = useState<SimFrameSnapshot | null>(() => sharedSimClient.getLatestFrame());
  const [statsExpanded, setStatsExpanded] = useState(true);
  const [windowSec, setWindowSec] = useState(0.05);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragStartXRef = useRef<number | null>(null);
  const dragStartWinRef = useRef(0.05);

  useEffect(() => {
    return sharedSimClient.subscribe((snap) => setFrame(snap));
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !frame || frame.scopeTraces.length === 0) return;

    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.floor(rect.width * dpr);
    canvas.height = Math.floor(rect.height * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    drawScopeTraces(ctx, rect.width, rect.height, frame.scopeTraces, windowSec, frame.time);
    ctx.restore();
  }, [frame, windowSec]);

  if (probes.length === 0) return null;

  const traces = frame?.scopeTraces ?? [];

  const cycleWindow = () => {
    const idx = WINDOW_PRESETS.findIndex((w) => w >= windowSec - 1e-9);
    const next = WINDOW_PRESETS[(idx + 1) % WINDOW_PRESETS.length];
    setWindowSec(next);
    sharedSimClient.setScopeWindow(next);
  };

  return (
    <section className="cf-scope-panel" aria-label="Oscilloscope">
      <div className="cf-scope-plot-wrap">
        <canvas ref={canvasRef} className="cf-scope-canvas" />

        {/* EveryCircuit-style draggable Δ timebase pill */}
        <button
          type="button"
          className="cf-scope-delta-pill"
          title="Click or drag horizontally to adjust timebase"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            dragStartXRef.current = e.clientX;
            dragStartWinRef.current = windowSec;
          }}
          onPointerMove={(e) => {
            if (dragStartXRef.current === null) return;
            const dx = e.clientX - dragStartXRef.current;
            const scaled = Math.min(2, Math.max(1e-4, dragStartWinRef.current * Math.pow(1.01, -dx)));
            setWindowSec(scaled);
            sharedSimClient.setScopeWindow(scaled);
          }}
          onPointerUp={(e) => {
            if (dragStartXRef.current !== null && Math.abs(e.clientX - dragStartXRef.current) < 4) {
              cycleWindow();
            }
            dragStartXRef.current = null;
          }}
          onPointerCancel={() => {
            dragStartXRef.current = null;
          }}
        >
          {formatSI(windowSec, 's')} Δ
        </button>

        <button
          type="button"
          className="cf-scope-chevron"
          aria-label={statsExpanded ? 'Collapse measurements' : 'Expand measurements'}
          onClick={() => setStatsExpanded((v) => !v)}
        >
          {statsExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      </div>

      {statsExpanded && (
        <div className="cf-scope-stats">
          <table>
            <thead>
              <tr>
                <th style={{ width: 22 }} />
                <th>Channel</th>
                <th>Max</th>
                <th>Min</th>
                <th>Range</th>
                <th>Freq</th>
                <th>RMS</th>
                <th style={{ width: 24 }} />
              </tr>
            </thead>
            <tbody>
              {traces.map((tr) => (
                <tr key={tr.probeId}>
                  <td>
                    <span className="cf-scope-dot" style={{ background: tr.color }} />
                  </td>
                  <td style={{ color: 'var(--cf-text-primary)', fontWeight: 600 }}>{tr.label}</td>
                  <td>{formatSI(tr.stats.max, tr.unit)}</td>
                  <td>{formatSI(tr.stats.min, tr.unit)}</td>
                  <td>{formatSI(tr.stats.range, tr.unit)}</td>
                  <td>{tr.stats.freq > 0.01 ? formatSI(tr.stats.freq, 'Hz') : '—'}</td>
                  <td>{formatSI(tr.stats.rms, tr.unit)}</td>
                  <td>
                    <button
                      type="button"
                      className="cf-btn-icon"
                      style={{ width: 20, height: 20 }}
                      aria-label={`Remove ${tr.label} probe`}
                      onClick={() => removeProbe(tr.probeId)}
                    >
                      <X size={12} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function drawScopeTraces(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  traces: ScopeTraceData[],
  windowSec: number,
  currentTime: number
): void {
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);

  const padL = 48;
  const padR = 58;
  const padT = 10;
  const padB = 18;
  const plotW = Math.max(40, width - padL - padR);
  const plotH = Math.max(30, height - padT - padB);

  // Subtle horizontal grid lines
  ctx.strokeStyle = '#1C1C1C';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = padT + (i / 4) * plotH;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(padL + plotW, y);
    ctx.stroke();
  }

  // Group voltage vs current ranges for dual left/right Y axes
  const vTraces = traces.filter((t) => t.unit === 'V');
  const iTraces = traces.filter((t) => t.unit === 'A');

  const computeAxisRange = (group: ScopeTraceData[], fallbackMin: number, fallbackMax: number) => {
    if (group.length === 0) return { min: fallbackMin, max: fallbackMax };
    let lo = Infinity;
    let hi = -Infinity;
    for (const tr of group) {
      lo = Math.min(lo, tr.stats.min);
      hi = Math.max(hi, tr.stats.max);
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { min: fallbackMin, max: fallbackMax };
    if (Math.abs(hi - lo) < 1e-6) {
      const pad = Math.max(0.5, Math.abs(hi) * 0.25);
      return { min: lo - pad, max: hi + pad };
    }
    const span = hi - lo;
    return { min: lo - span * 0.08, max: hi + span * 0.12 };
  };

  const vRange = computeAxisRange(vTraces, 0, 5);
  const iRange = computeAxisRange(iTraces, 0, 0.05);

  ctx.font = '10px JetBrains Mono, monospace';
  ctx.fillStyle = '#8E94A0';

  if (vTraces.length > 0) {
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let i = 0; i <= 4; i++) {
      const val = vRange.max - (i / 4) * (vRange.max - vRange.min);
      const y = padT + (i / 4) * plotH;
      ctx.fillText(formatSI(val, 'V', 3), padL - 6, y);
    }
  }

  if (iTraces.length > 0) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (let i = 0; i <= 4; i++) {
      const val = iRange.max - (i / 4) * (iRange.max - iRange.min);
      const y = padT + (i / 4) * plotH;
      ctx.fillText(formatSI(val, 'A', 3), padL + plotW + 6, y);
    }
  }

  const tStart = currentTime - windowSec;
  for (const tr of traces) {
    if (tr.points.length < 2) continue;
    const range = tr.unit === 'A' ? iRange : vRange;
    const span = Math.max(1e-9, range.max - range.min);

    ctx.lineWidth = 1.6;
    ctx.strokeStyle = tr.color;
    ctx.beginPath();
    let lastX = padL;
    let lastY = padT + plotH / 2;

    for (let i = 0; i < tr.points.length; i++) {
      const pt = tr.points[i];
      const nx = (pt.t - tStart) / windowSec;
      const ny = (pt.v - range.min) / span;
      const sx = padL + Math.max(0, Math.min(1, nx)) * plotW;
      const sy = padT + (1 - Math.max(0, Math.min(1, ny))) * plotH;
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
      lastX = sx;
      lastY = sy;
    }
    ctx.stroke();

    // Right-edge active sample marker dot
    ctx.fillStyle = tr.color;
    ctx.beginPath();
    ctx.arc(lastX, lastY, 3, 0, Math.PI * 2);
    ctx.fill();
  }
}
