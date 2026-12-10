export const APP_NAME = 'CircuitForge';
export const GRID_SIZE = 10;
export const MAJOR_GRID_STEP = 50;
export const MAX_UNDO_HISTORY = 64;

export type Domain = 'analog' | 'digital' | 'mixed';
export type Facing = 0 | 90 | 180 | 270; // 0=East, 90=South, 180=West, 270=North
export type EditorToolMode = 'edit' | 'poke' | 'select' | 'wire' | 'text';
export type LogicFamilyId = '5V_CMOS' | '5V_TTL' | '3V3_CMOS' | 'CUSTOM';

export interface BridgeThresholds {
  family: LogicFamilyId;
  vil: number;
  vih: number;
  vol: number;
  voh: number;
  rout: number;
}

export const LOGIC_FAMILY_PRESETS: Record<Exclude<LogicFamilyId, 'CUSTOM'>, Omit<BridgeThresholds, 'family'>> = {
  '5V_CMOS': { vil: 1.5, vih: 3.5, vol: 0.05, voh: 4.95, rout: 50 },
  '5V_TTL': { vil: 0.8, vih: 2.0, vol: 0.2, voh: 3.4, rout: 50 },
  '3V3_CMOS': { vil: 0.99, vih: 2.31, vol: 0.05, voh: 3.25, rout: 50 }
};

export type ParameterValue = number | string | boolean;
export type ParameterKind = 'number' | 'wavelength' | 'choice' | 'boolean' | 'bitwidth' | 'text' | 'hex';

export interface ParameterSpec {
  key: string;
  label: string;
  kind: ParameterKind;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  choices?: ReadonlyArray<{ value: string | number; label: string; short?: string }>;
  defaultValue: ParameterValue;
  visibleWhen?: (params: Record<string, ParameterValue>) => boolean;
}

export type PinRole = 'analog' | 'input' | 'output' | 'inout';

export interface PinSpec {
  id: string;
  name: string;
  x: number; // local offset relative to component center (multiples of GRID_SIZE)
  y: number;
  role: PinRole;
  bitWidth?: number | string; // number or 'param:<key>'
  negated?: boolean;
}

export type ComponentCategory =
  | 'Analog Sources'
  | 'Passive & Reactive'
  | 'Switches & Relays'
  | 'Semiconductors'
  | 'Op-Amps & Controlled'
  | 'Wiring & Buses'
  | 'Logic Gates'
  | 'Plexers'
  | 'Arithmetic'
  | 'FP Arithmetic'
  | 'Memory & Sequential'
  | 'I/O & Lights'
  | '74xx TTL'
  | 'HDL & BFH'
  | 'Subcircuits';

export type SymbolKind =
  | 'ground'
  | 'dc_source'
  | 'ac_source'
  | 'current_source'
  | 'resistor'
  | 'potentiometer'
  | 'lamp'
  | 'motor'
  | 'capacitor'
  | 'polarized_capacitor'
  | 'inductor'
  | 'transformer'
  | 'switch_spst'
  | 'switch_spdt'
  | 'button_no'
  | 'relay'
  | 'diode'
  | 'zener'
  | 'led'
  | 'rgb_led'
  | 'npn'
  | 'pnp'
  | 'nmos'
  | 'pmos'
  | 'opamp'
  | 'controlled_source'
  | 'voltmeter'
  | 'amperemeter'
  | 'ohmmeter'
  | 'pin_in'
  | 'pin_out'
  | 'probe'
  | 'clock'
  | 'por'
  | 'constant'
  | 'power'
  | 'digital_ground'
  | 'tunnel'
  | 'splitter'
  | 'pull_resistor'
  | 'bit_extender'
  | 'transistor'
  | 'transmission_gate'
  | 'noconnect'
  | 'gate_and'
  | 'gate_or'
  | 'gate_not'
  | 'gate_buffer'
  | 'gate_nand'
  | 'gate_nor'
  | 'gate_xor'
  | 'gate_xnor'
  | 'gate_odd_parity'
  | 'gate_even_parity'
  | 'tristate_buf'
  | 'controlled_inverter'
  | 'mux'
  | 'demux'
  | 'decoder'
  | 'priority_encoder'
  | 'bit_selector'
  | 'adder'
  | 'subtractor'
  | 'comparator'
  | 'shifter'
  | 'arith_block'
  | 'fp_block'
  | 'dff'
  | 'tff'
  | 'jkff'
  | 'srff'
  | 'register'
  | 'counter'
  | 'shift_register'
  | 'random'
  | 'ram'
  | 'dual_ram'
  | 'rom'
  | 'pla'
  | 'seven_seg'
  | 'hex_digit'
  | 'led_bar'
  | 'led_matrix'
  | 'tty'
  | 'dip_switch'
  | 'digital_led'
  | 'two_pin_led'
  | 'digital_button'
  | 'digital_switch'
  | 'two_way_switch'
  | 'digital_slider'
  | 'joystick'
  | 'keyboard'
  | 'matrix_keypad'
  | 'ne555'
  | 'buzzer'
  | 'digital_scope'
  | 'rgb_video'
  | 'blif_circuit'
  | 'ttl_ic'
  | 'text_note'
  | 'subcircuit';

export interface ComponentDef {
  id: string;
  name: string;
  shortName: string;
  category: ComponentCategory;
  domain: Domain;
  symbol: SymbolKind;
  width: number; // bounding box width in local coords
  height: number;
  symmetricFlip?: boolean;
  keywords: string[];
  params: ParameterSpec[];
  pins: PinSpec[] | ((params: Record<string, ParameterValue>) => PinSpec[]);
}

export interface ComponentInstance {
  id: string;
  defId: string;
  x: number;
  y: number;
  facing: Facing;
  flipX: boolean;
  label: string;
  params: Record<string, ParameterValue>;
}

export interface WireSegment {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface ProbeChannel {
  id: string;
  targetType: 'node' | 'component';
  targetId: string; // wire endpoint key or component id
  kind: 'voltage' | 'current' | 'logic';
  color: string;
  label: string;
}

export type AppearanceShape =
  | { kind: 'rect'; x: number; y: number; w: number; h: number; fill?: string; stroke?: string }
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number; stroke?: string }
  | { kind: 'circle'; cx: number; cy: number; r: number; stroke?: string; fill?: string }
  | { kind: 'text'; x: number; y: number; text: string; size?: number; color?: string };

export interface SubcircuitDef {
  id: string;
  name: string;
  width: number;
  height: number;
  components: ComponentInstance[];
  wires: WireSegment[];
  appearance: AppearanceShape[];
}

export interface CircuitDocument {
  id: string;
  name: string;
  version: number;
  updatedAt: number;
  thresholds: BridgeThresholds;
  components: ComponentInstance[];
  wires: WireSegment[];
  probes: ProbeChannel[];
  subcircuits?: SubcircuitDef[];
}

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
