import { ComponentDef, ComponentInstance, ParameterValue, SymbolKind } from '@/core/types';
import { formatSI, wavelengthToHex } from '@/core/units';

export interface DrawSymbolOptions {
  color: string;
  selected: boolean;
  iecSymbols: boolean;
  isPreview?: boolean;
  params?: Record<string, ParameterValue>;
  glowIntensity?: number; // 0..1 for LEDs/lamps
}

export function drawComponentSymbol(
  ctx: CanvasRenderingContext2D,
  kind: SymbolKind,
  def: Pick<ComponentDef, 'width' | 'height' | 'shortName'>,
  opts: DrawSymbolOptions
): void {
  const stroke = opts.selected ? '#FFFF00' : opts.color;
  const params = opts.params ?? {};
  ctx.save();
  ctx.strokeStyle = stroke;
  ctx.fillStyle = stroke;
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (kind) {
    case 'ground': {
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(0, 2);
      ctx.moveTo(-11, 2);
      ctx.lineTo(11, 2);
      ctx.moveTo(-7, 7);
      ctx.lineTo(7, 7);
      ctx.moveTo(-3, 12);
      ctx.lineTo(3, 12);
      ctx.stroke();
      break;
    }

    case 'dc_source':
    case 'ac_source': {
      ctx.beginPath();
      ctx.moveTo(0, -30);
      ctx.lineTo(0, -15);
      ctx.moveTo(0, 15);
      ctx.lineTo(0, 30);
      ctx.stroke();

      const wf = String(params.waveform ?? 'dc');
      if (wf === 'dc') {
        ctx.beginPath();
        ctx.arc(0, 0, 15, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-5, -4);
        ctx.lineTo(5, -4);
        ctx.moveTo(0, -9);
        ctx.lineTo(0, 1);
        ctx.moveTo(-4, 6);
        ctx.lineTo(4, 6);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, 15, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        if (wf === 'square' || wf === 'pulse') {
          ctx.moveTo(-8, 4);
          ctx.lineTo(-8, -4);
          ctx.lineTo(0, -4);
          ctx.lineTo(0, 4);
          ctx.lineTo(8, 4);
          ctx.lineTo(8, -4);
        } else if (wf === 'triangle') {
          ctx.moveTo(-8, 4);
          ctx.lineTo(-3, -5);
          ctx.lineTo(3, 5);
          ctx.lineTo(8, -4);
        } else {
          ctx.moveTo(-9, 0);
          ctx.bezierCurveTo(-5, -9, -1, -9, 0, 0);
          ctx.bezierCurveTo(1, 9, 5, 9, 9, 0);
        }
        ctx.stroke();
      }
      break;
    }

    case 'current_source': {
      ctx.beginPath();
      ctx.moveTo(0, -30);
      ctx.lineTo(0, -15);
      ctx.moveTo(0, 15);
      ctx.lineTo(0, 30);
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.moveTo(0, 8);
      ctx.lineTo(0, -8);
      ctx.moveTo(-4, -3);
      ctx.lineTo(0, -8);
      ctx.lineTo(4, -3);
      ctx.stroke();
      break;
    }

    case 'resistor': {
      ctx.beginPath();
      ctx.moveTo(-30, 0);
      ctx.lineTo(-16, 0);
      if (opts.iecSymbols) {
        ctx.rect(-16, -6, 32, 12);
      } else {
        ctx.lineTo(-13, -7);
        ctx.lineTo(-8, 7);
        ctx.lineTo(-3, -7);
        ctx.lineTo(3, 7);
        ctx.lineTo(8, -7);
        ctx.lineTo(13, 7);
        ctx.lineTo(16, 0);
      }
      ctx.moveTo(16, 0);
      ctx.lineTo(30, 0);
      ctx.stroke();
      break;
    }

    case 'potentiometer': {
      ctx.beginPath();
      ctx.moveTo(-30, 0);
      ctx.lineTo(-15, 0);
      ctx.lineTo(-12, -6);
      ctx.lineTo(-6, 6);
      ctx.lineTo(0, -6);
      ctx.lineTo(6, 6);
      ctx.lineTo(12, -6);
      ctx.lineTo(15, 0);
      ctx.lineTo(30, 0);
      ctx.moveTo(0, 20);
      ctx.lineTo(0, 8);
      ctx.lineTo(-4, 13);
      ctx.moveTo(0, 8);
      ctx.lineTo(4, 13);
      ctx.stroke();
      break;
    }

    case 'capacitor':
    case 'polarized_capacitor': {
      ctx.beginPath();
      ctx.moveTo(-30, 0);
      ctx.lineTo(-4, 0);
      ctx.moveTo(-4, -12);
      ctx.lineTo(-4, 12);
      if (kind === 'polarized_capacitor') {
        ctx.moveTo(6, -12);
        ctx.quadraticCurveTo(1, 0, 6, 12);
        ctx.moveTo(4, 0);
        ctx.lineTo(30, 0);
        ctx.stroke();
        ctx.font = 'bold 10px JetBrains Mono, monospace';
        ctx.fillText('+', -12, -9);
      } else {
        ctx.moveTo(4, -12);
        ctx.lineTo(4, 12);
        ctx.moveTo(4, 0);
        ctx.lineTo(30, 0);
        ctx.stroke();
      }
      break;
    }

    case 'inductor': {
      ctx.beginPath();
      ctx.moveTo(-30, 0);
      ctx.lineTo(-16, 0);
      for (let i = 0; i < 4; i++) {
        ctx.arc(-12 + i * 8, 0, 4, Math.PI, 0, false);
      }
      ctx.moveTo(16, 0);
      ctx.lineTo(30, 0);
      ctx.stroke();
      break;
    }

    case 'lamp': {
      const glow = opts.glowIntensity ?? 0;
      if (glow > 0.02) {
        const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 24);
        g.addColorStop(0, '#FFE066');
        g.addColorStop(0.55, 'rgba(255, 204, 68, 0.35)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.save();
        ctx.globalAlpha = Math.min(0.95, glow);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, 24, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.beginPath();
      ctx.moveTo(-20, 0);
      ctx.lineTo(-11, 0);
      ctx.moveTo(11, 0);
      ctx.lineTo(20, 0);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, Math.PI * 2);
      ctx.moveTo(-7, -7);
      ctx.lineTo(7, 7);
      ctx.moveTo(-7, 7);
      ctx.lineTo(7, -7);
      ctx.stroke();
      break;
    }

    case 'transformer': {
      ctx.beginPath();
      ctx.moveTo(-30, -20);
      ctx.lineTo(-12, -20);
      ctx.moveTo(-30, 20);
      ctx.lineTo(-12, 20);
      ctx.moveTo(30, -20);
      ctx.lineTo(12, -20);
      ctx.moveTo(30, 20);
      ctx.lineTo(12, 20);
      for (let i = 0; i < 4; i++) {
        const cy = -15 + i * 10;
        ctx.moveTo(-12, cy - 5);
        ctx.arc(-12, cy, 5, -Math.PI / 2, Math.PI / 2, false);
        ctx.moveTo(12, cy - 5);
        ctx.arc(12, cy, 5, -Math.PI / 2, Math.PI / 2, true);
      }
      ctx.moveTo(-2, -20);
      ctx.lineTo(-2, 20);
      ctx.moveTo(2, -20);
      ctx.lineTo(2, 20);
      ctx.stroke();
      break;
    }

    case 'switch_spst':
    case 'button_no': {
      const closed = Boolean(params.closed);
      ctx.beginPath();
      ctx.moveTo(-30, 0);
      ctx.lineTo(-12, 0);
      ctx.moveTo(12, 0);
      ctx.lineTo(30, 0);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-12, 0, 2.5, 0, Math.PI * 2);
      ctx.arc(12, 0, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      if (kind === 'button_no') {
        const y = closed ? 0 : -8;
        ctx.moveTo(-11, y);
        ctx.lineTo(11, y);
        ctx.moveTo(0, y);
        ctx.lineTo(0, y - 6);
      } else {
        ctx.moveTo(-10, 0);
        ctx.lineTo(11, closed ? 0 : -11);
      }
      ctx.stroke();
      break;
    }

    case 'switch_spdt': {
      const posB = params.position === 'b';
      ctx.beginPath();
      ctx.moveTo(-30, 0);
      ctx.lineTo(-12, 0);
      ctx.moveTo(12, -10);
      ctx.lineTo(30, -10);
      ctx.moveTo(12, 10);
      ctx.lineTo(30, 10);
      ctx.moveTo(-10, 0);
      ctx.lineTo(12, posB ? 10 : -10);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-12, 0, 2.2, 0, Math.PI * 2);
      ctx.arc(12, -10, 2.2, 0, Math.PI * 2);
      ctx.arc(12, 10, 2.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'relay': {
      ctx.strokeRect(-18, -26, 36, 52);
      ctx.beginPath();
      ctx.moveTo(-30, -20);
      ctx.lineTo(-10, -20);
      ctx.moveTo(10, -20);
      ctx.lineTo(30, -20);
      ctx.moveTo(-10, -20);
      ctx.lineTo(9, -26);
      ctx.moveTo(-30, 20);
      ctx.lineTo(-12, 20);
      ctx.moveTo(12, 20);
      ctx.lineTo(30, 20);
      for (let i = 0; i < 3; i++) {
        ctx.arc(-8 + i * 8, 20, 4, Math.PI, 0, false);
      }
      ctx.stroke();
      break;
    }

    case 'diode':
    case 'zener':
    case 'led': {
      const isLed = kind === 'led';
      const isZener = kind === 'zener';
      const ledColor = isLed ? wavelengthToHex(Number(params.wavelength ?? 520)) : stroke;
      if (isLed && (opts.glowIntensity ?? 0) > 0.02) {
        const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 26);
        const alpha = Math.min(0.95, opts.glowIntensity ?? 0);
        g.addColorStop(0, ledColor);
        g.addColorStop(0.55, `${ledColor}66`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.strokeStyle = isLed && !opts.selected ? ledColor : stroke;
      ctx.fillStyle = ctx.strokeStyle;
      ctx.beginPath();
      ctx.moveTo(-30, 0);
      ctx.lineTo(-9, 0);
      ctx.moveTo(9, 0);
      ctx.lineTo(30, 0);
      ctx.moveTo(9, -10);
      ctx.lineTo(9, 10);
      if (isZener) {
        ctx.moveTo(9, -10);
        ctx.lineTo(4, -14);
        ctx.moveTo(9, 10);
        ctx.lineTo(14, 14);
      }
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-9, -10);
      ctx.lineTo(9, 0);
      ctx.lineTo(-9, 10);
      ctx.closePath();
      ctx.stroke();
      if (isLed) {
        ctx.beginPath();
        ctx.moveTo(-2, -13);
        ctx.lineTo(6, -21);
        ctx.moveTo(4, -10);
        ctx.lineTo(12, -18);
        ctx.stroke();
      }
      break;
    }

    case 'npn':
    case 'pnp': {
      ctx.beginPath();
      ctx.moveTo(-20, 0);
      ctx.lineTo(-5, 0);
      ctx.moveTo(-5, -12);
      ctx.lineTo(-5, 12);
      ctx.moveTo(-5, -6);
      ctx.lineTo(10, -16);
      ctx.lineTo(10, -30);
      ctx.moveTo(-5, 6);
      ctx.lineTo(10, 16);
      ctx.lineTo(10, 30);
      ctx.stroke();
      // Emitter arrow
      ctx.beginPath();
      if (kind === 'npn') {
        ctx.moveTo(10, 16);
        ctx.lineTo(3, 14);
        ctx.lineTo(6, 9);
      } else {
        ctx.moveTo(-5, -6);
        ctx.lineTo(2, -14);
        ctx.lineTo(5, -9);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'nmos':
    case 'pmos': {
      ctx.beginPath();
      ctx.moveTo(-20, 0);
      ctx.lineTo(-9, 0);
      ctx.moveTo(-9, -12);
      ctx.lineTo(-9, 12);
      ctx.moveTo(-4, -14);
      ctx.lineTo(-4, -6);
      ctx.moveTo(-4, -3);
      ctx.lineTo(-4, 3);
      ctx.moveTo(-4, 6);
      ctx.lineTo(-4, 14);
      ctx.moveTo(-4, -10);
      ctx.lineTo(10, -10);
      ctx.lineTo(10, -30);
      ctx.moveTo(-4, 10);
      ctx.lineTo(10, 10);
      ctx.lineTo(10, 30);
      ctx.moveTo(-4, 0);
      ctx.lineTo(10, 0);
      ctx.lineTo(10, 10);
      ctx.stroke();
      if (kind === 'pmos') {
        ctx.beginPath();
        ctx.arc(-13, 0, 2.5, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }

    case 'controlled_source': {
      ctx.beginPath();
      ctx.moveTo(-30, -20);
      ctx.lineTo(-14, -20);
      ctx.moveTo(-30, 20);
      ctx.lineTo(-14, 20);
      ctx.moveTo(30, -20);
      ctx.lineTo(16, -20);
      ctx.lineTo(16, -10);
      ctx.moveTo(30, 20);
      ctx.lineTo(16, 20);
      ctx.lineTo(16, 10);
      ctx.moveTo(16, -12);
      ctx.lineTo(26, 0);
      ctx.lineTo(16, 12);
      ctx.lineTo(6, 0);
      ctx.closePath();
      ctx.stroke();
      break;
    }

    case 'voltmeter':
    case 'amperemeter': {
      const isV = kind === 'voltmeter';
      ctx.beginPath();
      if (isV) {
        ctx.moveTo(0, -30);
        ctx.lineTo(0, -14);
        ctx.moveTo(0, 14);
        ctx.lineTo(0, 30);
      } else {
        ctx.moveTo(-30, 0);
        ctx.lineTo(-14, 0);
        ctx.moveTo(14, 0);
        ctx.lineTo(30, 0);
      }
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.font = 'bold 12px JetBrains Mono, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isV ? 'V' : 'A', 0, 0.5);
      break;
    }

    case 'opamp': {
      ctx.beginPath();
      ctx.moveTo(-22, -22);
      ctx.lineTo(22, 0);
      ctx.lineTo(-22, 22);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-30, -10);
      ctx.lineTo(-22, -10);
      ctx.moveTo(-30, 10);
      ctx.lineTo(-22, 10);
      ctx.moveTo(22, 0);
      ctx.lineTo(30, 0);
      ctx.stroke();
      ctx.font = 'bold 11px JetBrains Mono, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('+', -14, -9);
      ctx.fillText('−', -14, 10);
      break;
    }

    case 'pin_in':
    case 'pin_out': {
      const isOut = kind === 'pin_out';
      if (isOut) {
        ctx.beginPath();
        ctx.arc(0, 0, 10, 0, Math.PI * 2);
        ctx.moveTo(-20, 0);
        ctx.lineTo(-10, 0);
        ctx.stroke();
      } else {
        ctx.strokeRect(-14, -9, 24, 18);
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(20, 0);
        ctx.stroke();
      }
      ctx.font = 'bold 10px JetBrains Mono, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isOut ? '0' : String(params.value ?? '0').slice(0, 2), isOut ? 0 : -2, 0.5);
      break;
    }

    case 'clock': {
      ctx.strokeRect(-14, -9, 24, 18);
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(20, 0);
      ctx.moveTo(-9, 3);
      ctx.lineTo(-9, -3);
      ctx.lineTo(-2, -3);
      ctx.lineTo(-2, 3);
      ctx.lineTo(5, 3);
      ctx.lineTo(5, -3);
      ctx.stroke();
      break;
    }

    case 'splitter': {
      ctx.beginPath();
      ctx.moveTo(-10, 0);
      ctx.lineTo(0, 0);
      ctx.lineTo(0, -15);
      ctx.moveTo(0, 0);
      ctx.lineTo(0, 15);
      ctx.moveTo(0, -15);
      ctx.lineTo(10, -15);
      ctx.moveTo(0, -5);
      ctx.lineTo(10, -5);
      ctx.moveTo(0, 5);
      ctx.lineTo(10, 5);
      ctx.moveTo(0, 15);
      ctx.lineTo(10, 15);
      ctx.stroke();
      break;
    }

    case 'tunnel': {
      ctx.beginPath();
      ctx.moveTo(20, 0);
      ctx.lineTo(10, 0);
      ctx.lineTo(2, -8);
      ctx.lineTo(-16, -8);
      ctx.lineTo(-16, 8);
      ctx.lineTo(2, 8);
      ctx.closePath();
      ctx.stroke();
      break;
    }

    case 'pull_resistor': {
      ctx.beginPath();
      ctx.moveTo(0, -20);
      ctx.lineTo(0, -8);
      ctx.rect(-6, -8, 12, 18);
      ctx.moveTo(-8, 14);
      ctx.lineTo(8, 14);
      ctx.stroke();
      break;
    }

    case 'gate_not':
    case 'tristate_buf': {
      ctx.beginPath();
      ctx.moveTo(-14, -12);
      ctx.lineTo(10, 0);
      ctx.lineTo(-14, 12);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-20, 0);
      ctx.lineTo(-14, 0);
      if (kind === 'gate_not') {
        ctx.arc(14, 0, 4, 0, Math.PI * 2);
        ctx.moveTo(18, 0);
        ctx.lineTo(20, 0);
      } else {
        ctx.moveTo(10, 0);
        ctx.lineTo(20, 0);
        ctx.moveTo(0, 6);
        ctx.lineTo(0, 20);
      }
      ctx.stroke();
      break;
    }

    case 'gate_and':
    case 'gate_nand':
    case 'gate_or':
    case 'gate_nor':
    case 'gate_xor':
    case 'gate_xnor': {
      const isNeg = kind === 'gate_nand' || kind === 'gate_nor' || kind === 'gate_xnor';
      const isOr = kind === 'gate_or' || kind === 'gate_nor';
      const isXor = kind === 'gate_xor' || kind === 'gate_xnor';
      if (opts.iecSymbols) {
        ctx.strokeRect(-14, -16, 28, 32);
        ctx.font = 'bold 11px JetBrains Mono, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const glyph = isXor ? '=1' : isOr ? '≥1' : '&';
        ctx.fillText(glyph, 0, 0);
      } else if (!isOr && !isXor) {
        ctx.beginPath();
        ctx.moveTo(-14, -15);
        ctx.lineTo(2, -15);
        ctx.arc(2, 0, 15, -Math.PI / 2, Math.PI / 2, false);
        ctx.lineTo(-14, 15);
        ctx.closePath();
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(-12, -15);
        ctx.quadraticCurveTo(6, -15, 18, 0);
        ctx.quadraticCurveTo(6, 15, -12, 15);
        ctx.quadraticCurveTo(-4, 0, -12, -15);
        ctx.stroke();
        if (isXor) {
          ctx.beginPath();
          ctx.moveTo(-17, -15);
          ctx.quadraticCurveTo(-9, 0, -17, 15);
          ctx.stroke();
        }
      }
      ctx.beginPath();
      ctx.moveTo(-20, -10);
      ctx.lineTo(-12, -10);
      ctx.moveTo(-20, 10);
      ctx.lineTo(-12, 10);
      if (isNeg) {
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(22, 0, 4, 0, Math.PI * 2);
        ctx.moveTo(26, 0);
        ctx.lineTo(30, 0);
      } else {
        ctx.moveTo(18, 0);
        ctx.lineTo(30, 0);
      }
      ctx.stroke();
      break;
    }

    case 'mux': {
      ctx.beginPath();
      ctx.moveTo(-14, -24);
      ctx.lineTo(14, -14);
      ctx.lineTo(14, 14);
      ctx.lineTo(-14, 24);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-20, -10);
      ctx.lineTo(-14, -10);
      ctx.moveTo(-20, 0);
      ctx.lineTo(-14, 0);
      ctx.moveTo(14, 0);
      ctx.lineTo(20, 0);
      ctx.moveTo(0, 19);
      ctx.lineTo(0, 30);
      ctx.stroke();
      break;
    }

    case 'digital_led': {
      const ledHex = wavelengthToHex(Number(params.wavelength ?? 520));
      ctx.strokeStyle = opts.selected ? '#FFFF00' : ledHex;
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, Math.PI * 2);
      ctx.moveTo(-20, 0);
      ctx.lineTo(-11, 0);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      ctx.fillStyle = `${ledHex}55`;
      ctx.fill();
      break;
    }

    case 'seven_seg': {
      const segHex = wavelengthToHex(Number(params.wavelength ?? 640));
      ctx.strokeRect(-22, -32, 44, 64);
      ctx.strokeStyle = opts.selected ? '#FFFF00' : segHex;
      ctx.lineWidth = 2.6;
      // Draw stylized '8' segments
      ctx.beginPath();
      ctx.moveTo(-10, -20);
      ctx.lineTo(10, -20);
      ctx.moveTo(-10, 0);
      ctx.lineTo(10, 0);
      ctx.moveTo(-10, 20);
      ctx.lineTo(10, 20);
      ctx.moveTo(-12, -18);
      ctx.lineTo(-12, -2);
      ctx.moveTo(12, -18);
      ctx.lineTo(12, -2);
      ctx.moveTo(-12, 2);
      ctx.lineTo(-12, 18);
      ctx.moveTo(12, 2);
      ctx.lineTo(12, 18);
      ctx.stroke();
      break;
    }

    default: {
      // Clean IC / Sequential / Arithmetic rectangular package
      const hw = Math.max(18, def.width / 2 - 4);
      const hh = Math.max(14, def.height / 2 - 4);
      ctx.strokeRect(-hw, -hh, hw * 2, hh * 2);
      ctx.font = 'bold 10px JetBrains Mono, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(def.shortName, 0, 0);
      break;
    }
  }

  ctx.restore();
}

export function getComponentAnnotation(
  inst: ComponentInstance,
  def: ComponentDef
): string {
  const p = inst.params;
  if (inst.defId === 'resistor' && typeof p.resistance === 'number') {
    return formatSI(p.resistance, 'Ω');
  }
  if (inst.defId === 'capacitor' && typeof p.capacitance === 'number') {
    return formatSI(p.capacitance, 'F');
  }
  if (inst.defId === 'inductor' && typeof p.inductance === 'number') {
    return formatSI(p.inductance, 'H');
  }
  if (inst.defId === 'dc_source') {
    return p.waveform === 'dc'
      ? formatSI(Number(p.dc ?? 5), 'V')
      : formatSI(Number(p.frequency ?? 100), 'Hz');
  }
  if (inst.defId === 'clock') {
    return formatSI(Number(p.frequency ?? 2), 'Hz');
  }
  if (typeof p.width === 'number' && p.width > 1) {
    return `${p.width}b`;
  }
  return inst.label || (def.id === 'ground' ? '0 V' : '');
}
