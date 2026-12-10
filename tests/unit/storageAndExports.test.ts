import { describe, expect, it } from 'vitest';
import { buildCircuitFromTruthTable } from '@/tools/combAnalysis';
import {
  exportSchematicSvg,
  exportVerilogModule,
  exportVhdlEntity,
  parseCircuitJson,
  serializeCircuitJson
} from '@/storage/exporters';
import {
  deleteWorkspaceCircuit,
  listWorkspaceCircuits,
  loadWorkspaceCircuit,
  saveWorkspaceCircuit
} from '@/storage/workspaceDb';

describe('M6 Workspace Storage & Schematic / HDL Exports', () => {
  it('saves, lists, loads, and deletes documents via IndexedDB / memory fallback', async () => {
    const doc = buildCircuitFromTruthTable(
      { inputs: ['A', 'B'], outputs: ['Y'], columns: { Y: ['0', '0', '0', '1'] } },
      { name: 'SavedAndGate' }
    );
    await saveWorkspaceCircuit(doc);
    const list = await listWorkspaceCircuits();
    expect(list.some((x) => x.id === doc.id && x.name === 'SavedAndGate')).toBe(true);

    const loaded = await loadWorkspaceCircuit(doc.id);
    expect(loaded?.name).toBe('SavedAndGate');
    expect(loaded?.components.length).toBe(doc.components.length);

    await deleteWorkspaceCircuit(doc.id);
    expect(await loadWorkspaceCircuit(doc.id)).toBeNull();
  });

  it('round-trips .cforge.json and exports Dark/Light SVG + Verilog + VHDL', () => {
    const doc = buildCircuitFromTruthTable(
      { inputs: ['A', 'B'], outputs: ['Y'], columns: { Y: ['0', '1', '1', '0'] } },
      { name: 'XorUnit' }
    );

    const json = serializeCircuitJson(doc);
    const round = parseCircuitJson(json);
    expect(round.name).toBe('XorUnit');
    expect(round.components.length).toBe(doc.components.length);

    const darkSvg = exportSchematicSvg(doc, 'dark');
    const lightSvg = exportSchematicSvg(doc, 'light');
    expect(darkSvg).toContain('<svg');
    expect(darkSvg).toContain('#000000');
    expect(lightSvg).toContain('#FFFFFF');

    const vCode = exportVerilogModule(doc);
    expect(vCode).toContain('module XorUnit');
    expect(vCode).toContain('endmodule');

    const vhdCode = exportVhdlEntity(doc);
    expect(vhdCode).toContain('entity XorUnit is');
    expect(vhdCode).toContain('end architecture rtl;');
  });
});
