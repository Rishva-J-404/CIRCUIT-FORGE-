import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createStarterDocument } from '@/store/circuitStore';
import { computeTraceStats, SimEngine } from '@/engine/worker/SimEngine';
import { OscilloscopePanel } from '@/components/OscilloscopePanel';

describe('M2 SimEngine, wire currents, and OscilloscopePanel', () => {
  it('computes accurate Max, Min, Range, Freq, and RMS on a 100 Hz sine waveform', () => {
    const pts: Array<{ t: number; v: number }> = [];
    for (let i = 0; i <= 500; i++) {
      const t = (i / 500) * 0.05; // 5 cycles of 100 Hz
      pts.push({ t, v: 5 + 5 * Math.sin(2 * Math.PI * 100 * t) });
    }
    const stats = computeTraceStats(pts);
    expect(stats.max).toBeCloseTo(10, 2);
    expect(stats.min).toBeCloseTo(0, 2);
    expect(stats.range).toBeCloseTo(10, 2);
    expect(stats.freq).toBeCloseTo(100, 0);
    // RMS of (5 + 5 sin) is sqrt(25 + 25/2) = sqrt(37.5) ≈ 6.1237
    expect(stats.rms).toBeCloseTo(Math.sqrt(37.5), 1);
  });

  it('simulates starter 100 Hz Sine -> 220 Ohm -> LED circuit with live scope traces and KCL wire currents', () => {
    const engine = new SimEngine();
    const starter = createStarterDocument();
    engine.setScopeWindow(0.03);
    engine.setDocument(starter);

    // Advance 25 ms of circuit time (2.5 cycles at 100 Hz)
    let frame = engine.advance(0.0125, 24);
    frame = engine.advance(0.0125, 24);

    expect(frame.converged).toBe(true);
    expect(frame.scopeTraces).toHaveLength(2);

    const vTrace = frame.scopeTraces[0];
    const iTrace = frame.scopeTraces[1];
    expect(vTrace.unit).toBe('V');
    expect(iTrace.unit).toBe('A');
    expect(vTrace.stats.max).toBeGreaterThan(1.8);
    expect(vTrace.stats.max).toBeLessThan(2.6);
    expect(iTrace.stats.max).toBeGreaterThan(0.025);
    expect(iTrace.stats.max).toBeLessThan(0.045);
    expect(vTrace.stats.freq).toBeCloseTo(100, -1);

    // At least one wire carries positive current when forward-biased
    const nonZeroWires = Object.values(frame.wireCurrents).filter((i) => Math.abs(i) > 1e-6);
    expect(nonZeroWires.length).toBeGreaterThan(0);
  });

  it('renders OscilloscopePanel with dual traces and measurement columns', () => {
    render(<OscilloscopePanel />);
    expect(screen.getByRole('region', { name: 'Oscilloscope' })).toBeInTheDocument();
    expect(screen.getByText('Channel')).toBeInTheDocument();
    expect(screen.getByText('RMS')).toBeInTheDocument();
    expect(screen.getByText('D1 (V)')).toBeInTheDocument();
    expect(screen.getByText('D1 (I)')).toBeInTheDocument();
  });
});
