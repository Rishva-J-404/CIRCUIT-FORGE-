import { useState } from 'react';
import { useCircuitStore } from '@/store/circuitStore';
import { runTestVectorTable, VectorRunReport } from '@/tools/testVectors';

export function TestVectorsTool() {
  const doc = useCircuitStore((s) => s.doc);
  const inLabels = doc.components.filter((c) => c.defId === 'pin_in').map((c, i) => c.label.trim() || `X${i}`);
  const outLabels = doc.components.filter((c) => c.defId === 'pin_out').map((c, i) => c.label.trim() || `Y${i}`);
  const defaultVec =
    inLabels.length > 0 && outLabels.length > 0
      ? `# Pin labels must match canvas labels\n${[...inLabels, ...outLabels].join(' ')}\n${[...inLabels.map(() => '0'), ...outLabels.map(() => '0')].join(' ')}\n`
      : `# Example 2-input truth vector\nA B Y\n0 0 0\n0 1 1\n1 0 1\n1 1 0\n`;

  const [vectorText, setVectorText] = useState(defaultVec);
  const [report, setReport] = useState<VectorRunReport | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const handleRun = () => {
    try {
      setErrorMsg('');
      setReport(runTestVectorTable(doc, vectorText));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to execute vectors');
      setReport(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <textarea
        rows={6}
        className="cf-param-input"
        style={{ width: '100%', textAlign: 'left', padding: 8, resize: 'vertical', fontFamily: 'var(--cf-font-mono)' }}
        aria-label="Test vectors script"
        value={vectorText}
        onChange={(e) => setVectorText(e.target.value)}
      />

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: 11, color: 'var(--cf-text-secondary)' }}>
          {report ? `${report.passed}/${report.total} passed (${report.failed} failed)` : 'Use pin labels in header row (supports hex, bin, x, z, <c>).'}
        </span>
        <button type="button" className="cf-btn" style={{ borderColor: '#40EA40', color: '#40EA40' }} onClick={handleRun}>
          Run Vectors
        </button>
      </div>

      {errorMsg && <div style={{ color: '#FF4D4F', fontSize: 11 }}>{errorMsg}</div>}

      {report && (
        <div style={{ maxHeight: 200, overflow: 'auto', border: '1px solid var(--cf-border)', borderRadius: 6 }}>
          <table className="cf-stats-table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>Line</th>
                <th>Status</th>
                <th>Outputs</th>
              </tr>
            </thead>
            <tbody>
              {report.rows.map((r) => (
                <tr key={r.lineNumber}>
                  <td>#{r.lineNumber}</td>
                  <td style={{ color: r.passed ? '#40EA40' : '#FF4D4F', fontWeight: 600 }}>
                    {r.passed ? 'PASS' : 'FAIL'}
                  </td>
                  <td>
                    {r.outputs.map((o) => (
                      <span key={o.signal} style={{ marginRight: 8, color: o.ok ? '#D5D9E0' : '#FF4D4F' }}>
                        {o.signal}={o.actual}{!o.ok ? ` (exp ${o.expected})` : ''}
                      </span>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
