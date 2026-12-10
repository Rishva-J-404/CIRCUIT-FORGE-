import { useEffect, useState } from 'react';
import { downloadTextFile } from '@/core/download';
import { sharedSimClient } from '@/engine/worker/simClient';
import { useCircuitStore } from '@/store/circuitStore';
import {
  ChronogramSample,
  discoverChronogramSignals,
  exportChronogramTsv,
  exportChronogramWaveDrom,
  sampleChronogramFrame
} from '@/tools/chronogram';

export function ChronogramTool() {
  const doc = useCircuitStore((s) => s.doc);
  const stepDigitalClock = useCircuitStore((s) => s.stepDigitalClock);
  const signals = discoverChronogramSignals(doc);
  const [samples, setSamples] = useState<ChronogramSample[]>([]);
  const [recording, setRecording] = useState(true);

  useEffect(() => {
    const latest = sharedSimClient.getLatestFrame();
    if (latest) {
      setSamples([sampleChronogramFrame(doc, latest, 0)]);
    }
    return sharedSimClient.subscribe((frame) => {
      if (!recording) return;
      setSamples((prev) => {
        const last = prev[prev.length - 1];
        const nextTick = (last?.tick ?? -1) + 1;
        const sample = sampleChronogramFrame(doc, frame, nextTick);
        // Only append when time advances or state changes to avoid idle noise
        const changed =
          !last ||
          Object.keys(sample.signals).some(
            (k) => sample.signals[k]?.label !== last.signals[k]?.label
          );
        if (!changed && prev.length > 0) return prev;
        const next = [...prev, sample];
        return next.length > 64 ? next.slice(next.length - 64) : next;
      });
    });
  }, [doc, recording]);

  const colW = 28;
  const rowH = 34;
  const labelW = 110;
  const svgW = labelW + Math.max(12, samples.length) * colW + 16;
  const svgH = Math.max(80, signals.length * rowH + 24);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
        <button
          type="button"
          className={`cf-choice-btn ${recording ? 'active' : ''}`}
          onClick={() => setRecording((r) => !r)}
        >
          {recording ? 'Recording' : 'Paused'}
        </button>
        <button type="button" className="cf-btn" onClick={stepDigitalClock}>
          Clock Edge
        </button>
        <button type="button" className="cf-btn" onClick={() => setSamples([])}>
          Clear
        </button>
        <button
          type="button"
          className="cf-btn"
          disabled={samples.length === 0}
          onClick={() => downloadTextFile('chronogram.wavedrom.json', exportChronogramWaveDrom(signals, samples), 'application/json')}
        >
          Export WaveDrom
        </button>
        <button
          type="button"
          className="cf-btn"
          disabled={samples.length === 0}
          onClick={() => downloadTextFile('chronogram.tsv', exportChronogramTsv(signals, samples), 'text/tab-separated-values')}
        >
          Export TSV
        </button>
      </div>

      {signals.length === 0 ? (
        <div style={{ color: 'var(--cf-text-secondary)', fontSize: 12, padding: 12 }}>
          Add Clock, Pin, Flip-Flop, Counter, or Register components to capture a timing diagram.
        </div>
      ) : (
        <div style={{ overflowX: 'auto', background: '#0B0D11', border: '1px solid var(--cf-border)', borderRadius: 6, padding: 8 }}>
          <svg width={svgW} height={svgH} role="img" aria-label="Digital timing diagram">
            {signals.map((sig, rIdx) => {
              const yTop = 10 + rIdx * rowH;
              const yLow = yTop + 22;
              const yMid = yTop + 12;
              return (
                <g key={sig.id}>
                  <text x={6} y={yMid + 4} fill="#D5D9E0" fontSize={11} fontFamily="JetBrains Mono, monospace">
                    {sig.name.slice(0, 12)}
                  </text>
                  <line x1={labelW} y1={yLow + 5} x2={svgW} y2={yLow + 5} stroke="#1B2029" strokeWidth={1} />
                  {samples.map((smp, cIdx) => {
                    const st = smp.signals[sig.id] ?? { state: 'Z', label: 'Z' };
                    const x0 = labelW + cIdx * colW;
                    const x1 = x0 + colW;
                    const prev = cIdx > 0 ? samples[cIdx - 1].signals[sig.id] : undefined;
                    if (sig.width > 1 || st.state === 'BUS') {
                      return (
                        <g key={cIdx}>
                          <polygon
                            points={`${x0 + 3},${yMid} ${x0 + 6},${yTop + 2} ${x1 - 3},${yTop + 2} ${x1},${yMid} ${x1 - 3},${yLow} ${x0 + 6},${yLow}`}
                            fill="rgba(64, 234, 64, 0.12)"
                            stroke="#40EA40"
                            strokeWidth={1.3}
                          />
                          <text x={(x0 + x1) / 2} y={yMid + 4} fill="#9FE8B8" fontSize={9} textAnchor="middle" fontFamily="JetBrains Mono, monospace">
                            {st.label.slice(0, 4)}
                          </text>
                        </g>
                      );
                    }
                    const levelY = st.state === '1' ? yTop + 2 : st.state === '0' ? yLow : yMid;
                    const prevY = prev ? (prev.state === '1' ? yTop + 2 : prev.state === '0' ? yLow : yMid) : levelY;
                    const col = st.state === '1' ? '#40EA40' : st.state === 'E' ? '#FF4D4F' : st.state === 'Z' ? '#4BA3FF' : '#7D8590';
                    return (
                      <g key={cIdx}>
                        {prev && prevY !== levelY && (
                          <line x1={x0} y1={prevY} x2={x0} y2={levelY} stroke={col} strokeWidth={1.6} />
                        )}
                        <line
                          x1={x0}
                          y1={levelY}
                          x2={x1}
                          y2={levelY}
                          stroke={col}
                          strokeWidth={1.8}
                          strokeDasharray={st.state === 'Z' ? '3 3' : undefined}
                        />
                      </g>
                    );
                  })}
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </div>
  );
}
