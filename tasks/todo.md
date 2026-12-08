# CircuitForge Task Checklist

## Phase 1 & 2 (Completed)
- [x] Initialize `./circuitforge/` repo & directory layout
- [x] Capture EveryCircuit UX across `1440x900`, `768x1024`, `390x844` ([everycircuit-ux-spec.md](file:///c:/Users/NEAVISHRISHVA%20J/Music/StudyNest/circuitforge/docs/everycircuit-ux-spec.md))
- [x] Extract design tokens ([design-tokens.json](file:///c:/Users/NEAVISHRISHVA%20J/Music/StudyNest/circuitforge/docs/design-tokens.json)) and feature matrix ([feature-matrix.md](file:///c:/Users/NEAVISHRISHVA%20J/Music/StudyNest/circuitforge/docs/feature-matrix.md))
- [x] Clone & catalog Logisim-evolution libraries ([logisim-component-catalog.md](file:///c:/Users/NEAVISHRISHVA%20J/Music/StudyNest/circuitforge/docs/logisim-component-catalog.md))
- [x] Document Logisim-evolution interactive tools ([logisim-tools.md](file:///c:/Users/NEAVISHRISHVA%20J/Music/StudyNest/circuitforge/docs/logisim-tools.md))

## Phase 3 (Approved)
- [x] User approves unified architecture plan, M1–M7 scope, and final app name ("CircuitForge")

## Phase 4 (Milestones — Commit After Each)
- [x] **M1**: Vite/React/TS scaffold, Canvas2D dot grid, pan/zoom, orthogonal wire routing/splitting, palette + mobile drawer, EveryCircuit property card + Analog Rotary Dial, Undo/Redo
- [ ] **M2**: Web Worker MNA + NR + BE/Trap solver, analog components, voltage colors, current dot animation, LED glow halos, oscilloscope with draggable probes & stats table
- [ ] **M3**: Event-driven 4-state `1..64`-bit digital engine + full Logisim catalog (`Wiring`, `Gates`, `Plexers`, `Arithmetic`, `FPArithmetic`, `BFH`, `Memory`, `I/O`, `85x 74xx TTL`, `BLIF`) with rotary/choice properties & glowing displays
- [ ] **M4**: Mixed-signal Schmitt ADC + Thevenin DAC bridges, breakpoint sync, unified scope, mixed-signal demo circuits (`RC -> Schmitt -> Counter -> 7-Seg`, etc.)
- [ ] **M5**: Logisim tools (`Poke`/`Edit`/`Select`/`Wire`/`Text`, Subcircuits + Appearance Editor, Chronogram, Combinational Analysis, Test Vectors, Hex Editor)
- [ ] **M6**: IndexedDB local workspaces, JSON import/export, Dark/Light PNG & SVG export, README with licensing/attribution
- [ ] **M7**: 60fps @ 500-component optimization, accessibility audit, full verification suite (analytic RC/diode, gate truth tables, flip-flop timing, tri-state -> X, 10 Logisim reference circuits, 3-breakpoint visual audit + recording)
