import { useState } from 'react';
import { useCircuitStore } from '@/store/circuitStore';
import {
  analyzeCanvasCircuit,
  buildCircuitFromTruthTable,
  expressionToTruthColumn,
  minimizeQuineMcCluskey,
  TruthCell,
  TruthTable
} from '@/tools/combAnalysis';

const INITIAL_TABLE: TruthTable = {
  inputs: ['A', 'B', 'C'],
  outputs: ['Y'],
  columns: { Y: ['0', '1', '0', '1', '0', '0', '1', '1'] }
};

const GRAY_2 = [0, 1];
const GRAY_4 = [0, 1, 3, 2];

export function AnalyzeTool() {
  const doc = useCircuitStore((s) => s.doc);
  const loadDocument = useCircuitStore((s) => s.loadDocument);
  const setModal = useCircuitStore((s) => s.setWorkbenchModal);

  const [tab, setTab] = useState<'table' | 'kmap' | 'expr'>('table');
  const [table, setTable] = useState<TruthTable>(INITIAL_TABLE);
  const [activeOut, setActiveOut] = useState('Y');
  const [exprInput, setExprInput] = useState('(!A & C) + (A & B)');
  const [nandOnly, setNandOnly] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const curCol = table.columns[activeOut] ?? table.columns[table.outputs[0]] ?? [];
  const sop = minimizeQuineMcCluskey(table.inputs, curCol, 'sop');
  const pos = minimizeQuineMcCluskey(table.inputs, curCol, 'pos');

  const toggleCell = (rowIdx: number) => {
    const order: TruthCell[] = ['0', '1', '-'];
    const cur = curCol[rowIdx] ?? '0';
    const next = order[(order.indexOf(cur) + 1) % order.length];
    const nextCol = [...curCol];
    nextCol[rowIdx] = next;
    setTable({ ...table, columns: { ...table.columns, [activeOut]: nextCol } });
  };

  const applyExpression = () => {
    try {
      setErrorMsg('');
      const col = expressionToTruthColumn(exprInput, table.inputs);
      setTable({ ...table, columns: { ...table.columns, [activeOut]: col } });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid Boolean expression');
    }
  };

  const extractCanvas = () => {
    try {
      setErrorMsg('');
      const extracted = analyzeCanvasCircuit(doc);
      setTable(extracted);
      setActiveOut(extracted.outputs[0]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to analyze circuit');
    }
  };

  const setVarCount = (n: number) => {
    const names = Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i));
    const total = 1 << n;
    const cols: Record<string, TruthCell[]> = {};
    for (const o of table.outputs) {
      cols[o] = Array.from({ length: total }, (_, idx) => (table.columns[o]?.[idx] ?? '0'));
    }
    setTable({ inputs: names, outputs: table.outputs, columns: cols });
  };

  const nIn = table.inputs.length;
  const kRows = nIn >= 3 ? GRAY_4 : GRAY_2;
  const kCols = nIn >= 4 ? GRAY_4 : nIn >= 2 ? GRAY_2 : [0];
  const rowBits = nIn >= 3 ? 2 : 1;
  const colBits = nIn - rowBits;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', justifyContent: 'space-between' }}>
        <div className="cf-choice-row">
          {(['table', 'kmap', 'expr'] as const).map((t) => (
            <button key={t} type="button" className={`cf-choice-btn ${tab === t ? 'active' : ''}`} onClick={() => setTab(t)}>
              {t === 'table' ? 'Truth Table' : t === 'kmap' ? 'K-Map' : 'Expression'}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <label style={{ fontSize: 11, color: 'var(--cf-text-secondary)' }}>
            Inputs:{' '}
            <select
              className="cf-param-input"
              style={{ width: 52, padding: '2px 4px' }}
              value={table.inputs.length}
              onChange={(e) => setVarCount(Number(e.target.value))}
            >
              {[2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </label>
          <button type="button" className="cf-btn" onClick={extractCanvas}>
            Analyze Canvas
          </button>
        </div>
      </div>

      {errorMsg && (
        <div style={{ color: '#FF4D4F', fontSize: 11, background: 'rgba(255,77,79,0.1)', padding: '6px 8px', borderRadius: 4 }}>
          {errorMsg}
        </div>
      )}

      {tab === 'table' && (
        <div style={{ maxHeight: 240, overflow: 'auto', border: '1px solid var(--cf-border)', borderRadius: 6 }}>
          <table className="cf-stats-table" style={{ width: '100%' }}>
            <thead>
              <tr>
                {table.inputs.map((inp) => <th key={inp}>{inp}</th>)}
                {table.outputs.map((out) => <th key={out}>{out}</th>)}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: 1 << nIn }, (_, row) => (
                <tr key={row}>
                  {table.inputs.map((inp, idx) => (
                    <td key={inp}>{((row >> (nIn - 1 - idx)) & 1)}</td>
                  ))}
                  {table.outputs.map((out) => {
                    const cell = table.columns[out]?.[row] ?? '0';
                    return (
                      <td key={out}>
                        <button
                          type="button"
                          className={`cf-choice-btn ${cell === '1' ? 'active' : ''}`}
                          style={{ minWidth: 28, padding: '1px 6px' }}
                          onClick={() => {
                            setActiveOut(out);
                            toggleCell(row);
                          }}
                        >
                          {cell}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'kmap' && (
        <div style={{ overflowX: 'auto' }}>
          {nIn > 4 ? (
            <div style={{ fontSize: 12, color: 'var(--cf-text-secondary)' }}>
              Interactive K-Map view supports 2 to 4 variables (use Truth Table / Quine-McCluskey above for 5+).
            </div>
          ) : (
            <table className="cf-stats-table" style={{ width: 'auto', minWidth: 220 }}>
              <thead>
                <tr>
                  <th>{table.inputs.slice(0, rowBits).join('')} \ {table.inputs.slice(rowBits).join('') || '-'}</th>
                  {kCols.map((c) => (
                    <th key={c}>{c.toString(2).padStart(Math.max(1, colBits), '0')}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {kRows.map((r) => (
                  <tr key={r}>
                    <td style={{ color: 'var(--cf-text-secondary)', fontWeight: 600 }}>
                      {r.toString(2).padStart(rowBits, '0')}
                    </td>
                    {kCols.map((c) => {
                      const minterm = (r << colBits) | c;
                      const cell = curCol[minterm] ?? '0';
                      return (
                        <td key={c}>
                          <button
                            type="button"
                            className={`cf-choice-btn ${cell === '1' ? 'active' : ''}`}
                            style={{ minWidth: 32 }}
                            onClick={() => toggleCell(minterm)}
                          >
                            {cell}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === 'expr' && (
        <div style={{ display: 'flex', gap: 6 }}>
          <input
            type="text"
            className="cf-param-input"
            style={{ flex: 1, textAlign: 'left', padding: '6px 8px' }}
            value={exprInput}
            aria-label="Boolean expression"
            placeholder="e.g. (!A & B) + (A & !B)"
            onChange={(e) => setExprInput(e.target.value)}
          />
          <button type="button" className="cf-btn" onClick={applyExpression}>
            Evaluate to Table
          </button>
        </div>
      )}

      <div style={{ fontSize: 11, fontFamily: 'var(--cf-font-mono)', background: '#0E1015', border: '1px solid var(--cf-border)', padding: '8px 10px', borderRadius: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div><strong style={{ color: '#40EA40' }}>Minimized SoP:</strong> {activeOut} = {sop.expression}</div>
        <div><strong style={{ color: '#8080FF' }}>Minimized PoS:</strong> {activeOut} = {pos.expression}</div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--cf-text-secondary)', cursor: 'pointer' }}>
          <input type="checkbox" checked={nandOnly} onChange={(e) => setNandOnly(e.target.checked)} />
          <span>2-input NAND-only gates</span>
        </label>
        <button
          type="button"
          className="cf-btn"
          style={{ borderColor: '#40EA40', color: '#40EA40' }}
          onClick={() => {
            const synth = buildCircuitFromTruthTable(table, { nandOnly });
            loadDocument(synth);
            setModal('none');
          }}
        >
          Build Circuit on Canvas
        </button>
      </div>
    </div>
  );
}
