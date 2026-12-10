import { ComponentDef } from '@/core/types';
import { getTtlPinSpecs, TTL_CHIP_LIST } from '@/engine/digital/ttl/ttlSpecs';

const FACING_CHOICES = [
  { value: 0, label: 'East (0°)', short: 'E' },
  { value: 90, label: 'South (90°)', short: 'S' },
  { value: 180, label: 'West (180°)', short: 'W' },
  { value: 270, label: 'North (270°)', short: 'N' }
];

export const TTL_COMPONENT_DEFS: ComponentDef[] = [
  ...TTL_CHIP_LIST.map((spec): ComponentDef => ({
    id: `ttl_${spec.id}`,
    name: spec.title,
    shortName: spec.id,
    category: '74xx TTL',
    domain: 'digital',
    symbol: 'ttl_ic',
    width: Math.max(80, (spec.dipPins / 2) * 20),
    height: 60,
    keywords: [spec.id, 'ttl', '74xx', spec.family.toLowerCase(), spec.title.toLowerCase(), 'dip', 'ic'],
    params: [
      { key: 'facing', label: 'Facing', kind: 'choice', choices: FACING_CHOICES, defaultValue: 0 },
      { key: 'VccGndPorts', label: 'VCC/GND pins', kind: 'boolean', defaultValue: false },
      { key: 'ShowInternalStructure', label: 'Show internal gates', kind: 'boolean', defaultValue: false },
      ...(spec.id === '74123'
        ? [
            { key: '1Rext', label: 'Rext', kind: 'number' as const, unit: 'kΩ', min: 2, max: 1000, defaultValue: 10 },
            { key: '1Cext', label: 'Cext', kind: 'number' as const, unit: 'pF', min: 10000, max: 1e9, defaultValue: 100000 }
          ]
        : [])
    ],
    pins: (params) => getTtlPinSpecs(spec, Boolean(params.VccGndPorts ?? params.vccGnd))
  })),
  {
    id: 'DisplayDecoder',
    name: '7-Seg Display Decoder',
    shortName: 'DDEC',
    category: '74xx TTL',
    domain: 'digital',
    symbol: 'decoder',
    width: 60,
    height: 80,
    keywords: ['7-seg', 'display', 'decoder', 'bcd', 'ttl'],
    params: [{ key: 'activeLow', label: 'Active low', kind: 'boolean', defaultValue: true }],
    pins: [
      { id: 'a', name: 'A', x: -30, y: -30, role: 'input', bitWidth: 1 },
      { id: 'b', name: 'B', x: -30, y: -20, role: 'input', bitWidth: 1 },
      { id: 'c', name: 'C', x: -30, y: -10, role: 'input', bitWidth: 1 },
      { id: 'd', name: 'D', x: -30, y: 0, role: 'input', bitWidth: 1 },
      { id: 'lt', name: 'LT', x: -30, y: 20, role: 'input', bitWidth: 1 },
      { id: 'bi', name: 'BI', x: -30, y: 30, role: 'input', bitWidth: 1 },
      { id: 'rbi', name: 'RBI', x: -10, y: 40, role: 'input', bitWidth: 1 },
      { id: 'qa', name: 'a', x: 30, y: -30, role: 'output', bitWidth: 1 },
      { id: 'qb', name: 'b', x: 30, y: -20, role: 'output', bitWidth: 1 },
      { id: 'qc', name: 'c', x: 30, y: -10, role: 'output', bitWidth: 1 },
      { id: 'qd', name: 'd', x: 30, y: 0, role: 'output', bitWidth: 1 },
      { id: 'qe', name: 'e', x: 30, y: 10, role: 'output', bitWidth: 1 },
      { id: 'qf', name: 'f', x: 30, y: 20, role: 'output', bitWidth: 1 },
      { id: 'qg', name: 'g', x: 30, y: 30, role: 'output', bitWidth: 1 },
      { id: 'rbo', name: 'RBO', x: 10, y: 40, role: 'output', bitWidth: 1 }
    ]
  }
];
