import { ParameterValue } from '@/core/types';

export const THERMAL_VOLTAGE = 0.02585199; // kT/q at 300 K

/**
 * SPICE pnjlim voltage-step limiter for PN junctions to prevent exponential overflow
 * during Newton-Raphson iterations.
 */
export function pnjlim(vNew: number, vOld: number, vt: number, vCrit: number): number {
  if (vNew > vCrit && Math.abs(vNew - vOld) > 2 * vt) {
    if (vOld > 0) {
      const arg = 1 + (vNew - vOld) / vt;
      if (arg > 0) {
        return vOld + vt * Math.log(arg);
      }
      return vCrit;
    }
    return vt * Math.log(Math.max(1e-12, vNew / vt));
  }
  if (vOld > 0.25 && vOld - vNew > 3 * vt) {
    // Prevent violent collapse into cutoff when large series resistors overshoot
    return Math.max(-0.5, vOld - vt * Math.log(1 + (vOld - vNew) / vt));
  }
  return vNew;
}

/**
 * SPICE fetlim gate-source / drain-source voltage step limiter.
 */
export function fetlim(vNew: number, vOld: number, vto: number): number {
  const vtstlo = Math.abs(vOld - vto) + 1;
  const vtsthi = 2 * Math.abs(vOld - vto) + 2;
  const vtox = vto + 3.5;
  if (vNew >= vOld) {
    if (vOld >= vto) {
      if (vOld >= vtox) {
        return Math.min(vNew, vOld + 4);
      }
      return Math.min(vNew, vOld + vtsthi);
    }
    return Math.min(vNew, Math.max(vto + 0.5, vOld + vtstlo));
  }
  if (vOld >= vto) {
    return Math.max(vNew, vOld - vtsthi);
  }
  return Math.max(vNew, vOld - vtstlo);
}

/** Evaluate diode / Zener / LED current I(v) and conductance dI/dv. */
export function evalDiodeJunction(
  v: number,
  isat: number,
  nEmit: number,
  zenerVz?: number
): { current: number; geq: number } {
  const vt = nEmit * THERMAL_VOLTAGE;
  const gLeak = 1e-12;
  const vClamped = Math.min(v, 5); // safety upper bound after pnjlim
  const expArg = Math.min(40, vClamped / vt);
  const expVal = Math.exp(expArg);

  let current = isat * (expVal - 1) + gLeak * v;
  let geq = (isat / vt) * expVal + gLeak;

  // Linear extrapolation past expArg=40 keeps Jacobian well-conditioned
  if (vClamped / vt > 40) {
    const vLin = 40 * vt;
    const i0 = isat * (Math.exp(40) - 1);
    const g0 = (isat / vt) * Math.exp(40);
    current = i0 + g0 * (v - vLin) + gLeak * v;
    geq = g0 + gLeak;
  }

  // Optional Zener reverse avalanche breakdown at v <= -Vz
  if (zenerVz !== undefined && zenerVz > 0) {
    const vr = -v - zenerVz;
    const rArg = Math.min(40, vr / vt);
    const rExp = Math.exp(rArg);
    if (vr / vt > 40) {
      const vrLin = 40 * vt;
      const ir0 = isat * (Math.exp(40) - 1);
      const gr0 = (isat / vt) * Math.exp(40);
      current -= ir0 + gr0 * (vr - vrLin);
      geq += gr0;
    } else {
      current -= isat * (rExp - 1);
      geq += (isat / vt) * rExp;
    }
  }

  return { current, geq };
}

/** Compute LED saturation current Is and ideality n from nominal (Vf, IfNominal). */
export function ledIsatFromNominal(vf: number, ifNominal: number): { isat: number; nEmit: number } {
  const nEmit = Math.max(2.0, vf / (32 * THERMAL_VOLTAGE));
  const vt = nEmit * THERMAL_VOLTAGE;
  const denom = Math.exp(Math.min(40, vf / vt)) - 1;
  const isat = denom > 0 ? Math.max(1e-22, ifNominal / denom) : 1e-14;
  return { isat, nEmit };
}

/** Evaluate Shichman-Hodges Level-1 MOSFET (returns Ids, gm=dIds/dVgs, gds=dIds/dVds). */
export function evalMosfetLevel1(
  vgs: number,
  vds: number,
  vth: number,
  kp: number,
  lambda = 0.02
): { ids: number; gm: number; gds: number } {
  const gMin = 1e-11;
  if (vds < 0) {
    // Symmetric reverse-mode evaluation (swap D and S)
    const rev = evalMosfetLevel1(vgs - vds, -vds, vth, kp, lambda);
    return {
      ids: -rev.ids,
      gm: -rev.gm,
      gds: rev.gm + rev.gds
    };
  }

  const vov = vgs - vth;
  if (vov <= 0) {
    // Subthreshold smooth tail + Gmin
    const subV = Math.min(0, vov);
    const subExp = Math.exp(Math.max(-30, subV / (2 * THERMAL_VOLTAGE)));
    const ids = gMin * vds + 1e-9 * subExp * (1 - Math.exp(-vds / THERMAL_VOLTAGE));
    return { ids, gm: 1e-9 * subExp / (2 * THERMAL_VOLTAGE), gds: gMin };
  }

  if (vds < vov) {
    // Triode / Linear region
    const mod = 1 + lambda * vds;
    const ids = kp * (vov * vds - 0.5 * vds * vds) * mod + gMin * vds;
    const gm = kp * vds * mod;
    const gds = kp * (vov - vds) * mod + kp * (vov * vds - 0.5 * vds * vds) * lambda + gMin;
    return { ids, gm, gds };
  }

  // Saturation region
  const mod = 1 + lambda * vds;
  const base = 0.5 * kp * vov * vov;
  const ids = base * mod + gMin * vds;
  const gm = kp * vov * mod;
  const gds = base * lambda + gMin;
  return { ids, gm, gds };
}

/** Evaluate Ebers-Moll BJT (returns Ibe, Ibc, Ice and partial conductances). */
export function evalBjtEbersMoll(
  vbe: number,
  vbc: number,
  betaF: number,
  isat = 1e-14
): {
  ibe: number;
  ibc: number;
  ice: number;
  gbe: number;
  gbc: number;
  gmF: number;
  gmR: number;
} {
  const betaR = 2.0;
  const f = evalDiodeJunction(vbe, isat, 1.0);
  const r = evalDiodeJunction(vbc, isat, 1.0);

  return {
    ibe: f.current / betaF,
    ibc: r.current / betaR,
    ice: f.current - r.current,
    gbe: f.geq / betaF,
    gbc: r.geq / betaR,
    gmF: f.geq,
    gmR: r.geq
  };
}

/** Evaluate time-varying independent source value V(t) or I(t). */
export function evaluateSourceWaveform(
  params: Record<string, ParameterValue>,
  t: number
): number {
  const wf = String(params.waveform ?? 'dc');
  const dc = Number(params.dc ?? 0);
  if (wf === 'dc') return dc;

  const amp = Number(params.amplitude ?? 5);
  const freq = Math.max(1e-6, Number(params.frequency ?? 100));
  const period = 1 / freq;

  if (wf === 'sine') {
    const phaseRad = (Number(params.phase ?? 0) * Math.PI) / 180;
    return dc + amp * Math.sin(2 * Math.PI * freq * t + phaseRad);
  }

  if (wf === 'triangle') {
    const u = ((t % period) + period) % period / period;
    const tri = u < 0.25 ? 4 * u : u < 0.75 ? 2 - 4 * u : 4 * u - 4;
    return dc + amp * tri;
  }

  if (wf === 'sweep') {
    // Logarithmic chirp 0.1*f .. 10*f over 1s repeating
    const cycle = t % 1;
    const fInst = freq * Math.pow(10, 2 * cycle - 1);
    return dc + amp * Math.sin(2 * Math.PI * fInst * t);
  }

  // Pulse or Square with small finite edge ramp to keep transient derivatives smooth
  const duty = Math.min(0.99, Math.max(0.01, Number(params.duty ?? 50) / 100));
  const edge = Math.min(period * 0.005, 1e-6);
  const tau = ((t % period) + period) % period;
  const highEnd = duty * period;

  let shape = -1;
  if (tau < edge) {
    shape = -1 + (2 * tau) / edge;
  } else if (tau < highEnd) {
    shape = 1;
  } else if (tau < highEnd + edge) {
    shape = 1 - (2 * (tau - highEnd)) / edge;
  } else {
    shape = -1;
  }

  if (wf === 'pulse') {
    // Unipolar pulse: dc .. dc + amp
    return dc + amp * ((shape + 1) * 0.5);
  }
  // Bipolar square: dc - amp .. dc + amp
  return dc + amp * shape;
}
