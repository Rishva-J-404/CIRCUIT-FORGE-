# CircuitForge

**Mixed-Signal Analog + Digital Circuit Simulator** built with TypeScript, React 19, Zustand, HTML5 Canvas2D, and Web Workers — combining real-time interactive analog circuit simulation (MNA + SPICE nonlinear solver, flowing KCL wire currents, glowing components, dual-trace oscilloscope, tactile rotary dial) with full Logisim-evolution 4-state digital logic tools (`0/1/Z/E`, 1–64-bit buses, `74xx` TTL ICs, subcircuits, chronogram, combinational synthesis, test vectors, and hex memory editor).

---

## Live Simulation Video & Screenshots

> Click the preview below or open [circuitforge-demo.webm](docs/screenshots/circuitforge-demo.webm) (`1280×800` Playwright recording) to watch live current flow, glowing LEDs, oscilloscope waveforms, zoom/speed controls, `74xx` IC search, mixed-signal `RC → 7414 Schmitt → Counter → 7-Seg` simulation, Chronogram timing analyzer, and local IndexedDB workspace saving.

<video src="docs/screenshots/circuitforge-demo.webm" controls muted loop playsinline width="100%">
  <a href="docs/screenshots/circuitforge-demo.webm">Watch Simulation Demo (circuitforge-demo.webm)</a>
</video>

[![CircuitForge Simulation Demo — Click to play circuitforge-demo.webm](docs/screenshots/verify-desktop-1440x900.png)](docs/screenshots/circuitforge-demo.webm)

| Desktop (`1440×900`) | Tablet (`768×1024`) | Mobile (`390×844`) |
|---|---|---|
| [![Desktop Workspace](docs/screenshots/verify-desktop-1440x900.png)](docs/screenshots/verify-desktop-1440x900.png) | [![Tablet Parameter Editor & Rotary Dial](docs/screenshots/verify-tablet-768x1024.png)](docs/screenshots/verify-tablet-768x1024.png) | [![Mobile Responsive Layout](docs/screenshots/verify-mobile-390x844.png)](docs/screenshots/verify-mobile-390x844.png) |

---

## Project Architecture

CircuitForge separates schematic state, Web Worker physics/logic simulation, and Canvas2D visualization cleanly so complex mixed-signal circuits stay responsive at 60 fps across desktop, tablet, and mobile viewports.

```mermaid
flowchart TB
  UI["React UI Shell<br/>(TopBar · Palette · ParameterEditor · AnalogRotaryDial · Scope · Workbench Modals)"]
  Store["Zustand Circuit Store + Undo/Redo<br/>(src/store/circuitStore.ts)"]
  Storage["Offline Storage & Exporters<br/>(IndexedDB · .cforge.json · SVG/PNG · Verilog/VHDL)"]

  UI <--> Store
  UI <--> Storage

  subgraph Worker["Simulation Worker Thread (src/engine/worker/)"]
    Engine["SimEngine Orchestrator<br/>(Frequency-Adaptive Sub-Slicing + Breakpoints)"]
    Net["Netlist Compiler & Wire Graph<br/>(compileNetlist · wireCurrents KCL Laplacian)"]
    Analog["Analog MNA Solver<br/>(Newton-Raphson · BE/TRAP LTE · Nonlinear Models)"]
    Bridge["MixedBridge<br/>(Schmitt ADC Vil/Vih ↔ Thevenin DAC Vol/Voh/Rout)"]
    Digital["4-State Digital Event Engine<br/>(1–64b 0/1/Z/E · Splitter Bit-Threads · Subcircuits · 74xx)"]

    Engine --> Net
    Engine --> Analog
    Engine --> Digital
    Analog <--> Bridge
    Bridge <--> Digital
    Analog --> WireFlow["KCL Current & Digital Light Flow"]
    Digital --> WireFlow
  end

  Store <-->|"Structured Document & Frame Snapshots"| Worker
  Engine -->|"SimFrameSnapshot (Voltages · Wire Flows · Displays · Scope)"| Renderer["Canvas2D Renderer & Oscilloscope<br/>(src/renderer/ · 60fps Viewport-Culled)"]
```

### How the Mixed-Signal Engine Works

1. **Netlist & Bit-Thread Compilation (`src/engine/netlist/`, `src/engine/digital/DigitalSolver.ts`)**
   - `normalizeWires()` splits crossing T-joints cleanly without shorting unintended wires, assigning shared integer node IDs (`0` = Ground) for MNA while building Union-Find 1-bit thread graphs across multi-bit splitters and matching wireless tunnels (`Tunnel`).
2. **Continuous Analog Core (`src/engine/analog/`)**
   - Builds dense Modified Nodal Analysis matrices paired with a Newton-Raphson loop (`pnjlim`/`fetlim` junction limiting, Gmin homotopy stepping on stiff DC convergence), plus Backward-Euler / Trapezoidal numerical integration with LTE adaptive step control for reactive components.
   - `SimEngine.advance()` dynamically computes sub-slices from active AC/pulse frequencies (`>= 24` samples per fastest period) so waveforms remain smooth and aliasing-free across all speed multipliers (`100 µs/s` to `1 s/s`). Pure-digital circuits automatically bypass the MNA matrix solver.
3. **4-State Event-Driven Digital Core (`src/engine/digital/`)**
   - Uses dual `BigInt` (`value`, `unknown`, `error`) bitmasks supporting `1..64`-bit buses and tri-state contention (`0`, `1`, `Z`, `E`).
   - Schedules gate propagation delays on a deterministic `(tick, serial)` min-heap priority queue with automatic oscillation detection (`maxIterations`), persistent component state (edge-triggered flip-flops, counters, RAM/ROM, shift registers, TTY/keyboard), recursive subcircuit evaluation, native `.blif` evaluation, and all 85 `74xx` DIP ICs.
4. **Mixed-Signal Bridges (`src/engine/bridge/MixedBridge.ts`)**
   - Every interface node between analog and digital components automatically inserts a Schmitt-trigger **ADC** (`Vil`/`Vih` hysteresis, selectable `5V CMOS`, `5V TTL`, `3.3V CMOS`, or `Custom`) and a **Thevenin DAC** (`Vol`/`Voh`/`Rout`) with immediate transient breakpoint notification on logic edges.
5. **Kirchhoff Joint & Active-Light Flow (`src/engine/netlist/wireCurrents.ts`)**
   - Tree segments resolve in $O(E)$ leaf-peeling and cyclic parallel branches (e.g., dual parallel LED joints returning to a shared rail) solve a local Kirchhoff Wire-Conductance Laplacian ($L\phi = I_{\text{pin}}$). Pure-digital active paths also route directional light pulses from HIGH drivers across T-joints into illuminated LEDs and displays.

---

## Repository Structure

```text
circuitforge/
├── docs/
│   ├── everycircuit-ux-spec.md        # Clean-room UI/UX & layout benchmark spec
│   ├── design-tokens.json             # Colors, typography, spacing & animation tokens
│   ├── feature-matrix.md              # Analog + Digital + Tools capability matrix
│   ├── logisim-component-catalog.md   # Logisim-evolution component inventory & pin specs
│   ├── logisim-tools.md               # Logisim tool workflows & format specifications
│   └── screenshots/                   # Verification captures & circuitforge-demo.webm
├── src/
│   ├── core/                          # Types, grid geometry, wire normalization, SI unit formatting
│   ├── registry/                      # Component catalog defs, 74xx specs mapping, mixed-signal demos
│   ├── store/                         # Zustand schematic state, undo/redo history, camera & sim sync
│   ├── engine/
│   │   ├── analog/                    # MNA solver, linear Gaussian solver, semiconductor & waveform models
│   │   ├── digital/                   # 4-state LogicValue, DigitalSolver, 74xx specs & evaluators (core, arith/FP, memory/IO, BLIF)
│   │   ├── bridge/                    # MixedBridge Schmitt ADC & Thevenin DAC synchronization
│   │   ├── netlist/                   # Netlist compiler & Kirchhoff wire current/flow Laplacian
│   │   └── worker/                    # SimEngine orchestrator, Web Worker runtime & fallback client
│   ├── renderer/                      # Viewport-culled Canvas2D renderer & vector schematic symbols
│   ├── tools/                         # Chronogram, Combinational Analysis (QMC/K-Map), Test Vectors, Hex Editor, Subcircuits
│   ├── storage/                       # IndexedDB workspace DB & JSON/SVG/PNG/Verilog/VHDL exporters
│   └── components/                    # TopBar, SubHeaderRail, ComponentPalette, CircuitCanvas, Oscilloscope, Rotary Dial, Modals
└── tests/
    ├── unit/                          # Vitest suites (analog/digital solvers, bridges, tools, 10 Logisim circuits, 500-comp perf, all-component matrix)
    └── e2e/                           # Playwright visual & interaction suite across 3 breakpoints
```

---

## Logisim-Evolution & Analog Capabilities

| Domain | Modules & Features Implemented |
|---|---|
| **Analog & Mixed-Signal** | DC / Sine / Pulse / Square / Triangle / Sweep Voltage Sources, Current Source, Ground, Resistor, Potentiometer, Capacitor, Polarized Capacitor, Inductor, Lamp, Transformer, SPST/SPDT/Pushbutton, Coil Relay, Diode, Zener Diode, Shockley Glowing LED, NPN/PNP BJT, NMOS/PMOS MOSFET, Op-Amp, VCVS, VCCS, Voltmeter, Amperemeter, Built-in Demos (`RC → Schmitt → Counter → 7-Seg`, `NE555 → LED`, `Weighted DAC → Op-Amp`) |
| **Wiring & Logic Gates** | Pin In/Out, Logic Probe, Clock, Power-On Reset (`por`), Constant, VDD/DGND, Splitter (`bitMapping`), Tunnel, Pull Resistor, Bit Extender, No-Connect, nMOS/pMOS Pass Transistor, NOT, Buffer, AND/OR/NAND/NOR/XOR/XNOR/Parity (`01`, `0Z` open-drain, `Z1` open-emitter), Tri-State Buffer/Inverter |
| **Plexers, Arithmetic & IEEE FP** | Multiplexer, Demultiplexer, Decoder, Priority Encoder, Bit Selector, Adder, Subtractor, Multiplier, Divider, Negator, Abs, Comparator (`unsigned`/`2C`), Min/Max, Barrel Shifter, Bit Adder, Bit Finder, IEEE-754 FP8 (`MiniFloat`)/FP16/FP32/FP64 (`add`, `sub`, `mul`, `div`, `sqrt`, `cmp`, `itof`, `ftoi`), `bin_to_bcd`, `bcd_to_7seg` |
| **Sequential, Memory, I/O & 74xx** | D/T/JK/SR Flip-Flops, Register, Modulo Counter, Shift Register, PRNG, Async/Sync RAM, Dual-Port RAM, ROM, Push Button, DIP Switch, Toggle/2-Way Switch, Slider, Joystick, Keyboard, Single/Two-Pin/RGB LEDs, LED Bar, 7-Segment, Hex Digit, LED Matrix, TTY, NE555, Buzzer, Digital Scope, RGB Framebuffer, Native `BLIFCircuit`, **85 `74xx` TTL DIP ICs** + `DisplayDecoder` |
| **Interactive Workbench Tools** | **Subcircuits** (+ custom shape Appearance Editor), **Chronogram** (timing capture + WaveDrom JSON / TSV export), **Combinational Analysis** (Truth Table ↔ Quine-McCluskey Boolean ↔ 2–4 var K-Map ↔ Auto Gate Circuit), **Test Vector Runner**, **Hex / Memory Editor** (`v2.0 raw` & `v3.0 hex`), **Export** (`.cforge.json`, Dark/Light SVG & PNG, combinational Verilog `.v` / VHDL `.vhd`) |

---

## Development & Verification

```bash
npm install
npm run dev        # local dev server (http://localhost:5173/)
npm run typecheck  # strict TypeScript verification
npm test           # Vitest suite (13 files, 65 tests: RC/Diode analytics, 10 Logisim circuits, 500-comp perf, all-component matrix)
npm run test:e2e   # Playwright responsive visual & recording suite (1440x900, 768x1024, 390x844)
npm run build      # Production build + PWA service worker
```

### Keyboard & Canvas Controls

- **Tools:** `E` Edit · `P` Poke · `V` Select · `L` Wire · `T` Text
- **Editing & View:** `R` Rotate `90°` · `F` Flip · `W` Toggle Voltage Probe · `Ctrl/Cmd+C`/`V` Copy/Paste · `Del`/`Backspace` Delete · `+`/`-` or Mouse Wheel Zoom · Middle-drag Pan
- **Simulation:** `Space` Play / Pause · `Esc` Cancel placement/wire or clear selection · Bottom `−`/`+` Speed controls (`100 µs/s` – `1 s/s`) · `Ctrl/Cmd+Z` Undo · `Ctrl/Cmd+Y` / `Ctrl/Cmd+Shift+Z` Redo

---

## Clean-Room Licensing & Attribution

- All schematic symbols, UI components, MNA analog solvers, Canvas2D renderers, and TypeScript digital engines in **CircuitForge** are original clean-room implementations with zero copied proprietary code, SVGs, or external cloud dependencies.
- The digital catalog taxonomy, 4-state (`0`/`1`/`Z`/`E`) semantics, Logisim `v2.0 raw` / `v3.0 hex` & test-vector file formats, and synthesis workflows are re-implemented strictly from behavioral specification inspired by **[Logisim-evolution](https://github.com/logisim-evolution/logisim-evolution)** (GPLv3 Java; zero Java code was ported into this codebase).
- Reference documentation compiled during analysis is included in [docs/logisim-component-catalog.md](docs/logisim-component-catalog.md), [docs/logisim-tools.md](docs/logisim-tools.md), [docs/everycircuit-ux-spec.md](docs/everycircuit-ux-spec.md), and [docs/feature-matrix.md](docs/feature-matrix.md).
