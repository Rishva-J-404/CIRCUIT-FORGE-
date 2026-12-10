import { PinRole, PinSpec } from '@/core/types';

export interface TtlChipSpec {
  id: string;
  title: string;
  family: string;
  dipPins: 14 | 16 | 20 | 24;
  vccPin: number;
  gndPin: number;
  unusedPins: readonly number[];
  outputPins: readonly number[];
  inoutPins: readonly number[];
  portNames: readonly string[]; // Active non-power, non-NC pins in ascending DIP pin order
  pinNumbers: readonly number[]; // Matching physical DIP pin number for each portNames[i]
  delay: number;
}

function buildChip(
  id: string,
  title: string,
  family: string,
  dipPins: 14 | 16 | 20 | 24,
  outputPins: number[],
  portNames: string[],
  opts?: {
    vccPin?: number;
    gndPin?: number;
    unusedPins?: number[];
    inoutPins?: number[];
    delay?: number;
  }
): TtlChipSpec {
  const vccPin = opts?.vccPin ?? dipPins;
  const gndPin = opts?.gndPin ?? dipPins / 2;
  const unusedPins = opts?.unusedPins ?? [];
  const inoutPins = opts?.inoutPins ?? [];
  const skip = new Set([vccPin, gndPin, ...unusedPins]);
  const pinNumbers: number[] = [];
  for (let p = 1; p <= dipPins; p++) {
    if (!skip.has(p)) pinNumbers.push(p);
  }
  return {
    id,
    title,
    family,
    dipPins,
    vccPin,
    gndPin,
    unusedPins,
    outputPins,
    inoutPins,
    portNames,
    pinNumbers,
    delay: opts?.delay ?? 1
  };
}

const STD_QUAD_NAMES = ['1A', '1B', '1Y', '2A', '2B', '2Y', '3Y', '3A', '3B', '4Y', '4A', '4B'];
const STD_HEX_NAMES = ['1A', '1Y', '2A', '2Y', '3A', '3Y', '4Y', '4A', '5Y', '5A', '6Y', '6A'];
const STD_TRI3_NAMES = ['1A', '1B', '2A', '2B', '2C', '2Y', '3Y', '3A', '3B', '3C', '1Y', '1C'];
const STD_DUAL4_NAMES = ['1A', '1B', '1C', '1D', '1Y', '2Y', '2D', '2C', '2B', '2A'];
const DECADE_NAMES = ['O0', 'O1', 'O2', 'O3', 'O4', 'O5', 'O6', 'O7', 'O8', 'O9', 'D', 'C', 'B', 'A'];
const OCTAL_FF_PINS = [2, 5, 6, 9, 12, 15, 16, 19];
const OCTAL_BUF_OUTS = [3, 5, 7, 9, 12, 14, 16, 18];

export const TTL_CHIP_LIST: readonly TtlChipSpec[] = [
  // Gates
  buildChip('7400', '7400 Quad NAND', 'Gates', 14, [3, 6, 8, 11], STD_QUAD_NAMES),
  buildChip('7402', '7402 Quad 2-Input NOR', 'Gates', 14, [1, 4, 10, 13], ['1Y', '1A', '1B', '2Y', '2A', '2B', '3A', '3B', '3Y', '4A', '4B', '4Y']),
  buildChip('7404', '7404 Hex Inverter', 'Gates', 14, [2, 4, 6, 8, 10, 12], STD_HEX_NAMES),
  buildChip('7405', '7405 Hex Open-Collector NOT', 'Gates', 14, [2, 4, 6, 8, 10, 12], STD_HEX_NAMES),
  buildChip('7408', '7408 Quad 2-Input AND', 'Gates', 14, [3, 6, 8, 11], STD_QUAD_NAMES),
  buildChip('7410', '7410 Triple 3-Input NAND', 'Gates', 14, [6, 8, 12], STD_TRI3_NAMES, { delay: 2 }),
  buildChip('7411', '7411 Triple 3-Input AND', 'Gates', 14, [6, 8, 12], STD_TRI3_NAMES, { delay: 2 }),
  buildChip('7413', '7413 Dual 4-In NAND Schmitt', 'Gates', 14, [6, 8], STD_DUAL4_NAMES, { unusedPins: [3, 11], delay: 4 }),
  buildChip('7414', '7414 Hex Schmitt Inverter', 'Gates', 14, [2, 4, 6, 8, 10, 12], STD_HEX_NAMES),
  buildChip('7418', '7418 Dual 4-In NAND Schmitt', 'Gates', 14, [6, 8], STD_DUAL4_NAMES, { unusedPins: [3, 11], delay: 4 }),
  buildChip('7419', '7419 Hex Schmitt Inverter', 'Gates', 14, [2, 4, 6, 8, 10, 12], STD_HEX_NAMES),
  buildChip('7420', '7420 Dual 4-Input NAND', 'Gates', 14, [6, 8], STD_DUAL4_NAMES, { unusedPins: [3, 11], delay: 4 }),
  buildChip('7421', '7421 Dual 4-Input AND', 'Gates', 14, [6, 8], STD_DUAL4_NAMES, { unusedPins: [3, 11], delay: 4 }),
  buildChip('7424', '7424 Quad 2-In NAND Schmitt', 'Gates', 14, [3, 6, 8, 11], STD_QUAD_NAMES),
  buildChip('7427', '7427 Triple 3-Input NOR', 'Gates', 14, [6, 8, 12], STD_TRI3_NAMES, { delay: 2 }),
  buildChip('7430', '7430 8-Input NAND', 'Gates', 14, [8], ['A', 'B', 'C', 'D', 'E', 'F', 'Y', 'G', 'H'], { unusedPins: [9, 10, 13] }),
  buildChip('7432', '7432 Quad 2-Input OR', 'Gates', 14, [3, 6, 8, 11], STD_QUAD_NAMES),
  buildChip('7434', '7434 Hex Buffer', 'Gates', 14, [2, 4, 6, 8, 10, 12], STD_HEX_NAMES),
  buildChip('7436', '7436 Quad 2-Input NOR', 'Gates', 14, [3, 6, 8, 11], STD_QUAD_NAMES),
  buildChip('7438', '7438 Quad 2-In OC NAND', 'Gates', 14, [3, 6, 8, 11], STD_QUAD_NAMES),
  buildChip('7451', '7451 Dual AND-OR-INVERT', 'Gates', 14, [6, 8], ['1A', '2A', '2B', '2C', '2D', '2Y', '1Y', '1C', '1D', '1B'], { unusedPins: [11, 12], delay: 3 }),
  buildChip('7454', '7454 4-Wide AND-OR-INVERT', 'Gates', 14, [8], ['A', 'C', 'D', 'E', 'F', 'Y', 'G', 'H', 'B'], { unusedPins: [6, 11, 12], delay: 3 }),
  buildChip('7458', '7458 Dual AND-OR', 'Gates', 14, [6, 8], ['1A', '2A', '2B', '2C', '2D', '2Y', '1Y', '1D', '1E', '1F', '1B', '1C'], { delay: 5 }),
  buildChip('7464', '7464 4-2-3-2 AND-OR-INVERT', 'Gates', 14, [8], ['A', 'E', 'F', 'G', 'H', 'I', 'Y', 'J', 'K', 'B', 'C', 'D'], { delay: 7 }),
  buildChip('7486', '7486 Quad 2-Input XOR', 'Gates', 14, [3, 6, 8, 11], STD_QUAD_NAMES),
  buildChip('74132', '74132 Quad NAND Schmitt', 'Gates', 14, [3, 6, 8, 11], STD_QUAD_NAMES),
  buildChip('74266', '74266 Quad OC XNOR', 'Gates', 14, [3, 4, 10, 11], ['1A', '1B', '1Y', '2Y', '2A', '2B', '3A', '3B', '3Y', '4Y', '4A', '4B']),
  buildChip('744075', '744075 Triple 3-Input OR', 'Gates', 14, [6, 9, 10], ['2A', '2B', '1A', '1B', '1C', '1Y', '2C', '2Y', '3Y', '3A', '3B', '3C']),
  buildChip('747266', '747266 Quad 2-Input XNOR', 'Gates', 14, [3, 6, 8, 11], STD_QUAD_NAMES),

  // Buffers, Decoders, Muxes, Comparators, Adders, ALU
  buildChip('7442', '7442 BCD-to-Decimal Decoder', 'Decoders', 16, [1, 2, 3, 4, 5, 6, 7, 9, 10, 11], DECADE_NAMES),
  buildChip('7443', '7443 Excess-3-to-Decimal', 'Decoders', 16, [1, 2, 3, 4, 5, 6, 7, 9, 10, 11], DECADE_NAMES),
  buildChip('7444', '7444 Gray-to-Decimal Decoder', 'Decoders', 16, [1, 2, 3, 4, 5, 6, 7, 9, 10, 11], DECADE_NAMES),
  buildChip('7447', '7447 BCD-to-7-Seg Decoder', 'Decoders', 16, [9, 10, 11, 12, 13, 14, 15], ['B', 'C', 'nLT', 'nBI/RBO', 'nRBI', 'D', 'A', 'e', 'd', 'c', 'b', 'a', 'g', 'f'], { inoutPins: [4], delay: 3 }),
  buildChip('7485', '7485 4-Bit Magnitude Comp', 'Arithmetic', 16, [5, 6, 7], ['B3', 'IA<B', 'IA=B', 'IA>B', 'A>B', 'A=B', 'A<B', 'B0', 'A0', 'B1', 'A1', 'A2', 'B2', 'A3']),
  buildChip('7487', '7487 4-Bit True/Comp', 'Arithmetic', 14, [3, 6, 9, 12], ['C', 'A1', 'Y1', 'A2', 'Y2', 'B', 'Y3', 'A3', 'Y4', 'A4'], { unusedPins: [4, 11] }),
  buildChip('74125', '74125 Quad 3-State Buffer', 'Buffers', 14, [3, 6, 8, 11], ['1nOE', '1A', '1Y', '2nOE', '2A', '2Y', '3Y', '3A', '3nOE', '4Y', '4A', '4nOE']),
  buildChip('74138', '74138 3-to-8 Line Decoder', 'Decoders', 16, [7, 9, 10, 11, 12, 13, 14, 15], ['A', 'B', 'C', 'nG2A', 'nG2B', 'G1', 'nY7', 'nY6', 'nY5', 'nY4', 'nY3', 'nY2', 'nY1', 'nY0']),
  buildChip('74139', '74139 Dual 2-to-4 Decoder', 'Decoders', 16, [4, 5, 6, 7, 9, 10, 11, 12], ['1nG', '1A', '1B', '1nY0', '1nY1', '1nY2', '1nY3', '2nY3', '2nY2', '2nY1', '2nY0', '2B', '2A', '2nG']),
  buildChip('74148', '74148 8-to-3 Priority Enc', 'Encoders', 16, [6, 7, 9, 14, 15], ['nI4', 'nI5', 'nI6', 'nI7', 'nEI', 'nA2', 'nA1', 'nA0', 'nI0', 'nI1', 'nI2', 'nI3', 'nGS', 'nEO']),
  buildChip('74151', '74151 8-to-1 Multiplexer', 'Muxes', 16, [5, 6], ['D3', 'D2', 'D1', 'D0', 'Y', 'W', 'nG', 'C', 'B', 'A', 'D7', 'D6', 'D5', 'D4']),
  buildChip('74153', '74153 Dual 4-to-1 Mux', 'Muxes', 16, [7, 9], ['1nE', 'S1', '1D3', '1D2', '1D1', '1D0', '1Y', '2Y', '2D0', '2D1', '2D2', '2D3', 'S0', '2nE']),
  buildChip('74157', '74157 Quad 2-to-1 Mux', 'Muxes', 16, [4, 7, 9, 12], ['S', '1A', '1B', '1Y', '2A', '2B', '2Y', '3Y', '3B', '3A', '4Y', '4B', '4A', 'nG']),
  buildChip('74158', '74158 Quad 2-to-1 Inv Mux', 'Muxes', 16, [4, 7, 9, 12], ['S', '1A', '1B', '1nY', '2A', '2B', '2nY', '3nY', '3B', '3A', '4nY', '4B', '4A', 'nG']),
  buildChip('74181', '74181 4-Bit ALU', 'Arithmetic', 24, [9, 10, 11, 13, 14, 15, 16, 17], ['nB0', 'nA0', 'S3', 'S2', 'S1', 'S0', 'nCn', 'M', 'nF0', 'nF1', 'nF2', 'nF3', 'A=B', 'nP', 'Cn+4', 'nG', 'nB3', 'nA3', 'nB2', 'nA2', 'nB1', 'nA1']),
  buildChip('74182', '74182 Look-Ahead Carry', 'Arithmetic', 16, [7, 9, 10, 11, 12], ['nG1', 'nP1', 'nG0', 'nP0', 'nG3', 'nP3', 'nP', 'Cnz', 'nG', 'Cny', 'Cnx', 'Cn', 'nG2', 'nP2']),
  buildChip('74240', '74240 Octal Inv 3-State Buf', 'Buffers', 20, OCTAL_BUF_OUTS, ['1nG', '1A1', '2nY4', '1A2', '2nY3', '1A3', '2nY2', '1A4', '2nY1', '2A1', '1nY4', '2A2', '1nY3', '2A3', '1nY2', '2A4', '1nY1', '2nG']),
  buildChip('74241', '74241 Octal 3-State Buffer', 'Buffers', 20, OCTAL_BUF_OUTS, ['1nG', '1A1', '2Y4', '1A2', '2Y3', '1A3', '2Y2', '1A4', '2Y1', '2A1', '1Y4', '2A2', '1Y3', '2A3', '1Y2', '2A4', '1Y1', '2G']),
  buildChip('74244', '74244 Octal 3-State Buffer', 'Buffers', 20, OCTAL_BUF_OUTS, ['1nG', '1A1', '2Y4', '1A2', '2Y3', '1A3', '2Y2', '1A4', '2Y1', '2A1', '1Y4', '2A2', '1Y3', '2A3', '1Y2', '2A4', '1Y1', '2nG']),
  buildChip('74245', '74245 Octal Bus Transceiver', 'Buffers', 20, [], ['DIR', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'B8', 'B7', 'B6', 'B5', 'B4', 'B3', 'B2', 'B1', 'nOE'], { inoutPins: [2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16, 17, 18] }),
  buildChip('74257', '74257 Quad 2-to-1 3-State Mux', 'Muxes', 16, [4, 7, 9, 12], ['S', '1A', '1B', '1Y', '2A', '2B', '2Y', '3Y', '3B', '3A', '4Y', '4B', '4A', 'nOE']),
  buildChip('74283', '74283 4-Bit Binary Adder', 'Arithmetic', 16, [1, 4, 9, 10, 13], ['S2', 'B2', 'A2', 'S1', 'A1', 'B1', 'C0', 'C4', 'S4', 'B4', 'A4', 'S3', 'A3', 'B3']),
  buildChip('74365', '74365 Hex 3-State Buffer', 'Buffers', 16, [3, 5, 7, 9, 11, 13], ['nOE1', '1A', '1Y', '2A', '2Y', '3A', '3Y', '4Y', '4A', '5Y', '5A', '6Y', '6A', 'nOE2']),
  buildChip('74381', '74381 4-Bit ALU', 'Arithmetic', 20, [8, 9, 11, 12, 13, 14], ['A1', 'B1', 'A0', 'B0', 'S0', 'S1', 'S2', 'F0', 'F1', 'F2', 'F3', 'nG', 'nP', 'Cn', 'B3', 'A3', 'B2', 'A2']),
  buildChip('74541', '74541 Octal 3-State Buffer', 'Buffers', 20, [11, 12, 13, 14, 15, 16, 17, 18], ['nOE1', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'Y8', 'Y7', 'Y6', 'Y5', 'Y4', 'Y3', 'Y2', 'Y1', 'nOE2']),
  buildChip('74640', '74640 Octal Inv Transceiver', 'Buffers', 20, [], ['DIR', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'B8', 'B7', 'B6', 'B5', 'B4', 'B3', 'B2', 'B1', 'nOE'], { inoutPins: [2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16, 17, 18] }),
  buildChip('74688', '74688 8-Bit Identity Comp', 'Arithmetic', 20, [19], ['nE', 'P0', 'Q0', 'P1', 'Q1', 'P2', 'Q2', 'P3', 'Q3', 'P4', 'Q4', 'P5', 'Q5', 'P6', 'Q6', 'P7', 'Q7', 'nP=Q']),

  // Flip-Flops, Registers, Latches, Monostable
  buildChip('7474', '7474 Dual D Flip-Flop', 'Flip-Flops', 14, [5, 6, 8, 9], ['1nCLR', '1D', '1CLK', '1nPRE', '1Q', '1nQ', '2nQ', '2Q', '2nPRE', '2CLK', '2D', '2nCLR'], { delay: 8 }),
  buildChip('7476', '7476 Dual JK Flip-Flop', 'Flip-Flops', 16, [10, 11, 14, 15], ['1CLK', '1nPRE', '1nCLR', '1J', '2CLK', '2nPRE', '2nCLR', '2J', '2nQ', '2Q', '2K', '1nQ', '1Q', '1K'], { vccPin: 5, gndPin: 13, delay: 8 }),
  buildChip('74107', '74107 Dual JK Flip-Flop', 'Flip-Flops', 14, [2, 3, 5, 6], ['1J', '1nQ', '1Q', '1K', '2Q', '2nQ', '2J', '2CLK', '2nCLR', '2K', '1CLK', '1nCLR'], { delay: 8 }),
  buildChip('74123', '74123 Dual Monostable', 'Timers', 16, [4, 5, 12, 13], ['1nA', '1B', '1nRD', '1nQ', '2Q', '2nA', '2B', '2nRD', '2nQ', '1Q'], { unusedPins: [6, 7, 14, 15], delay: 4 }),
  buildChip('74173', '74173 4-Bit 3-State D Reg', 'Registers', 16, [3, 4, 5, 6], ['nM', 'nN', 'Q1', 'Q2', 'Q3', 'Q4', 'CLK', 'nG1', 'nG2', 'D4', 'D3', 'D2', 'D1', 'CLR']),
  buildChip('74175', '74175 Quad D Flip-Flop', 'Flip-Flops', 16, [2, 3, 6, 7, 10, 11, 14, 15], ['nCLR', 'Q1', 'nQ1', 'D1', 'D2', 'nQ2', 'Q2', 'CLK', 'Q3', 'nQ3', 'D3', 'D4', 'nQ4', 'Q4'], { delay: 8 }),
  buildChip('74259', '74259 8-Bit Addressable Latch', 'Registers', 16, [4, 5, 6, 7, 9, 10, 11, 12], ['A0', 'A1', 'A2', 'Q0', 'Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7', 'D', 'nLE', 'nMR']),
  buildChip('74273', '74273 Octal D Flip-Flop', 'Registers', 20, OCTAL_FF_PINS, ['nCLR', 'Q1', 'D1', 'D2', 'Q2', 'Q3', 'D3', 'D4', 'Q4', 'CLK', 'Q5', 'D5', 'D6', 'Q6', 'Q7', 'D7', 'D8', 'Q8'], { delay: 8 }),
  buildChip('74374', '74374 Octal 3-State D FF', 'Registers', 20, OCTAL_FF_PINS, ['nOE', 'Q1', 'D1', 'D2', 'Q2', 'Q3', 'D3', 'D4', 'Q4', 'CLK', 'Q5', 'D5', 'D6', 'Q6', 'Q7', 'D7', 'D8', 'Q8']),
  buildChip('74377', '74377 Octal D FF w/ Enable', 'Registers', 20, OCTAL_FF_PINS, ['nEN', 'Q1', 'D1', 'D2', 'Q2', 'Q3', 'D3', 'D4', 'Q4', 'CLK', 'Q5', 'D5', 'D6', 'Q6', 'Q7', 'D7', 'D8', 'Q8'], { delay: 8 }),
  buildChip('74670', '74670 4x4 3-State Reg File', 'Registers', 16, [6, 7, 9, 10], ['D2', 'D3', 'D4', 'RA1', 'RA0', 'Q4', 'Q3', 'Q2', 'Q1', 'nOE', 'nWE', 'WA1', 'WA0', 'D1']),

  // Counters & Shift Registers
  buildChip('7493', '7493 4-Bit Ripple Counter', 'Counters', 14, [8, 9, 11, 12], ['CKB', 'R01', 'R02', 'QC', 'QB', 'QD', 'QA', 'CKA'], { vccPin: 5, gndPin: 10, unusedPins: [4, 6, 7, 13], delay: 4 }),
  buildChip('74161', '74161 4-Bit Sync Counter', 'Counters', 16, [11, 12, 13, 14, 15], ['nCLR', 'CLK', 'A', 'B', 'C', 'D', 'ENP', 'nLOAD', 'ENT', 'QD', 'QC', 'QB', 'QA', 'RCO']),
  buildChip('74163', '74163 4-Bit Sync Counter (SR)', 'Counters', 16, [11, 12, 13, 14, 15], ['nCLR', 'CLK', 'A', 'B', 'C', 'D', 'ENP', 'nLOAD', 'ENT', 'QD', 'QC', 'QB', 'QA', 'RCO']),
  buildChip('74164', '74164 8-Bit SIPO Shift Reg', 'Shift Regs', 14, [3, 4, 5, 6, 10, 11, 12, 13], ['A', 'B', 'QA', 'QB', 'QC', 'QD', 'CLK', 'nCLR', 'QE', 'QF', 'QG', 'QH'], { delay: 4 }),
  buildChip('74165', '74165 8-Bit PISO Shift Reg', 'Shift Regs', 16, [7, 9], ['SH/nLD', 'CLK', 'P4', 'P5', 'P6', 'P7', 'nQH', 'QH', 'SER', 'P0', 'P1', 'P2', 'P3', 'CLKINH'], { delay: 4 }),
  buildChip('74166', '74166 8-Bit PISO Sync Load', 'Shift Regs', 16, [13], ['SER', 'P0', 'P1', 'P2', 'P3', 'CLKINH', 'CLK', 'nCLR', 'P4', 'P5', 'P6', 'QH', 'P7', 'SH/nLD'], { delay: 4 }),
  buildChip('74190', '74190 Sync BCD Up/Down Cnt', 'Counters', 16, [2, 3, 6, 7, 12, 13], ['D1', 'Q1', 'Q0', 'nCE', 'D/U', 'Q2', 'Q3', 'D3', 'D2', 'nPL', 'TC', 'nRC', 'CP', 'D0']),
  buildChip('74192', '74192 4-Bit BCD Up/Down Cnt', 'Counters', 16, [2, 3, 6, 7, 12, 13], ['B', 'QB', 'QA', 'DN', 'UP', 'QC', 'QD', 'D', 'C', 'nLOAD', 'CO', 'BO', 'CLR', 'A'], { delay: 4 }),
  buildChip('74193', '74193 4-Bit Bin Up/Down Cnt', 'Counters', 16, [2, 3, 6, 7, 12, 13], ['B', 'QB', 'QA', 'DN', 'UP', 'QC', 'QD', 'D', 'C', 'nLOAD', 'CO', 'BO', 'CLR', 'A'], { delay: 4 }),
  buildChip('74194', '74194 4-Bit Universal Shift', 'Shift Regs', 16, [12, 13, 14, 15], ['nCLR', 'DSR', 'D0', 'D1', 'D2', 'D3', 'DSL', 'S0', 'S1', 'CLK', 'QD', 'QC', 'QB', 'QA']),
  buildChip('74299', '74299 8-Bit Univ 3-State Shift', 'Shift Regs', 20, [8, 17], ['S0', 'nOE1', 'nOE2', 'IOG', 'IOE', 'IOC', 'IOA', 'QA', 'nCLR', 'SR', 'CLK', 'IOB', 'IOD', 'IOF', 'IOH', 'QH', 'SL', 'S1'], { inoutPins: [4, 5, 6, 7, 13, 14, 15, 16] }),
  buildChip('74390', '74390 Dual Decade Counter', 'Counters', 16, [3, 5, 6, 7, 9, 10, 11, 13], ['1CPA', '1CLR', '1QA', '1CPB', '1QB', '1QC', '1QD', '2QD', '2QC', '2QB', '2CPB', '2QA', '2CLR', '2CPA'], { delay: 4 }),
  buildChip('74393', '74393 Dual 4-Bit Counter', 'Counters', 14, [3, 4, 5, 6, 8, 9, 10, 11], ['1CP', '1CLR', '1Q0', '1Q1', '1Q2', '1Q3', '2Q3', '2Q2', '2Q1', '2Q0', '2CLR', '2CP'], { delay: 4 }),
  buildChip('74594', '74594 8-Bit Shift+Out Reg', 'Shift Regs', 16, [1, 2, 3, 4, 5, 6, 7, 9, 15], ['QB', 'QC', 'QD', 'QE', 'QF', 'QG', 'QH', 'QHp', 'nSRCLR', 'SRCLK', 'RCLK', 'nRCLR', 'SER', 'QA']),
  buildChip('74595', '74595 8-Bit Shift+3S Out Reg', 'Shift Regs', 16, [1, 2, 3, 4, 5, 6, 7, 9, 15], ['QB', 'QC', 'QD', 'QE', 'QF', 'QG', 'QH', 'QHp', 'nSRCLR', 'SRCLK', 'RCLK', 'nOE', 'SER', 'QA']),
  buildChip('744017', '744017 Johnson Decade Cnt', 'Counters', 16, [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12], ['Q5', 'Q1', 'Q0', 'Q2', 'Q6', 'Q7', 'Q3', 'Q8', 'Q4', 'Q9', 'nQ59', 'nCP1', 'CP0', 'MR'], { delay: 4 }),
  buildChip('744060', '744060 14-Stage Ripple Cnt', 'Counters', 16, [1, 2, 3, 4, 5, 6, 7, 13, 14, 15], ['Q12', 'Q13', 'Q14', 'Q6', 'Q5', 'Q7', 'Q4', 'CLK', 'MR', 'Q9', 'Q8', 'Q10'], { unusedPins: [9, 10], delay: 4 }),
  buildChip('744094', '744094 8-Bit Shift&Store Reg', 'Shift Regs', 16, [4, 5, 6, 7, 9, 10, 11, 12, 13, 14], ['STR', 'D', 'CP', 'QP0', 'QP1', 'QP2', 'QP3', 'QS1', 'QS2', 'QP7', 'QP6', 'QP5', 'QP4', 'OE'])
];

export const TTL_CHIP_MAP: Record<string, TtlChipSpec> = Object.fromEntries(
  TTL_CHIP_LIST.map((spec) => [spec.id, spec])
);

export function getTtlPinSpecs(spec: TtlChipSpec, includePower = false): PinSpec[] {
  const half = spec.dipPins / 2;
  const xStart = -((half - 1) * 10);
  const outSet = new Set(spec.outputPins);
  const inoutSet = new Set(spec.inoutPins);
  const unusedSet = new Set(spec.unusedPins);
  const portByPin = new Map<number, string>();
  spec.pinNumbers.forEach((p, idx) => portByPin.set(p, spec.portNames[idx]));

  const pins: PinSpec[] = [];
  for (let p = 1; p <= spec.dipPins; p++) {
    if (unusedSet.has(p)) continue;
    const isPower = p === spec.vccPin || p === spec.gndPin;
    if (isPower && !includePower) continue;

    const isBottom = p <= half;
    const x = isBottom ? xStart + (p - 1) * 20 : -xStart - (p - half - 1) * 20;
    const y = isBottom ? 30 : -30;
    const role: PinRole = isPower
      ? 'input'
      : inoutSet.has(p)
        ? 'inout'
        : outSet.has(p)
          ? 'output'
          : 'input';
    const label = p === spec.vccPin ? 'VCC' : p === spec.gndPin ? 'GND' : portByPin.get(p) ?? `P${p}`;
    pins.push({
      id: `p${p}`,
      name: label,
      x,
      y,
      role,
      bitWidth: 1
    });
  }
  return pins;
}
