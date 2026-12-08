# Implementation Plan: CircuitForge (Working Title)

## Overview
Build an original, offline-capable mixed-signal circuit simulator PWA combining **EveryCircuit's** real-time animated dark-canvas UX, oscilloscope waveforms, glowing component illumination, and tactile rotary-dial property editor with **Logisim-evolution's** 4-state (`0`/`1`/`Z`/`E`) multi-bit (`1..64`-bit) digital component library and design tools—strictly omitting community feeds, login walls, Examples galleries, bookmarks, comments, and AI chat overlays.

## Clean-Room & Licensing Architecture
- **UI / Analog UX**: 100% original TypeScript + Canvas2D symbols, layouts, and solver written from our own behavioral observations ([everycircuit-ux-spec.md](file:///c:/Users/NEAVISHRISHVA%20J/Music/StudyNest/circuitforge/docs/everycircuit-ux-spec.md), [design-tokens.json](file:///c:/Users/NEAVISHRISHVA%20J/Music/StudyNest/circuitforge/docs/design-tokens.json)). Zero copied JS, WASM, SVGs, branding, or copy text.
- **Digital Logic & Tools**: Clean-room TypeScript implementation derived from documented component behaviors in [logisim-component-catalog.md](file:///c:/Users/NEAVISHRISHVA%20J/Music/StudyNest/circuitforge/docs/logisim-component-catalog.md) and [logisim-tools.md](file:///c:/Users/NEAVISHRISHVA%20J/Music/StudyNest/circuitforge/docs/logisim-tools.md). No GPLv3 Java code is copied; `README.md` will clearly attribute Logisim-evolution and EveryCircuit as behavioral/UX inspirations with clean MIT/Apache-2.0 or dual-notice compliance.

---

## Architecture Decisions

### 1. Tech Stack
- **Language & Build**: TypeScript (`strict`), React 19 + Vite, `vite-plugin-pwa` (offline service worker + IndexedDB).
- **Renderer**: Layered high-DPI **Canvas2D** (`src/renderer/`) — background dot/major grid layer + schematic/wire/glow layer + animated current-dot/overlay/scope layer with viewport culling and object pooling (`60 fps` target at `500+` components, zero heavy WebGL framework overhead, clean headless PNG/SVG export).
- **State & Storage**: **Zustand** store + immutable command history (`64`-step Undo/Redo matching Logisim), **IndexedDB** (`idb`) for local circuit workspaces & custom subcircuit libraries, JSON file import/export, and Dark/Light PNG/SVG schematic export.
- **Testing**: **Vitest** (unit/analytic/numeric verification) + **Playwright** (E2E canvas interaction, 3-breakpoint visual verification, recording).

### 2. Unified Schematic & Netlist Model (`src/core/`)
- **10 px Snap Grid** across a single shared canvas where Analog and Digital parts freely connect.
- **Wire Geometry**: Orthogonal 1- or 2-segment L-routing (`WiringTool` / terminal-to-terminal click), automatic collinear segment merging and T-junction splitting (`WireRepair`), plus `Tunnel` label merging and `Splitter` bit-thread decomposition.
- **Net Compiler (`compileNetlist`)**:
  - Builds Union-Find wire bundles across coordinates and `Tunnel`s, splits multi-bit buses via `Splitter`s into 1-bit `WireThread`s, and enforces width compatibility.
  - Classifies each node/thread:
    - **Analog node** (connected to analog terminals only)
    - **Digital bundle/thread** (connected to digital pins only)
    - **Mixed-signal boundary node** (where a 1-bit digital pin or split wire thread meets an analog terminal — auto-attaches ADC/DAC bridge!). Multi-bit (`>1`) digital buses wired directly to analog pins trigger an inline netlist warning pointing to `Splitter`.

### 3. Mixed-Signal Co-Simulation Engine (`src/engine/` inside Web Worker)
```
UI / Canvas2D (60fps RAF) ◄── TypedArray Snapshot (V, I, 4-state buses, LED glow, scope buffer)
                                        │
                                  Web Worker
                    ┌───────────────────┴───────────────────┐
             Analog MNA Core                       Digital Event Core
      (NR nonlinear + BE/Trap LTE)          (PriorityQueue, 4-state 1..64b, delays)
                    └──────────────┬──────────┬─────────────┘
                              DAC (Thevenin)  ADC (Schmitt)
                         Voh/Vol/Rout -> MNA  Vil/Vih <- Node V
```
- **Analog Core (`src/engine/analog/`)**:
  - **Modified Nodal Analysis (MNA)** supporting `R`, `Pot`, `Lamp`, `DC Motor`, `C`, `Polarized C`, `L`, `Transformer` (2-winding & center-tapped), `Voltage`/`Current` sources (`DC`, `Sine`, `Pulse`, `Square`, `Triangle`, `AC Sweep`), `VCVS`/`VCCS`/`CCVS`/`CCCS`, `SPST`/`SPDT`/`NO`/`NC`/`Relay`, `Diode`/`Zener`/`LED`/`RGB LED`, `NPN`/`PNP` BJT (Ebers-Moll), `NMOS`/`PMOS` MOSFET (Level 1), and `Op-Amp`.
  - **Newton-Raphson** (`maxIter = 50`, `abstol = 1e-12`, `reltol = 1e-4`, `pnjlim`/`fetlim` junction damping, `Gmin` stepping fallback).
  - **Transient Integration**: **Backward Euler** on `t=0` and discontinuous breakpoints (switch/pulse/DAC edges) to prevent trapezoidal ringing, then **Trapezoidal** with **LTE adaptive timestep** (`dt_min = 1e-12 s`).
  - **AC Small-Signal / Frequency Sweep**: Linearized AC MNA around DC operating point for Bode/frequency analysis (`F` button when AC sources exist).
- **Digital Core (`src/engine/digital/`)**:
  - Immutable `LogicValue` packed with `BigInt` (`width: 1..64`, `error: bigint`, `unknown: bigint`, `value: bigint`), exact precedence `ERROR > UNKNOWN > TRUE/FALSE`, `PullResistor` net resolution, and bitwise `0`/`1`/`Z`/`E` rules matching Logisim-evolution.
  - Event-driven `Propagator` priority queue `(timeTicks, serial)` with per-component delays, optional random jitter, and oscillation guard (`simLimit`, default `1000`).
- **Mixed-Signal Bridges (`src/engine/bridge/`)**:
  - **DAC Bridge (Digital → Analog)**: Converts digital pin output into a **Thevenin equivalent** stamped into MNA (`Vth = Voh` for `1`, `Vol` for `0`, high-Z `Gmin` for `Z`, mid-rail + fault marker for `E`; configurable `Voh`, `Vol`, `Rout` per logic family preset `5V CMOS`, `5V TTL`, `3.3V CMOS`, `Custom`).
  - **ADC Bridge (Analog → Digital)**: Samples continuous node voltage `V(node)` after each accepted analog step using configurable **Schmitt hysteresis** (`Vil`, `Vih`) to suppress chatter, generating timestamped digital events into the digital event queue (and `Z` if high-impedance/disconnected).
  - **Breakpoint Sync**: Digital event timestamps act as exact analog breakpoints so switching edges never alias across large timesteps.

### 4. Unified EveryCircuit × Logisim UX (`src/ui/`)
- **Top Bar (`42.8 px`, `#22272C`)**: Brand title + editable circuit title, active tool mode (`Edit/Wire`, `Poke`, `Select`, `Wire`, `Text`), Workbench Tool buttons (`Subcircuits`, `Chronogram`, `Combinational Analysis`, `Test Vectors`, `Hex Editor`), File (`New`, `Templates`, `Import JSON`, `Export JSON`, `Export PNG/SVG`), Settings (`Conventional/Electron`, `ANSI/IEC`, `Logic Family Thresholds`).
- **Component Palette**: Searchable `#17181B` sidebar on desktop (`190.8 px`), collapsible top quick-rail on tablet, overlay drawer on `< 900 px` mobile (`>= 44 px` touch targets). Grouped into **Analog** + **Logisim Digital** (`Wiring`, `Gates`, `Plexers`, `Arithmetic`, `FPArithmetic`, `BFH`, `Memory`, `I/O & Displays`, `74xx TTL (85 ICs)`, `BLIF`, `Subcircuits`).
- **Property Editor + Analog Rotary Dial**: EveryCircuit's collapsible bottom-left card (`#22272C`/`#17181B`) + bottom-right canvas **Analog Rotary Dial** (`#2C2C2C`, `#FFFF00` pointer, color-spectrum ring for LED/display colors) edits **both** Analog values (SI prefixes `1k`, `10u`, `520 nm`) **and** Logisim attributes (`Bit Width 1..64`, `Inputs 2..64`, `Facing`, `Trigger`, `Output 01/0Z/Z1`, `Radix`, `Pin Behavior`, `LED Color`, `Vil/Vih/Voh/Vol`).
- **Oscilloscope + Chronogram**:
  - Canvas-docked EveryCircuit **Oscilloscope** (dual `V`/`mA` axes, draggable `Δ` timebase pill, floating probe badges, expandable `Max/Min/Range/Freq/RMS` table).
  - Docked/modal **Chronogram** drawer (`Step`/`Real`/`Clocked`, `Coarse`/`Fine`, multi-bit bus labels, cursor scrub, WaveDrom/PNG/SVG/TSV export).
- **Live Lights & Animations**: Voltage color-coded wires (`#40EA40` / `#595959` / `#8080FF` / `#8E94A0` / `#FF4D4F`), traveling current dots, and radial bloom glow halos on LEDs, RGB LEDs, Lamps, 7-Segment, Hex Digit, LED Bars, and LED Matrices.

---

## Milestones (`PHASE 4`, commit after each)

- **M1 — Canvas Shell & Responsive Layout**: Vite + React + TS + Zustand + Canvas2D grid (`#000000` dot/major grid), zoom/pan, orthogonal wiring + T-junction splitting, searchable collapsible palette + mobile drawer, EveryCircuit property card + Analog Rotary Dial + contextual bottom bar, Undo/Redo.
- **M2 — Analog Solver & Live Scope**: Web Worker MNA + NR + BE/Trap adaptive solver; all analog primitives (`R`, `Pot`, `Lamp`, `Motor`, `C`, `PolC`, `L`, `Transformer`, `DC/Sine/Pulse/Square/Triangle/Sweep` sources, `Switch/Button/Relay`, `Controlled sources`, `Diode/Zener/LED/RGB`, `BJT`, `MOSFET`, `Op-Amp`, `Meters`); voltage wire colors, current dots, LED glow halos, draggable probe oscilloscope with `Max/Min/Range/Freq/RMS`.
- **M3 — Full Logisim-evolution Digital Engine & Catalog**: Event-driven 4-state `1..64`-bit engine (`BigInt`) + all Logisim categories (`Wiring`, `Gates`, `Plexers`, `Arithmetic`, `FPArithmetic`, `BFH`, `Memory`, `I/O + ExtraIo`, all 85 `74xx` TTL DIPs, native `BLIF`), animated digital lights (`LED`, `RGB`, `7-Seg`, `Hex`, `LED Bar`, `Matrix`, `TTY`, `Buzzer`), all editable via EveryCircuit's rotary/choice property panel.
- **M4 — Mixed-Signal Bridges & Reference Circuits**: Per-pin Schmitt ADC + Thevenin DAC bridges, breakpoint synchronization, unified Analog+Digital scope probing, plus built-in local showcase templates (e.g., `RC -> Schmitt Trigger -> 4-bit Counter -> 7-Segment`, `555 Timer -> LED Blinker`, `DAC -> Op-Amp Filter -> Scope`).
- **M5 — Logisim Tools Suite**: `Poke` / `Edit` / `Select` / `Wire` / `Text` modes (incl. Pin/Clock/Keypad/RAM/Counter/Flip-Flop pokes), **Subcircuits + Appearance Editor** (custom SVG shapes + live state overlays), **Chronogram** timing analyzer, **Combinational Analysis** (Truth Table ↔ Boolean Parser ↔ Quine-McCluskey + Petrick ↔ 2–6 var K-Map ↔ Multi/2-in/NAND Circuit Builder), **Test Vectors** runner, and **Hex/Memory Editor** (`v2.0 raw` / `v3.0 hex`).
- **M6 — Offline Workspaces & Export**: IndexedDB multi-circuit workspace manager, JSON `.cforge.json` import/export, optional `.circ` Logisim XML import + VHDL/Verilog combinational export (stretch), Dark/Light PNG & SVG schematic export. *(Social/account/community/bookmarks/comments intentionally omitted per user directive.)*
- **M7 — Polish, Accessibility, 60fps Stress & Verification**: 500-component 60fps performance profiling, WCAG keyboard nav + ARIA labels, complete Vitest unit/analytic/truth-table/10-reference-circuit verification, Playwright 3-breakpoint screenshot side-by-side audit + browser video/recording.

---

## Risks & Mitigations
| Risk | Impact | Mitigation |
|---|---|---|
| Trapezoidal ringing on mixed-signal DAC steps | High | Force 1–2 Backward Euler steps at every DAC/switch breakpoint before resuming Trapezoidal + LTE timestep control |
| Floating/high-Z pin interacting with analog node | High | Model `Z` on DAC pins as open-circuit (`Gmin = 1e-12 S`) and drive ADC to `Z` when attached analog node is isolated/floating |
| 60fps drops at 500 components | Medium | Viewport bounding-box culling, cached offscreen static grid, pre-allocated typed arrays in worker snapshots, `devicePixelRatio` bounded to `<= 2` |
| External process tools (`vsim` VHDL, `tclsh`, `yosys`) in browser | Medium | Implement native `BLIF` simulation in TS; keep external desktop socket bridges out of browser scope and propose pure-TS VHDL/Verilog HDL export as stretch |

## Open Questions for Approval
1. **Final App Name**: Keep `"CircuitForge"` or choose a different final name?
2. **SoC (`Rv32im` / `Nios2`) & HDL Export Scope**: Include `SoC` components (`Rv32im`, `Nios2`, `SocBus/Mem/PIO/VGA/DMA/JTAG`) in M3 or defer them after M5? Confirm native TS VHDL/Verilog export as optional stretch while omitting desktop-only `vsim`/`tclsh`/`yosys` external binaries.
3. **Plan Sign-Off**: Approve Phase 3 architecture + community-free M6 scope so I can start Milestone M1?
