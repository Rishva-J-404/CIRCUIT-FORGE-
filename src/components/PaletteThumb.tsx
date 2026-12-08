import { useEffect, useRef } from 'react';
import { ComponentDef } from '@/core/types';
import { drawComponentSymbol } from '@/renderer/symbols';
import { useCircuitStore } from '@/store/circuitStore';

interface PaletteThumbProps {
  def: ComponentDef;
  active?: boolean;
  size?: number;
}

export function PaletteThumb({ def, active = false, size = 24 }: PaletteThumbProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const iecSymbols = useCircuitStore((s) => s.iecSymbols);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.translate(size / 2, size / 2);

    const maxDim = Math.max(def.width, def.height, 40);
    const scale = (size - 4) / maxDim;
    ctx.scale(scale, scale);

    drawComponentSymbol(ctx, def.symbol, def, {
      color: active ? '#FFFF00' : '#D5D9E0',
      selected: active,
      iecSymbols
    });
    ctx.restore();
  }, [def, active, iecSymbols, size]);

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      style={{ width: size, height: size, display: 'block', flexShrink: 0 }}
      aria-hidden="true"
    />
  );
}
