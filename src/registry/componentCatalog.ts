import { ComponentCategory, ComponentDef, ComponentInstance, PinSpec } from '@/core/types';
import { DIGITAL_COMPONENT_DEFS } from './digitalCatalog';
import { TTL_COMPONENT_DEFS } from './ttlCatalog';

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

  // ================= DIGITAL & 74XX TTL (LOGISIM) =================
  ...DIGITAL_COMPONENT_DEFS,
  ...TTL_COMPONENT_DEFS
];

export const COMPONENT_DEF_MAP: ReadonlyMap<string, ComponentDef> = new Map(
  COMPONENT_DEFS.map((d) => [d.id, d])
);

export function resolveInstancePins(inst: Pick<ComponentInstance, 'defId' | 'params'>): PinSpec[] {
  const def = COMPONENT_DEF_MAP.get(inst.defId);
  if (!def) return [];
  return typeof def.pins === 'function' ? def.pins(inst.params) : def.pins;
}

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
  'FP Arithmetic',
  'Memory & Sequential',
  'I/O & Lights',
  '74xx TTL',
  'HDL & BFH'
];
