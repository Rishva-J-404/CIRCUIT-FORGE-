import { ComponentCategory, ComponentDef, ParameterSpec, PinSpec } from '@/core/types';

const FACING_CHOICES = [
  { value: 0, label: 'East (0°)', short: 'E' },
  { value: 90, label: 'South (90°)', short: 'S' },
  { value: 180, label: 'West (180°)', short: 'W' },
  { value: 270, label: 'North (270°)', short: 'N' }
];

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

export const COMPONENT_DEFS: ComponentDef[] = [
  // ================= ANALOG SOURCES =================
  {
    id: 'ground',
    name: 'Ground',
    shortName: 'GND',
    category: 'Analog Sources',
    domain: 'analog',
    symbol: 'ground',
    width: 30,
    height: 30,
    symmetricFlip: true,
    keywords: ['gnd', '0v', 'reference', 'earth'],
    params: [],
    pins: [{ id: 'p0', name: 'GND', x: 0, y: -10, role: 'analog' }]
  },
  {
    id: 'dc_source',
    name: 'Voltage Source',
    shortName: 'V',
    category: 'Analog Sources',
    domain: 'mixed',
    symbol: 'dc_source',
    width: 40,
    height: 60,
    keywords: ['dc', 'battery', 'voltage', 'sine', 'pulse', 'square', 'triangle', 'sweep'],
    params: [
      {
        key: 'waveform',
        label: 'Waveform',
        kind: 'choice',
        choices: [
          { value: 'dc', label: 'Constant', short: 'DC' },
          { value: 'sine', label: 'Sine', short: 'SIN' },
          { value: 'pulse', label: 'Pulse', short: 'PLS' },
          { value: 'square', label: 'Square', short: 'SQ' },
          { value: 'triangle', label: 'Triangle', short: 'TRI' },
          { value: 'sweep', label: 'Sweep', short: 'SWP' }
        ],
        defaultValue: 'dc'
      },
      { key: 'dc', label: 'DC voltage', kind: 'number', unit: 'V', min: -1000, max: 1000, defaultValue: 5 },
      {
        key: 'amplitude',
        label: 'Amplitude',
        kind: 'number',
        unit: 'V',
        min: 0,
        max: 1000,
        defaultValue: 5,
        visibleWhen: (p) => p.waveform !== 'dc'
      },
      {
        key: 'frequency',
        label: 'Frequency',
        kind: 'number',
        unit: 'Hz',
        min: 0.01,
        max: 1e8,
        defaultValue: 100,
        visibleWhen: (p) => p.waveform !== 'dc'
      },
      {
        key: 'phase',
        label: 'Phase',
        kind: 'number',
        unit: '°',
        min: -360,
        max: 360,
        defaultValue: 0,
        visibleWhen: (p) => p.waveform === 'sine'
      },
      {
        key: 'duty',
        label: 'Duty cycle',
        kind: 'number',
        unit: '%',
        min: 1,
        max: 99,
        defaultValue: 50,
        visibleWhen: (p) => p.waveform === 'pulse' || p.waveform === 'square'
      }
    ],
    pins: [
      { id: 'pos', name: '+', x: 0, y: -30, role: 'analog' },
      { id: 'neg', name: '-', x: 0, y: 30, role: 'analog' }
    ]
  },
  {
    id: 'current_source',
    name: 'Current Source',
    shortName: 'I',
    category: 'Analog Sources',
    domain: 'analog',
    symbol: 'current_source',
    width: 40,
    height: 60,
    keywords: ['current', 'amps', 'source'],
    params: [{ key: 'current', label: 'Current', kind: 'number', unit: 'A', min: -100, max: 100, defaultValue: 0.01 }],
    pins: [
      { id: 'pos', name: '+', x: 0, y: -30, role: 'analog' },
      { id: 'neg', name: '-', x: 0, y: 30, role: 'analog' }
    ]
  },

  // ================= PASSIVE & REACTIVE =================
  {
    id: 'resistor',
    name: 'Resistor',
    shortName: 'R',
    category: 'Passive & Reactive',
    domain: 'analog',
    symbol: 'resistor',
    width: 60,
    height: 20,
    symmetricFlip: true,
    keywords: ['ohm', 'r', 'load', 'pull'],
    params: [{ key: 'resistance', label: 'Resistance', kind: 'number', unit: 'Ω', min: 1e-3, max: 1e12, defaultValue: 220 }],
    pins: [
      { id: 'a', name: '1', x: -30, y: 0, role: 'analog' },
      { id: 'b', name: '2', x: 30, y: 0, role: 'analog' }
    ]
  },
  {
    id: 'potentiometer',
    name: 'Potentiometer',
    shortName: 'POT',
    category: 'Passive & Reactive',
    domain: 'analog',
    symbol: 'potentiometer',
    width: 60,
    height: 40,
    keywords: ['pot', 'variable', 'divider'],
    params: [
      { key: 'resistance', label: 'Total R', kind: 'number', unit: 'Ω', min: 1, max: 1e9, defaultValue: 10000 },
      { key: 'wiper', label: 'Wiper', kind: 'number', unit: '%', min: 1, max: 99, defaultValue: 50 }
    ],
    pins: [
      { id: 'a', name: '1', x: -30, y: 0, role: 'analog' },
      { id: 'b', name: '2', x: 30, y: 0, role: 'analog' },
      { id: 'w', name: 'W', x: 0, y: 20, role: 'analog' }
    ]
  },
  {
    id: 'capacitor',
    name: 'Capacitor',
    shortName: 'C',
    category: 'Passive & Reactive',
    domain: 'analog',
    symbol: 'capacitor',
    width: 60,
    height: 30,
    symmetricFlip: true,
    keywords: ['cap', 'farad', 'rc', 'filter'],
    params: [{ key: 'capacitance', label: 'Capacitance', kind: 'number', unit: 'F', min: 1e-15, max: 100, defaultValue: 1e-6 }],
    pins: [
      { id: 'a', name: '1', x: -30, y: 0, role: 'analog' },
      { id: 'b', name: '2', x: 30, y: 0, role: 'analog' }
    ]
  },
  {
    id: 'polarized_capacitor',
    name: 'Polarized Capacitor',
    shortName: 'CPOL',
    category: 'Passive & Reactive',
    domain: 'analog',
    symbol: 'polarized_capacitor',
    width: 60,
    height: 30,
    keywords: ['electrolytic', 'cap', 'polarized'],
    params: [{ key: 'capacitance', label: 'Capacitance', kind: 'number', unit: 'F', min: 1e-12, max: 100, defaultValue: 10e-6 }],
    pins: [
      { id: 'a', name: '+', x: -30, y: 0, role: 'analog' },
      { id: 'b', name: '-', x: 30, y: 0, role: 'analog' }
    ]
  },
  {
    id: 'inductor',
    name: 'Inductor',
    shortName: 'L',
    category: 'Passive & Reactive',
    domain: 'analog',
    symbol: 'inductor',
    width: 60,
    height: 20,
    symmetricFlip: true,
    keywords: ['coil', 'henry', 'rl', 'choke'],
    params: [{ key: 'inductance', label: 'Inductance', kind: 'number', unit: 'H', min: 1e-12, max: 1e4, defaultValue: 1e-3 }],
    pins: [
      { id: 'a', name: '1', x: -30, y: 0, role: 'analog' },
      { id: 'b', name: '2', x: 30, y: 0, role: 'analog' }
    ]
  },
  {
    id: 'lamp',
    name: 'Lamp',
    shortName: 'LAMP',
    category: 'Passive & Reactive',
    domain: 'analog',
    symbol: 'lamp',
    width: 40,
    height: 40,
    symmetricFlip: true,
    keywords: ['bulb', 'light', 'incandescent', 'glow'],
    params: [
      { key: 'nominalV', label: 'Nominal V', kind: 'number', unit: 'V', min: 0.5, max: 1000, defaultValue: 5 },
      { key: 'nominalP', label: 'Power', kind: 'number', unit: 'W', min: 0.01, max: 1000, defaultValue: 1 }
    ],
    pins: [
      { id: 'a', name: '1', x: -20, y: 0, role: 'analog' },
      { id: 'b', name: '2', x: 20, y: 0, role: 'analog' }
    ]
  },
  {
    id: 'transformer',
    name: 'Transformer',
    shortName: 'XFMR',
    category: 'Passive & Reactive',
    domain: 'analog',
    symbol: 'transformer',
    width: 60,
    height: 60,
    keywords: ['coil', 'ratio', 'coupled'],
    params: [{ key: 'ratio', label: 'Turns ratio', kind: 'number', unit: '', min: 0.01, max: 100, defaultValue: 1 }],
    pins: [
      { id: 'p1', name: 'P+', x: -30, y: -20, role: 'analog' },
      { id: 'p2', name: 'P-', x: -30, y: 20, role: 'analog' },
      { id: 's1', name: 'S+', x: 30, y: -20, role: 'analog' },
      { id: 's2', name: 'S-', x: 30, y: 20, role: 'analog' }
    ]
  },

  // ================= SWITCHES & RELAYS =================
  {
    id: 'switch_spst',
    name: 'SPST Switch',
    shortName: 'SW',
    category: 'Switches & Relays',
    domain: 'mixed',
    symbol: 'switch_spst',
    width: 60,
    height: 30,
    keywords: ['switch', 'toggle', 'spst'],
    params: [{ key: 'closed', label: 'Closed', kind: 'boolean', defaultValue: false }],
    pins: [
      { id: 'a', name: '1', x: -30, y: 0, role: 'analog' },
      { id: 'b', name: '2', x: 30, y: 0, role: 'analog' }
    ]
  },
  {
    id: 'switch_spdt',
    name: 'SPDT Switch',
    shortName: 'SPDT',
    category: 'Switches & Relays',
    domain: 'mixed',
    symbol: 'switch_spdt',
    width: 60,
    height: 40,
    keywords: ['switch', 'spdt', 'throw'],
    params: [
      {
        key: 'position',
        label: 'Throw',
        kind: 'choice',
        choices: [
          { value: 'a', label: 'Top (A)', short: 'A' },
          { value: 'b', label: 'Bottom (B)', short: 'B' }
        ],
        defaultValue: 'a'
      }
    ],
    pins: [
      { id: 'com', name: 'COM', x: -30, y: 0, role: 'analog' },
      { id: 'no', name: 'A', x: 30, y: -10, role: 'analog' },
      { id: 'nc', name: 'B', x: 30, y: 10, role: 'analog' }
    ]
  },
  {
    id: 'button_no',
    name: 'Pushbutton (NO)',
    shortName: 'BTN',
    category: 'Switches & Relays',
    domain: 'mixed',
    symbol: 'button_no',
    width: 60,
    height: 30,
    keywords: ['button', 'momentary', 'push'],
    params: [{ key: 'closed', label: 'Pressed', kind: 'boolean', defaultValue: false }],
    pins: [
      { id: 'a', name: '1', x: -30, y: 0, role: 'analog' },
      { id: 'b', name: '2', x: 30, y: 0, role: 'analog' }
    ]
  },
  {
    id: 'relay',
    name: 'Relay (SPST)',
    shortName: 'RLY',
    category: 'Switches & Relays',
    domain: 'analog',
    symbol: 'relay',
    width: 60,
    height: 60,
    keywords: ['relay', 'coil', 'solenoid'],
    params: [
      { key: 'von', label: 'Pickup V', kind: 'number', unit: 'V', min: 0.5, max: 100, defaultValue: 3 },
      { key: 'rcoil', label: 'Coil R', kind: 'number', unit: 'Ω', min: 10, max: 1e5, defaultValue: 200 }
    ],
    pins: [
      { id: 'c1', name: 'C+', x: -30, y: 20, role: 'analog' },
      { id: 'c2', name: 'C-', x: 30, y: 20, role: 'analog' },
      { id: 's1', name: 'S1', x: -30, y: -20, role: 'analog' },
      { id: 's2', name: 'S2', x: 30, y: -20, role: 'analog' }
    ]
  },

  // ================= SEMICONDUCTORS =================
  {
    id: 'diode',
    name: 'Diode',
    shortName: 'D',
    category: 'Semiconductors',
    domain: 'analog',
    symbol: 'diode',
    width: 60,
    height: 30,
    keywords: ['rectifier', 'pn', '1n4148'],
    params: [{ key: 'isat', label: 'Isat', kind: 'number', unit: 'A', min: 1e-16, max: 1e-6, defaultValue: 1e-12 }],
    pins: [
      { id: 'a', name: 'A', x: -30, y: 0, role: 'analog' },
      { id: 'k', name: 'K', x: 30, y: 0, role: 'analog' }
    ]
  },
  {
    id: 'zener',
    name: 'Zener Diode',
    shortName: 'ZD',
    category: 'Semiconductors',
    domain: 'analog',
    symbol: 'zener',
    width: 60,
    height: 30,
    keywords: ['zener', 'regulator', 'breakdown'],
    params: [
      { key: 'vz', label: 'Vz', kind: 'number', unit: 'V', min: 1, max: 100, defaultValue: 5.1 },
      { key: 'isat', label: 'Isat', kind: 'number', unit: 'A', min: 1e-16, max: 1e-6, defaultValue: 1e-12 }
    ],
    pins: [
      { id: 'a', name: 'A', x: -30, y: 0, role: 'analog' },
      { id: 'k', name: 'K', x: 30, y: 0, role: 'analog' }
    ]
  },
  {
    id: 'led',
    name: 'LED',
    shortName: 'LED',
    category: 'Semiconductors',
    domain: 'mixed',
    symbol: 'led',
    width: 60,
    height: 40,
    keywords: ['light', 'diode', 'glow', 'nm'],
    params: [
      { key: 'wavelength', label: 'Wavelength', kind: 'wavelength', unit: 'nm', min: 400, max: 700, defaultValue: 520 },
      { key: 'vf', label: 'Voltage', kind: 'number', unit: 'V', min: 1.2, max: 5, defaultValue: 2 },
      { key: 'ifNominal', label: 'Current', kind: 'number', unit: 'A', min: 1e-4, max: 1, defaultValue: 0.02 }
    ],
    pins: [
      { id: 'a', name: 'A', x: -30, y: 0, role: 'analog' },
      { id: 'k', name: 'K', x: 30, y: 0, role: 'analog' }
    ]
  },
  {
    id: 'npn',
    name: 'NPN Transistor',
    shortName: 'NPN',
    category: 'Semiconductors',
    domain: 'analog',
    symbol: 'npn',
    width: 40,
    height: 60,
    keywords: ['bjt', 'transistor', 'amp'],
    params: [{ key: 'beta', label: 'Beta (hFE)', kind: 'number', unit: '', min: 10, max: 1000, defaultValue: 100 }],
    pins: [
      { id: 'b', name: 'B', x: -20, y: 0, role: 'analog' },
      { id: 'c', name: 'C', x: 10, y: -30, role: 'analog' },
      { id: 'e', name: 'E', x: 10, y: 30, role: 'analog' }
    ]
  },
  {
    id: 'pnp',
    name: 'PNP Transistor',
    shortName: 'PNP',
    category: 'Semiconductors',
    domain: 'analog',
    symbol: 'pnp',
    width: 40,
    height: 60,
    keywords: ['bjt', 'pnp', 'transistor'],
    params: [{ key: 'beta', label: 'Beta (hFE)', kind: 'number', unit: '', min: 10, max: 1000, defaultValue: 100 }],
    pins: [
      { id: 'b', name: 'B', x: -20, y: 0, role: 'analog' },
      { id: 'e', name: 'E', x: 10, y: -30, role: 'analog' },
      { id: 'c', name: 'C', x: 10, y: 30, role: 'analog' }
    ]
  },
  {
    id: 'nmos',
    name: 'NMOS MOSFET',
    shortName: 'NMOS',
    category: 'Semiconductors',
    domain: 'analog',
    symbol: 'nmos',
    width: 40,
    height: 60,
    keywords: ['mosfet', 'fet', 'n-channel'],
    params: [
      { key: 'vth', label: 'Vth', kind: 'number', unit: 'V', min: 0.2, max: 10, defaultValue: 1.5 },
      { key: 'kp', label: 'K (mA/V²)', kind: 'number', unit: 'A/V²', min: 1e-4, max: 10, defaultValue: 0.05 }
    ],
    pins: [
      { id: 'g', name: 'G', x: -20, y: 0, role: 'analog' },
      { id: 'd', name: 'D', x: 10, y: -30, role: 'analog' },
      { id: 's', name: 'S', x: 10, y: 30, role: 'analog' }
    ]
  },

  {
    id: 'pmos',
    name: 'PMOS MOSFET',
    shortName: 'PMOS',
    category: 'Semiconductors',
    domain: 'analog',
    symbol: 'pmos',
    width: 40,
    height: 60,
    keywords: ['mosfet', 'fet', 'p-channel'],
    params: [
      { key: 'vth', label: 'Vth', kind: 'number', unit: 'V', min: -10, max: -0.2, defaultValue: -1.5 },
      { key: 'kp', label: 'K (A/V²)', kind: 'number', unit: 'A/V²', min: 1e-4, max: 10, defaultValue: 0.05 }
    ],
    pins: [
      { id: 'g', name: 'G', x: -20, y: 0, role: 'analog' },
      { id: 's', name: 'S', x: 10, y: -30, role: 'analog' },
      { id: 'd', name: 'D', x: 10, y: 30, role: 'analog' }
    ]
  },

  // ================= OP-AMPS & CONTROLLED =================
  {
    id: 'opamp',
    name: 'Operational Amplifier',
    shortName: 'OPAMP',
    category: 'Op-Amps & Controlled',
    domain: 'analog',
    symbol: 'opamp',
    width: 60,
    height: 60,
    keywords: ['opamp', 'amplifier', 'comparator'],
    params: [
      { key: 'gain', label: 'Open-loop gain', kind: 'number', unit: '', min: 10, max: 1e7, defaultValue: 1e5 },
      { key: 'rail', label: 'Rail ±V', kind: 'number', unit: 'V', min: 1, max: 50, defaultValue: 15 }
    ],
    pins: [
      { id: 'inp', name: '+', x: -30, y: -10, role: 'analog' },
      { id: 'inn', name: '-', x: -30, y: 10, role: 'analog' },
      { id: 'out', name: 'OUT', x: 30, y: 0, role: 'analog' }
    ]
  },

  {
    id: 'vcvs',
    name: 'VCVS',
    shortName: 'VCVS',
    category: 'Op-Amps & Controlled',
    domain: 'analog',
    symbol: 'controlled_source',
    width: 60,
    height: 60,
    keywords: ['controlled', 'voltage', 'gain'],
    params: [{ key: 'gain', label: 'Gain (V/V)', kind: 'number', unit: '', min: -1e5, max: 1e5, defaultValue: 2 }],
    pins: [
      { id: 'cp', name: 'C+', x: -30, y: -20, role: 'analog' },
      { id: 'cn', name: 'C-', x: -30, y: 20, role: 'analog' },
      { id: 'op', name: 'O+', x: 30, y: -20, role: 'analog' },
      { id: 'on', name: 'O-', x: 30, y: 20, role: 'analog' }
    ]
  },
  {
    id: 'vccs',
    name: 'VCCS',
    shortName: 'VCCS',
    category: 'Op-Amps & Controlled',
    domain: 'analog',
    symbol: 'controlled_source',
    width: 60,
    height: 60,
    keywords: ['controlled', 'transconductance', 'gm'],
    params: [{ key: 'gm', label: 'Gm (A/V)', kind: 'number', unit: 'S', min: -1e3, max: 1e3, defaultValue: 0.01 }],
    pins: [
      { id: 'cp', name: 'C+', x: -30, y: -20, role: 'analog' },
      { id: 'cn', name: 'C-', x: -30, y: 20, role: 'analog' },
      { id: 'op', name: 'O+', x: 30, y: -20, role: 'analog' },
      { id: 'on', name: 'O-', x: 30, y: 20, role: 'analog' }
    ]
  },
  {
    id: 'voltmeter',
    name: 'Voltmeter',
    shortName: 'VM',
    category: 'Op-Amps & Controlled',
    domain: 'analog',
    symbol: 'voltmeter',
    width: 40,
    height: 60,
    keywords: ['meter', 'voltage', 'measure'],
    params: [],
    pins: [
      { id: 'pos', name: '+', x: 0, y: -30, role: 'analog' },
      { id: 'neg', name: '-', x: 0, y: 30, role: 'analog' }
    ]
  },
  {
    id: 'amperemeter',
    name: 'Amperemeter',
    shortName: 'AM',
    category: 'Op-Amps & Controlled',
    domain: 'analog',
    symbol: 'amperemeter',
    width: 60,
    height: 40,
    keywords: ['meter', 'current', 'ammeter'],
    params: [],
    pins: [
      { id: 'a', name: '+', x: -30, y: 0, role: 'analog' },
      { id: 'b', name: '-', x: 30, y: 0, role: 'analog' }
    ]
  },

  // ================= WIRING & BUSES (LOGISIM) =================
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
      { key: 'frequency', label: 'Frequency', kind: 'number', unit: 'Hz', min: 0.1, max: 1e6, defaultValue: 2 }
    ],
    pins: [{ id: 'out', name: 'CLK', x: 20, y: 0, role: 'output', bitWidth: 1 }]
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
      { key: 'fanout', label: 'Fan out', kind: 'number', min: 2, max: 8, defaultValue: 4 }
    ],
    pins: (p) => {
      const fanout = Math.max(2, Math.min(8, Number(p.fanout) || 4));
      const pins: PinSpec[] = [{ id: 'bus', name: 'BUS', x: -10, y: 0, role: 'inout', bitWidth: 'param:incoming' }];
      const startY = -Math.floor((fanout - 1) / 2) * 10;
      for (let i = 0; i < fanout; i++) {
        pins.push({ id: `b${i}`, name: `${i}`, x: 10, y: startY + i * 10, role: 'inout', bitWidth: 1 });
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
    params: [BIT_WIDTH_SPEC],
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

  // ================= LOGIC GATES (LOGISIM) =================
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
  ...(['and', 'or', 'nand', 'nor', 'xor', 'xnor'] as const).map((op): ComponentDef => ({
    id: `gate_${op}`,
    name: `${op.toUpperCase()} Gate`,
    shortName: op.toUpperCase(),
    category: 'Logic Gates',
    domain: 'digital',
    symbol: `gate_${op}`,
    width: 50,
    height: 40,
    keywords: [op, 'gate', 'logic'],
    params: [BIT_WIDTH_SPEC, INPUT_COUNT_SPEC, GATE_OUT_SPEC],
    pins: (p) => {
      const n = Math.max(2, Math.min(8, Number(p.inputs) || 2));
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
  })),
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

  // ================= PLEXERS & ARITHMETIC =================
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
      { key: 'selectBits', label: 'Select bits', kind: 'number', min: 1, max: 3, step: 1, defaultValue: 1 }
    ],
    pins: (p) => {
      const sel = Math.max(1, Math.min(3, Number(p.selectBits) || 1));
      const n = 1 << sel;
      const pins: PinSpec[] = [
        { id: 'sel', name: 'SEL', x: 0, y: 30, role: 'input', bitWidth: sel },
        { id: 'out', name: 'Y', x: 20, y: 0, role: 'output', bitWidth: 'param:width' }
      ];
      const startY = -Math.floor(n / 2) * 10;
      for (let i = 0; i < n; i++) {
        pins.push({ id: `d${i}`, name: `D${i}`, x: -20, y: startY + i * 10, role: 'input', bitWidth: 'param:width' });
      }
      return pins;
    }
  },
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

  // ================= MEMORY & SEQUENTIAL =================
  {
    id: 'dff',
    name: 'D Flip-Flop',
    shortName: 'DFF',
    category: 'Memory & Sequential',
    domain: 'digital',
    symbol: 'dff',
    width: 50,
    height: 60,
    keywords: ['flipflop', 'latch', 'd', 'sequential'],
    params: [TRIGGER_SPEC],
    pins: [
      { id: 'd', name: 'D', x: -30, y: -10, role: 'input', bitWidth: 1 },
      { id: 'clk', name: 'CLK', x: -30, y: 10, role: 'input', bitWidth: 1 },
      { id: 'q', name: 'Q', x: 30, y: -10, role: 'output', bitWidth: 1 },
      { id: 'nq', name: '!Q', x: 30, y: 10, role: 'output', bitWidth: 1 },
      { id: 'clr', name: 'CLR', x: 0, y: 30, role: 'input', bitWidth: 1 }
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
    height: 60,
    keywords: ['counter', 'register', 'up', 'down'],
    params: [
      { ...BIT_WIDTH_SPEC, defaultValue: 4 },
      { key: 'maxVal', label: 'Max value', kind: 'hex', defaultValue: 'F' },
      { ...TRIGGER_SPEC, choices: TRIGGER_SPEC.choices?.slice(0, 2) }
    ],
    pins: [
      { id: 'clk', name: 'CK', x: -30, y: -10, role: 'input', bitWidth: 1 },
      { id: 'en', name: 'EN', x: -30, y: 10, role: 'input', bitWidth: 1 },
      { id: 'clr', name: 'CLR', x: 0, y: 30, role: 'input', bitWidth: 1 },
      { id: 'out', name: 'Q', x: 30, y: -10, role: 'output', bitWidth: 'param:width' },
      { id: 'carry', name: 'OVF', x: 30, y: 10, role: 'output', bitWidth: 1 }
    ]
  },

  // ================= I/O & LIGHTS =================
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
      { key: 'activeHigh', label: 'Active high', kind: 'boolean', defaultValue: true }
    ],
    pins: [{ id: 'in', name: 'IN', x: -20, y: 0, role: 'input', bitWidth: 1 }]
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
      { key: 'activeHigh', label: 'Active high', kind: 'boolean', defaultValue: true }
    ],
    pins: [
      { id: 'a', name: 'A', x: -20, y: -40, role: 'input', bitWidth: 1 },
      { id: 'b', name: 'B', x: -10, y: -40, role: 'input', bitWidth: 1 },
      { id: 'c', name: 'C', x: 0, y: -40, role: 'input', bitWidth: 1 },
      { id: 'd', name: 'D', x: 10, y: -40, role: 'input', bitWidth: 1 },
      { id: 'e', name: 'E', x: -20, y: 40, role: 'input', bitWidth: 1 },
      { id: 'f', name: 'F', x: -10, y: 40, role: 'input', bitWidth: 1 },
      { id: 'g', name: 'G', x: 0, y: 40, role: 'input', bitWidth: 1 },
      { id: 'dp', name: 'DP', x: 10, y: 40, role: 'input', bitWidth: 1 }
    ]
  },
  {
    id: 'ttl_7400',
    name: '7400 Quad NAND',
    shortName: '7400',
    category: '74xx TTL',
    domain: 'digital',
    symbol: 'ttl_ic',
    width: 80,
    height: 60,
    keywords: ['7400', 'ttl', 'nand', 'ic', 'dip'],
    params: [
      { key: 'facing', label: 'Facing', kind: 'choice', choices: FACING_CHOICES, defaultValue: 0 },
      { key: 'vccGnd', label: 'VCC/GND pins', kind: 'boolean', defaultValue: false }
    ],
    pins: [
      { id: '1A', name: '1A', x: -30, y: 30, role: 'input', bitWidth: 1 },
      { id: '1B', name: '1B', x: -20, y: 30, role: 'input', bitWidth: 1 },
      { id: '1Y', name: '1Y', x: -10, y: 30, role: 'output', bitWidth: 1 },
      { id: '2A', name: '2A', x: 0, y: 30, role: 'input', bitWidth: 1 },
      { id: '2B', name: '2B', x: 10, y: 30, role: 'input', bitWidth: 1 },
      { id: '2Y', name: '2Y', x: 20, y: 30, role: 'output', bitWidth: 1 },
      { id: '4B', name: '4B', x: -30, y: -30, role: 'input', bitWidth: 1 },
      { id: '4A', name: '4A', x: -20, y: -30, role: 'input', bitWidth: 1 },
      { id: '4Y', name: '4Y', x: -10, y: -30, role: 'output', bitWidth: 1 },
      { id: '3B', name: '3B', x: 0, y: -30, role: 'input', bitWidth: 1 },
      { id: '3A', name: '3A', x: 10, y: -30, role: 'input', bitWidth: 1 },
      { id: '3Y', name: '3Y', x: 20, y: -30, role: 'output', bitWidth: 1 }
    ]
  }
];

export const COMPONENT_DEF_MAP: ReadonlyMap<string, ComponentDef> = new Map(
  COMPONENT_DEFS.map((d) => [d.id, d])
);

export const CATEGORY_ORDER: ComponentCategory[] = [
  'Analog Sources',
  'Passive & Reactive',
  'Switches & Relays',
  'Semiconductors',
  'Op-Amps & Controlled',
  'Wiring & Buses',
  'Logic Gates',
  'Plexers',
  'Arithmetic',
  'Memory & Sequential',
  'I/O & Lights',
  '74xx TTL'
];
