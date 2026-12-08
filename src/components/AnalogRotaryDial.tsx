import { useRef } from 'react';
import { clamp, decomposeRotary, formatSI, stepRotaryValue, wavelengthToHex } from '@/core/units';
import { COMPONENT_DEF_MAP } from '@/registry/componentCatalog';
import { useCircuitStore } from '@/store/circuitStore';

export function AnalogRotaryDial() {
  const selectedIds = useCircuitStore((s) => s.selectedComponentIds);
  const components = useCircuitStore((s) => s.doc.components);
  const activeParamKey = useCircuitStore((s) => s.activeParamKey);
  const updateParam = useCircuitStore((s) => s.updateComponentParam);
  const dragAngleRef = useRef<number | null>(null);
  const accumRef = useRef(0);

  if (selectedIds.length !== 1 || !activeParamKey) return null;
  const inst = components.find((c) => c.id === selectedIds[0]);
  if (!inst) return null;
  const def = COMPONENT_DEF_MAP.get(inst.defId);
  const spec = def?.params.find((p) => p.key === activeParamKey);
  if (
    !spec ||
    (spec.kind !== 'number' && spec.kind !== 'wavelength' && spec.kind !== 'bitwidth')
  ) {
    return null;
  }

  const rawValue = Number(inst.params[spec.key] ?? spec.defaultValue);
  const min = spec.min ?? -Infinity;
  const max = spec.max ?? Infinity;
  const isWavelength = spec.kind === 'wavelength';
  const isBitwidth = spec.kind === 'bitwidth';

  const stepBy = (steps: number) => {
    if (isWavelength) {
      updateParam(inst.id, spec.key, clamp(Math.round(rawValue + steps * 5), min, max), false);
    } else if (isBitwidth || spec.step === 1) {
      updateParam(inst.id, spec.key, clamp(Math.round(rawValue + steps), min, max), false);
    } else {
      updateParam(inst.id, spec.key, stepRotaryValue(rawValue, steps, min, max), false);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    dragAngleRef.current = Math.atan2(
      e.clientY - (rect.top + rect.height / 2),
      e.clientX - (rect.left + rect.width / 2)
    );
    accumRef.current = 0;
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (dragAngleRef.current === null) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const angle = Math.atan2(
      e.clientY - (rect.top + rect.height / 2),
      e.clientX - (rect.left + rect.width / 2)
    );
    let delta = angle - dragAngleRef.current;
    if (delta > Math.PI) delta -= Math.PI * 2;
    if (delta < -Math.PI) delta += Math.PI * 2;
    dragAngleRef.current = angle;
    accumRef.current += delta;

    const stepRad = Math.PI / 14;
    if (Math.abs(accumRef.current) >= stepRad) {
      const steps = Math.trunc(accumRef.current / stepRad);
      accumRef.current -= steps * stepRad;
      stepBy(steps);
    }
  };

  const handlePointerUp = () => {
    dragAngleRef.current = null;
    accumRef.current = 0;
  };

  // Pointer angle around ring: digits 1..9 spaced clockwise from top
  const { mantissa } = decomposeRotary(rawValue);
  const pointerFrac = isWavelength
    ? clamp((rawValue - 400) / 300, 0, 1)
    : isBitwidth
      ? clamp((rawValue - 1) / 63, 0, 1)
      : clamp((mantissa - 1) / 9, 0, 1);
  const pointerAngleDeg = -90 + pointerFrac * 360;
  const pointerColor = isWavelength ? wavelengthToHex(rawValue) : '#FFFF00';

  const readout = isBitwidth
    ? `${rawValue} bit`
    : formatSI(rawValue, spec.unit ?? '');

  return (
    <div className="cf-rotary-wrap" aria-label={`Rotary dial for ${spec.label}`}>
      <div style={{ position: 'relative', width: 112, height: 112 }}>
        <svg
          width="112"
          height="112"
          viewBox="-56 -56 112 112"
          style={{ cursor: 'grab', display: 'block' }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          <circle cx="0" cy="0" r="50" fill="#2C2C2C" stroke="#3F4552" strokeWidth="1" />
          <circle cx="0" cy="0" r="26" fill="#141414" />

          {isWavelength
            ? Array.from({ length: 12 }).map((_, i) => {
                const a = ((-90 + i * 30) * Math.PI) / 180;
                const nm = 400 + (i / 11) * 300;
                return (
                  <circle
                    key={i}
                    cx={Math.cos(a) * 38}
                    cy={Math.sin(a) * 38}
                    r="4"
                    fill={wavelengthToHex(nm)}
                  />
                );
              })
            : [1, 2, 3, 4, 5, 6, 7, 8, 9].map((digit, i) => {
                const a = ((-90 + i * 40) * Math.PI) / 180;
                return (
                  <text
                    key={digit}
                    x={Math.cos(a) * 38}
                    y={Math.sin(a) * 38}
                    fill="#E6E8EB"
                    fontSize="11"
                    fontWeight="600"
                    textAnchor="middle"
                    dominantBaseline="central"
                  >
                    {digit}
                  </text>
                );
              })}

          {/* Pointer triangle */}
          <g transform={`rotate(${pointerAngleDeg})`}>
            <polygon points="48,0 56,-6 56,6" fill={pointerColor} />
          </g>

          {/* Center readout */}
          <text
            x="0"
            y="0"
            fill="#E6E8EB"
            fontSize="10.5"
            fontFamily="JetBrains Mono, monospace"
            fontWeight="600"
            textAnchor="middle"
            dominantBaseline="central"
          >
            {readout}
          </text>
        </svg>

        {/* − and + step circles on upper-right and lower-right rim */}
        <button
          type="button"
          aria-label={`Decrease ${spec.label}`}
          onClick={() => stepBy(-1)}
          style={{
            position: 'absolute',
            top: 2,
            right: -4,
            width: 24,
            height: 24,
            borderRadius: '50%',
            background: '#2C2C2C',
            border: '1px solid #4C5465',
            color: '#E6E8EB',
            fontWeight: 700,
            cursor: 'pointer'
          }}
        >
          −
        </button>
        <button
          type="button"
          aria-label={`Increase ${spec.label}`}
          onClick={() => stepBy(1)}
          style={{
            position: 'absolute',
            bottom: 2,
            right: -4,
            width: 24,
            height: 24,
            borderRadius: '50%',
            background: '#2C2C2C',
            border: '1px solid #4C5465',
            color: '#E6E8EB',
            fontWeight: 700,
            cursor: 'pointer'
          }}
        >
          +
        </button>
      </div>
    </div>
  );
}
