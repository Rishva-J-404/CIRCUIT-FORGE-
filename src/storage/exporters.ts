import {
  CircuitDocument,
  ComponentDef,
  ComponentInstance,
  LOGIC_FAMILY_PRESETS
} from '@/core/types';
import { getComponentWorldBounds, getComponentWorldPins } from '@/core/wireGeometry';
import { COMPONENT_DEF_MAP } from '@/registry/componentCatalog';
import { renderCircuitCanvas } from '@/renderer/CanvasRenderer';

export function serializeCircuitJson(doc: CircuitDocument): string {
  return JSON.stringify(
    {
      format: 'circuitforge.v1',
      exportedAt: new Date().toISOString(),
      circuit: doc
    },
    null,
    2
  );
}

export function parseCircuitJson(raw: string): CircuitDocument {
  const obj = JSON.parse(raw);
  const candidate = obj?.circuit ?? obj;
  if (!candidate || !Array.isArray(candidate.components) || !Array.isArray(candidate.wires)) {
    throw new Error('Invalid CircuitForge JSON file: missing components or wires array.');
  }
  return {
    id: String(candidate.id || `imp_${Date.now()}`),
    name: String(candidate.name || 'Imported Circuit'),
    version: Number(candidate.version || 1),
    updatedAt: Date.now(),
    thresholds: candidate.thresholds ?? {
      family: '5V_CMOS',
      ...LOGIC_FAMILY_PRESETS['5V_CMOS']
    },
    components: candidate.components,
    wires: candidate.wires,
    probes: Array.isArray(candidate.probes) ? candidate.probes : [],
    subcircuits: Array.isArray(candidate.subcircuits) ? candidate.subcircuits : undefined
  };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function computeSchematicBbox(doc: CircuitDocument, defs: ReadonlyMap<string, ComponentDef>) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const w of doc.wires) {
    minX = Math.min(minX, w.x1, w.x2);
    maxX = Math.max(maxX, w.x1, w.x2);
    minY = Math.min(minY, w.y1, w.y2);
    maxY = Math.max(maxY, w.y1, w.y2);
  }
  for (const c of doc.components) {
    const def = defs.get(c.defId);
    if (!def) continue;
    const b = getComponentWorldBounds(c, def);
    minX = Math.min(minX, b.x - 10);
    maxX = Math.max(maxX, b.x + b.w + 10);
    minY = Math.min(minY, b.y - 24);
    maxY = Math.max(maxY, b.y + b.h + 16);
  }
  if (!Number.isFinite(minX)) {
    return { minX: -120, minY: -80, width: 240, height: 160 };
  }
  const pad = 40;
  return {
    minX: minX - pad,
    minY: minY - pad,
    width: Math.max(200, maxX - minX + pad * 2),
    height: Math.max(140, maxY - minY + pad * 2)
  };
}

/** Export crisp publication-ready dark or light vector SVG schematic. */
export function exportSchematicSvg(
  doc: CircuitDocument,
  theme: 'dark' | 'light' = 'dark'
): string {
  const box = computeSchematicBbox(doc, COMPONENT_DEF_MAP);
  const isDark = theme === 'dark';
  const bg = isDark ? '#000000' : '#FFFFFF';
  const wireStroke = isDark ? '#40EA40' : '#1E293B';
  const compStroke = isDark ? '#D5D9E0' : '#0F172A';
  const compFill = isDark ? '#14171D' : '#F8FAFC';
  const textCol = isDark ? '#9AA1AD' : '#334155';

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.minX} ${box.minY} ${box.width} ${box.height}" width="${box.width}" height="${box.height}">`
  );
  parts.push(`<rect x="${box.minX}" y="${box.minY}" width="${box.width}" height="${box.height}" fill="${bg}" />`);

  for (const w of doc.wires) {
    parts.push(
      `<line x1="${w.x1}" y1="${w.y1}" x2="${w.x2}" y2="${w.y2}" stroke="${wireStroke}" stroke-width="2" stroke-linecap="round" />`
    );
  }

  for (const c of doc.components) {
    const def = COMPONENT_DEF_MAP.get(c.defId);
    if (!def) continue;
    const b = getComponentWorldBounds(c, def);
    parts.push(
      `<g><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="4" fill="${compFill}" stroke="${compStroke}" stroke-width="1.6" />` +
        `<text x="${c.x}" y="${c.y + 4}" fill="${compStroke}" font-size="11" font-family="monospace" text-anchor="middle">${escapeXml(
          c.label || def.shortName
        )}</text>`
    );
    for (const pin of getComponentWorldPins(c, def)) {
      parts.push(`<circle cx="${pin.x}" cy="${pin.y}" r="2.5" fill="${wireStroke}" />`);
    }
    if (c.label) {
      parts.push(
        `<text x="${c.x}" y="${b.y - 6}" fill="${textCol}" font-size="10" font-family="sans-serif" text-anchor="middle">${escapeXml(
          c.label
        )}</text>`
      );
    }
    parts.push('</g>');
  }

  parts.push('</svg>');
  return parts.join('\n');
}

export async function exportSchematicPngBlob(
  doc: CircuitDocument,
  theme: 'dark' | 'light' = 'dark'
): Promise<Blob> {
  const box = computeSchematicBbox(doc, COMPONENT_DEF_MAP);
  const scale = 2;
  const w = Math.min(2400, Math.max(400, Math.round(box.width)));
  const h = Math.min(1800, Math.max(300, Math.round(box.height)));

  const canvas = document.createElement('canvas');
  canvas.width = w * scale;
  canvas.height = h * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable for PNG export');

  ctx.scale(scale, scale);
  if (theme === 'dark') {
    const panX = -(box.minX + box.width / 2);
    const panY = -(box.minY + box.height / 2);
    renderCircuitCanvas(ctx, w, h, doc, COMPONENT_DEF_MAP, panX, panY, 1, {
      selectedComponentIds: new Set(),
      selectedWireIds: new Set(),
      hoveredPin: null,
      wireStart: null,
      wireCursor: null,
      wirePreferHoriz: true,
      placingDef: null,
      placingPos: null,
      marqueeRect: null,
      iecSymbols: false,
      conventionalCurrent: true,
      simRunning: false,
      simFrame: null,
      animPhase: 0
    });
  } else {
    // Clean light-background image from SVG rasterization or direct vector draw
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(-box.minX, -box.minY);
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2;
    for (const wire of doc.wires) {
      ctx.beginPath();
      ctx.moveTo(wire.x1, wire.y1);
      ctx.lineTo(wire.x2, wire.y2);
      ctx.stroke();
    }
    for (const c of doc.components) {
      const def = COMPONENT_DEF_MAP.get(c.defId);
      if (!def) continue;
      const b = getComponentWorldBounds(c, def);
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(c.label || def.shortName, c.x, c.y);
    }
    ctx.restore();
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('PNG export encoding failed'));
    }, 'image/png');
  });
}

function sanitizeIdent(s: string, fallback: string): string {
  const clean = s.replace(/[^A-Za-z0-9_]/g, '_');
  return /^[A-Za-z_]/.test(clean) ? clean : fallback + clean;
}

function buildHdlConnectivity(doc: CircuitDocument) {
  const inputs: Array<{ c: ComponentInstance; name: string; width: number }> = [];
  const outputs: Array<{ c: ComponentInstance; name: string; width: number }> = [];
  const netNames = new Map<string, string>();

  doc.components.forEach((c, idx) => {
    if (c.defId === 'pin_in') {
      const name = sanitizeIdent(c.label || `in_${idx}`, 'in_');
      inputs.push({ c, name, width: Number(c.params.width ?? 1) || 1 });
      netNames.set(`${c.id}:out`, name);
    } else if (c.defId === 'pin_out') {
      const name = sanitizeIdent(c.label || `out_${idx}`, 'out_');
      outputs.push({ c, name, width: Number(c.params.width ?? 1) || 1 });
    }
  });

  return { inputs, outputs, netNames };
}

/** Generate clean structural SystemVerilog / Verilog-2001 module from digital schematic. */
export function exportVerilogModule(doc: CircuitDocument): string {
  const modName = sanitizeIdent(doc.name, 'circuit_');
  const { inputs, outputs } = buildHdlConnectivity(doc);
  const ports = [
    ...inputs.map((i) => `  input  wire ${i.width > 1 ? `[${i.width - 1}:0] ` : ''}${i.name}`),
    ...outputs.map((o) => `  output wire ${o.width > 1 ? `[${o.width - 1}:0] ` : ''}${o.name}`)
  ];

  // Assign each component output wire & propagate simple combinational net names
  const wireDecls: string[] = [];
  const assigns: string[] = [];
  const pointToSig = new Map<string, string>();
  const adj = new Map<string, string[]>();
  const keyPt = (x: number, y: number) => `${x},${y}`;

  for (const w of doc.wires) {
    const k1 = keyPt(w.x1, w.y1);
    const k2 = keyPt(w.x2, w.y2);
    adj.set(k1, [...(adj.get(k1) ?? []), k2]);
    adj.set(k2, [...(adj.get(k2) ?? []), k1]);
  }

  const paintNet = (ptKey: string, sigName: string) => {
    const queue = [ptKey];
    while (queue.length > 0) {
      const k = queue.shift()!;
      if (pointToSig.has(k)) continue;
      pointToSig.set(k, sigName);
      for (const nxt of adj.get(k) ?? []) queue.push(nxt);
    }
  };

  inputs.forEach((inp) => {
    const def = COMPONENT_DEF_MAP.get(inp.c.defId);
    if (!def) return;
    const p = getComponentWorldPins(inp.c, def)[0];
    if (p) paintNet(keyPt(p.x, p.y), inp.name);
  });

  doc.components.forEach((c, idx) => {
    if (c.defId === 'pin_in' || c.defId === 'pin_out') return;
    const def = COMPONENT_DEF_MAP.get(c.defId);
    if (!def) return;
    for (const p of getComponentWorldPins(c, def)) {
      if (p.role === 'output') {
        const wSig = sanitizeIdent(`${c.label || c.defId}_${p.id}_${idx}`, 'n_');
        wireDecls.push(`  wire ${p.bitWidth > 1 ? `[${p.bitWidth - 1}:0] ` : ''}${wSig};`);
        paintNet(keyPt(p.x, p.y), wSig);
      }
    }
  });

  doc.components.forEach((c) => {
    const def = COMPONENT_DEF_MAP.get(c.defId);
    if (!def) return;
    const wPins = getComponentWorldPins(c, def);
    const sigAt = (pid: string, fb = "1'b0") => {
      const wp = wPins.find((p) => p.id === pid);
      return wp ? pointToSig.get(keyPt(wp.x, wp.y)) ?? fb : fb;
    };
    if (c.defId === 'gate_not') assigns.push(`  assign ${sigAt('out')} = ~(${sigAt('in')});`);
    else if (c.defId === 'gate_buffer') assigns.push(`  assign ${sigAt('out')} = ${sigAt('in')};`);
    else if (c.defId.startsWith('gate_')) {
      const opRaw = c.defId.slice(5);
      const inSigs = wPins.filter((p) => p.role === 'input').map((p) => sigAt(p.id));
      const opSym = opRaw.includes('and') ? ' & ' : opRaw.includes('or') ? ' | ' : ' ^ ';
      const expr = inSigs.join(opSym);
      const neg = opRaw === 'nand' || opRaw === 'nor' || opRaw === 'xnor';
      assigns.push(`  assign ${sigAt('out')} = ${neg ? `~(${expr})` : expr};`);
    } else if (c.defId === 'adder') {
      assigns.push(`  assign {${sigAt('cout')}, ${sigAt('sum')}} = ${sigAt('a')} + ${sigAt('b')} + ${sigAt('cin')};`);
    } else if (c.defId === 'mux') {
      assigns.push(`  assign ${sigAt('out')} = ${sigAt('sel')} ? ${sigAt('d1')} : ${sigAt('d0')};`);
    } else if (c.defId === 'constant') {
      assigns.push(`  assign ${sigAt('out')} = ${Number(c.params.width ?? 1)}'h${String(c.params.value ?? '1')};`);
    }
  });

  outputs.forEach((o) => {
    const def = COMPONENT_DEF_MAP.get(o.c.defId)!;
    const p = getComponentWorldPins(o.c, def)[0];
    const src = p ? pointToSig.get(keyPt(p.x, p.y)) ?? `${o.width}'b0` : `${o.width}'b0`;
    assigns.push(`  assign ${o.name} = ${src};`);
  });

  return [
    `// Generated by CircuitForge`,
    `module ${modName} (`,
    ports.join(',\n'),
    `);`,
    ...wireDecls,
    ...assigns,
    `endmodule\n`
  ].join('\n');
}

/** Generate clean VHDL-2008 entity/architecture from digital schematic. */
export function exportVhdlEntity(doc: CircuitDocument): string {
  const ent = sanitizeIdent(doc.name, 'circuit_');
  const { inputs, outputs } = buildHdlConnectivity(doc);
  const portLines = [
    ...inputs.map((i) => `    ${i.name} : in  ${i.width > 1 ? `std_logic_vector(${i.width - 1} downto 0)` : 'std_logic'}`),
    ...outputs.map((o) => `    ${o.name} : out ${o.width > 1 ? `std_logic_vector(${o.width - 1} downto 0)` : 'std_logic'}`)
  ];

  // Re-use Verilog structural net mapping conceptually via direct concurrent VHDL statements
  const verilogLines = exportVerilogModule(doc).split('\n');
  const sigs = verilogLines
    .filter((l) => l.trim().startsWith('wire '))
    .map((l) => {
      const m = l.match(/wire\s+(?:\[(\d+):0\]\s+)?([A-Za-z0-9_]+)/);
      if (!m) return '';
      return m[1]
        ? `  signal ${m[2]} : std_logic_vector(${m[1]} downto 0);`
        : `  signal ${m[2]} : std_logic;`;
    })
    .filter(Boolean);

  const stmts = verilogLines
    .filter((l) => l.trim().startsWith('assign ') && !l.includes('{'))
    .map((l) => {
      const m = l.match(/assign\s+([A-Za-z0-9_]+)\s*=\s*(.+);/);
      if (!m) return '';
      const vhdlExpr = m[2]
        .replace(/~/g, 'not ')
        .replace(/\s&\s/g, ' and ')
        .replace(/\s\|\s/g, ' or ')
        .replace(/\s\^\s/g, ' xor ')
        .replace(/\?/g, ' when ')
        .replace(/:/g, ' else ');
      return `  ${m[1]} <= ${vhdlExpr};`;
    })
    .filter(Boolean);

  return [
    `-- Generated by CircuitForge`,
    `library ieee;`,
    `use ieee.std_logic_1164.all;`,
    ``,
    `entity ${ent} is`,
    portLines.length > 0 ? `  port (\n${portLines.join(';\n')}\n  );` : `  port ();`,
    `end entity ${ent};`,
    ``,
    `architecture rtl of ${ent} is`,
    ...sigs,
    `begin`,
    ...stmts,
    `end architecture rtl;\n`
  ].join('\n');
}
