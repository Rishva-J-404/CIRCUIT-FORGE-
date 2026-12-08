import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { ParameterSpec } from '@/core/types';
import { clamp, formatSI, parseSI } from '@/core/units';
import { COMPONENT_DEF_MAP } from '@/registry/componentCatalog';
import { useCircuitStore } from '@/store/circuitStore';

export function ParameterEditor() {
  const selectedIds = useCircuitStore((s) => s.selectedComponentIds);
  const components = useCircuitStore((s) => s.doc.components);
  const activeParamKey = useCircuitStore((s) => s.activeParamKey);
  const setActiveParamKey = useCircuitStore((s) => s.setActiveParamKey);
  const updateParam = useCircuitStore((s) => s.updateComponentParam);
  const updateLabel = useCircuitStore((s) => s.updateComponentLabel);
  const [collapsed, setCollapsed] = useState(false);

  if (selectedIds.length !== 1) return null;
  const inst = components.find((c) => c.id === selectedIds[0]);
  if (!inst) return null;
  const def = COMPONENT_DEF_MAP.get(inst.defId);
  if (!def) return null;

  const visibleParams = def.params.filter(
    (spec) => !spec.visibleWhen || spec.visibleWhen(inst.params)
  );

  return (
    <section className="cf-param-card" aria-label="Component properties">
      <div
        className="cf-param-header"
        role="button"
        tabIndex={0}
        aria-expanded={!collapsed}
        onClick={() => setCollapsed((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setCollapsed((v) => !v);
          }
        }}
      >
        <span>{def.name}</span>
        {collapsed ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </div>

      {!collapsed && (
        <div className="cf-param-body">
          <div className="cf-param-row">
            <span className="cf-param-label">Label</span>
            <input
              type="text"
              className="cf-param-input"
              aria-label="Component label"
              placeholder="none"
              value={inst.label}
              onFocus={() => setActiveParamKey(null)}
              onChange={(e) => updateLabel(inst.id, e.target.value)}
            />
          </div>

          {visibleParams.map((spec) => (
            <ParameterFieldRow
              key={spec.key}
              spec={spec}
              value={inst.params[spec.key] ?? spec.defaultValue}
              focused={activeParamKey === spec.key}
              onFocus={() => setActiveParamKey(spec.key)}
              onChange={(val) => updateParam(inst.id, spec.key, val)}
            />
          ))}
        </div>
      )}
    </section>
  );
}

interface RowProps {
  spec: ParameterSpec;
  value: number | string | boolean;
  focused: boolean;
  onFocus: () => void;
  onChange: (v: number | string | boolean) => void;
}

function ParameterFieldRow({ spec, value, focused, onFocus, onChange }: RowProps) {
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!editing) {
      if (spec.kind === 'number' || spec.kind === 'wavelength') {
        setDraft(formatSI(Number(value), spec.unit ?? ''));
      } else {
        setDraft(String(value));
      }
    }
  }, [value, spec.kind, spec.unit, editing]);

  if (spec.kind === 'choice' && spec.choices) {
    return (
      <div className="cf-param-row">
        <span className="cf-param-label">{spec.label}</span>
        <div className="cf-choice-row">
          {spec.choices.map((ch) => (
            <button
              key={String(ch.value)}
              type="button"
              className={`cf-choice-btn ${value === ch.value ? 'active' : ''}`}
              title={ch.label}
              onClick={() => onChange(ch.value)}
            >
              {ch.short ?? ch.label}
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (spec.kind === 'boolean') {
    const active = Boolean(value);
    return (
      <div className="cf-param-row">
        <span className="cf-param-label">{spec.label}</span>
        <button
          type="button"
          className={`cf-choice-btn ${active ? 'active' : ''}`}
          aria-pressed={active}
          onClick={() => onChange(!active)}
        >
          {active ? 'ON' : 'OFF'}
        </button>
      </div>
    );
  }

  if (spec.kind === 'bitwidth') {
    const num = Number(value) || 1;
    return (
      <div className="cf-param-row">
        <span className="cf-param-label">{spec.label}</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <button
            type="button"
            className="cf-choice-btn"
            aria-label="Decrease bit width"
            onClick={() => onChange(clamp(num - 1, spec.min ?? 1, spec.max ?? 64))}
          >
            −
          </button>
          <button
            type="button"
            className={`cf-param-input ${focused ? 'focused' : ''}`}
            style={{ width: 64, cursor: 'pointer' }}
            onClick={onFocus}
          >
            {num} bit
          </button>
          <button
            type="button"
            className="cf-choice-btn"
            aria-label="Increase bit width"
            onClick={() => onChange(clamp(num + 1, spec.min ?? 1, spec.max ?? 64))}
          >
            +
          </button>
        </div>
      </div>
    );
  }

  const commitText = () => {
    setEditing(false);
    if (spec.kind === 'number' || spec.kind === 'wavelength') {
      const parsed = parseSI(draft, spec.unit ?? '');
      if (parsed !== null) {
        onChange(clamp(parsed, spec.min ?? -Infinity, spec.max ?? Infinity));
      } else {
        setDraft(formatSI(Number(value), spec.unit ?? ''));
      }
    } else {
      onChange(draft);
    }
  };

  return (
    <div className="cf-param-row">
      <span className="cf-param-label">{spec.label}</span>
      <input
        type="text"
        className={`cf-param-input ${focused ? 'focused' : ''}`}
        aria-label={spec.label}
        value={draft}
        onFocus={(e) => {
          setEditing(true);
          onFocus();
          e.currentTarget.select();
        }}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commitText}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commitText();
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            setEditing(false);
            e.currentTarget.blur();
          }
        }}
      />
    </div>
  );
}
