import { ComponentDef, ParameterSpec, PinSpec } from '@/core/types';
import { getBlifPins } from '@/engine/digital/evaluators/blif';
import { getSplitterSpec } from '@/engine/digital/DigitalSolver';

const BIT_WIDTH_SPEC: ParameterSpec = {
  key: 'width',
  label: 'Bit width',
  kind: 'bitwidth',
  min: 1,
  max: 64,
  step: 1,
  defaultValue: 1
};

const INPUT_COUNT_SPEC: ParameterSpec = {
  key: 'inputs',
  label: 'Inputs',
  kind: 'number',
  min: 2,
  max: 16,
  step: 1,
  defaultValue: 2
};

const GATE_OUT_SPEC: ParameterSpec = {
  key: 'outMode',
  label: 'Output',
  kind: 'choice',
  choices: [
    { value: '01', label: '0 / 1', short: '01' },
    { value: '0Z', label: '0 / Z (Open drain)', short: '0Z' },
    { value: 'Z1', label: 'Z / 1 (Open emitter)', short: 'Z1' }
  ],
  defaultValue: '01'
};

const TRIGGER_SPEC: ParameterSpec = {
  key: 'trigger',
  label: 'Trigger',
  kind: 'choice',
  choices: [
    { value: 'rising', label: 'Rising edge', short: '↑' },
    { value: 'falling', label: 'Falling edge', short: '↓' },
    { value: 'high', label: 'High level', short: 'H' },
    { value: 'low', label: 'Low level', short: 'L' }
  ],
  defaultValue: 'rising'
};

const EDGE_TRIGGER_SPEC: ParameterSpec = {
  ...TRIGGER_SPEC,
  choices: TRIGGER_SPEC.choices?.slice(0, 2)
};

const FP_WIDTH_SPEC: ParameterSpec = {
  key: 'fpwidth',
  label: 'FP width',
  kind: 'choice',
  choices: [
    { value: 8, label: '8-bit (MiniFloat)', short: 'FP8' },
    { value: 16, label: '16-bit (Half)', short: 'FP16' },
    { value: 32, label: '32-bit (Single)', short: 'FP32' },
    { value: 64, label: '64-bit (Double)', short: 'FP64' }
  ],
  defaultValue: 32
};

const ARITH_SIGN_MODE: ParameterSpec = {
  key: 'mode',
  label: 'Signedness',
  kind: 'choice',
  choices: [
    { value: 'unsigned', label: 'Unsigned', short: 'UNS' },
    { value: 'twosComplement', label: "Two's comp", short: '2C' }
  ],
  defaultValue: 'twosComplement'
};

function makeBinaryFpOp(id: string, name: string, shortName: string, extraPins: PinSpec[] = [], extraParams: ParameterSpec[] = []): ComponentDef {
  return {
    id,
    name,
    shortName,
    category: 'FP Arithmetic',
    domain: 'digital',
    symbol: 'fp_block',
    width: 60,
    height: 60,
    keywords: ['float', 'fp', 'ieee', name.toLowerCase(), shortName.toLowerCase()],
    params: [FP_WIDTH_SPEC, ...extraParams],
    pins: [
      { id: 'a', name: 'A', x: -30, y: -10, role: 'input', bitWidth: 'param:fpwidth' },
      { id: 'b', name: 'B', x: -30, y: 10, role: 'input', bitWidth: 'param:fpwidth' },
      { id: 'out', name: 'OUT', x: 30, y: -10, role: 'output', bitWidth: 'param:fpwidth' },
      { id: 'err', name: 'ERR', x: 30, y: 10, role: 'output', bitWidth: 1 },
      ...extraPins
    ]
  };
}

function makeUnaryFpOp(id: string, name: string, shortName: string, extraParams: ParameterSpec[] = []): ComponentDef {
  return {
    id,
    name,
    shortName,
    category: 'FP Arithmetic',
    domain: 'digital',
    symbol: 'fp_block',
    width: 50,
    height: 40,
    keywords: ['float', 'fp', 'ieee', name.toLowerCase(), shortName.toLowerCase()],
    params: [FP_WIDTH_SPEC, ...extraParams],
    pins: [
      { id: 'in', name: 'IN', x: -30, y: 0, role: 'input', bitWidth: 'param:fpwidth' },
      { id: 'out', name: 'OUT', x: 30, y: -10, role: 'output', bitWidth: 'param:fpwidth' },
      { id: 'err', name: 'ERR', x: 30, y: 10, role: 'output', bitWidth: 1 }
    ]
  };
}

const DEFAULT_BLIF = `.model mux2\n.inputs s a b\n.outputs y\n.names s a b y\n01- 1\n1-1 1\n.end`;

export const DIGITAL_COMPONENT_DEFS: ComponentDef[] = [
  // ================= WIRING & BUSES =================
  {
    id: 'pin_in',
    name: 'Input Pin',
    shortName: 'IN',
    category: 'Wiring & Buses',
    domain: 'digital',
    symbol: 'pin_in',
    width: 40,
    height: 20,
    keywords: ['pin', 'input', 'toggle', 'bit'],
    params: [
      BIT_WIDTH_SPEC,
      {
        key: 'behavior',
        label: 'Behavior',
        kind: 'choice',
        choices: [
          { value: 'simple', label: 'Simple', short: '0/1' },
          { value: 'tristate', label: 'Tri-state', short: '0/1/Z' },
          { value: 'pullup', label: 'Pull-up', short: '↑1' },
          { value: 'pulldown', label: 'Pull-down', short: '↓0' }
        ],
        defaultValue: 'simple'
      },
      { key: 'value', label: 'Value', kind: 'hex', defaultValue: '0' }
    ],
    pins: [{ id: 'out', name: 'OUT', x: 20, y: 0, role: 'output', bitWidth: 'param:width' }]
  },
  {
    id: 'pin_out',
    name: 'Output Pin',
    shortName: 'OUT',
    category: 'Wiring & Buses',
    domain: 'digital',
    symbol: 'pin_out',
    width: 40,
    height: 20,
    keywords: ['pin', 'output', 'probe'],
    params: [
      BIT_WIDTH_SPEC,
      {
        key: 'radix',
        label: 'Radix',
        kind: 'choice',
        choices: [
          { value: '2', label: 'Binary', short: 'BIN' },
          { value: '10', label: 'Decimal', short: 'DEC' },
          { value: '16', label: 'Hex', short: 'HEX' }
        ],
        defaultValue: '2'
      }
    ],
    pins: [{ id: 'in', name: 'IN', x: -20, y: 0, role: 'input', bitWidth: 'param:width' }]
  },
  {
    id: 'probe',
    name: 'Logic Probe',
    shortName: 'PRB',
    category: 'Wiring & Buses',
    domain: 'digital',
    symbol: 'probe',
    width: 40,
    height: 30,
    keywords: ['probe', 'inspect', 'radix', 'readout'],
    params: [
      {
        key: 'radix',
        label: 'Radix',
        kind: 'choice',
        choices: [
          { value: '2', label: 'Binary', short: 'BIN' },
          { value: '10', label: 'Unsigned Dec', short: 'DEC' },
          { value: '10s', label: 'Signed Dec', short: 'SDEC' },
          { value: '16', label: 'Hexadecimal', short: 'HEX' }
        ],
        defaultValue: '16'
      }
    ],
    pins: [{ id: 'in', name: 'IN', x: -20, y: 0, role: 'input', bitWidth: 1 }]
  },
  {
    id: 'clock',
    name: 'Clock',
    shortName: 'CLK',
    category: 'Wiring & Buses',
    domain: 'digital',
    symbol: 'clock',
    width: 40,
    height: 20,
    keywords: ['clock', 'square', 'pulse', 'tick'],
    params: [
      { key: 'highTicks', label: 'High ticks', kind: 'number', min: 1, max: 1000, defaultValue: 1 },
      { key: 'lowTicks', label: 'Low ticks', kind: 'number', min: 1, max: 1000, defaultValue: 1 },
      { key: 'phaseOffset', label: 'Phase offset', kind: 'number', min: 0, max: 100, defaultValue: 0 },
      { key: 'frequency', label: 'Frequency', kind: 'number', unit: 'Hz', min: 0.1, max: 1e6, defaultValue: 2 }
    ],
    pins: [{ id: 'out', name: 'CLK', x: 20, y: 0, role: 'output', bitWidth: 1 }]
  },
  {
    id: 'por',
    name: 'Power-On Reset',
    shortName: 'POR',
    category: 'Wiring & Buses',
    domain: 'digital',
    symbol: 'por',
    width: 40,
    height: 30,
    keywords: ['reset', 'por', 'startup', 'boot'],
    params: [
      { key: 'duration', label: 'Duration', kind: 'number', unit: 's', min: 0.1, max: 60, defaultValue: 2 },
      {
        key: 'transition',
        label: 'Transition',
        kind: 'choice',
        choices: [
          { value: 'htol', label: '1 → 0', short: '1→0' },
          { value: 'ltoh', label: '0 → 1', short: '0→1' }
        ],
        defaultValue: 'htol'
      }
    ],
    pins: [{ id: 'out', name: 'RST', x: 20, y: 0, role: 'output', bitWidth: 1 }]
  },
  {
    id: 'constant',
    name: 'Constant',
    shortName: 'CONST',
    category: 'Wiring & Buses',
    domain: 'digital',
    symbol: 'constant',
    width: 40,
    height: 20,
    keywords: ['constant', 'hex', 'literal'],
    params: [
      BIT_WIDTH_SPEC,
      { key: 'value', label: 'Value (hex)', kind: 'hex', defaultValue: '1' }
    ],
    pins: [{ id: 'out', name: 'OUT', x: 20, y: 0, role: 'output', bitWidth: 'param:width' }]
  },
  {
    id: 'power',
    name: 'Power Rail (1)',
    shortName: 'VDD',
    category: 'Wiring & Buses',
    domain: 'digital',
    symbol: 'power',
    width: 20,
    height: 30,
    keywords: ['vcc', 'vdd', 'high', '1'],
    params: [BIT_WIDTH_SPEC],
    pins: [{ id: 'out', name: '1', x: 0, y: 20, role: 'output', bitWidth: 'param:width' }]
  },
  {
    id: 'digital_ground',
    name: 'Digital Ground (0)',
    shortName: 'DGND',
    category: 'Wiring & Buses',
    domain: 'digital',
    symbol: 'digital_ground',
    width: 20,
    height: 30,
    keywords: ['gnd', 'vss', 'low', '0'],
    params: [BIT_WIDTH_SPEC],
    pins: [{ id: 'out', name: '0', x: 0, y: -20, role: 'output', bitWidth: 'param:width' }]
  },
  {
    id: 'splitter',
    name: 'Splitter',
    shortName: 'SPLIT',
    category: 'Wiring & Buses',
    domain: 'digital',
    symbol: 'splitter',
    width: 20,
    height: 40,
    keywords: ['bus', 'fanout', 'split', 'merge'],
    params: [
      { key: 'incoming', label: 'Bit width', kind: 'bitwidth', min: 2, max: 64, defaultValue: 4 },
      { key: 'fanout', label: 'Fan out', kind: 'number', min: 2, max: 16, defaultValue: 4 },
      { key: 'bitMapping', label: 'Bit indices', kind: 'text', defaultValue: '' }
    ],
    pins: (p) => {
      const spec = getSplitterSpec(p);
      const pins: PinSpec[] = [{ id: 'combined', name: 'BUS', x: -10, y: 0, role: 'inout', bitWidth: spec.width }];
      const startY = -Math.floor((spec.fanout - 1) / 2) * 10;
      for (let i = 0; i < spec.fanout; i++) {
        pins.push({ id: `split${i}`, name: `${i}`, x: 10, y: startY + i * 10, role: 'inout', bitWidth: spec.splitWidths[i] || 1 });
      }
      return pins;
    }
  },
  {
    id: 'tunnel',
    name: 'Tunnel',
    shortName: 'TUN',
    category: 'Wiring & Buses',
    domain: 'digital',
    symbol: 'tunnel',
    width: 40,
    height: 20,
    keywords: ['net', 'label', 'wireless', 'tunnel'],
    params: [
      BIT_WIDTH_SPEC,
      { key: 'label', label: 'Net name', kind: 'text', defaultValue: 'SIG' }
    ],
    pins: [{ id: 'io', name: 'NET', x: 20, y: 0, role: 'inout', bitWidth: 'param:width' }]
  },
  {
    id: 'pull_resistor',
    name: 'Pull Resistor',
    shortName: 'PULL',
    category: 'Wiring & Buses',
    domain: 'digital',
    symbol: 'pull_resistor',
    width: 20,
    height: 40,
    keywords: ['pullup', 'pulldown', 'z'],
    params: [
      {
        key: 'pull',
        label: 'Pull toward',
        kind: 'choice',
        choices: [
          { value: '0', label: '0 (Low)', short: '0' },
          { value: '1', label: '1 (High)', short: '1' },
          { value: 'E', label: 'Error', short: 'E' }
        ],
        defaultValue: '0'
      }
    ],
    pins: [{ id: 'io', name: 'IO', x: 0, y: -20, role: 'inout', bitWidth: 1 }]
  },
  {
    id: 'bit_extender',
    name: 'Bit Extender',
    shortName: 'EXT',
    category: 'Wiring & Buses',
    domain: 'digital',
    symbol: 'bit_extender',
    width: 50,
    height: 40,
    keywords: ['extend', 'sign', 'zero', 'width', 'truncate'],
    params: [
      { key: 'inWidth', label: 'In width', kind: 'bitwidth', min: 1, max: 64, defaultValue: 4 },
      { key: 'outWidth', label: 'Out width', kind: 'bitwidth', min: 1, max: 64, defaultValue: 8 },
      {
        key: 'type',
        label: 'Extension',
        kind: 'choice',
        choices: [
          { value: 'zero', label: 'Zero', short: '0' },
          { value: 'one', label: 'One', short: '1' },
          { value: 'sign', label: 'Sign', short: 'SGN' },
          { value: 'bit', label: 'Input bit', short: 'BIT' }
        ],
        defaultValue: 'zero'
      }
    ],
    pins: (p) => {
      const pins: PinSpec[] = [
        { id: 'in', name: 'IN', x: -30, y: 0, role: 'input', bitWidth: Number(p.inWidth) || 4 },
        { id: 'out', name: 'OUT', x: 30, y: 0, role: 'output', bitWidth: Number(p.outWidth) || 8 }
      ];
      if (p.type === 'bit') pins.push({ id: 'ext', name: 'E', x: 0, y: -20, role: 'input', bitWidth: 1 });
      return pins;
    }
  },
  {
    id: 'transistor',
    name: 'Logic Transistor',
    shortName: 'FET',
    category: 'Wiring & Buses',
    domain: 'digital',
    symbol: 'transistor',
    width: 40,
    height: 40,
    keywords: ['transistor', 'fet', 'pass', 'switch', 'pmos', 'nmos'],
    params: [
      {
        key: 'type',
        label: 'Type',
        kind: 'choice',
        choices: [
          { value: 'p', label: 'P-type (active 0)', short: 'P' },
          { value: 'n', label: 'N-type (active 1)', short: 'N' }
        ],
        defaultValue: 'p'
      },
      BIT_WIDTH_SPEC
    ],
    pins: [
      { id: 'src', name: 'S', x: -20, y: 0, role: 'input', bitWidth: 'param:width' },
      { id: 'gate', name: 'G', x: 0, y: -20, role: 'input', bitWidth: 1 },
      { id: 'drain', name: 'D', x: 20, y: 0, role: 'output', bitWidth: 'param:width' }
    ]
  },
  {
    id: 'transmission_gate',
    name: 'Transmission Gate',
    shortName: 'TGAT',
    category: 'Wiring & Buses',
    domain: 'digital',
    symbol: 'transmission_gate',
    width: 40,
    height: 40,
    keywords: ['transmission', 'cmos', 'pass', 'switch'],
    params: [BIT_WIDTH_SPEC],
    pins: [
      { id: 'src', name: 'S', x: -20, y: 0, role: 'input', bitWidth: 'param:width' },
      { id: 'gp', name: 'G0', x: 0, y: -20, role: 'input', bitWidth: 1 },
      { id: 'gn', name: 'G1', x: 0, y: 20, role: 'input', bitWidth: 1 },
      { id: 'drain', name: 'D', x: 20, y: 0, role: 'output', bitWidth: 'param:width' }
    ]
  },
  {
    id: 'noconnect',
    name: 'No Connect',
    shortName: 'NC',
    category: 'Wiring & Buses',
    domain: 'digital',
    symbol: 'noconnect',
    width: 20,
    height: 20,
    keywords: ['nc', 'unconnected', 'floating'],
    params: [],
    pins: [{ id: 'io', name: 'NC', x: 0, y: 0, role: 'inout', bitWidth: 1 }]
  },

  // ================= LOGIC GATES =================
  {
    id: 'gate_not',
    name: 'NOT Gate',
    shortName: 'NOT',
    category: 'Logic Gates',
    domain: 'digital',
    symbol: 'gate_not',
    width: 40,
    height: 30,
    keywords: ['inverter', 'not', 'logic'],
    params: [BIT_WIDTH_SPEC, GATE_OUT_SPEC],
    pins: [
      { id: 'in', name: 'A', x: -20, y: 0, role: 'input', bitWidth: 'param:width' },
      { id: 'out', name: 'Y', x: 20, y: 0, role: 'output', bitWidth: 'param:width' }
    ]
  },
  {
    id: 'gate_buffer',
    name: 'Buffer',
    shortName: 'BUF',
    category: 'Logic Gates',
    domain: 'digital',
    symbol: 'gate_buffer',
    width: 40,
    height: 30,
    keywords: ['buffer', 'driver', 'delay'],
    params: [BIT_WIDTH_SPEC, GATE_OUT_SPEC],
    pins: [
      { id: 'in', name: 'A', x: -20, y: 0, role: 'input', bitWidth: 'param:width' },
      { id: 'out', name: 'Y', x: 20, y: 0, role: 'output', bitWidth: 'param:width' }
    ]
  },
  ...(['and', 'or', 'nand', 'nor', 'xor', 'xnor', 'odd_parity', 'even_parity'] as const).map((op): ComponentDef => {
    const labelMap: Record<string, string> = {
      and: 'AND',
      or: 'OR',
      nand: 'NAND',
      nor: 'NOR',
      xor: 'XOR',
      xnor: 'XNOR',
      odd_parity: 'ODD',
      even_parity: 'EVEN'
    };
    const isXor = op === 'xor' || op === 'xnor';
    return {
      id: `gate_${op}`,
      name: `${labelMap[op]} Gate`,
      shortName: labelMap[op],
      category: 'Logic Gates',
      domain: 'digital',
      symbol: `gate_${op}`,
      width: 50,
      height: 40,
      keywords: [op.replace('_', ' '), 'gate', 'logic'],
      params: [
        BIT_WIDTH_SPEC,
        INPUT_COUNT_SPEC,
        GATE_OUT_SPEC,
        ...(isXor
          ? [
              {
                key: 'xorBehav',
                label: 'Multiple high',
                kind: 'choice' as const,
                choices: [
                  { value: 'one', label: 'Only one active (Logisim)', short: '==1' },
                  { value: 'odd', label: 'Odd parity (Standard)', short: 'ODD' }
                ],
                defaultValue: 'one'
              }
            ]
          : [])
      ],
      pins: (p) => {
        const n = Math.max(2, Math.min(16, Number(p.inputs) || 2));
        const pins: PinSpec[] = [{ id: 'out', name: 'Y', x: 30, y: 0, role: 'output', bitWidth: 'param:width' }];
        if (n === 2) {
          pins.push(
            { id: 'in0', name: 'A', x: -20, y: -10, role: 'input', bitWidth: 'param:width' },
            { id: 'in1', name: 'B', x: -20, y: 10, role: 'input', bitWidth: 'param:width' }
          );
        } else {
          const startY = -Math.floor((n - 1) / 2) * 10;
          for (let i = 0; i < n; i++) {
            pins.push({ id: `in${i}`, name: `I${i}`, x: -20, y: startY + i * 10, role: 'input', bitWidth: 'param:width' });
          }
        }
        return pins;
      }
    };
  }),
  {
    id: 'tristate_buf',
    name: 'Controlled Buffer',
    shortName: '3ST',
    category: 'Logic Gates',
    domain: 'digital',
    symbol: 'tristate_buf',
    width: 40,
    height: 40,
    keywords: ['tristate', 'z', 'buffer', 'enable'],
    params: [BIT_WIDTH_SPEC],
    pins: [
      { id: 'in', name: 'A', x: -20, y: 0, role: 'input', bitWidth: 'param:width' },
      { id: 'en', name: 'EN', x: 0, y: 20, role: 'input', bitWidth: 1 },
      { id: 'out', name: 'Y', x: 20, y: 0, role: 'output', bitWidth: 'param:width' }
    ]
  },
  {
    id: 'controlled_inverter',
    name: 'Controlled Inverter',
    shortName: '!3ST',
    category: 'Logic Gates',
    domain: 'digital',
    symbol: 'controlled_inverter',
    width: 40,
    height: 40,
    keywords: ['tristate', 'z', 'inverter', 'enable'],
    params: [BIT_WIDTH_SPEC],
    pins: [
      { id: 'in', name: 'A', x: -20, y: 0, role: 'input', bitWidth: 'param:width' },
      { id: 'en', name: 'EN', x: 0, y: 20, role: 'input', bitWidth: 1 },
      { id: 'out', name: '!Y', x: 20, y: 0, role: 'output', bitWidth: 'param:width' }
    ]
  },

  // ================= PLEXERS =================
  {
    id: 'mux',
    name: 'Multiplexer',
    shortName: 'MUX',
    category: 'Plexers',
    domain: 'digital',
    symbol: 'mux',
    width: 40,
    height: 60,
    keywords: ['multiplexer', 'mux', 'selector'],
    params: [
      BIT_WIDTH_SPEC,
      { key: 'selectBits', label: 'Select bits', kind: 'number', min: 1, max: 4, step: 1, defaultValue: 1 },
      { key: 'enable', label: 'Enable pin', kind: 'boolean', defaultValue: true },
      { key: 'disabledOut', label: 'Disabled out', kind: 'choice', choices: [{ value: 'z', label: 'Floating (Z)', short: 'Z' }, { value: 'zero', label: 'Zero', short: '0' }], defaultValue: 'z' }
    ],
    pins: (p) => {
      const sel = Math.max(1, Math.min(4, Number(p.selectBits) || 1));
      const n = 1 << sel;
      const pins: PinSpec[] = [
        { id: 'sel', name: 'SEL', x: -10, y: Math.max(30, Math.ceil(n / 2) * 10 + 10), role: 'input', bitWidth: sel },
        { id: 'out', name: 'Y', x: 20, y: 0, role: 'output', bitWidth: 'param:width' }
      ];
      if (p.enable !== false) {
        pins.push({ id: 'en', name: 'EN', x: 10, y: Math.max(30, Math.ceil(n / 2) * 10 + 10), role: 'input', bitWidth: 1 });
      }
      const startY = -Math.floor(n / 2) * 10;
      for (let i = 0; i < n; i++) {
        pins.push({ id: `d${i}`, name: `D${i}`, x: -20, y: startY + i * 10, role: 'input', bitWidth: 'param:width' });
      }
      return pins;
    }
  },
  {
    id: 'demux',
    name: 'Demultiplexer',
    shortName: 'DEMUX',
    category: 'Plexers',
    domain: 'digital',
    symbol: 'demux',
    width: 40,
    height: 60,
    keywords: ['demultiplexer', 'demux', 'router'],
    params: [
      BIT_WIDTH_SPEC,
      { key: 'selectBits', label: 'Select bits', kind: 'number', min: 1, max: 4, step: 1, defaultValue: 1 },
      { key: 'enable', label: 'Enable pin', kind: 'boolean', defaultValue: true },
      { key: 'disabledOut', label: 'Unselected out', kind: 'choice', choices: [{ value: 'z', label: 'Floating (Z)', short: 'Z' }, { value: 'zero', label: 'Zero', short: '0' }], defaultValue: 'zero' }
    ],
    pins: (p) => {
      const sel = Math.max(1, Math.min(4, Number(p.selectBits) || 1));
      const n = 1 << sel;
      const pins: PinSpec[] = [
        { id: 'in', name: 'IN', x: -20, y: 0, role: 'input', bitWidth: 'param:width' },
        { id: 'sel', name: 'SEL', x: -10, y: Math.max(30, Math.ceil(n / 2) * 10 + 10), role: 'input', bitWidth: sel }
      ];
      if (p.enable !== false) {
        pins.push({ id: 'en', name: 'EN', x: 10, y: Math.max(30, Math.ceil(n / 2) * 10 + 10), role: 'input', bitWidth: 1 });
      }
      const startY = -Math.floor(n / 2) * 10;
      for (let i = 0; i < n; i++) {
        pins.push({ id: `y${i}`, name: `Y${i}`, x: 20, y: startY + i * 10, role: 'output', bitWidth: 'param:width' });
      }
      return pins;
    }
  },
  {
    id: 'decoder',
    name: 'Decoder',
    shortName: 'DEC',
    category: 'Plexers',
    domain: 'digital',
    symbol: 'decoder',
    width: 40,
    height: 60,
    keywords: ['decoder', 'one-hot'],
    params: [
      { key: 'selectBits', label: 'Select bits', kind: 'number', min: 1, max: 4, step: 1, defaultValue: 2 },
      { key: 'enable', label: 'Enable pin', kind: 'boolean', defaultValue: true },
      { key: 'disabledOut', label: 'Disabled out', kind: 'choice', choices: [{ value: 'z', label: 'Floating (Z)', short: 'Z' }, { value: 'zero', label: 'Zero', short: '0' }], defaultValue: 'zero' }
    ],
    pins: (p) => {
      const sel = Math.max(1, Math.min(4, Number(p.selectBits) || 2));
      const n = 1 << sel;
      const pins: PinSpec[] = [{ id: 'sel', name: 'SEL', x: -10, y: Math.max(30, Math.ceil(n / 2) * 10 + 10), role: 'input', bitWidth: sel }];
      if (p.enable !== false) {
        pins.push({ id: 'en', name: 'EN', x: 10, y: Math.max(30, Math.ceil(n / 2) * 10 + 10), role: 'input', bitWidth: 1 });
      }
      const startY = -Math.floor(n / 2) * 10;
      for (let i = 0; i < n; i++) {
        pins.push({ id: `y${i}`, name: `Y${i}`, x: 20, y: startY + i * 10, role: 'output', bitWidth: 1 });
      }
      return pins;
    }
  },
  {
    id: 'priority_encoder',
    name: 'Priority Encoder',
    shortName: 'PENC',
    category: 'Plexers',
    domain: 'digital',
    symbol: 'priority_encoder',
    width: 50,
    height: 60,
    keywords: ['priority', 'encoder'],
    params: [
      { key: 'selectBits', label: 'Select bits', kind: 'number', min: 1, max: 4, step: 1, defaultValue: 2 },
      { key: 'disabledOut', label: 'Disabled out', kind: 'choice', choices: [{ value: 'z', label: 'Floating (Z)', short: 'Z' }, { value: 'zero', label: 'Zero', short: '0' }], defaultValue: 'z' }
    ],
    pins: (p) => {
      const sel = Math.max(1, Math.min(4, Number(p.selectBits) || 2));
      const n = 1 << sel;
      const pins: PinSpec[] = [
        { id: 'enIn', name: 'EI', x: 0, y: Math.max(30, Math.ceil(n / 2) * 10 + 10), role: 'input', bitWidth: 1 },
        { id: 'out', name: 'OUT', x: 30, y: -10, role: 'output', bitWidth: sel },
        { id: 'enOut', name: 'EO', x: 30, y: 10, role: 'output', bitWidth: 1 },
        { id: 'gs', name: 'GS', x: 30, y: 20, role: 'output', bitWidth: 1 }
      ];
      const startY = -Math.floor(n / 2) * 10;
      for (let i = 0; i < n; i++) {
        pins.push({ id: `i${i}`, name: `I${i}`, x: -30, y: startY + i * 10, role: 'input', bitWidth: 1 });
      }
      return pins;
    }
  },
  {
    id: 'bit_selector',
    name: 'Bit Selector',
    shortName: 'BSEL',
    category: 'Plexers',
    domain: 'digital',
    symbol: 'bit_selector',
    width: 50,
    height: 40,
    keywords: ['bit', 'slice', 'selector'],
    params: [
      { key: 'width', label: 'Data bits', kind: 'bitwidth', min: 1, max: 64, defaultValue: 8 },
      { key: 'group', label: 'Output bits', kind: 'bitwidth', min: 1, max: 64, defaultValue: 1 }
    ],
    pins: (p) => {
      const dw = Math.max(1, Number(p.width) || 8);
      const gw = Math.max(1, Number(p.group) || 1);
      const groups = Math.max(1, Math.floor(dw / gw));
      let selW = 1;
      while ((1 << selW) < groups) selW++;
      return [
        { id: 'in', name: 'IN', x: -30, y: 0, role: 'input', bitWidth: dw },
        { id: 'sel', name: 'SEL', x: 0, y: 20, role: 'input', bitWidth: selW },
        { id: 'out', name: 'OUT', x: 30, y: 0, role: 'output', bitWidth: gw }
      ];
    }
  },

  // ================= ARITHMETIC =================
  {
    id: 'adder',
    name: 'Adder',
    shortName: 'ADD',
    category: 'Arithmetic',
    domain: 'digital',
    symbol: 'adder',
    width: 40,
    height: 40,
    keywords: ['add', 'alu', 'sum'],
    params: [{ ...BIT_WIDTH_SPEC, defaultValue: 8 }],
    pins: [
      { id: 'a', name: 'A', x: -20, y: -10, role: 'input', bitWidth: 'param:width' },
      { id: 'b', name: 'B', x: -20, y: 10, role: 'input', bitWidth: 'param:width' },
      { id: 'cin', name: 'Cin', x: 0, y: -20, role: 'input', bitWidth: 1 },
      { id: 'sum', name: 'S', x: 20, y: 0, role: 'output', bitWidth: 'param:width' },
      { id: 'cout', name: 'Cout', x: 0, y: 20, role: 'output', bitWidth: 1 }
    ]
  },
  {
    id: 'subtractor',
    name: 'Subtractor',
    shortName: 'SUB',
    category: 'Arithmetic',
    domain: 'digital',
    symbol: 'subtractor',
    width: 40,
    height: 40,
    keywords: ['subtract', 'diff', 'borrow'],
    params: [{ ...BIT_WIDTH_SPEC, defaultValue: 8 }],
    pins: [
      { id: 'a', name: 'A', x: -20, y: -10, role: 'input', bitWidth: 'param:width' },
      { id: 'b', name: 'B', x: -20, y: 10, role: 'input', bitWidth: 'param:width' },
      { id: 'bin', name: 'Bin', x: 0, y: -20, role: 'input', bitWidth: 1 },
      { id: 'out', name: 'D', x: 20, y: 0, role: 'output', bitWidth: 'param:width' },
      { id: 'bout', name: 'Bout', x: 0, y: 20, role: 'output', bitWidth: 1 }
    ]
  },
  {
    id: 'multiplier',
    name: 'Multiplier',
    shortName: 'MUL',
    category: 'Arithmetic',
    domain: 'digital',
    symbol: 'arith_block',
    width: 50,
    height: 50,
    keywords: ['multiply', 'product'],
    params: [{ ...BIT_WIDTH_SPEC, defaultValue: 8 }, ARITH_SIGN_MODE],
    pins: [
      { id: 'a', name: 'A', x: -30, y: -10, role: 'input', bitWidth: 'param:width' },
      { id: 'b', name: 'B', x: -30, y: 10, role: 'input', bitWidth: 'param:width' },
      { id: 'cin', name: 'Cin', x: 0, y: -30, role: 'input', bitWidth: 'param:width' },
      { id: 'out', name: 'P', x: 30, y: 0, role: 'output', bitWidth: 'param:width' },
      { id: 'cout', name: 'Cout', x: 0, y: 30, role: 'output', bitWidth: 'param:width' }
    ]
  },
  {
    id: 'divider',
    name: 'Divider',
    shortName: 'DIV',
    category: 'Arithmetic',
    domain: 'digital',
    symbol: 'arith_block',
    width: 50,
    height: 50,
    keywords: ['divide', 'quotient', 'remainder'],
    params: [{ ...BIT_WIDTH_SPEC, defaultValue: 8 }, ARITH_SIGN_MODE],
    pins: [
      { id: 'a', name: 'A', x: -30, y: -10, role: 'input', bitWidth: 'param:width' },
      { id: 'b', name: 'B', x: -30, y: 10, role: 'input', bitWidth: 'param:width' },
      { id: 'upper', name: 'UP', x: 0, y: -30, role: 'input', bitWidth: 'param:width' },
      { id: 'out', name: 'Q', x: 30, y: 0, role: 'output', bitWidth: 'param:width' },
      { id: 'rem', name: 'REM', x: 0, y: 30, role: 'output', bitWidth: 'param:width' }
    ]
  },
  {
    id: 'negator',
    name: 'Negator',
    shortName: 'NEG',
    category: 'Arithmetic',
    domain: 'digital',
    symbol: 'arith_block',
    width: 40,
    height: 40,
    keywords: ['negate', 'twos complement', '-x'],
    params: [{ ...BIT_WIDTH_SPEC, defaultValue: 8 }],
    pins: [
      { id: 'in', name: 'IN', x: -20, y: 0, role: 'input', bitWidth: 'param:width' },
      { id: 'out', name: '-X', x: 20, y: 0, role: 'output', bitWidth: 'param:width' }
    ]
  },
  {
    id: 'exponentiator',
    name: 'Exponentiator',
    shortName: 'POW',
    category: 'Arithmetic',
    domain: 'digital',
    symbol: 'arith_block',
    width: 50,
    height: 50,
    keywords: ['power', 'exponent', 'pow'],
    params: [{ ...BIT_WIDTH_SPEC, defaultValue: 8 }, ARITH_SIGN_MODE],
    pins: [
      { id: 'base', name: 'BASE', x: -30, y: -10, role: 'input', bitWidth: 'param:width' },
      { id: 'exp', name: 'EXP', x: -30, y: 10, role: 'input', bitWidth: 'param:width' },
      { id: 'low', name: 'LO', x: 30, y: -10, role: 'output', bitWidth: 'param:width' },
      { id: 'high', name: 'HI', x: 30, y: 10, role: 'output', bitWidth: 'param:width' }
    ]
  },
  {
    id: 'sqrt',
    name: 'Square Root',
    shortName: 'SQRT',
    category: 'Arithmetic',
    domain: 'digital',
    symbol: 'arith_block',
    width: 50,
    height: 50,
    keywords: ['sqrt', 'square root'],
    params: [{ ...BIT_WIDTH_SPEC, defaultValue: 8 }],
    pins: [
      { id: 'in', name: 'IN', x: -30, y: 0, role: 'input', bitWidth: 'param:width' },
      { id: 'upper', name: 'UP', x: 0, y: -30, role: 'input', bitWidth: 'param:width' },
      { id: 'out', name: '√', x: 30, y: 0, role: 'output', bitWidth: 'param:width' },
      { id: 'rem', name: 'REM', x: 0, y: 30, role: 'output', bitWidth: 'param:width' }
    ]
  },
  {
    id: 'abs',
    name: 'Absolute',
    shortName: 'ABS',
    category: 'Arithmetic',
    domain: 'digital',
    symbol: 'arith_block',
    width: 40,
    height: 40,
    keywords: ['abs', 'magnitude'],
    params: [{ ...BIT_WIDTH_SPEC, defaultValue: 8 }],
    pins: [
      { id: 'in', name: 'IN', x: -20, y: 0, role: 'input', bitWidth: 'param:width' },
      { id: 'out', name: '|X|', x: 20, y: 0, role: 'output', bitWidth: 'param:width' },
      { id: 'overflow', name: 'OVF', x: 0, y: 20, role: 'output', bitWidth: 1 }
    ]
  },
  {
    id: 'comparator',
    name: 'Comparator',
    shortName: 'CMP',
    category: 'Arithmetic',
    domain: 'digital',
    symbol: 'comparator',
    width: 40,
    height: 40,
    keywords: ['compare', 'gt', 'eq', 'lt'],
    params: [{ ...BIT_WIDTH_SPEC, defaultValue: 8 }, ARITH_SIGN_MODE],
    pins: [
      { id: 'a', name: 'A', x: -20, y: -10, role: 'input', bitWidth: 'param:width' },
      { id: 'b', name: 'B', x: -20, y: 10, role: 'input', bitWidth: 'param:width' },
      { id: 'gt', name: '>', x: 20, y: -10, role: 'output', bitWidth: 1 },
      { id: 'eq', name: '=', x: 20, y: 0, role: 'output', bitWidth: 1 },
      { id: 'lt', name: '<', x: 20, y: 10, role: 'output', bitWidth: 1 }
    ]
  },
  {
    id: 'minmax',
    name: 'Min / Max',
    shortName: 'MM',
    category: 'Arithmetic',
    domain: 'digital',
    symbol: 'arith_block',
    width: 40,
    height: 40,
    keywords: ['min', 'max'],
    params: [{ ...BIT_WIDTH_SPEC, defaultValue: 8 }, ARITH_SIGN_MODE],
    pins: [
      { id: 'a', name: 'A', x: -20, y: -10, role: 'input', bitWidth: 'param:width' },
      { id: 'b', name: 'B', x: -20, y: 10, role: 'input', bitWidth: 'param:width' },
      { id: 'min', name: 'MIN', x: 20, y: -10, role: 'output', bitWidth: 'param:width' },
      { id: 'max', name: 'MAX', x: 20, y: 10, role: 'output', bitWidth: 'param:width' }
    ]
  },
  {
    id: 'shifter',
    name: 'Shifter',
    shortName: 'SHF',
    category: 'Arithmetic',
    domain: 'digital',
    symbol: 'shifter',
    width: 40,
    height: 40,
    keywords: ['shift', 'rotate', 'sll', 'srl', 'sra'],
    params: [
      { ...BIT_WIDTH_SPEC, defaultValue: 8 },
      {
        key: 'shift',
        label: 'Shift type',
        kind: 'choice',
        choices: [
          { value: 'll', label: 'Logical Left', short: '<<' },
          { value: 'lr', label: 'Logical Right', short: '>>' },
          { value: 'ar', label: 'Arithmetic Right', short: '>>>' },
          { value: 'rl', label: 'Rotate Left', short: 'ROL' },
          { value: 'rr', label: 'Rotate Right', short: 'ROR' }
        ],
        defaultValue: 'll'
      }
    ],
    pins: (p) => {
      const w = Math.max(1, Number(p.width) || 8);
      let sw = 1;
      while ((1 << sw) < w) sw++;
      return [
        { id: 'in', name: 'IN', x: -20, y: -10, role: 'input', bitWidth: w },
        { id: 'dist', name: 'D', x: -20, y: 10, role: 'input', bitWidth: sw },
        { id: 'out', name: 'OUT', x: 20, y: 0, role: 'output', bitWidth: w }
      ];
    }
  },
  {
    id: 'bit_adder',
    name: 'Bit Adder',
    shortName: 'POPC',
    category: 'Arithmetic',
    domain: 'digital',
    symbol: 'arith_block',
    width: 40,
    height: 40,
    keywords: ['popcount', 'ones', 'bitadder'],
    params: [
      { ...BIT_WIDTH_SPEC, defaultValue: 8 },
      { key: 'inputs', label: 'Inputs', kind: 'number', min: 1, max: 16, defaultValue: 1 }
    ],
    pins: (p) => {
      const n = Math.max(1, Math.min(16, Number(p.inputs) || 1));
      const w = Math.max(1, Number(p.width) || 8);
      let ow = 1;
      while ((1 << ow) <= w * n) ow++;
      const pins: PinSpec[] = [{ id: 'out', name: 'OUT', x: 20, y: 0, role: 'output', bitWidth: ow }];
      const startY = -Math.floor((n - 1) / 2) * 10;
      for (let i = 0; i < n; i++) {
        pins.push({ id: `in${i}`, name: `I${i}`, x: -20, y: startY + i * 10, role: 'input', bitWidth: w });
      }
      return pins;
    }
  },
  {
    id: 'bit_finder',
    name: 'Bit Finder',
    shortName: 'BFND',
    category: 'Arithmetic',
    domain: 'digital',
    symbol: 'arith_block',
    width: 50,
    height: 40,
    keywords: ['find', 'leading', 'trailing', 'bitfinder'],
    params: [
      { ...BIT_WIDTH_SPEC, defaultValue: 8 },
      {
        key: 'findType',
        label: 'Target',
        kind: 'choice',
        choices: [
          { value: 'low1', label: 'Lowest 1', short: 'L1' },
          { value: 'high1', label: 'Highest 1', short: 'H1' },
          { value: 'low0', label: 'Lowest 0', short: 'L0' },
          { value: 'high0', label: 'Highest 0', short: 'H0' }
        ],
        defaultValue: 'low1'
      }
    ],
    pins: (p) => {
      const w = Math.max(1, Number(p.width) || 8);
      let ow = 1;
      while ((1 << ow) < w) ow++;
      return [
        { id: 'in', name: 'IN', x: -30, y: 0, role: 'input', bitWidth: w },
        { id: 'present', name: 'FND', x: 30, y: -10, role: 'output', bitWidth: 1 },
        { id: 'index', name: 'IDX', x: 30, y: 10, role: 'output', bitWidth: ow }
      ];
    }
  },

  // ================= FP ARITHMETIC =================
  {
    id: 'fp_const',
    name: 'FP Constant',
    shortName: 'FPC',
    category: 'FP Arithmetic',
    domain: 'digital',
    symbol: 'fp_block',
    width: 50,
    height: 30,
    keywords: ['float', 'constant', 'ieee'],
    params: [FP_WIDTH_SPEC, { key: 'value', label: 'Value', kind: 'number', defaultValue: 1.0 }],
    pins: [{ id: 'out', name: 'OUT', x: 30, y: 0, role: 'output', bitWidth: 'param:fpwidth' }]
  },
  makeBinaryFpOp('fp_add', 'FP Adder', 'F+'),
  makeBinaryFpOp('fp_sub', 'FP Subtractor', 'F-'),
  {
    id: 'fp_mul',
    name: 'FP Multiplier',
    shortName: 'F*',
    category: 'FP Arithmetic',
    domain: 'digital',
    symbol: 'fp_block',
    width: 60,
    height: 60,
    keywords: ['float', 'multiply', 'fma'],
    params: [
      FP_WIDTH_SPEC,
      {
        key: 'multiplyMode',
        label: 'Mode',
        kind: 'choice',
        choices: [
          { value: 'multiply', label: 'A × B', short: 'MUL' },
          { value: 'fusedMultiplyAdd', label: 'A × B + C', short: 'FMA' }
        ],
        defaultValue: 'multiply'
      }
    ],
    pins: (p) => {
      const pins: PinSpec[] = [
        { id: 'a', name: 'A', x: -30, y: -10, role: 'input', bitWidth: Number(p.fpwidth) || 32 },
        { id: 'b', name: 'B', x: -30, y: 10, role: 'input', bitWidth: Number(p.fpwidth) || 32 },
        { id: 'out', name: 'OUT', x: 30, y: -10, role: 'output', bitWidth: Number(p.fpwidth) || 32 },
        { id: 'err', name: 'ERR', x: 30, y: 10, role: 'output', bitWidth: 1 }
      ];
      if (p.multiplyMode === 'fusedMultiplyAdd') {
        pins.push({ id: 'c', name: 'C', x: -30, y: 20, role: 'input', bitWidth: Number(p.fpwidth) || 32 });
      }
      return pins;
    }
  },
  makeBinaryFpOp('fp_div', 'FP Divider', 'F/', [{ id: 'rem', name: 'REM', x: 0, y: 30, role: 'output', bitWidth: 'param:fpwidth' }]),
  makeUnaryFpOp('fp_neg', 'FP Negator', 'F-X'),
  {
    id: 'fp_exp',
    name: 'FP Exponentiator',
    shortName: 'FEXP',
    category: 'FP Arithmetic',
    domain: 'digital',
    symbol: 'fp_block',
    width: 60,
    height: 50,
    keywords: ['float', 'exp', 'pow'],
    params: [
      FP_WIDTH_SPEC,
      {
        key: 'mode',
        label: 'Mode',
        kind: 'choice',
        choices: [
          { value: 'arb', label: 'B^E', short: 'POW' },
          { value: 'exp', label: 'e^E', short: 'EXP' },
          { value: 'expm1', label: 'e^E - 1', short: 'EXPM1' }
        ],
        defaultValue: 'exp'
      }
    ],
    pins: (p) => {
      const fpw = Number(p.fpwidth) || 32;
      const pins: PinSpec[] = [
        { id: 'exp', name: 'E', x: -30, y: -10, role: 'input', bitWidth: fpw },
        { id: 'out', name: 'OUT', x: 30, y: -10, role: 'output', bitWidth: fpw },
        { id: 'err', name: 'ERR', x: 30, y: 10, role: 'output', bitWidth: 1 }
      ];
      if (p.mode === 'arb') pins.push({ id: 'base', name: 'B', x: -30, y: 10, role: 'input', bitWidth: fpw });
      return pins;
    }
  },
  {
    id: 'fp_log',
    name: 'FP Logarithm',
    shortName: 'FLOG',
    category: 'FP Arithmetic',
    domain: 'digital',
    symbol: 'fp_block',
    width: 60,
    height: 50,
    keywords: ['float', 'log', 'ln'],
    params: [
      FP_WIDTH_SPEC,
      {
        key: 'mode',
        label: 'Mode',
        kind: 'choice',
        choices: [
          { value: 'logxy', label: 'log_B(X)', short: 'LOGXY' },
          { value: 'log', label: 'ln(X)', short: 'LN' },
          { value: 'log10', label: 'log10(X)', short: 'LOG10' },
          { value: 'log1p', label: 'ln(1+X)', short: 'LOG1P' }
        ],
        defaultValue: 'log'
      }
    ],
    pins: (p) => {
      const fpw = Number(p.fpwidth) || 32;
      const pins: PinSpec[] = [
        { id: 'in', name: 'X', x: -30, y: -10, role: 'input', bitWidth: fpw },
        { id: 'out', name: 'OUT', x: 30, y: -10, role: 'output', bitWidth: fpw },
        { id: 'err', name: 'ERR', x: 30, y: 10, role: 'output', bitWidth: 1 }
      ];
      if (p.mode === 'logxy') pins.push({ id: 'base', name: 'B', x: -30, y: 10, role: 'input', bitWidth: fpw });
      return pins;
    }
  },
  makeUnaryFpOp('fp_sqrt', 'FP Square Root', 'F√'),
  makeUnaryFpOp('fp_abs', 'FP Absolute', 'F|X|'),
  {
    id: 'fp_cmp',
    name: 'FP Comparator',
    shortName: 'FCMP',
    category: 'FP Arithmetic',
    domain: 'digital',
    symbol: 'fp_block',
    width: 50,
    height: 50,
    keywords: ['float', 'compare'],
    params: [FP_WIDTH_SPEC],
    pins: [
      { id: 'a', name: 'A', x: -30, y: -10, role: 'input', bitWidth: 'param:fpwidth' },
      { id: 'b', name: 'B', x: -30, y: 10, role: 'input', bitWidth: 'param:fpwidth' },
      { id: 'gt', name: '>', x: 30, y: -20, role: 'output', bitWidth: 1 },
      { id: 'eq', name: '=', x: 30, y: -10, role: 'output', bitWidth: 1 },
      { id: 'lt', name: '<', x: 30, y: 0, role: 'output', bitWidth: 1 },
      { id: 'err', name: 'ERR', x: 30, y: 20, role: 'output', bitWidth: 1 }
    ]
  },
  {
    id: 'fp_minmax',
    name: 'FP Min / Max',
    shortName: 'FMM',
    category: 'FP Arithmetic',
    domain: 'digital',
    symbol: 'fp_block',
    width: 60,
    height: 60,
    keywords: ['float', 'min', 'max'],
    params: [FP_WIDTH_SPEC],
    pins: [
      { id: 'a', name: 'A', x: -30, y: -10, role: 'input', bitWidth: 'param:fpwidth' },
      { id: 'b', name: 'B', x: -30, y: 10, role: 'input', bitWidth: 'param:fpwidth' },
      { id: 'min', name: 'MIN', x: 30, y: -10, role: 'output', bitWidth: 'param:fpwidth' },
      { id: 'max', name: 'MAX', x: 30, y: 10, role: 'output', bitWidth: 'param:fpwidth' },
      { id: 'err', name: 'ERR', x: 0, y: 30, role: 'output', bitWidth: 1 }
    ]
  },
  makeUnaryFpOp('fp_round', 'FP Round', 'FRND', [
    {
      key: 'mode',
      label: 'Round',
      kind: 'choice',
      choices: [
        { value: 'round', label: 'Nearest', short: 'RND' },
        { value: 'rint', label: 'Ties to even', short: 'EVEN' },
        { value: 'ceil', label: 'Ceiling', short: 'CEIL' },
        { value: 'floor', label: 'Floor', short: 'FLR' },
        { value: 'truncate', label: 'Truncate', short: 'TRC' }
      ],
      defaultValue: 'round'
    }
  ]),
  {
    id: 'fp_trig',
    name: 'FP Trigonometry',
    shortName: 'FTRG',
    category: 'FP Arithmetic',
    domain: 'digital',
    symbol: 'fp_block',
    width: 60,
    height: 60,
    keywords: ['float', 'sin', 'cos', 'tan'],
    params: [
      FP_WIDTH_SPEC,
      {
        key: 'type',
        label: 'Family',
        kind: 'choice',
        choices: [
          { value: 'trig', label: 'sin/tan/cos', short: 'TRIG' },
          { value: 'arc', label: 'asin/atan/acos', short: 'ARC' },
          { value: 'hyp', label: 'sinh/tanh/cosh', short: 'HYP' }
        ],
        defaultValue: 'trig'
      }
    ],
    pins: [
      { id: 'in', name: 'X', x: -30, y: 0, role: 'input', bitWidth: 'param:fpwidth' },
      { id: 'sin', name: 'SIN', x: 30, y: -20, role: 'output', bitWidth: 'param:fpwidth' },
      { id: 'tan', name: 'TAN', x: 30, y: -10, role: 'output', bitWidth: 'param:fpwidth' },
      { id: 'cos', name: 'COS', x: 30, y: 0, role: 'output', bitWidth: 'param:fpwidth' },
      { id: 'err', name: 'ERR', x: 30, y: 20, role: 'output', bitWidth: 1 }
    ]
  },
  {
    id: 'fp_class',
    name: 'FP Classificator',
    shortName: 'FCLS',
    category: 'FP Arithmetic',
    domain: 'digital',
    symbol: 'fp_block',
    width: 60,
    height: 70,
    keywords: ['float', 'nan', 'inf', 'classify'],
    params: [FP_WIDTH_SPEC],
    pins: [
      { id: 'in', name: 'IN', x: -30, y: 0, role: 'input', bitWidth: 'param:fpwidth' },
      { id: 'negative', name: 'NEG', x: 30, y: -30, role: 'output', bitWidth: 1 },
      { id: 'zero', name: '0', x: 30, y: -20, role: 'output', bitWidth: 1 },
      { id: 'subnormal', name: 'SUB', x: 30, y: -10, role: 'output', bitWidth: 1 },
      { id: 'normal', name: 'NRM', x: 30, y: 0, role: 'output', bitWidth: 1 },
      { id: 'infinite', name: 'INF', x: 30, y: 10, role: 'output', bitWidth: 1 },
      { id: 'quiet_nan', name: 'NAN', x: 30, y: 20, role: 'output', bitWidth: 1 }
    ]
  },
  {
    id: 'fp_to_fp',
    name: 'FP to FP Converter',
    shortName: 'F2F',
    category: 'FP Arithmetic',
    domain: 'digital',
    symbol: 'fp_block',
    width: 60,
    height: 40,
    keywords: ['float', 'convert', 'precision'],
    params: [
      { ...FP_WIDTH_SPEC, key: 'fpwidthin', label: 'In FP width', defaultValue: 32 },
      { ...FP_WIDTH_SPEC, key: 'fpwidthout', label: 'Out FP width', defaultValue: 64 }
    ],
    pins: [
      { id: 'in', name: 'IN', x: -30, y: 0, role: 'input', bitWidth: 'param:fpwidthin' },
      { id: 'out', name: 'OUT', x: 30, y: -10, role: 'output', bitWidth: 'param:fpwidthout' },
      { id: 'err', name: 'ERR', x: 30, y: 10, role: 'output', bitWidth: 1 }
    ]
  },
  {
    id: 'fp_to_int',
    name: 'FP to Int Converter',
    shortName: 'F2I',
    category: 'FP Arithmetic',
    domain: 'digital',
    symbol: 'fp_block',
    width: 60,
    height: 40,
    keywords: ['float', 'int', 'convert'],
    params: [
      { ...BIT_WIDTH_SPEC, defaultValue: 8 },
      FP_WIDTH_SPEC,
      {
        key: 'mode',
        label: 'Round',
        kind: 'choice',
        choices: [
          { value: 'round', label: 'Nearest', short: 'RND' },
          { value: 'truncate', label: 'Truncate', short: 'TRC' }
        ],
        defaultValue: 'round'
      }
    ],
    pins: [
      { id: 'in', name: 'IN', x: -30, y: 0, role: 'input', bitWidth: 'param:fpwidth' },
      { id: 'out', name: 'INT', x: 30, y: -10, role: 'output', bitWidth: 'param:width' },
      { id: 'err', name: 'ERR', x: 30, y: 10, role: 'output', bitWidth: 1 }
    ]
  },
  {
    id: 'int_to_fp',
    name: 'Int to FP Converter',
    shortName: 'I2F',
    category: 'FP Arithmetic',
    domain: 'digital',
    symbol: 'fp_block',
    width: 60,
    height: 40,
    keywords: ['int', 'float', 'convert'],
    params: [{ ...BIT_WIDTH_SPEC, defaultValue: 8 }, FP_WIDTH_SPEC, ARITH_SIGN_MODE],
    pins: [
      { id: 'in', name: 'INT', x: -30, y: 0, role: 'input', bitWidth: 'param:width' },
      { id: 'out', name: 'FP', x: 30, y: -10, role: 'output', bitWidth: 'param:fpwidth' },
      { id: 'err', name: 'ERR', x: 30, y: 10, role: 'output', bitWidth: 1 }
    ]
  },

  // ================= MEMORY & SEQUENTIAL =================
  {
    id: 'dff',
    name: 'D Flip-Flop',
    shortName: 'DFF',
    category: 'Memory & Sequential',
    domain: 'digital',
    symbol: 'dff',
    width: 60,
    height: 60,
    keywords: ['flipflop', 'latch', 'd', 'sequential'],
    params: [TRIGGER_SPEC],
    pins: [
      { id: 'd', name: 'D', x: -30, y: -10, role: 'input', bitWidth: 1 },
      { id: 'clk', name: 'CLK', x: -30, y: 10, role: 'input', bitWidth: 1 },
      { id: 'q', name: 'Q', x: 30, y: -10, role: 'output', bitWidth: 1 },
      { id: 'nq', name: '!Q', x: 30, y: 10, role: 'output', bitWidth: 1 },
      { id: 'pre', name: 'PRE', x: 0, y: -30, role: 'input', bitWidth: 1 },
      { id: 'clr', name: 'CLR', x: 0, y: 30, role: 'input', bitWidth: 1 }
    ]
  },
  {
    id: 'tff',
    name: 'T Flip-Flop',
    shortName: 'TFF',
    category: 'Memory & Sequential',
    domain: 'digital',
    symbol: 'tff',
    width: 60,
    height: 60,
    keywords: ['flipflop', 'toggle', 't'],
    params: [EDGE_TRIGGER_SPEC],
    pins: [
      { id: 't', name: 'T', x: -30, y: -10, role: 'input', bitWidth: 1 },
      { id: 'clk', name: 'CLK', x: -30, y: 10, role: 'input', bitWidth: 1 },
      { id: 'q', name: 'Q', x: 30, y: -10, role: 'output', bitWidth: 1 },
      { id: 'nq', name: '!Q', x: 30, y: 10, role: 'output', bitWidth: 1 },
      { id: 'pre', name: 'PRE', x: 0, y: -30, role: 'input', bitWidth: 1 },
      { id: 'clr', name: 'CLR', x: 0, y: 30, role: 'input', bitWidth: 1 }
    ]
  },
  {
    id: 'jkff',
    name: 'J-K Flip-Flop',
    shortName: 'JKFF',
    category: 'Memory & Sequential',
    domain: 'digital',
    symbol: 'jkff',
    width: 60,
    height: 60,
    keywords: ['flipflop', 'jk'],
    params: [EDGE_TRIGGER_SPEC],
    pins: [
      { id: 'j', name: 'J', x: -30, y: -10, role: 'input', bitWidth: 1 },
      { id: 'clk', name: 'CLK', x: -30, y: 0, role: 'input', bitWidth: 1 },
      { id: 'k', name: 'K', x: -30, y: 10, role: 'input', bitWidth: 1 },
      { id: 'q', name: 'Q', x: 30, y: -10, role: 'output', bitWidth: 1 },
      { id: 'nq', name: '!Q', x: 30, y: 10, role: 'output', bitWidth: 1 },
      { id: 'pre', name: 'PRE', x: 0, y: -30, role: 'input', bitWidth: 1 },
      { id: 'clr', name: 'CLR', x: 0, y: 30, role: 'input', bitWidth: 1 }
    ]
  },
  {
    id: 'srff',
    name: 'S-R Flip-Flop',
    shortName: 'SRFF',
    category: 'Memory & Sequential',
    domain: 'digital',
    symbol: 'srff',
    width: 60,
    height: 60,
    keywords: ['flipflop', 'sr', 'set', 'reset'],
    params: [TRIGGER_SPEC],
    pins: [
      { id: 's', name: 'S', x: -30, y: -10, role: 'input', bitWidth: 1 },
      { id: 'clk', name: 'CLK', x: -30, y: 0, role: 'input', bitWidth: 1 },
      { id: 'r', name: 'R', x: -30, y: 10, role: 'input', bitWidth: 1 },
      { id: 'q', name: 'Q', x: 30, y: -10, role: 'output', bitWidth: 1 },
      { id: 'nq', name: '!Q', x: 30, y: 10, role: 'output', bitWidth: 1 },
      { id: 'pre', name: 'PRE', x: 0, y: -30, role: 'input', bitWidth: 1 },
      { id: 'clr', name: 'CLR', x: 0, y: 30, role: 'input', bitWidth: 1 }
    ]
  },
  {
    id: 'register',
    name: 'Register',
    shortName: 'REG',
    category: 'Memory & Sequential',
    domain: 'digital',
    symbol: 'register',
    width: 60,
    height: 60,
    keywords: ['register', 'latch', 'storage'],
    params: [{ ...BIT_WIDTH_SPEC, defaultValue: 8 }, TRIGGER_SPEC],
    pins: [
      { id: 'in', name: 'D', x: -30, y: -10, role: 'input', bitWidth: 'param:width' },
      { id: 'en', name: 'EN', x: -30, y: 10, role: 'input', bitWidth: 1 },
      { id: 'clk', name: 'CK', x: -10, y: 30, role: 'input', bitWidth: 1 },
      { id: 'clr', name: 'CLR', x: 10, y: 30, role: 'input', bitWidth: 1 },
      { id: 'out', name: 'Q', x: 30, y: 0, role: 'output', bitWidth: 'param:width' }
    ]
  },
  {
    id: 'counter',
    name: 'Counter',
    shortName: 'CNT',
    category: 'Memory & Sequential',
    domain: 'digital',
    symbol: 'counter',
    width: 60,
    height: 80,
    keywords: ['counter', 'up', 'down', 'modulo'],
    params: [
      { ...BIT_WIDTH_SPEC, defaultValue: 4 },
      { key: 'max', label: 'Max value', kind: 'hex', defaultValue: 'F' },
      {
        key: 'ongoal',
        label: 'At goal',
        kind: 'choice',
        choices: [
          { value: 'wrap', label: 'Wrap around', short: 'WRAP' },
          { value: 'stay', label: 'Stay at value', short: 'STAY' },
          { value: 'continue', label: 'Continue counting', short: 'CONT' },
          { value: 'load', label: 'Load input', short: 'LOAD' }
        ],
        defaultValue: 'wrap'
      },
      EDGE_TRIGGER_SPEC
    ],
    pins: [
      { id: 'in', name: 'D', x: -30, y: -20, role: 'input', bitWidth: 'param:width' },
      { id: 'ld', name: 'LD', x: -30, y: 0, role: 'input', bitWidth: 1 },
      { id: 'ud', name: 'U/D', x: -30, y: 20, role: 'input', bitWidth: 1 },
      { id: 'clk', name: 'CK', x: -10, y: 40, role: 'input', bitWidth: 1 },
      { id: 'en', name: 'EN', x: -10, y: -40, role: 'input', bitWidth: 1 },
      { id: 'clr', name: 'CLR', x: 10, y: 40, role: 'input', bitWidth: 1 },
      { id: 'out', name: 'Q', x: 30, y: -10, role: 'output', bitWidth: 'param:width' },
      { id: 'carry', name: 'OVF', x: 30, y: 10, role: 'output', bitWidth: 1 }
    ]
  },
  {
    id: 'shift_register',
    name: 'Shift Register',
    shortName: 'SHRG',
    category: 'Memory & Sequential',
    domain: 'digital',
    symbol: 'shift_register',
    width: 80,
    height: 60,
    keywords: ['shift', 'register', 'sipo', 'piso'],
    params: [
      { ...BIT_WIDTH_SPEC, defaultValue: 1 },
      { key: 'length', label: 'Stages', kind: 'number', min: 1, max: 16, defaultValue: 8 },
      { key: 'parallel', label: 'Parallel stages', kind: 'boolean', defaultValue: true },
      EDGE_TRIGGER_SPEC
    ],
    pins: (p) => {
      const len = Math.max(1, Math.min(16, Number(p.length) || 8));
      const pins: PinSpec[] = [
        { id: 'in', name: 'IN', x: -40, y: 0, role: 'input', bitWidth: 'param:width' },
        { id: 'sh', name: 'SH', x: -40, y: -20, role: 'input', bitWidth: 1 },
        { id: 'clk', name: 'CK', x: -40, y: 20, role: 'input', bitWidth: 1 },
        { id: 'clr', name: 'CLR', x: 0, y: 30, role: 'input', bitWidth: 1 },
        { id: 'out', name: 'OUT', x: 40, y: 0, role: 'output', bitWidth: 'param:width' }
      ];
      if (p.parallel !== false) {
        pins.push({ id: 'ld', name: 'LD', x: -20, y: 30, role: 'input', bitWidth: 1 });
        for (let i = 0; i < Math.min(8, len); i++) {
          const px = -30 + i * 10;
          pins.push(
            { id: `in${i}`, name: `D${i}`, x: px, y: -30, role: 'input', bitWidth: 'param:width' },
            { id: `out${i}`, name: `Q${i}`, x: px, y: 30, role: 'output', bitWidth: 'param:width' }
          );
        }
      }
      return pins;
    }
  },
  {
    id: 'random',
    name: 'Random Generator',
    shortName: 'RNG',
    category: 'Memory & Sequential',
    domain: 'digital',
    symbol: 'random',
    width: 60,
    height: 60,
    keywords: ['random', 'prng', 'xoshiro'],
    params: [
      { ...BIT_WIDTH_SPEC, defaultValue: 8 },
      { key: 'seed', label: 'Seed', kind: 'number', min: 0, max: 65535, defaultValue: 0 },
      EDGE_TRIGGER_SPEC
    ],
    pins: [
      { id: 'nxt', name: 'EN', x: -30, y: -10, role: 'input', bitWidth: 1 },
      { id: 'clk', name: 'CK', x: -30, y: 10, role: 'input', bitWidth: 1 },
      { id: 'rst', name: 'RST', x: 0, y: 30, role: 'input', bitWidth: 1 },
      { id: 'out', name: 'OUT', x: 30, y: 0, role: 'output', bitWidth: 'param:width' }
    ]
  },
  {
    id: 'ram',
    name: 'RAM',
    shortName: 'RAM',
    category: 'Memory & Sequential',
    domain: 'digital',
    symbol: 'ram',
    width: 80,
    height: 80,
    keywords: ['ram', 'memory', 'sram'],
    params: [
      { key: 'addrWidth', label: 'Addr bits', kind: 'number', min: 2, max: 24, defaultValue: 8 },
      { key: 'dataWidth', label: 'Data bits', kind: 'bitwidth', min: 1, max: 64, defaultValue: 8 },
      { key: 'asyncread', label: 'Async read', kind: 'boolean', defaultValue: true },
      EDGE_TRIGGER_SPEC,
      { key: 'contents', label: 'Contents (hex)', kind: 'text', defaultValue: '' }
    ],
    pins: [
      { id: 'addr', name: 'A', x: -40, y: -20, role: 'input', bitWidth: 'param:addrWidth' },
      { id: 'din', name: 'DIN', x: -40, y: 0, role: 'input', bitWidth: 'param:dataWidth' },
      { id: 'we', name: 'WE', x: -40, y: 20, role: 'input', bitWidth: 1 },
      { id: 'oe', name: 'OE', x: -20, y: 40, role: 'input', bitWidth: 1 },
      { id: 'clk', name: 'CK', x: 0, y: 40, role: 'input', bitWidth: 1 },
      { id: 'clr', name: 'CLR', x: 20, y: 40, role: 'input', bitWidth: 1 },
      { id: 'dout', name: 'D', x: 40, y: 0, role: 'output', bitWidth: 'param:dataWidth' }
    ]
  },
  {
    id: 'dual_ram',
    name: 'Dual Port RAM',
    shortName: 'DRAM',
    category: 'Memory & Sequential',
    domain: 'digital',
    symbol: 'dual_ram',
    width: 100,
    height: 100,
    keywords: ['ram', 'dual port', 'vram', 'memory'],
    params: [
      { key: 'addrWidth', label: 'Addr bits', kind: 'number', min: 2, max: 24, defaultValue: 8 },
      { key: 'dataWidth', label: 'Data bits', kind: 'bitwidth', min: 1, max: 64, defaultValue: 8 },
      { key: 'asyncread', label: 'Async read', kind: 'boolean', defaultValue: true },
      EDGE_TRIGGER_SPEC,
      { key: 'contents', label: 'Contents (hex)', kind: 'text', defaultValue: '' }
    ],
    pins: [
      { id: 'addrA', name: 'AA', x: -50, y: -40, role: 'input', bitWidth: 'param:addrWidth' },
      { id: 'dinA', name: 'DA', x: -50, y: -20, role: 'input', bitWidth: 'param:dataWidth' },
      { id: 'weA', name: 'WEA', x: -50, y: -10, role: 'input', bitWidth: 1 },
      { id: 'oeA', name: 'OEA', x: -50, y: 0, role: 'input', bitWidth: 1 },
      { id: 'clkA', name: 'CKA', x: -50, y: 10, role: 'input', bitWidth: 1 },
      { id: 'addrB', name: 'AB', x: -50, y: 30, role: 'input', bitWidth: 'param:addrWidth' },
      { id: 'dinB', name: 'DB', x: -50, y: 40, role: 'input', bitWidth: 'param:dataWidth' },
      { id: 'weB', name: 'WEB', x: -30, y: 50, role: 'input', bitWidth: 1 },
      { id: 'oeB', name: 'OEB', x: -10, y: 50, role: 'input', bitWidth: 1 },
      { id: 'clkB', name: 'CKB', x: 10, y: 50, role: 'input', bitWidth: 1 },
      { id: 'clr', name: 'CLR', x: 30, y: 50, role: 'input', bitWidth: 1 },
      { id: 'doutA', name: 'QA', x: 50, y: -20, role: 'output', bitWidth: 'param:dataWidth' },
      { id: 'doutB', name: 'QB', x: 50, y: 20, role: 'output', bitWidth: 'param:dataWidth' }
    ]
  },
  {
    id: 'rom',
    name: 'ROM',
    shortName: 'ROM',
    category: 'Memory & Sequential',
    domain: 'digital',
    symbol: 'rom',
    width: 80,
    height: 60,
    keywords: ['rom', 'lookup', 'program', 'memory'],
    params: [
      { key: 'addrWidth', label: 'Addr bits', kind: 'number', min: 2, max: 24, defaultValue: 8 },
      { key: 'dataWidth', label: 'Data bits', kind: 'bitwidth', min: 1, max: 64, defaultValue: 8 },
      { key: 'contents', label: 'Contents (hex)', kind: 'text', defaultValue: '' }
    ],
    pins: [
      { id: 'addr', name: 'A', x: -40, y: 0, role: 'input', bitWidth: 'param:addrWidth' },
      { id: 'dout', name: 'D', x: 40, y: 0, role: 'output', bitWidth: 'param:dataWidth' }
    ]
  },

  // ================= I/O & LIGHTS =================
  {
    id: 'digital_button',
    name: 'Push Button',
    shortName: 'BTN',
    category: 'I/O & Lights',
    domain: 'digital',
    symbol: 'digital_button',
    width: 30,
    height: 30,
    keywords: ['button', 'momentary', 'poke'],
    params: [
      { key: 'pressed', label: 'Pressed', kind: 'boolean', defaultValue: false },
      {
        key: 'press',
        label: 'Mode',
        kind: 'choice',
        choices: [
          { value: 'active', label: 'Active high', short: '1' },
          { value: 'passive', label: 'Active low', short: '0' }
        ],
        defaultValue: 'active'
      }
    ],
    pins: [{ id: 'out', name: 'OUT', x: 20, y: 0, role: 'output', bitWidth: 1 }]
  },
  {
    id: 'dip_switch',
    name: 'DIP Switch',
    shortName: 'DIP',
    category: 'I/O & Lights',
    domain: 'digital',
    symbol: 'dip_switch',
    width: 80,
    height: 40,
    keywords: ['dip', 'switch', 'bank'],
    params: [
      { key: 'number', label: 'Switches', kind: 'number', min: 1, max: 16, defaultValue: 8 },
      { key: 'positions', label: 'State (hex)', kind: 'hex', defaultValue: '0' }
    ],
    pins: (p) => {
      const n = Math.max(1, Math.min(16, Number(p.number) || 8));
      const startX = -Math.floor((n - 1) / 2) * 10;
      return Array.from({ length: n }, (_, i) => ({
        id: `out${i}`,
        name: `${i}`,
        x: startX + i * 10,
        y: 20,
        role: 'output' as const,
        bitWidth: 1
      }));
    }
  },
  {
    id: 'digital_switch',
    name: 'Bus Switch',
    shortName: 'DSW',
    category: 'I/O & Lights',
    domain: 'digital',
    symbol: 'digital_switch',
    width: 40,
    height: 30,
    keywords: ['switch', 'spst', 'bus'],
    params: [BIT_WIDTH_SPEC, { key: 'closed', label: 'Closed', kind: 'boolean', defaultValue: true }],
    pins: [
      { id: 'in', name: 'IN', x: -20, y: 0, role: 'input', bitWidth: 'param:width' },
      { id: 'out', name: 'OUT', x: 20, y: 0, role: 'output', bitWidth: 'param:width' }
    ]
  },
  {
    id: 'two_way_switch',
    name: 'Two-Way Switch',
    shortName: '2WAY',
    category: 'I/O & Lights',
    domain: 'digital',
    symbol: 'two_way_switch',
    width: 40,
    height: 40,
    keywords: ['spdt', 'two way', 'mux'],
    params: [
      BIT_WIDTH_SPEC,
      {
        key: 'mode',
        label: 'Direction',
        kind: 'choice',
        choices: [
          { value: '1in2out', label: '1 in → 2 out', short: '1→2' },
          { value: '2in1out', label: '2 in → 1 out', short: '2→1' }
        ],
        defaultValue: '1in2out'
      },
      {
        key: 'position',
        label: 'Position',
        kind: 'choice',
        choices: [
          { value: 0, label: 'Upper', short: 'A' },
          { value: 1, label: 'Lower', short: 'B' }
        ],
        defaultValue: 0
      }
    ],
    pins: (p) =>
      p.mode === '2in1out'
        ? [
            { id: 'in0', name: 'A', x: -20, y: -10, role: 'input', bitWidth: 'param:width' },
            { id: 'in1', name: 'B', x: -20, y: 10, role: 'input', bitWidth: 'param:width' },
            { id: 'out', name: 'Y', x: 20, y: 0, role: 'output', bitWidth: 'param:width' }
          ]
        : [
            { id: 'in', name: 'COM', x: -20, y: 0, role: 'input', bitWidth: 'param:width' },
            { id: 'out0', name: 'A', x: 20, y: -10, role: 'output', bitWidth: 'param:width' },
            { id: 'out1', name: 'B', x: 20, y: 10, role: 'output', bitWidth: 'param:width' }
          ]
  },
  {
    id: 'digital_slider',
    name: 'Slider',
    shortName: 'SLD',
    category: 'I/O & Lights',
    domain: 'digital',
    symbol: 'digital_slider',
    width: 80,
    height: 30,
    keywords: ['slider', 'analog', 'value'],
    params: [
      { key: 'width', label: 'Bit width', kind: 'bitwidth', min: 1, max: 8, defaultValue: 8 },
      { key: 'value', label: 'Value', kind: 'number', min: 0, max: 255, defaultValue: 128 }
    ],
    pins: [{ id: 'out', name: 'OUT', x: 40, y: 0, role: 'output', bitWidth: 'param:width' }]
  },
  {
    id: 'joystick',
    name: 'Joystick',
    shortName: 'JOY',
    category: 'I/O & Lights',
    domain: 'digital',
    symbol: 'joystick',
    width: 40,
    height: 40,
    keywords: ['joystick', 'xy', 'gamepad'],
    params: [
      { key: 'bits', label: 'Bits/axis', kind: 'number', min: 2, max: 5, defaultValue: 4 },
      { key: 'x', label: 'X pos', kind: 'number', min: 1, max: 31, defaultValue: 8 },
      { key: 'y', label: 'Y pos', kind: 'number', min: 1, max: 31, defaultValue: 8 }
    ],
    pins: [
      { id: 'x', name: 'X', x: 20, y: -10, role: 'output', bitWidth: 'param:bits' },
      { id: 'y', name: 'Y', x: 20, y: 10, role: 'output', bitWidth: 'param:bits' }
    ]
  },
  {
    id: 'keyboard',
    name: 'Keyboard',
    shortName: 'KBD',
    category: 'I/O & Lights',
    domain: 'digital',
    symbol: 'keyboard',
    width: 80,
    height: 40,
    keywords: ['keyboard', 'ascii', 'input'],
    params: [
      { key: 'buflen', label: 'Buffer size', kind: 'number', min: 1, max: 256, defaultValue: 32 },
      EDGE_TRIGGER_SPEC,
      { key: 'buffer', label: 'Text buffer', kind: 'text', defaultValue: '' }
    ],
    pins: [
      { id: 'clk', name: 'CK', x: -40, y: -10, role: 'input', bitWidth: 1 },
      { id: 're', name: 'RE', x: -40, y: 0, role: 'input', bitWidth: 1 },
      { id: 'clr', name: 'CLR', x: -40, y: 10, role: 'input', bitWidth: 1 },
      { id: 'out', name: 'ASC', x: 40, y: -10, role: 'output', bitWidth: 7 },
      { id: 'avl', name: 'AVL', x: 40, y: 10, role: 'output', bitWidth: 1 }
    ]
  },
  {
    id: 'digital_led',
    name: 'Digital LED',
    shortName: 'LED',
    category: 'I/O & Lights',
    domain: 'digital',
    symbol: 'digital_led',
    width: 30,
    height: 30,
    keywords: ['led', 'light', 'indicator', 'glow'],
    params: [
      { key: 'wavelength', label: 'Color', kind: 'wavelength', unit: 'nm', min: 400, max: 700, defaultValue: 520 },
      { key: 'active', label: 'Active high', kind: 'boolean', defaultValue: true }
    ],
    pins: [{ id: 'in', name: 'IN', x: -20, y: 0, role: 'input', bitWidth: 1 }]
  },
  {
    id: 'two_pin_led',
    name: '2-Pin LED',
    shortName: '2LED',
    category: 'I/O & Lights',
    domain: 'digital',
    symbol: 'two_pin_led',
    width: 30,
    height: 30,
    keywords: ['led', 'bipolar', 'anode', 'cathode'],
    params: [{ key: 'bipolar', label: 'Bipolar', kind: 'boolean', defaultValue: false }],
    pins: [
      { id: 'anode', name: 'A', x: -20, y: 0, role: 'input', bitWidth: 1 },
      { id: 'cathode', name: 'K', x: 20, y: 0, role: 'input', bitWidth: 1 }
    ]
  },
  {
    id: 'rgb_led',
    name: 'RGB LED',
    shortName: 'RGB',
    category: 'I/O & Lights',
    domain: 'digital',
    symbol: 'rgb_led',
    width: 30,
    height: 40,
    keywords: ['rgb', 'led', 'color'],
    params: [{ key: 'active', label: 'Active high', kind: 'boolean', defaultValue: true }],
    pins: [
      { id: 'r', name: 'R', x: -20, y: -10, role: 'input', bitWidth: 1 },
      { id: 'g', name: 'G', x: -20, y: 0, role: 'input', bitWidth: 1 },
      { id: 'b', name: 'B', x: -20, y: 10, role: 'input', bitWidth: 1 }
    ]
  },
  {
    id: 'led_bar',
    name: 'LED Bar',
    shortName: 'BAR',
    category: 'I/O & Lights',
    domain: 'digital',
    symbol: 'led_bar',
    width: 80,
    height: 40,
    keywords: ['bargraph', 'led', 'meter'],
    params: [
      {
        key: 'inputtype',
        label: 'Input',
        kind: 'choice',
        choices: [
          { value: 'column', label: 'Separate pins', short: 'PINS' },
          { value: 'row', label: 'Bus', short: 'BUS' }
        ],
        defaultValue: 'column'
      },
      { key: 'matrixcols', label: 'LEDs', kind: 'number', min: 1, max: 16, defaultValue: 8 },
      { key: 'wavelength', label: 'Color', kind: 'wavelength', unit: 'nm', min: 400, max: 700, defaultValue: 530 }
    ],
    pins: (p) => {
      const cols = Math.max(1, Math.min(16, Number(p.matrixcols) || 8));
      if (p.inputtype === 'row') {
        return [{ id: 'in', name: 'BUS', x: -40, y: 0, role: 'input', bitWidth: cols }];
      }
      const startX = -Math.floor((cols - 1) / 2) * 10;
      return Array.from({ length: cols }, (_, i) => ({
        id: `in${i}`,
        name: `${i}`,
        x: startX + i * 10,
        y: 20,
        role: 'input' as const,
        bitWidth: 1
      }));
    }
  },
  {
    id: 'seven_seg',
    name: '7-Segment Display',
    shortName: '7SEG',
    category: 'I/O & Lights',
    domain: 'digital',
    symbol: 'seven_seg',
    width: 50,
    height: 70,
    keywords: ['7seg', 'display', 'digits', 'light'],
    params: [
      { key: 'wavelength', label: 'Color', kind: 'wavelength', unit: 'nm', min: 400, max: 700, defaultValue: 640 },
      { key: 'active', label: 'Active high', kind: 'boolean', defaultValue: true },
      { key: 'decimalPoint', label: 'Decimal point', kind: 'boolean', defaultValue: true },
      {
        key: 'inputmode',
        label: 'Wiring',
        kind: 'choice',
        choices: [
          { value: 'separate', label: '8 pins', short: 'PINS' },
          { value: 'bus', label: 'Bus', short: 'BUS' }
        ],
        defaultValue: 'separate'
      }
    ],
    pins: (p) =>
      p.inputmode === 'bus'
        ? [{ id: 'bus', name: 'SEG', x: -30, y: 0, role: 'input', bitWidth: p.decimalPoint === false ? 7 : 8 }]
        : [
            { id: 'a', name: 'A', x: -20, y: -40, role: 'input', bitWidth: 1 },
            { id: 'b', name: 'B', x: -10, y: -40, role: 'input', bitWidth: 1 },
            { id: 'c', name: 'C', x: 0, y: -40, role: 'input', bitWidth: 1 },
            { id: 'd', name: 'D', x: 10, y: -40, role: 'input', bitWidth: 1 },
            { id: 'e', name: 'E', x: -20, y: 40, role: 'input', bitWidth: 1 },
            { id: 'f', name: 'F', x: -10, y: 40, role: 'input', bitWidth: 1 },
            { id: 'g', name: 'G', x: 0, y: 40, role: 'input', bitWidth: 1 },
            ...(p.decimalPoint === false ? [] : [{ id: 'dp', name: 'DP', x: 10, y: 40, role: 'input' as const, bitWidth: 1 }])
          ]
  },
  {
    id: 'hex_digit',
    name: 'Hex Digit Display',
    shortName: 'HEX',
    category: 'I/O & Lights',
    domain: 'digital',
    symbol: 'hex_digit',
    width: 50,
    height: 70,
    keywords: ['hex', 'display', '7seg', 'nibble'],
    params: [
      { key: 'wavelength', label: 'Color', kind: 'wavelength', unit: 'nm', min: 400, max: 700, defaultValue: 640 },
      { key: 'decimalPoint', label: 'Decimal point', kind: 'boolean', defaultValue: true }
    ],
    pins: [
      { id: 'hex', name: 'HEX', x: -10, y: 40, role: 'input', bitWidth: 4 },
      { id: 'dp', name: 'DP', x: 10, y: 40, role: 'input', bitWidth: 1 }
    ]
  },
  {
    id: 'led_matrix',
    name: 'LED Matrix',
    shortName: 'MAT',
    category: 'I/O & Lights',
    domain: 'digital',
    symbol: 'led_matrix',
    width: 70,
    height: 80,
    keywords: ['dot matrix', 'led', 'pixel', 'display'],
    params: [
      {
        key: 'inputtype',
        label: 'Addressing',
        kind: 'choice',
        choices: [
          { value: 'column', label: 'Columns', short: 'COL' },
          { value: 'row', label: 'Rows', short: 'ROW' },
          { value: 'select', label: 'Row+Col Select', short: 'XY' }
        ],
        defaultValue: 'column'
      },
      { key: 'matrixcols', label: 'Columns', kind: 'number', min: 1, max: 16, defaultValue: 5 },
      { key: 'matrixrows', label: 'Rows', kind: 'number', min: 1, max: 16, defaultValue: 7 },
      { key: 'wavelength', label: 'Color', kind: 'wavelength', unit: 'nm', min: 400, max: 700, defaultValue: 520 }
    ],
    pins: (p) => {
      const cols = Math.max(1, Math.min(16, Number(p.matrixcols) || 5));
      const rows = Math.max(1, Math.min(16, Number(p.matrixrows) || 7));
      if (p.inputtype === 'select') {
        return [
          { id: 'cols', name: 'C', x: -10, y: 40, role: 'input', bitWidth: cols },
          { id: 'rows', name: 'R', x: -40, y: 0, role: 'input', bitWidth: rows }
        ];
      }
      if (p.inputtype === 'row') {
        return Array.from({ length: rows }, (_, r) => ({
          id: `row${r}`,
          name: `R${r}`,
          x: -40,
          y: -30 + r * 10,
          role: 'input' as const,
          bitWidth: cols
        }));
      }
      return Array.from({ length: cols }, (_, c) => ({
        id: `col${c}`,
        name: `C${c}`,
        x: -20 + c * 10,
        y: 40,
        role: 'input' as const,
        bitWidth: rows
      }));
    }
  },
  {
    id: 'tty',
    name: 'TTY Terminal',
    shortName: 'TTY',
    category: 'I/O & Lights',
    domain: 'digital',
    symbol: 'tty',
    width: 100,
    height: 60,
    keywords: ['tty', 'terminal', 'screen', 'ascii'],
    params: [
      { key: 'rows', label: 'Rows', kind: 'number', min: 1, max: 48, defaultValue: 8 },
      { key: 'cols', label: 'Cols', kind: 'number', min: 1, max: 120, defaultValue: 32 },
      EDGE_TRIGGER_SPEC
    ],
    pins: [
      { id: 'in', name: 'ASC', x: -50, y: -20, role: 'input', bitWidth: 7 },
      { id: 'we', name: 'WE', x: -50, y: 0, role: 'input', bitWidth: 1 },
      { id: 'clk', name: 'CK', x: -50, y: 20, role: 'input', bitWidth: 1 },
      { id: 'clr', name: 'CLR', x: 0, y: 30, role: 'input', bitWidth: 1 }
    ]
  },
  {
    id: 'matrix_keypad',
    name: 'Matrix Keypad',
    shortName: 'KPAD',
    category: 'I/O & Lights',
    domain: 'digital',
    symbol: 'matrix_keypad',
    width: 60,
    height: 60,
    keywords: ['keypad', '4x4', 'matrix'],
    params: [
      {
        key: 'mode',
        label: 'Mode',
        kind: 'choice',
        choices: [
          { value: 'raw', label: 'Raw matrix', short: 'RAW' },
          { value: 'pmod_kypd', label: 'PmodKYPD pull-up', short: 'PMOD' }
        ],
        defaultValue: 'raw'
      },
      { key: 'pressedKey', label: 'Pressed (r,c)', kind: 'text', defaultValue: '' }
    ],
    pins: [
      ...[0, 1, 2, 3].map((r) => ({ id: `row${r}`, name: `R${r}`, x: -30, y: -20 + r * 10, role: 'input' as const, bitWidth: 1 })),
      ...[0, 1, 2, 3].map((c) => ({ id: `col${c}`, name: `C${c}`, x: -20 + c * 10, y: 30, role: 'output' as const, bitWidth: 1 }))
    ]
  },
  {
    id: 'ne555',
    name: 'NE555 Timer',
    shortName: '555',
    category: 'I/O & Lights',
    domain: 'digital',
    symbol: 'ne555',
    width: 50,
    height: 50,
    keywords: ['555', 'timer', 'astable', 'monostable', 'oscillator'],
    params: [
      {
        key: 'mode',
        label: 'Mode',
        kind: 'choice',
        choices: [
          { value: 'astable', label: 'Astable', short: 'AST' },
          { value: 'monostable', label: 'Monostable', short: 'MONO' }
        ],
        defaultValue: 'astable'
      },
      { key: 'r1', label: 'R1', kind: 'number', unit: 'Ω', min: 100, max: 1e7, defaultValue: 71660 },
      { key: 'c1', label: 'C1', kind: 'number', unit: 'F', min: 1e-9, max: 1, defaultValue: 10e-6 }
    ],
    pins: (p) => [
      ...(p.mode === 'monostable' ? [{ id: 'trig', name: 'TRG', x: -30, y: 0, role: 'input' as const, bitWidth: 1 }] : []),
      { id: 'out', name: 'OUT', x: 30, y: 0, role: 'output', bitWidth: 1 }
    ]
  },
  {
    id: 'buzzer',
    name: 'Buzzer',
    shortName: 'BUZ',
    category: 'I/O & Lights',
    domain: 'digital',
    symbol: 'buzzer',
    width: 40,
    height: 40,
    keywords: ['buzzer', 'speaker', 'audio', 'tone'],
    params: [],
    pins: [
      { id: 'freq', name: 'FRQ', x: -20, y: -10, role: 'input', bitWidth: 14 },
      { id: 'enable', name: 'EN', x: -20, y: 10, role: 'input', bitWidth: 1 }
    ]
  },
  {
    id: 'digital_scope',
    name: 'Digital Oscilloscope',
    shortName: 'DSCP',
    category: 'I/O & Lights',
    domain: 'digital',
    symbol: 'digital_scope',
    width: 90,
    height: 60,
    keywords: ['scope', 'logic analyzer', 'trace'],
    params: [
      { key: 'inputs', label: 'Channels', kind: 'number', min: 1, max: 8, defaultValue: 3 },
      { key: 'nState', label: 'Samples', kind: 'number', min: 4, max: 35, defaultValue: 10 }
    ],
    pins: (p) => {
      const ch = Math.max(1, Math.min(8, Number(p.inputs) || 3));
      const pins: PinSpec[] = [
        { id: 'clk', name: 'CK', x: -50, y: -20, role: 'input', bitWidth: 1 },
        { id: 'en', name: 'EN', x: -30, y: 30, role: 'input', bitWidth: 1 },
        { id: 'clr', name: 'CLR', x: 0, y: 30, role: 'input', bitWidth: 1 }
      ];
      for (let i = 0; i < ch; i++) {
        pins.push({ id: `ch${i}`, name: `C${i}`, x: -50, y: -10 + i * 10, role: 'input', bitWidth: 1 });
      }
      return pins;
    }
  },
  {
    id: 'rgb_video',
    name: 'RGB Video',
    shortName: 'VGA',
    category: 'I/O & Lights',
    domain: 'digital',
    symbol: 'rgb_video',
    width: 80,
    height: 80,
    keywords: ['video', 'rgb', 'display', 'screen'],
    params: [],
    pins: [
      { id: 'rst', name: 'RST', x: -40, y: -30, role: 'input', bitWidth: 1 },
      { id: 'clk', name: 'CK', x: -40, y: -20, role: 'input', bitWidth: 1 },
      { id: 'we', name: 'WE', x: -40, y: -10, role: 'input', bitWidth: 1 },
      { id: 'x', name: 'X', x: -40, y: 10, role: 'input', bitWidth: 7 },
      { id: 'y', name: 'Y', x: -40, y: 20, role: 'input', bitWidth: 7 },
      { id: 'data', name: 'RGB', x: -40, y: 30, role: 'input', bitWidth: 24 }
    ]
  },
  {
    id: 'pla',
    name: 'PLA Array',
    shortName: 'PLA',
    category: 'I/O & Lights',
    domain: 'digital',
    symbol: 'pla',
    width: 60,
    height: 60,
    keywords: ['pla', 'pal', 'programmable', 'rom'],
    params: [
      { key: 'inputs', label: 'Inputs', kind: 'number', min: 1, max: 16, defaultValue: 4 },
      { key: 'outputs', label: 'Outputs', kind: 'number', min: 1, max: 16, defaultValue: 4 },
      { key: 'contents', label: 'Truth rows', kind: 'text', defaultValue: '10xx:0001;01xx:0010' }
    ],
    pins: [
      { id: 'in', name: 'IN', x: -30, y: 0, role: 'input', bitWidth: 'param:inputs' },
      { id: 'cs', name: 'CS', x: 0, y: 30, role: 'input', bitWidth: 1 },
      { id: 'out', name: 'OUT', x: 30, y: 0, role: 'output', bitWidth: 'param:outputs' }
    ]
  },

  // ================= HDL & BFH =================
  {
    id: 'bin_to_bcd',
    name: 'Binary to BCD',
    shortName: 'BCD',
    category: 'HDL & BFH',
    domain: 'digital',
    symbol: 'arith_block',
    width: 60,
    height: 60,
    keywords: ['bcd', 'binary', 'decimal', 'bfh'],
    params: [{ key: 'width', label: 'Bin bits', kind: 'bitwidth', min: 4, max: 13, defaultValue: 9 }],
    pins: (p) => {
      const w = Math.max(4, Math.min(13, Number(p.width) || 9));
      const maxDigits = String((1 << w) - 1).length;
      const pins: PinSpec[] = [{ id: 'in', name: 'BIN', x: -30, y: 0, role: 'input', bitWidth: w }];
      for (let i = 1; i <= maxDigits; i++) {
        pins.push({ id: `d${i}`, name: `D${i}`, x: 30, y: -((maxDigits - 1) * 5) + (i - 1) * 10, role: 'output', bitWidth: 4 });
      }
      return pins;
    }
  },
  {
    id: 'bcd_to_7seg',
    name: 'BCD to 7-Seg Decoder',
    shortName: 'B2S',
    category: 'HDL & BFH',
    domain: 'digital',
    symbol: 'decoder',
    width: 60,
    height: 80,
    keywords: ['bcd', '7seg', 'decoder', 'bfh'],
    params: [],
    pins: [
      { id: 'bcd', name: 'BCD', x: -30, y: 0, role: 'input', bitWidth: 4 },
      ...(['a', 'b', 'c', 'd', 'e', 'f', 'g'] as const).map((s, idx) => ({
        id: s,
        name: s.toUpperCase(),
        x: 30,
        y: -30 + idx * 10,
        role: 'output' as const,
        bitWidth: 1
      }))
    ]
  },
  {
    id: 'blif_circuit',
    name: 'BLIF Module',
    shortName: 'BLIF',
    category: 'HDL & BFH',
    domain: 'digital',
    symbol: 'blif_circuit',
    width: 100,
    height: 60,
    keywords: ['blif', 'hdl', 'netlist', 'verilog'],
    params: [{ key: 'content', label: 'BLIF Source', kind: 'text', defaultValue: DEFAULT_BLIF }],
    pins: (p) => getBlifPins(String(p.content ?? DEFAULT_BLIF))
  },
  {
    id: 'text_note',
    name: 'Text Label',
    shortName: 'TXT',
    category: 'Wiring & Buses',
    domain: 'digital',
    symbol: 'text_note',
    width: 80,
    height: 24,
    keywords: ['text', 'note', 'comment', 'annotation', 'label'],
    params: [
      { key: 'text', label: 'Text', kind: 'text', defaultValue: 'Note' },
      { key: 'fontSize', label: 'Font px', kind: 'number', min: 9, max: 32, defaultValue: 13 }
    ],
    pins: []
  },
  {
    id: 'subcircuit',
    name: 'Subcircuit Block',
    shortName: 'SUB',
    category: 'Wiring & Buses',
    domain: 'digital',
    symbol: 'subcircuit',
    width: 80,
    height: 60,
    keywords: ['subcircuit', 'module', 'block', 'hierarchy'],
    params: [
      { key: 'subcircuitId', label: 'Subcircuit ID', kind: 'text', defaultValue: '' },
      { key: 'pinsJson', label: 'Pins JSON', kind: 'text', defaultValue: '[]' },
      { key: 'appearanceJson', label: 'Appearance', kind: 'text', defaultValue: '[]' }
    ],
    pins: (p) => {
      try {
        const parsed = JSON.parse(String(p.pinsJson ?? '[]'));
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch {
        // Fallback default pins
      }
      return [
        { id: 'in0', name: 'IN', x: -40, y: 0, role: 'input', bitWidth: 1 },
        { id: 'out0', name: 'OUT', x: 40, y: 0, role: 'output', bitWidth: 1 }
      ];
    }
  }
];
