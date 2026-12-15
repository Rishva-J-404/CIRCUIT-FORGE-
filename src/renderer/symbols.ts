import { ComponentDef, ComponentInstance, ParameterValue, SymbolKind } from '@/core/types';
import { formatSI, wavelengthToHex } from '@/core/units';

export interface DrawSymbolOptions {
  color: string;
  selected: boolean;
  iecSymbols: boolean;
  isPreview?: boolean;
  params?: Record<string, ParameterValue>;
  glowIntensity?: number; // 0..1 for LEDs/lamps
  displayState?: Record<string, unknown>;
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
    case 'pin_out':
    case 'probe': {
      const disp = opts.displayState;
      const isOut = kind === 'pin_out' || kind === 'probe';
      const labelTxt = disp?.label ? String(disp.label) : isOut ? '0' : String(params.value ?? '0');
      const bitTag = String(disp?.bit ?? '');
      const stateColor =
        bitTag === '1'
          ? '#40EA40'
          : bitTag === 'E'
            ? '#FF4D4F'
            : bitTag === 'Z'
              ? '#4BA3FF'
              : opts.selected
                ? '#FFFF00'
                : stroke;
      ctx.strokeStyle = opts.selected ? '#FFFF00' : stateColor;
      if (kind === 'probe') {
        ctx.strokeRect(-14, -10, 28, 20);
        ctx.beginPath();
        ctx.moveTo(-20, 0);
        ctx.lineTo(-14, 0);
        ctx.stroke();
      } else if (isOut) {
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
      ctx.fillStyle = stateColor;
      ctx.font = 'bold 10px JetBrains Mono, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(labelTxt.slice(0, 4), isOut ? (kind === 'probe' ? 0 : 0) : -2, 0.5);
      break;
    }

    case 'clock': {
      const isHigh = Boolean(opts.displayState?.high);
      ctx.strokeStyle = opts.selected ? '#FFFF00' : isHigh ? '#40EA40' : stroke;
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

    case 'power': {
      ctx.beginPath();
      ctx.moveTo(0, 20);
      ctx.lineTo(0, -2);
      ctx.moveTo(-8, -2);
      ctx.lineTo(0, -12);
      ctx.lineTo(8, -2);
      ctx.stroke();
      break;
    }

    case 'digital_ground': {
      ctx.beginPath();
      ctx.moveTo(0, -20);
      ctx.lineTo(0, -4);
      ctx.moveTo(-9, -4);
      ctx.lineTo(9, -4);
      ctx.moveTo(-6, 1);
      ctx.lineTo(6, 1);
      ctx.moveTo(-3, 6);
      ctx.lineTo(3, 6);
      ctx.stroke();
      break;
    }

    case 'noconnect': {
      ctx.beginPath();
      ctx.moveTo(-6, -6);
      ctx.lineTo(6, 6);
      ctx.moveTo(-6, 6);
      ctx.lineTo(6, -6);
      ctx.stroke();
      break;
    }

    case 'splitter': {
      const fanout = Math.max(1, Math.min(16, Number(params.fanout ?? 4)));
      const startY = -Math.floor((fanout - 1) / 2) * 10;
      const topY = startY;
      const botY = startY + (fanout - 1) * 10;
      ctx.beginPath();
      ctx.moveTo(-10, 0);
      ctx.lineTo(0, 0);
      ctx.moveTo(0, topY);
      ctx.lineTo(0, botY);
      for (let i = 0; i < fanout; i++) {
        const py = startY + i * 10;
        ctx.moveTo(0, py);
        ctx.lineTo(10, py);
      }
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
    case 'gate_buffer':
    case 'tristate_buf':
    case 'controlled_inverter': {
      ctx.beginPath();
      ctx.moveTo(-14, -12);
      ctx.lineTo(10, 0);
      ctx.lineTo(-14, 12);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-20, 0);
      ctx.lineTo(-14, 0);
      if (kind === 'gate_not' || kind === 'controlled_inverter') {
        ctx.arc(14, 0, 4, 0, Math.PI * 2);
        ctx.moveTo(18, 0);
        ctx.lineTo(20, 0);
      } else {
        ctx.moveTo(10, 0);
        ctx.lineTo(20, 0);
      }
      if (kind === 'tristate_buf' || kind === 'controlled_inverter') {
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
    case 'gate_xnor':
    case 'gate_odd_parity':
    case 'gate_even_parity': {
      const isNeg =
        kind === 'gate_nand' ||
        kind === 'gate_nor' ||
        kind === 'gate_xnor' ||
        kind === 'gate_even_parity';
      const isOr = kind === 'gate_or' || kind === 'gate_nor';
      const isXor = kind === 'gate_xor' || kind === 'gate_xnor';
      const isParity = kind === 'gate_odd_parity' || kind === 'gate_even_parity';
      if (opts.iecSymbols || isParity) {
        ctx.strokeRect(-14, -16, 28, 32);
        ctx.font = 'bold 11px JetBrains Mono, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const glyph = isParity ? 'ODD' : isXor ? '=1' : isOr ? '≥1' : '&';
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
      const selBits = Math.max(1, Math.min(4, Number(params.selectBits ?? 1)));
      const n = 1 << selBits;
      const startY = -Math.floor(n / 2) * 10;
      const halfH = Math.max(20, Math.ceil(n / 2) * 10);
      const ctrlY = Math.max(30, Math.ceil(n / 2) * 10 + 10);
      ctx.beginPath();
      ctx.moveTo(-14, -halfH);
      ctx.lineTo(14, -halfH + 8);
      ctx.lineTo(14, halfH - 8);
      ctx.lineTo(-14, halfH);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const py = startY + i * 10;
        ctx.moveTo(-20, py);
        ctx.lineTo(-14, py);
      }
      ctx.moveTo(14, 0);
      ctx.lineTo(20, 0);
      ctx.moveTo(-10, halfH - 2);
      ctx.lineTo(-10, ctrlY);
      if (params.enable !== false) {
        ctx.moveTo(10, halfH - 2);
        ctx.lineTo(10, ctrlY);
      }
      ctx.stroke();
      break;
    }

    case 'digital_led':
    case 'two_pin_led': {
      const disp = opts.displayState;
      const lit = disp?.kind === 'two_pin_led' ? disp.state !== 'off' : Boolean(disp?.lit);
      const rev = disp?.kind === 'two_pin_led' && disp.state === 'reverse';
      const ledHex = rev ? '#40A0FF' : wavelengthToHex(Number(params.wavelength ?? 520));
      if (lit && !opts.isPreview) {
        const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, 24);
        grad.addColorStop(0, `${ledHex}CC`);
        grad.addColorStop(0.5, `${ledHex}44`);
        grad.addColorStop(1, 'transparent');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, 24, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = opts.selected ? '#FFFF00' : ledHex;
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, Math.PI * 2);
      ctx.moveTo(-20, 0);
      ctx.lineTo(-11, 0);
      if (kind === 'two_pin_led') {
        ctx.moveTo(11, 0);
        ctx.lineTo(20, 0);
      }
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fillStyle = lit ? ledHex : `${ledHex}2E`;
      ctx.fill();
      break;
    }

    case 'rgb_led': {
      const d = opts.displayState;
      const r = d?.r ? 255 : 30;
      const g = d?.g ? 255 : 30;
      const b = d?.b ? 255 : 30;
      const lit = Boolean(d?.r || d?.g || d?.b);
      const fill = `rgb(${r}, ${g}, ${b})`;
      if (lit && !opts.isPreview) {
        const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, 24);
        grad.addColorStop(0, `rgba(${r},${g},${b},0.75)`);
        grad.addColorStop(1, 'transparent');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, 24, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeRect(-14, -14, 28, 28);
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      break;
    }

    case 'seven_seg':
    case 'hex_digit': {
      const segHex = wavelengthToHex(Number(params.wavelength ?? 640));
      const mask = typeof opts.displayState?.mask === 'number' ? opts.displayState.mask : 0x7f;
      const dimHex = '#232833';
      ctx.strokeRect(-22, -32, 44, 64);
      const segCoords: Array<[number, number, number, number]> = [
        [-10, -20, 10, -20], // A
        [12, -18, 12, -2],  // B
        [12, 2, 12, 18],    // C
        [-10, 20, 10, 20],  // D
        [-12, 2, -12, 18],  // E
        [-12, -18, -12, -2],// F
        [-10, 0, 10, 0]     // G
      ];
      segCoords.forEach(([x1, y1, x2, y2], idx) => {
        const on = ((mask >> idx) & 1) !== 0;
        ctx.strokeStyle = on ? segHex : dimHex;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      });
      // DP dot
      const dpOn = (mask & 0x80) !== 0;
      ctx.fillStyle = dpOn ? segHex : dimHex;
      ctx.beginPath();
      ctx.arc(16, 22, 2.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'led_bar': {
      const ledHex = wavelengthToHex(Number(params.wavelength ?? 530));
      const cells = Array.isArray(opts.displayState?.cells) ? (opts.displayState.cells as Array<0 | 1 | 'E'>) : [];
      const n = Math.max(1, cells.length || Number(params.matrixcols ?? 8));
      const hw = Math.max(24, (n * 10) / 2);
      ctx.strokeRect(-hw, -16, hw * 2, 32);
      const step = (hw * 2 - 8) / n;
      for (let i = 0; i < n; i++) {
        const st = cells[i] ?? 0;
        ctx.fillStyle = st === 1 ? ledHex : st === 'E' ? '#FF4D4F' : '#232833';
        ctx.fillRect(-hw + 4 + i * step, -10, Math.max(3, step - 2), 20);
      }
      break;
    }

    case 'led_matrix': {
      const ledHex = wavelengthToHex(Number(params.wavelength ?? 520));
      const grid = Array.isArray(opts.displayState?.grid) ? (opts.displayState.grid as number[][]) : null;
      const rows = grid?.length ?? Math.max(1, Number(params.matrixrows ?? 7));
      const cols = grid?.[0]?.length ?? Math.max(1, Number(params.matrixcols ?? 5));
      const hw = def.width / 2 - 4;
      const hh = def.height / 2 - 4;
      ctx.strokeRect(-hw, -hh, hw * 2, hh * 2);
      const cw = (hw * 2 - 8) / cols;
      const rh = (hh * 2 - 8) / rows;
      const rad = Math.max(1.5, Math.min(cw, rh) * 0.36);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const on = grid?.[r]?.[c] === 1;
          ctx.fillStyle = on ? ledHex : '#232833';
          ctx.beginPath();
          ctx.arc(-hw + 4 + (c + 0.5) * cw, -hh + 4 + (r + 0.5) * rh, rad, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }

    case 'tty': {
      const hw = def.width / 2 - 4;
      const hh = def.height / 2 - 4;
      ctx.fillStyle = '#0D1214';
      ctx.fillRect(-hw, -hh, hw * 2, hh * 2);
      ctx.strokeRect(-hw, -hh, hw * 2, hh * 2);
      const lines = Array.isArray(opts.displayState?.lines) ? (opts.displayState.lines as string[]) : ['> _'];
      ctx.fillStyle = '#40EA40';
      ctx.font = '9px JetBrains Mono, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      lines.slice(-4).forEach((ln, idx) => {
        ctx.fillText(ln.slice(-14), -hw + 5, -hh + 5 + idx * 11);
      });
      break;
    }

    case 'digital_button': {
      const pressed = Boolean(params.pressed);
      ctx.strokeRect(-14, -14, 28, 28);
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, Math.PI * 2);
      ctx.fillStyle = pressed ? '#40EA40' : '#2D3442';
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'dip_switch': {
      const n = Math.max(1, Math.min(16, Number(params.number ?? 8)));
      let pos = 0n;
      try {
        pos = BigInt('0x' + String(params.positions ?? '0').replace(/^0x/i, ''));
      } catch {
        pos = 0n;
      }
      const hw = Math.max(30, (n * 10) / 2);
      ctx.strokeRect(-hw, -14, hw * 2, 28);
      const startX = -((n - 1) * 10) / 2;
      for (let i = 0; i < n; i++) {
        const on = ((pos >> BigInt(i)) & 1n) !== 0n;
        const sx = startX + i * 10;
        ctx.fillStyle = '#181C24';
        ctx.fillRect(sx - 3, -9, 6, 18);
        ctx.fillStyle = on ? '#40EA40' : '#6B7280';
        ctx.fillRect(sx - 2.5, on ? -8 : 1, 5, 7);
      }
      break;
    }

    case 'digital_switch':
    case 'two_way_switch': {
      const active = kind === 'digital_switch' ? Boolean(params.closed) : Number(params.position ?? 0) === 1;
      ctx.beginPath();
      ctx.moveTo(-20, 0);
      ctx.lineTo(-10, 0);
      ctx.moveTo(-10, 0);
      ctx.lineTo(10, active ? (kind === 'digital_switch' ? 0 : 10) : -10);
      ctx.moveTo(10, 0);
      ctx.lineTo(20, 0);
      ctx.stroke();
      break;
    }

    case 'digital_slider': {
      const w = Math.max(1, Math.min(8, Number(params.width ?? 8)));
      const max = (1 << w) - 1;
      const val = Math.max(0, Math.min(max, Number(params.value ?? 0)));
      const ratio = max > 0 ? val / max : 0;
      ctx.strokeRect(-36, -11, 72, 22);
      ctx.beginPath();
      ctx.moveTo(-28, 0);
      ctx.lineTo(28, 0);
      ctx.stroke();
      ctx.fillStyle = '#40EA40';
      ctx.fillRect(-28 + ratio * 50 - 3, -6, 6, 12);
      break;
    }

    case 'text_note': {
      const txt = String(params.text ?? 'Note');
      const sz = Math.max(9, Math.min(32, Number(params.fontSize ?? 13)));
      ctx.fillStyle = opts.selected ? '#FFFF00' : '#E2E8F0';
      ctx.font = `600 ${sz}px Montserrat, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, 0, 0);
      if (opts.selected) {
        ctx.strokeStyle = '#FFFF00';
        ctx.setLineDash([3, 3]);
        ctx.strokeRect(-40, -12, 80, 24);
      }
      break;
    }

    case 'subcircuit': {
      let drawnCustom = false;
      try {
        const shapes = JSON.parse(String(params.appearanceJson ?? '[]'));
        if (Array.isArray(shapes) && shapes.length > 0) {
          drawnCustom = true;
          for (const sh of shapes) {
            ctx.strokeStyle = opts.selected ? '#FFFF00' : sh.stroke ?? stroke;
            if (sh.kind === 'rect') {
              if (sh.fill) {
                ctx.fillStyle = sh.fill;
                ctx.fillRect(sh.x, sh.y, sh.w, sh.h);
              }
              ctx.strokeRect(sh.x, sh.y, sh.w, sh.h);
            } else if (sh.kind === 'line') {
              ctx.beginPath();
              ctx.moveTo(sh.x1, sh.y1);
              ctx.lineTo(sh.x2, sh.y2);
              ctx.stroke();
            } else if (sh.kind === 'circle') {
              ctx.beginPath();
              ctx.arc(sh.cx, sh.cy, sh.r, 0, Math.PI * 2);
              ctx.stroke();
            } else if (sh.kind === 'text') {
              ctx.fillStyle = opts.selected ? '#FFFF00' : sh.color ?? stroke;
              ctx.font = `bold ${sh.size ?? 11}px JetBrains Mono, monospace`;
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(String(sh.text ?? 'SUB'), sh.x, sh.y);
            }
          }
        }
      } catch {
        drawnCustom = false;
      }
      if (!drawnCustom) {
        const hw = Math.max(24, def.width / 2 - 4);
        const hh = Math.max(20, def.height / 2 - 4);
        ctx.strokeRect(-hw, -hh, hw * 2, hh * 2);
        ctx.font = 'bold 10px JetBrains Mono, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(params.subcircuitId ?? 'SUB').slice(0, 8), 0, 0);
      }
      break;
    }

    case 'ttl_ic': {
      const hw = Math.max(24, def.width / 2 - 4);
      const hh = Math.max(16, def.height / 2 - 4);
      ctx.fillStyle = '#151821';
      ctx.fillRect(-hw, -hh, hw * 2, hh * 2);
      ctx.strokeRect(-hw, -hh, hw * 2, hh * 2);
      // Pin 1 notch
      ctx.beginPath();
      ctx.arc(-hw, 0, 5, -Math.PI / 2, Math.PI / 2);
      ctx.stroke();
      ctx.fillStyle = opts.selected ? '#FFFF00' : '#D5D9E0';
      ctx.font = 'bold 11px JetBrains Mono, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(def.shortName, 0, 0);
      break;
    }

    default: {
      // Clean IC / Sequential / Arithmetic rectangular package with live value readout
      const hw = Math.max(18, def.width / 2 - 4);
      const hh = Math.max(14, def.height / 2 - 4);
      ctx.strokeRect(-hw, -hh, hw * 2, hh * 2);
      ctx.font = 'bold 10px JetBrains Mono, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const valTag = opts.displayState?.value ?? opts.displayState?.q;
      if (valTag !== undefined) {
        ctx.fillText(def.shortName, 0, -6);
        ctx.fillStyle = '#40EA40';
        ctx.fillText(String(valTag).slice(0, 6), 0, 7);
      } else {
        ctx.fillText(def.shortName, 0, 0);
      }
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
