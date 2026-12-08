# Logisim-evolution Tools, Interactive Modes, and Utility Subsystems

> Clean-room behavioral specification derived from read-only inspection of `logisim-evolution` (`src/main/java/com/cburch/logisim/` and `com/cburch/hex/`). Logisim-evolution is GPLv3 Java; CircuitForge re-implements these behaviors from specification in TypeScript.

---

## 1. Canvas Tools & Interactive Editing

### 1.1 Library & Tool Abstractions (`com.cburch.logisim.tools.*`, `std.base.BaseLibrary`)
- **`Tool`**: Abstract base defining selection lifecycle (`select(Canvas)`, `deselect(Canvas)`), mouse handlers (`mousePressed`, `mouseDragged`, `mouseReleased`, `mouseMoved`, `mouseEntered`, `mouseExited`), keyboard handlers (`keyPressed`, `keyReleased`, `keyTyped`), `draw(Canvas, ComponentDrawContext)`, `getHiddenComponents(Canvas)`, `getCursor()` (default `CROSSHAIR_CURSOR`), and `_ID` lookup via `LibraryUtil.getName`.
- **`Library`**: Exposes `_ID`, `getTools()`, `getLibraries()`, and `isHidden()`.
- **`Builtin`** (`com.cburch.logisim.std.Builtin`, `_ID = "Builtin"`): Registers `BaseLibrary`, `GatesLibrary`, `WiringLibrary`, `PlexersLibrary`, `ArithmeticLibrary`, `FPArithmeticLibrary`, `MemoryLibrary`, `IoLibrary`, `TtlLibrary`, `HdlLibrary`, `TclLibrary`, `BfhLibrary`, `ExtraIoLibrary`, and `Soc`.
- **`BaseLibrary`** (`com.cburch.logisim.std.base.BaseLibrary`, `_ID = "Base"`, hidden): Bundles `PokeTool`, `EditTool(selectTool, wiring)`, `WiringTool`, `TextTool`, `AddTool(Image.FACTORY)`, and `MenuTool` (`getTool("Text")` resolves to `AddTool(Text.FACTORY)`).

### 1.2 Viewport, Grid, Mouse Mappings & Selection (`gui/main/Canvas.java`, `Selection*.java`, `file/MouseMappings.java`)
- **Snap Grid**: `Canvas.snapToGrid` aligns schematic coordinates to a **10 px** grid.
- **Navigation & Zoom**:
  - `Ctrl+Wheel` and `Ctrl++` / `Ctrl+-` zoom; toolbar/auto-zoom and viewport arrows pan; double middle-click (`BUTTON2`, `clickCount == 2`) recenters when `RECENTER_ON_DOUBLE_MIDDLE_MOUSE` is active.
  - Mouse wheel scrolls vertically (`Shift+Wheel` horizontally); mouse buttons 4–7 scroll horizontally (`unitIncrement * 10`).
  - Dragging near viewport edges runs an `AutoPan` timer (`AUTO_PAN_MARGIN = 32` px, `40 ms` interval).
- **Mouse Mappings** (`MouseMappings.java`, `default.templ`):
  - Default template bindings: Middle click (`Button2`) → `Poke Tool`; Right click (`Button3`) → `Menu Tool`; `Ctrl+Button1` → `Menu Tool`.
  - Pressing a non-`BUTTON1` mapped combination temporarily switches the active tool in `Canvas` and restores `tempTool` on mouse release.
- **Selection Model** (`Selection.java`, `SelectionBase.java`, `SelectionActions.java`):
  - Separates `selected` (anchored circuit elements) from `lifted` (floating duplicated/pasted items). Paste radiates outward to locate conflict-free placement.
- **Undo/Redo** (`proj/Project.java`): `MAX_UNDO_SIZE = 64`, `MAX_REDO_SIZE = 64`.

### 1.3 Core Canvas Tools

| Tool Class | `_ID` | UX Behavior & Modifiers |
|---|---|---|
| `PokeTool` | `"Poke Tool"` | Highlights the clicked wire net (`circ.getWireSet(wire)`) and displays `WireCaret` value using `POKE_WIRE_RADIX1` (default `RADIX_2`) + `POKE_WIRE_RADIX2` (default `RADIX_10_SIGNED`) for width > 1 + `RADIX_FLOAT` for widths 8/16/32/64. Delegates component pokes to `Pokable` → `Caret`. Non-`WireCaret` scrollable carets map wheel events to `VK_UP`/`VK_DOWN`. Dragging empty canvas background without an active caret pans the viewport (`MOVE_CURSOR`). |
| `EditTool` | `"Edit Tool"` | Composites `SelectTool` and `WiringTool`. Draws a green 10×10 `wireLoc` circle when the grid-snapped point satisfies `dx² + dy² < 36` and `isWiringPoint(...)` finds an eligible wire start (excluding midpoints of already-selected wires). Holding `Alt` (`ALT_DOWN_MASK`) forces `SelectTool` mode. A short click (`dx² + dy² <= 4`) on a wiring point falls back to `SelectTool`. Hotkeys: `Delete`/`Backspace` (delete selection or undo last wire), `Insert` (duplicate), Arrow keys (reface), `Ctrl+Space` (rotate right). |
| `SelectTool` | `"Select Tool"` | State machine: `IDLE`, `MOVING`, `RECT_SELECT`. Click inside selection: drag moves; `Shift`-click deselects. Click outside selection: selects component (`Shift` toggles/adds) and enters `MOVING`. Background drag: `RECT_SELECT` marquee (`Shift` toggles enclosed items). Double-click single labeled component: `AutoLabel.askAndSetLabel`. While `MOVING`, `shouldConnect` checks `MOVE_KEEP_CONNECT` (default `true`, inverted by `Shift`) and invokes `MoveGesture` / `ConnectorThread` (A*/Dijkstra grid router with `PriorityQueue<SearchNode>`, `AvoidanceMap`, `MAX_SEARCH_ITERATIONS = 20000`, `MAX_ORDERING_TRIES = 10`, `MAX_SECONDS = 10`), drawing gray preview wires and `COLOR_UNMATCHED` red endpoints. Dispatches keys to `GateKeyboardModifier`, `AutoLabel`, `Delete`/`Backspace`, and component `KeyConfigurator`. |
| `WiringTool` | `"Wiring Tool"` | Draws orthogonal 1- or 2-segment L-shaped wires (`HORIZONTAL`/`VERTICAL` orientation chosen from initial drag axis and flips when dragged back across the start axis). `checkForRepairs` invokes `WireRepair` on nearby components. Shortening mode: dragging backward from either endpoint along an existing wire shortens or removes that segment. `Backspace` undoes `lastAction` if it matches project's last action. |
| `TextTool` | `"Text Tool"` | Edits `TextEditable` labels on existing components (selection first, then circuit) or places `Text.FACTORY` on empty canvas; empty text cancels/deletes the component. Implements `TextEditActions` for undo/redo while editing text. |
| `MenuTool` | `"Menu Tool"` | Opens context menu: `MenuSelection` (Delete/Cut/Copy on multi-selection) or `MenuComponent` (Rotate Left/Right when `StdAttr.FACING` present, Delete, Show Attributes, and custom `MenuExtender.configureMenu` actions). |
| `AddTool` | *(per factory)* | Places `ComponentFactory` instances with `FactoryAttributes` snapped to grid (`SHOULD_SNAP`), rendering ghost preview (magenta when `AutoLabel` is active). Key `X` previews a 2×2 matrix and opens `MatrixPlacerDialog` on release; `R` / direction keys rotate facing; `Escape` reverts to `EditTool`; `Backspace` undoes `lastAddition`. After placement, `ADD_AFTER` (`"edit"` or `"unchanged"`) chooses whether to switch to `EditTool`. |

### 1.4 Keyboard Configurators & Auto-Labeling
- **`BitWidthConfigurator`**: `Alt+<digit>` sets width attributes (e.g., `StdAttr.WIDTH`).
- **`DirectionConfigurator`**: `Alt+Arrow` adjusts facing/label-location attributes.
- **`GateKeyboardModifier`**: Hotkeys for gate size (`S`/`N` narrow, `M` medium, `W` wide) and input count (`=`/`+`/`Add`, `-`/`Subtract`, clamped `[2, MAX_INPUTS]`).
- **`AutoLabel`**: `L` opens label dialog (trailing integer enables auto-increment); `T` toggles visibility; `V` shows; `H` hides; `A` stops auto-numbering. Matrix placement assigns `<base>_X<x>_Y<y>`.

### 1.5 Wire Bundling & Geometric Repair (`CircuitWires.java`, `WireRepair.java`)
- **Net Connectivity**: Union-Find over `Location` nodes builds `WireBundle` objects, decomposing multi-bit buses through `Splitter`s into `WireThread` / `ValuedBus` / `ValuedThread` channels. `Tunnel`s merge bundles across matching trimmed labels; `PullResistor`s attach per-thread pull values. Width mismatches flag `WidthIncompatibilityData`.
- **Geometric Repair (`WireRepair.run`)**:
  1. `doMerges`: merges collinear touching wires.
  2. `doOverlaps`: coalesces overlapping collinear segments via `MergeSets`.
  3. `doSplits`: finds all connection points strictly inside wires (`w.contains(loc) && !loc.equals(w0) && !loc.equals(w1)`) and splits wires at T-junctions and component pins.

### 1.6 Component Poke Interactions (`Pokable` / `Caret`)
- **Input Pin** (`Pin.PinPoker`): Input pins only (poking inside a subcircuit prompts to `cloneAsNewRootState()`). Binary/octal/hex radices toggle/cycle clicked bit or digit group (`0`/`1`, cycling `UNKNOWN` when `ATTR_BEHAVIOR == TRISTATE`), highlight `bitCaret` in red, and accept `0-9`/`a-f`/`A-F`/`?`/`x`. Decimal radices open `EditDecimal`; float radix opens `EditFloat` (`nan`, `inf`, `+inf`, `-inf`, double, `???`).
- **Clock** (`Clock.ClockPoker`): Clicking calls `simulator.tick(1)` ("all clocks tick together").
- **I/O Components**:
  - `Button.Poker`: momentary press (`mousePressed` active, `mouseReleased` rest).
  - `DipSwitch.Poker`: toggles individual switch bit `i` (1–32); optionally persists in `ATTR_POSITIONS`.
  - `Switch.Poker`, `TwoWaySwitch.Poker`: toggles on `mouseReleased`.
  - `Slider.Poker`: drags 12×12 handle across `[0, 255]` (`MAXIMUM_NUMBER_OF_BITS = 8`).
  - `Joystick.Poker`: drags `(xPos, yPos)` clamped to `[-14, 14]`; springs back to `(0, 0)` on `mouseReleased`.
  - `Keyboard.Poker`: accepts typed printable characters, `\b`, `\n`, `FORM_FEED` (12), `Delete`, `Left`, `Right`, `Home`, `End`.
  - `MatrixKeypad.Poker`: momentary 4×4 key press/release.
- **Memory & Sequential**:
  - `Mem.MemPoker` (shared by `Ram` and `Rom`): clicking address column (`AddrPoker`) scrolls with hex/arrows/PgUp/PgDn; clicking data cell (`DataPoker`) enters hex nibbles, navigates with arrows/Space/Enter/Backspace/PgUp/PgDn, zeroes cell on `Delete`, clears memory on `R`/`r`. Right-click `MemMenu` provides Edit (`HexFrame`), Clear, Load Image, Save Image.
  - `RegisterPoker` & `CounterPoker`: hex nibble entry masked to width; `Up`/`Down` increment/decrement.
  - `ShiftRegisterPoker`: selects stage; `Space`/`Tab`/`Backspace`, hex input, `Up`/`Down`, or click toggle on 1-bit stage.
  - `AbstractFlipFlop.Poker`: click toggles center state; `'0'`/`'1'` or `Up`/`Down` sets `FALSE`/`TRUE`.
- **Subcircuit** (`SubcircuitPoker`): Double-click magnifying glass (`dx² + dy² <= 60`) descends into subcircuit's `CircuitState`; single click delegates to interactive `DynamicElementWithPoker` overlays inside custom appearance.

---

## 2. Subcircuits, Dynamic Appearance & Simulation Loop

### 2.1 Subcircuit Appearance & Pin Synchronization (`circuit/appear/`, `gui/appear/`)
- **Appearance Modes** (`CircuitAttributes.APPEARANCE_ATTR`):
  - Built-in generated appearances: `DefaultEvolutionAppearance` (inputs West, outputs East, optional fixed width `25 * FIXED_FONT_CHAR_WIDTH`), `DefaultClassicAppearance` (pins on all 4 edges per `facing.reverse()` with top notch), `DefaultHolyCrossAppearance`.
  - Custom editable graphics (`APPEAR_CUSTOM`): stored as `<appear>` SVG elements with `<circ-port>` and `<circ-anchor>`.
- **Automatic Pin Sync** (`CircuitPins.java`, `PortManager.java`, `AppearancePort.java`):
  - Listens to `Pin` additions, removals, facing/label/type edits, and keeps `AppearancePort` (`INPUT_RADIUS = 4`, `OUTPUT_RADIUS = 5`) and `AppearanceAnchor` synchronized—removing deleted pins and placing new pins near same-facing neighbors or along the bounding box snapped to 10 px grid.
  - `CircuitAppearance.getPortOffsets(facing)` translates relative to anchor and rotates from appearance facing to instance facing.
- **Appearance Editor** (`AppearanceView`, `AppearanceCanvas`, `AppearanceToolbarModel`):
  - Drawing tools: `Select`, `Text`, `Image`, `Line`, `Curve`, `Poly (open/closed)`, `Rectangle`, `RoundRectangle`, `Oval`, zoom `100%..800%`, Z-order Raise/Lower, Add/Remove Control Point, and `ResetAppearanceTool`.
  - `ShowStateTool` (`ShowStateDialog`): checkbox tree over subcircuit hierarchy for `DynamicElementProvider` components (`visible-led`, `visible-rgbled`, `visible-hexdigit`, `visible-sevensegment`, `visible-register`, `visible-counter`, `visible-vga`, `visible-soc-cpu`, `visible-tty`, `visible-dotmatrix`, `visible-ledbar`, `visible-probe`), rendering live state overlays directly on subcircuit instances.

### 2.2 Hierarchical State & Pin Drive Semantics (`CircuitState`, `SubcircuitFactory`, `Pin`)
- `CircuitState` maintains a fast 200×200 coordinate array for grid-aligned points `(x, y)` in `[0, 2000)` with a hash map fallback (`slowpathValues`), plus child `CircuitState` instances per `SubcircuitFactory` component.
- **`Pin` v4.0.0 Drive Model**: `Pin.ATTR_TYPE` (`input`/`output`) and `Pin.ATTR_BEHAVIOR` (`simple`, `tristate`, `pulldown`, `pullup`). `driveInputPin` sets `intendedValue` (`NIL` → `UNKNOWN`); during `propagate`, input pins apply `pull` (`PULL_UP` → pull `Z` bits to `1`, `PULL_DOWN` → pull `Z` bits to `0`), while output pins copy wire `foundValue` upward to parent subcircuit ports (`delay = 1`).

### 2.3 Simulation Loop, Clock Controls & Oscillation Detection (`Simulator.java`, `Propagator.java`, `MenuSimulate.java`)
- **Controls**:
  - **Auto-Propagate Toggle** (`SIMULATE_RUN_TOGGLE`): enables/pauses continuous simulation (`setAutoPropagation`).
  - **Step Simulation** (`SIMULATE_STEP`): pauses auto-propagation and advances one event timestamp (`stepInternal` at `toProcess.peek().timeKey`; toggles clocks first if `autoTicking && !prop.isPending()`).
  - **Reset Simulation**: resets `halfClockCycles = 0`, clears event queue, resets `CircuitState` hierarchy & `PropagationPoints`.
  - **Half-Tick** (`TICK_HALF`, `sim.tick(1)`) & **Full-Tick** (`TICK_FULL`, `sim.tick(2)`): advances `halfClockCycles` and toggles `Clock` / `TickAware` sources / `temporaryClock` (if no clock exists, prompts `ClockSource.doClockDriverDialog`).
  - **Auto-Tick** (`TICK_ENABLE`): ticks at `SUPPORTED_TICK_FREQUENCIES` (24 preset steps from `0.25 Hz` to `2,048,000 Hz`, default `1.0 Hz`); `TickCounter` tracks measured tick rate via WEMA.
- **Event Queue Backends**: `PriorityEventQueue` (`default`/`priority`), `SplayQueue`, `LinkedQueue`, `QueueOfQueues` (`listOfQueues`, `treeOfQueues`).
- **Random Delay Noise (`ATTR_SIM_RAND`)**: Scales delays by `1 << ceil(log2(rand))` and adds random `+1` jitter to non-`SubcircuitFactory` outputs to expose race conditions.
- **Oscillation Detection**: `oscThreshold = Options.ATTR_SIM_LIMIT` (default `1000`). From `iters >= 3 * oscThreshold / 4`, evaluated points are recorded into `PropagationPoints`; at `iters >= oscThreshold`, `isOscillating = true` halts propagation, disables `autoPropagating`, highlights oscillating points, and displays an oscillation error banner.

---

## 3. Chronogram / Timing Diagram (`gui/log/` & `gui/chrono/`)

> Note: Implemented across `com.cburch.logisim.gui.log` (`LogFrame`, `Model`, `OptionsPanel`, `LogThread`, `Signal`, `SignalInfo`, `ComponentSelector`, `SelectionPanel`, `ClockSource`) and `com.cburch.logisim.gui.chrono` (`ChronoPanel`, `LeftPanel`, `RightPanel`, `PopupMenu`).

### 3.1 Signal Selection & Sample Storage
- `ComponentSelector` displays a hierarchical circuit tree of `LoggableContract` components (`ANY_SIGNAL`, `DRIVEABLE_CLOCKS`, `OBSERVEABLE_CLOCKS`).
- `SignalInfo` stores hierarchical `Component[] path` and `Circuit[] circ`, tracking deletes/renames.
- `Model` auto-populates top-level non-subcircuit `LoggableContract` components, deduplicates `Tunnel`s by label and equivalent `Clock`s by `hi:lo:phase`, and places `clockSource` first.
- `Signal` stores run-length-encoded `(Value, long duration)` entries in 512-item chunks up to `historyLimit` (default `400`, configurable `>= 10` or `0` for unlimited).

### 3.2 Granularity & Timing Modes
- **Granularity**: `COARSE` (stable end-of-step/tick states only) vs `FINE` (subscribes to `propagationInProgress` transient events, recording intermediate gate transitions with `gateDelay` default `200 ns`).
- **Timing Modes** (`timeScale` default `5000 ns`, selectable `ns`/`µs`/`ms`/`s`):
  1. **Step (`STEP`)**: Each stable propagation extends signals by `timeScale` (`gateDelay` for `FINE` transients).
  2. **Real-time (`REAL`)**: Uses `System.nanoTime()` delta scaled by `timeScale / 1e9` (min `1`), adding `min(gateDelay, timeScale)` edge transition when signals change.
  3. **Clocked (`CLOCKED`)**: Auto-selected (`CLOCK_DUAL`) when a clock source is present. Modes: `CLOCK_DUAL`, `CLOCK_RISING`, `CLOCK_FALLING`, `CLOCK_HIGH`, `CLOCK_LOW`. Non-triggering steps overwrite current period in `COARSE` mode or log `gateDelay` transitions and pad remaining `cc.lo`/`cc.hi`/`cc.ticks * timeScale` in `FINE` mode.

### 3.3 Waveform UI, Zoom, File Logging & Export
- **Split Panel**: Synchronized `LeftPanel` (signal name, live cursor value, drag-and-drop reorder, Cut/Copy/Paste/Delete/Raise/Lower) and `RightPanel` (`HEADER_HEIGHT = 20`, `SIGNAL_HEIGHT = 30`, `GAP = 2`, per-row image cache capped at `32000 px`). Distinct colors/patterns for `0`/`1`, multi-bit buses (with inline hex/radix values), `Error` (`E`), and `Unknown`/`Floating` (`x`).
- **Interactive Cursor**: Click/drag sets red vertical cursor (`curX`) with yellow time badge on `Timeline` and updates `LeftPanel` values; pinning at right edge auto-scrolls. Right-click sets per-signal `RadixOption` or opens `SelectionPanel`.
- **Zoom**: `Ctrl+Wheel` across levels `1..40` (`tickWidth = 20 * 1.15^(zoom - 20)` anchored at cursor timestamp, guarded by `32000 px` max width).
- **TSV File Logging (`LogThread`)**: Background writer outputs `# mode: ... granularity: ...`, optional header, and tab-separated rows with `\t# <duration>`, flushing every `500 ms` and closing after `10 s` idle.
- **Exports**: Print, **PNG**, **GIF**, **JPG**, **SVG**, **TikZ**, and **WaveDrom JSON** (`{ "signal": [ { "name": ..., "wave": "012x.", "data": [...] } ] }`).

---

## 4. Combinational Analysis (`analyze/`, `circuit/Analyze.java`, `std/gates/CircuitBuilder.java`)

- **Limits**: `MAX_INPUTS = 20`, `MAX_OUTPUTS = 256`. Tabs: **Inputs/Outputs**, **Table**, **Expression**, **Minimized** (`Expression` and `Minimized` auto-disable above `6` inputs unless manually triggered via **Minimize** background solver).
- **Circuit ↔ Model (`circuit/Analyze.java`)**:
  - `getPinLabels` orders pins top-down/left-right (`Location.CompareVertical`), sanitizing labels or defaulting to `a..h` / `x..t`.
  - `computeExpression` propagates symbolic ASTs through `ExpressionComputer` gates (max 100 iterations; throws on cycles/conflicts). Non-combinational or complex circuits fall back to `computeTable` brute-force truth-table simulation (`2^n` rows, detecting oscillation `'@'`, bus error `'E'`, don't-care `'-'`).
- **Truth Table (`TruthTable`, `TableTab`)**: Supports `ZERO`, `ONE`, `DONT_CARE`, `BUS_ERROR`, `OSCILLATE_ERROR`; hypercube implicant row compaction/expansion (`compactVisibleRows` / `expandVisibleRows`), `1.0x–5.0x` table zoom, keyboard/mouse toggle, and `.txt`/`.csv` import/export.
- **Expression Parser (`Parser`)**: 15 precedence levels supporting `0`/`1`, identifiers, postfix `'`, prefix `~`/`¬`/`!`/`˜`, implicit/explicit AND (`*`, `&`, `&&`, `∧`, `⋅`, `∙`), XOR (`^`, `⊕`, `⊻`, `≠`, `≢`), OR (`+`, `|`, `||`, `∨`), XNOR/EQ (`=`, `≡`, `⇔`, `↔`), and keywords `and`/`xor`/`or`; renders in 6 notations (`MATHEMATICAL`, `LOGIC`, `ALTLOGIC`, `PROGBOOLS`, `PROGBITS`, `LATEX`).
- **Minimization (`Implicant`)**:
  - **SOP** (desired `ONE`) and **POS** (desired `ZERO`) via **Quine-McCluskey** prime implicant generation → alternating essential-column and row-dominance reduction → **Petrick's Method** for cyclic cores (selecting minimum prime count with fewest literals).
- **Karnaugh Map (`KarnaughMapPanel`)**: Supports `2–6` variables with Gray-code ordering (`{0, 1, 3, 2, 6, 7, 5, 4}`), **Lined** or **Numbered** style, interactive hover highlighting linked to minimized sub-expressions, and click-to-cycle (`- → 0 → 1 → -`).
- **Build Circuit (`CircuitDetermination`, `CircuitBuilder`)**: Synthesizes multi-input gates or **2-input only** trees or **NAND-only** circuits (disabled if XOR/XNOR/EQ present), with vertical input/inverted-input bus spines, splitters for multi-bit pins, and undoable circuit replacement.

---

## 5. Test Vectors (`gui/test/`, `data/TestVector.java`, `circuit/TestVectorEvaluator.java`)

- **Text Format**: Whitespace-separated columns; `#` line comments. Header specifies Pin/Clock names with optional `[width]` (`1..64`) plus optional `<set>` and `<seq>` columns.
- **Data Tokens**: Underscore-tolerant literals (`0x` hex, `0o` octal, `0b` binary, exact-width binary, signed decimal), `'x'` per digit in non-decimal bases for don't-care bits, `<DC>` (skip check), and `<FLOAT>` (require floating `Z`).
- **Execution (`TestVectorEvaluator`)**:
  - Combinational rows (`seq == 0`) or new `<set>` groups reset simulation state (`prop.reset(); prop.propagate()`). Subsequent sequential rows in the same `<set>` advance `prop.toggleClocks(); prop.step(null)` before driving inputs and propagating.
  - Output validation uses `expected.compatible(actual)` (allowing `x` bits in expected values) and flags oscillation errors.
- **Test Window (`TestFrame` / `TestPanel`)**: Displays `Show`, `Set`, `Status`, `<set>`, `<seq>`, and pin columns; sorts failed rows first within each set/seq; clicking column headers cycles radix `2 → 10 → 16 → 2`; **Show** replays `1..seq` on the live canvas and **Set** applies a single vector (`Ctrl`/`Cmd` suppresses reset) with green/red live divergence tracking.

---

## 6. Hex / Memory Editor (`gui/hex/`, `com/cburch/hex/`)

- **Image File Formats (`HexFile.java`)**:
  - `v2.0 raw`: whitespace-separated hex words, `<count>*<hexval>` RLE (`>= 4` repeat threshold on write, trailing zeros trimmed), `#` comments (also used inside `.circ` files).
  - `v3.0 hex words plain` / `v3.0 hex words addressed`: `<word_addr>: ...` lines, `0x` ignored, truncates after double space (xxd compatibility).
  - `v3.0 hex bytes plain|addressed [big-endian|little-endian]`: byte stream packed into `memWidth`-bit words with byte addresses.
  - Raw `v3.0 binary [big-endian|little-endian]` and escaped `v3.0 ascii [big-endian|little-endian]`.
  - Auto-detection on load (`HexFormatDialog` when ambiguous) and live preview on save.
- **Interactive `HexEditor` / `HexFrame`**: Fixed-width hex offset margin + hex word grid (hex display only), click/drag + `Shift`-navigation range selection, direct hex nibble typing, `Delete` zero-fill, `Address` jump field (`0x`-aware), `Open`/`Save`/`Close`, and clipboard Cut/Copy/Paste (`v3.0 hex plain words` fallback).

---

## 7. TCL Console, HDL-IP, Verilog Import & FPGA Export (Reference / Stretch Scope)

- **TCL Console (`std/tcl/`)**: `TclConsoleReds` (23-in / 19-out REDS console) and `TclGeneric` (ports parsed from inline VHDL entity) communicate over localhost TCP socket with an external `tclsh` wrapper (`force`, `examine`, `run` on `sysclk_i` tick/propagate).
- **HDL-IP & Co-Simulation (`std/hdl/`, `vhdl/`)**: `BlifCircuitComponent` compiles BLIF locally into `DenseLogicCircuit` for native evaluation; `VhdlEntityComponent` / `<vhdl>` items bridge via TCP socket to external QuestaSim/ModelSim (`vsim`).
- **Verilog Import (`verilog/`)**: Invokes external `yosys` to synthesize `.v`/`.sv` into JSON netlist (`YosysJson` → `WordNetlist` → `CircuitLayout`) with configurable undefined-value (`error`/`0`/`1`) and memory mapping policies.
- **FPGA & HDL Export (`fpga/`)**: DRC validation (`Netlist`), clock-tree synthesis, **VHDL** or **Verilog** generation (`CircuitHdlGeneratorFactory`, `ToplevelHdlGeneratorFactory`), board pinout editor (`BoardEditor`), and vendor synthesis/programming wrappers (Quartus, ISE, Vivado, openFPGA).

---

## 8. `.circ` XML Project Format (`file/XmlReader.java`, `XmlWriter.java`, `XmlCircuitReader.java`)

- **Structure**: `<project version="1.0" source="...">` containing:
  - `<lib name="<idx>" desc="...">` with non-default `<tool name="..."><a name="..." val="..."/></tool>` overrides
  - `<main name="..."/>`, `<options>`, `<mappings>`, `<toolbar>` (`<tool>` + `<sep/>`), `<vhdl>`
  - `<circuit name="...">` with `<a .../>`, optional `<appear>` (SVG shapes, `<circ-port>`, `<circ-anchor>`, `<visible-*>`) , `<wire from="(x,y)" to="(x,y)"/>`, `<comp lib="..." name="..." loc="(x,y)">`, and optional `<boardmap>`
- **Canonical Sorting**: `XmlWriter.sort` sorts `<options>`, `<circuit>`, `<comp>`, and `<circ-port>` children for clean version-control diffs.
- **Compatibility Migrations**: `XmlReader.considerRepairs` upgrades `< 2.3.0` (`Edit`), `< 2.6.3` (`#Wiring`/`#Base`), `< 4.0.0` (`Pin` `type`/`behavior`), and `< 4.1.0-dev` (`#FPArithmetic` split).
