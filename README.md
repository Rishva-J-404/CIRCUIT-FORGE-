# CircuitForge

Original mixed-signal analog + digital schematic simulator web application built with React 19, TypeScript, Vite, Zustand, and HTML5 Canvas2D, featuring an interactive dark oscilloscope workbench paired with full 4-state digital logic tools.

## Live Simulation Video & Screenshots

> Click the preview below or open [circuitforge-demo.webm](docs/screenshots/circuitforge-demo.webm) (`1280×800` Playwright recording) to watch live analog current flow, glowing LEDs, oscilloscope waveforms, zoom/speed controls, `74xx` IC search, mixed-signal `RC → 7414 Schmitt → Counter → 7-Seg` simulation, Chronogram analyzer, and local IndexedDB workspace saving.

<video src="docs/screenshots/circuitforge-demo.webm" controls muted loop playsinline width="100%">
  <a href="docs/screenshots/circuitforge-demo.webm">Watch Simulation Demo (circuitforge-demo.webm)</a>
</video>

[![CircuitForge Simulation Demo — Click to play circuitforge-demo.webm](docs/screenshots/verify-desktop-1440x900.png)](docs/screenshots/circuitforge-demo.webm)

| Desktop (`1440×900`) | Tablet (`768×1024`) | Mobile (`390×844`) |
|---|---|---|
| [![Desktop Workspace](docs/screenshots/verify-desktop-1440x900.png)](docs/screenshots/verify-desktop-1440x900.png) | [![Tablet Parameter Editor & Rotary Dial](docs/screenshots/verify-tablet-768x1024.png)](docs/screenshots/verify-tablet-768x1024.png) | [![Mobile Responsive Layout](docs/screenshots/verify-mobile-390x844.png)](docs/screenshots/verify-mobile-390x844.png) |

## Architecture Overview

- **Analog Engine (`src/engine/analog/`)**: Modified Nodal Analysis (MNA) linear solver, Newton-Raphson nonlinear solver with SPICE `pnjlim`/`fetlim` limiting, Gmin stepping fallback, Backward-Euler / Trapezoidal reactive integration with LTE adaptive timestepping, Shockley diodes/LEDs/Zeners, Ebers-Moll BJTs, Level-1 MOSFETs, Op-Amps, transformers, relays, switches, and waveform sources (`DC`, `Sine`, `Pulse`, `Square`, `Triangle`, `Sweep`).
- **4-State Digital Engine (`src/engine/digital/`)**: `BigInt`-backed `1..64`-bit 4-state logic (`0`, `1`, `Z`, `E`), priority-queue discrete event propagation with gate delays, oscillation detector, zero-delay bit-thread `Splitter` & `Tunnel` resolution, pull resistors, all core/arith/floating-point (`8/16/32/64`-bit)/BFH/memory/I-O parts, `BLIFCircuit` native simulation, and 85 `74xx` TTL DIP ICs.
- **Mixed-Signal Bridges (`src/engine/bridge/MixedBridge.ts`)**: Implicit per-pin Schmitt ADC (`Vil`/`Vih` hysteresis, configurable `5V CMOS`, `5V TTL`, `3.3V CMOS`, or `Custom`) and Norton/Thevenin DAC (`Vol`/`Voh`/`Rout`) with transient breakpoint synchronization inside the Web Worker.
- **Interactive Logic Workbench (`src/tools/`, `src/components/tools/`)**:
  - `Edit`, `Poke`, `Select`, `Wire`, and `Text` tools
  - Hierarchical Subcircuits + Appearance Editor with automatic pin sync
  - Chronogram Timing Analyzer with WaveDrom JSON & TSV export
  - Combinational Analysis (Truth Table ↔ Boolean Expression ↔ Quine-McCluskey Minimization ↔ 2–4 var K-Map ↔ Gate Circuit Synthesis)
  - Test Vector Runner
  - Hex / Memory Editor (`v2.0 raw` & `v3.0 hex`)
- **Offline Storage & Export (`src/storage/`)**: Local browser IndexedDB multi-circuit workspaces, `.cforge.json` import/export, Dark/Light PNG & SVG schematic export, and combinational Verilog (`.v`) / VHDL (`.vhd`) export.

## Development & Verification

```bash
npm install
npm run dev        # local dev server
npm run typecheck  # TypeScript check
npm test           # Vitest unit & integration suite (13 files, 65 tests)
npm run test:e2e   # Playwright responsive & simulation recording suite
npm run build      # Production build + PWA service worker
```

### Keyboard Shortcuts

- `E` Edit · `P` Poke · `V` Select · `L` Wire · `T` Text
- `R` Rotate 90° · `F` Flip · `Space` Play / Pause
- `Ctrl/Cmd + Z` Undo · `Ctrl/Cmd + Y` / `Ctrl/Cmd + Shift + Z` Redo
- `Delete` / `Backspace` Delete selection

## Licensing & Clean-Room Attribution

- All schematic symbols, UI controls, MNA analog solvers, Canvas2D renderers, and digital engines in `CircuitForge` are original clean-room implementations written in TypeScript. No external minified code, proprietary SVGs, assets, or cloud APIs were copied.
- The digital logic library inventory, 4-state semantics, pin conventions, `v2.0 raw`/`v3.0 hex` file formats, test vector format, and combinational analysis workflows were re-implemented cleanly from documentation and behavioral specification inspired by **[Logisim-evolution](https://github.com/logisim-evolution/logisim-evolution)** (GPLv3 Java; zero Java code was ported verbatim into this TypeScript codebase).
- All interactive canvas UX tokens, waveform aesthetics, and rotary parameter interaction paradigms were observed behaviorally at layout/design level without copying source artifacts.
