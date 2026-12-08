# Logisim-evolution Component Catalog (Source-Verified)

> Clean-room behavioral specification derived from read-only inspection of `logisim-evolution` (`src/main/java/com/cburch/logisim/`). Logisim-evolution is GPLv3 Java; CircuitForge re-implements these components from specification in TypeScript.

---

## 1. Core Data, Value Representation, and Simulation Model

### 1.1 Top-Level Library Registry (`com.cburch.logisim.std.Builtin`)
- **Class**: `com.cburch.logisim.std.Builtin` (`_ID = "Builtin"`, display `"Built-In"`)
- **Registered Sub-Libraries**:
  1. `BaseLibrary` (`com.cburch.logisim.std.base`, `_ID = "Base"`, hidden)
  2. `GatesLibrary` (`com.cburch.logisim.std.gates`, `_ID = "Gates"`)
  3. `WiringLibrary` (`com.cburch.logisim.std.wiring`, `_ID = "Wiring"`)
  4. `PlexersLibrary` (`com.cburch.logisim.std.plexers`, `_ID = "Plexers"`)
  5. `ArithmeticLibrary` (`com.cburch.logisim.std.arith`, `_ID = "Arithmetic"`)
  6. `FPArithmeticLibrary` (`com.cburch.logisim.std.arith.floating`, `_ID = "FPArithmetic"`)
  7. `MemoryLibrary` (`com.cburch.logisim.std.memory`)
  8. `IoLibrary` (`com.cburch.logisim.std.io`)
  9. `TtlLibrary` (`com.cburch.logisim.std.ttl`)
  10. `HdlLibrary` (`com.cburch.logisim.std.hdl`)
  11. `TclLibrary` (`com.cburch.logisim.std.tcl`)
  12. `BfhLibrary` (`com.cburch.logisim.std.bfh`, `_ID = "BFH-Praktika"`)
  13. `ExtraIoLibrary` (`com.cburch.logisim.std.io.extra`)
  14. `Soc` (`com.cburch.logisim.soc`)

### 1.2 Bit-Width Support (`com.cburch.logisim.data.BitWidth`)
- **Supported Widths**: `1..64` bits (`MINWIDTH = 1`, `MAXWIDTH = Value.MAX_WIDTH = 64`), plus `BitWidth.UNKNOWN` (`0`) for width-adapting ports (`Probe`, `PullResistor`, `Wire`).
- **Dropdown Presets**: `{1, 2, 3, 4, 5, 6, 7, 8, 16, 24, 32, 64}` (plus arbitrary integer entry in `[min, max]`).

### 1.3 4-State Multi-Bit `Value` Model (`com.cburch.logisim.data.Value`)
Each `Value` packs `(int width, long error, long unknown, long value)` across up to 64 bits:

| State | `width` | `error` | `unknown` | `value` | Meaning | Default Display |
|---|---|---|---|---|---|---|
| `Value.FALSE` | `1` | `0` | `0` | `0` | Logic 0 | `'0'` |
| `Value.TRUE` | `1` | `0` | `0` | `1` | Logic 1 | `'1'` |
| `Value.UNKNOWN` | `1` | `0` | `1` | `0` | Floating / High-Z (`Z`) | `'U'` |
| `Value.ERROR` | `1` | `1` | `0` | `0` | Bus Conflict / Undefined (`X`/`E`) | `'E'` |
| `Value.NIL` | `0` | `0` | `0` | `0` | 0-bit / Unset | `'-'` |

- **Precedence**: `ERROR` > `UNKNOWN` > `TRUE`/`FALSE` (`error &= mask`, `unknown = unknown & mask & ~error`, `value = value & mask & ~unknown & ~error`).
- **Bus Resolution (`combine`)**:
  - `NIL` is identity (`NIL + v = v`); `UNKNOWN + v = v`; `v + v = v`; `TRUE + FALSE = ERROR`; `ERROR + anything = ERROR`.
  - Multi-bit: `disagree = (v1 ^ v2) & ~(u1 | u2)`; `error = e1 | e2 | disagree`; `unknown = u1 & u2`; `value = v1 | v2`. Undriven nets resolve to `Value.createUnknown(width)`.
  - **Pull Resolution (`pullEachBitTowards`)**: `UNKNOWN` (`Z`) bits on a wire thread take the net's combined `PullResistor` value (`0`, `1`, or `E`); conflicting `0` + `1` pulls resolve to `E`.
- **Gate Primitives on `Value`**:
  - `not()`: `1→0`, `0→1`, `Z→E`, `E→E` (any `Z` becomes `E`).
  - `and()`: `0` dominates (`0 & Z = 0`, `0 & E = 0`); `1 & 1 = 1`; else `E` (`1 & Z = E`).
  - `or()`: `1` dominates (`1 | Z = 1`, `1 | E = 1`); `0 | 0 = 0`; else `E` (`0 | Z = E`).
  - `xor()`: `E` if any bit is `E`/`Z`/`NIL`; else `a ^ b`.

### 1.4 Propagation Delay & Event Engine (`Propagator`, `CircuitWires`)
- Discrete-event queue ordered by `(timeKey, serialNumber)` where `timeKey = clock + delay`.
- `Wire` and `Splitter` and `Tunnel` and `PullResistor` propagate combinationally with **0 delay** inside `CircuitWires`.
- Any component calling `setPort(..., delay <= 0)` clamps to `delay = 1`.
- Optional jitter (`Options.ATTR_SIM_RAND`): scales delays by `1 << ceil(log2(rand))` and adds occasional `+1` delay to non-subcircuit components.
- Oscillation detector halts propagation at `Options.ATTR_SIM_LIMIT` (default `1000`).

---

## 2. Wiring Library (`com.cburch.logisim.std.wiring.WiringLibrary`, `_ID = "Wiring"`)

*(Note: `Splitter` resides in `com.cburch.logisim.circuit.SplitterFactory` and registers in `WiringLibrary`.)*

| Component (`_ID`) | Class | Pins (Dir / Width) | Attributes & Defaults | Behavior, Delay & X/Z Handling |
|---|---|---|---|---|
| **Splitter** (`"Splitter"`) | `SplitterFactory` | `0`: combined `INOUT` (`incoming`); `1..fanout`: split `INOUT` (assigned bit counts) | `facing` (`EAST`), `fanout` (`2`, 1..64), `incoming` (`2`, 1..64), `appear` (`left`/`right`/`center`/`legacy`), `spacing` (`1`, 1..9), `bit0..bitN` (`none` or `1..fanout`) | **0 delay** (`CircuitWires` unites bus threads). Bidirectional; preserves `0`/`1`/`Z`/`E` per bit and merges pull resistors across sides. Bits set to `none` are disconnected. |
| **Pin** (`"Pin"`) | `Pin` | `0`: `OUTPUT` (if `input`) or `INPUT` (if `output`), `width` (1..64) | `facing` (`EAST`), `type` (`input`/`output`), `width` (`1`), `behavior` (`simple`/`tristate`/`pulldown`/`pullup`), `initial` (`0x0`), `radix` (`2`), `appearance` (`NewPins`/`classic`), `label`, `labelloc` (`WEST`), `labelfont` | **Delay 1**. Output pin observes net (`0`/`1`/`Z`/`E`) and forwards up subcircuits. Input pin initializes to `Z` (`tristate`) or `initial`; `pulldown`/`pullup` replace `Z` bits with `0`/`1` (`E` preserved); `tristate` allows driving `Z`. |
| **Probe** (`"Probe"`) | `Probe` | `0`: `INPUT` (`UNKNOWN`, adapts 1..64) | `facing` (`EAST`), `radix` (`2`), `appearance` (`NewPins`/`classic`), `label`, `labelloc`, `labelfont` | Passive observer (**no drive**). Displays `0`/`1`/`U`/`E`/`-` in configured radix. |
| **Tunnel** (`"Tunnel"`) | `Tunnel` | `0`: `INOUT` (`width` 1..64) | `facing` (`WEST`), `width` (`1`), `label` (`""`), `labelfont` | **0 delay**. `CircuitWires` merges all bundles with matching trimmed non-empty `label`. Preserves all 4 states; flags width mismatches. |
| **Pull Resistor** (`"Pull Resistor"`) | `PullResistor` | `0`: `INOUT` (`UNKNOWN`, adapts 1..64) | `facing` (`SOUTH`), `pull` (`"0"`/`"1"`/`"X"`, default `"0"`) | **0 delay**. Replaces `Z` bits on attached net/threads with pull value; `0`+`1` pulls combine to `E`; driven bits unaffected. |
| **Clock** (`"Clock"`) | `Clock` | `0`: `OUTPUT` (`1`) | `facing` (`EAST`), `highDuration` (`1`), `lowDuration` (`1`), `phaseOffset` (`0`), `label`, `labelloc`, `labelfont`, `appearance` | **Delay 1**. Drives `0` when `((ticks + phase) % (high + low)) < low`, else `1`. Never outputs `Z`/`E`. |
| **Power-On Reset** (`"POR"`) | `PowerOnReset` | `0`: `OUTPUT` (`1`) | `facing` (`EAST`), `porsize` (`SIZE_WIDE`), `porTransition` (`HTOL` 1→0 / `LTOH` 0→1), `PorHighDuration` (`2` s, 1..10) | **Delay 1**. Drives start level (`1` for `HTOL`, `0` for `LTOH`), then flips to end level after wall-clock `Swing` timer (`duration * 1000 ms`). |
| **Constant** (`"Constant"`) | `Constant` | `0`: `OUTPUT` (`width` 1..64) | `facing` (`EAST`), `width` (`1`), `value` (`0x1`) | **Delay 1**. Drives constant known bits; increasing width sign-extends from previous MSB. |
| **Power** (`"Power"`) | `Power` | `0`: `OUTPUT` (`width` 1..64) | `facing` (`NORTH`), `width` (`1`) | **Delay 1**. Drives all `1`s (`TRUE`). |
| **Ground** (`"Ground"`) | `Ground` | `0`: `OUTPUT` (`width` 1..64) | `facing` (`SOUTH`), `width` (`1`) | **Delay 1**. Drives all `0`s (`FALSE`). |
| **Do not connect** (`"NoConnect"`) | `DoNotConnect` | `0`: `INOUT` (`width` 1..64) | `width` (`1`) | No-op; suppresses floating/unconnected warnings while asserting expected width. |
| **Transistor** (`"Transistor"`) | `Transistor` | `0`: drain `OUTPUT` (`width`); `1`: source `INPUT` (`width`); `2`: gate `INPUT` (`1`) | `type` (`p`/`n`, default `p`), `facing` (`EAST`), `select` (`top/right`), `width` (`1`) | **Delay 1**. P-type active at `gate=0` (`1→1`, `0→Z`, `Z→Z`, `E→E`); N-type active at `gate=1` (`0→0`, `1→Z`, `Z→Z`, `E→E`). Inactive gate → `Z`. Gate `Z`/`E` → `E` (leaving `Z` source bits `Z`). |
| **Transmission Gate** (`"Transmission Gate"`) | `TransmissionGate` | `0`: drain `OUTPUT` (`width`); `1`: source `INPUT` (`width`); `2`: p-gate `INPUT` (`1`); `3`: n-gate `INPUT` (`1`) | `facing` (`EAST`), `select` (`top/right`), `width` (`1`) | **Delay 1**. Enabled iff `pGate=0 && nGate=1` (passes input `0`/`1`/`Z`/`E`); disabled iff `pGate=1 && nGate=0` (outputs `Z`); conflicting/undefined gates → `E` (preserving `Z` source bits). |
| **Bit Extender** (`"Bit Extender"`) | `BitExtender` | `0`: `OUTPUT` (`out_width`); `1`: `INPUT` (`in_width`); `2` (if `type="input"`): extend bit `INPUT` (`1`) | `in_width` (`8`), `out_width` (`16`), `type` (`zero`/`one`/`sign`/`input`, default `sign`) | **Delay 1**. Truncates when `out_width <= in_width`; else fills upper bits with `0`, `1`, `in[win-1]`, or port `2` (`Z`→`Z`, `E`→`E`). |

---

## 3. Gates Library (`com.cburch.logisim.std.gates.GatesLibrary`, `_ID = "Gates"`)

- **Shared `AbstractGate` Attributes**: `facing` (`EAST`), `width` (`1..64`, default `1`), `size` (`30`/`50`/`70`, default `50`), `inputs` (`2..64`, default `2`), `out` (`"01"` / `"0Z"` / `"Z1"`, default `"01"`), `negate0..negateN` (`false`), `label`, `labelfont`.
- **Shared Propagation Delay**: `GateAttributes.DELAY = 1` for every component in `GatesLibrary`.
- **Shared `out` Mapping (`pullOutput`) & Disconnected Inputs**:
  - Only connected inputs are evaluated (negated inputs apply `Value.not()` first, turning `Z → E`). If any input is disconnected under `Options.GATE_UNDEFINED_ERROR` (or if all inputs are disconnected), output is `E`.
  - `out == "0Z"` turns `1 → Z`; `out == "Z1"` turns `0 → Z` (open-drain / open-collector / pull behavior).

| Component (`_ID`) | Class | Pins | Unique Attributes | Truth Table & X/Z Handling |
|---|---|---|---|---|
| **NOT Gate** (`"NOT Gate"`) | `NotGate` | `0`: `OUT` (`width`), `1`: `IN` (`width`) | `size` (`20`/`30`, default `30`), `out` (`"01"`) | `0→1`, `1→0`, `Z→E`, `E→E`; then `pullOutput`. |
| **Buffer** (`"Buffer"`) | `Buffer` | `0`: `OUT` (`width`), `1`: `IN` (`width`) | `out` (`"01"`) | Passes `0`/`1`/`Z`/`E` (under `GATE_UNDEFINED_ERROR`, `Z→E`); then `pullOutput`. |
| **AND Gate** (`"AND Gate"`) | `AndGate` | `0`: `OUT`, `1..N`: `IN` (`width`) | `AbstractGate` defaults | Any `0→0`; all `1→1`; else `E` (`1 & Z → E`); then `pullOutput`. |
| **OR Gate** (`"OR Gate"`) | `OrGate` | `0`: `OUT`, `1..N`: `IN` (`width`) | `AbstractGate` defaults | Any `1→1`; all `0→0`; else `E` (`0 | Z → E`); then `pullOutput`. |
| **NAND Gate** (`"NAND Gate"`) | `NandGate` | `0`: `OUT`, `1..N`: `IN` (`width`) | `AbstractGate` defaults | Any `0→1`; all `1→0`; else `E`; then `pullOutput`. |
| **NOR Gate** (`"NOR Gate"`) | `NorGate` | `0`: `OUT`, `1..N`: `IN` (`width`) | `AbstractGate` defaults | Any `1→0`; all `0→1`; else `E`; then `pullOutput`. |
| **XOR Gate** (`"XOR Gate"`) | `XorGate` | `0`: `OUT`, `1..N`: `IN` (`width`) | `xor` (`"1"` one-hot / `"odd"` parity, default `"1"`) | `odd`: `1` iff odd count of `1`s; `1`: `1` iff exactly one `1`. Any `Z`/`E` on any connected input → `E`. |
| **XNOR Gate** (`"XNOR Gate"`) | `XnorGate` | `0`: `OUT`, `1..N`: `IN` (`width`) | `xor` (`"1"` / `"odd"`, default `"1"`) | Exact `.not()` of `XorGate`. Any `Z`/`E` → `E`. |
| **Odd Parity** (`"Odd Parity"`) | `OddParityGate` | `0`: `OUT`, `1..N`: `IN` (`width`) | `AbstractGate` defaults | `1` iff odd count of `1`s across inputs; any `Z`/`E` → `E`. |
| **Even Parity** (`"Even Parity"`) | `EvenParityGate` | `0`: `OUT`, `1..N`: `IN` (`width`) | `AbstractGate` defaults | `1` iff even count of `1`s across inputs; any `Z`/`E` → `E`. |
| **Controlled Buffer** (`"Controlled Buffer"`) | `ControlledBuffer` | `0`: `OUT` (`width`), `1`: `IN` (`width`), `2`: `CTRL` (`1`) | `control` (`right`/`left`) | `CTRL=1`: `IN`; `CTRL=0`: `Z`; `CTRL=E`: `E`; `CTRL=Z/NIL`: `E` if `GATE_UNDEFINED_ERROR` else `Z`. |
| **Controlled Inverter** (`"Controlled Inverter"`) | `ControlledBuffer` | `0`: `OUT` (`width`), `1`: `IN` (`width`), `2`: `CTRL` (`1`) | `control` (`right`/`left`), `size` (`20`/`30`) | `CTRL=1`: `IN.not()` (`Z→E`); `CTRL=0`: `Z`; `CTRL=E`: `E`; `CTRL=Z/NIL`: `E` if `GATE_UNDEFINED_ERROR` else `Z`. |
| **PLA** (`"PLA"`) | `Pla` | `0`: `IN` (`in_width`), `1`: `OUT` (`out_width`) | `in_width` (`2`), `out_width` (`2`), `table` (`PlaTable`), `label` | Scans programmable `0`/`1`/`x` AND-OR rows top-down; first match sets known `0`/`1` output (unmatched → `0`). Undefined inputs coerce via `toLongValue() = -1L` and emit known bits. |

---

## 4. Plexers Library (`com.cburch.logisim.std.plexers.PlexersLibrary`, `_ID = "Plexers"`)

- **Shared Propagation Delay**: `PlexersLibrary.DELAY = 3` for all 5 components.
- **Select Width**: `select` (`1..8` bits, `2..256` lines, default `1`).

| Component (`_ID`) | Class | Pins | Attributes & Defaults | Behavior & X/Z Handling (`delay = 3`) |
|---|---|---|---|---|
| **Multiplexer** (`"Multiplexer"`) | `Multiplexer` | `0..N-1`: data `IN` (`width`); `N`: `SEL` (`select`); opt `N+1`: `EN` (`1`); last: `OUT` (`width`) | `facing` (`EAST`), `size` (`40`), `selloc` (`bl`), `select` (`1`), `width` (`1`), `disabled` (`"0"`/`"Z"`), `enable` (`false`) | `EN=0`: `0` or `Z`; `EN=E` (connected): `E`; else `sel` defined → forwards `data[sel]`, `sel` has `E` → `E`, `sel` has `Z` → `Z`. |
| **Demultiplexer** (`"Demultiplexer"`) | `Demultiplexer` | `0..N-1`: `OUT` (`width`); `N`: `SEL` (`select`); opt `N+1`: `EN` (`1`); last: `IN` (`width`) | `facing`, `selloc`, `select` (`1`), `width` (`1`), `tristate` (`false`), `disabled` (`"0"`/`"Z"`), `enable` (`false`) | `EN=0`: all `0`/`Z` per `disabled`; `EN=E`: all `E`; else `out[sel]=IN`, unselected outputs get `Z` (`tristate`) or `0`; `sel` `E` → all `E`, `sel` `Z` → all `Z`. |
| **Decoder** (`"Decoder"`) | `Decoder` | `0..N-1`: `OUT` (`1`); `N`: `SEL` (`select`); opt `N+1`: `EN` (`1`) | Same as `Demultiplexer` (`enable` default `true`) | Drives `1` on `out[sel]` when enabled; unselected outputs get `0` or `Z` (`tristate`). |
| **Priority Encoder** (`"Priority Encoder"`) | `PriorityEncoder` | `0..N-1`: `IN` (`1`); `N`: `OUT` (`select`); `N+1`: `EN_IN` (`1`); `N+2`: `EN_OUT` (`1`); `N+3`: `GS` (`1`) | `facing`, `select` (`3`), `disabled` (`"0"`/`"Z"`) | `EN_IN=0`: `OUT=0/Z`, `EN_OUT=0`, `GS=0`. Else picks highest index `i` with `in[i]==1` → `OUT=i`, `EN_OUT=0`, `GS=1`; if none active → `OUT=Z`, `EN_OUT=1`, `GS=0` (ignores `Z`/`E` on non-winning inputs). |
| **Bit Selector** (`"BitSelector"`) | `BitSelector` | `0`: `OUT` (`group`); `1`: `IN` (`width`); `2`: `SEL` (`ceil(log2(ceil(width/group)))`) | `facing`, `selloc`, `width` (`8`), `group` (`1`, 1..64) | `SEL` containing `Z`/`E` → `Z`; else slices `IN[sel*group .. sel*group + group - 1]` preserving `0`/`1`/`Z`/`E` and zero-padding past `width`. |

---

## 5. Arithmetic & Floating-Point Libraries

### 5.1 Integer Arithmetic (`com.cburch.logisim.std.arith.ArithmeticLibrary`, `_ID = "Arithmetic"`)
All components support `StdAttr.WIDTH` `1..64` bits (`PER_DELAY = 1`).

| Component (`_ID`) | Class | Pins | Attributes & Defaults | Delay | Behavior & X/Z Handling |
|---|---|---|---|---|---|
| **Adder** (`"Adder"`) | `Adder` | `IN0`, `IN1`, `OUT` (`W`), `C_IN`, `C_OUT` (`1`) | `width` (`8`) | `W + 2` | `IN0 + IN1 + C_IN` (`C_IN=Z/NIL` → `0`). Ripples LSB→MSB; from first `Z`/`E` bit upward, sum bits & `C_OUT` become `E` (or `Z` when only `Z`). |
| **Subtractor** (`"Subtractor"`) | `Subtractor` | `IN0`, `IN1`, `OUT` (`W`), `B_IN`, `B_OUT` (`1`) | `width` (`8`) | `W + 4` | Computes `Adder(IN0, ~IN1, ~B_IN)` (`B_IN=Z/NIL` → `0`, `B_OUT = ~C_OUT`). `~` maps `Z→E`. |
| **Multiplier** (`"Multiplier"`) | `Multiplier` | `IN0`, `IN1`, `OUT`, `C_IN`, `C_OUT` (`W`) | `width` (`8`), `mode` (`unsigned` / `twosComplement` / `signedUnsigned`) | `W * (W + 2)` | `IN0 * IN1 + C_IN` (`C_IN=Z/NIL` → `0`). Low `W` bits → `OUT`, high `W` bits → `C_OUT`. Partial `Z`/`E` preserves clean lower bits below `min(unk, err)`. |
| **Divider** (`"Divider"`) | `Divider` | `IN0`, `IN1`, `OUT`, `UPPER`, `REM` (`W`) | `width` (`8`), `mode` (`unsigned` / `twosComplement`) | `W * (W + 2)` | `(UPPER << W | IN0) / IN1` (`UPPER=Z/NIL` → `0`). Divide by `0` uses divisor `1` (`OUT=num, REM=0`). Any `E` → `E`; else any `Z` → `Z`. |
| **Negator** (`"Negator"`) | `Negator` | `IN`, `OUT` (`W`) | `width` (`8`) | `W + 2` | Two's complement `-IN`. Trailing `0`s stay `0` up to first `1`, inverting higher bits; `E`/`Z` propagates upward. |
| **Exponentiator** (`"Exponentiator"`) | `Exponentiator` | `BASE`, `EXP`, `LOW_OUT`, `UPP_OUT` (`W`) | `width` (`32`), `mode` (`unsigned` / `twosComplement`) | `W + 2` | `BASE ^ EXP mod 2^(2W)` (`EXP < 0` → `0`). Undefined inputs coerce via `toLongValue() = -1L` and emit known bits (`1`s). |
| **Square Root** (`"SquareRoot"`) | `SquareRoot` | `IN`, `OUT`, `UPPER`, `REM` (`W`) | `width` (`8`) | `W * (W + 2)` | Unsigned integer `floor(sqrt((UPPER << W) | IN))` and remainder. Any `E` → `E`; else any `Z` → `Z`. |
| **Absolute** (`"Absolute"`) | `Absolute` | `IN`, `OUT` (`W`), `OVERFLOW` (`1`) | `width` (`8`) | `W + 2` | Signed `|IN|`; `OVERFLOW=1` on `-2^(W-1)`. Undefined inputs set `OVERFLOW=E`. |
| **Comparator** (`"Comparator"`) | `Comparator` | `IN0`, `IN1` (`W`), `GT`, `EQ`, `LT` (`1`) | `width` (`8`), `mode` (`twosComplement` / `unsigned`) | `W + 2` | Compares MSB→LSB; stops on highest differing defined bit (ignoring lower `Z`/`E`); `E` before difference sets all `E`; `Z` before difference sets all `Z`. |
| **Minimum and Maximum** (`"MinMax"`) | `MinMax` | `IN0`, `IN1`, `MIN`, `MAX` (`W`) | `width` (`8`), `mode` (`unsigned` / `twosComplement`) | `W + 2` | Outputs `min`/`max` when both fully defined; any `Z`/`E` → both `E`. |
| **Shifter** (`"Shifter"`) | `Shifter` | `IN0`, `OUT` (`W`), `IN1` (`max(1, ceil(log2(W)))`) | `width` (`8`), `shift` (`ll`/`lr`/`ar`/`rl`/`rr`) | `3 * W` | Logical/Arithmetic/Rotate shifts. Undefined distance `IN1` → `E`; defined `IN1` shifts `Z`/`E` bits intact inside `IN0`. |
| **Bit Adder** (`"BitAdder"`) | `BitAdder` | `0`: `OUT` (`ceil(log2(W*N+1))`); `1..N`: `IN` (`W`) | `width` (`8`), `inputs` (`1`, 1..64) | `outWidth` | Popcount of `1` bits across all inputs. Bits differing between `minOnes` and `maxNonZero` become `E`. |
| **Bit Finder** (`"BitFinder"`) | `BitFinder` | `0`: `PRESENT` (`1`); `1`: `INDEX` (`ceil(log2(W))`); `2`: `IN` (`W`) | `width` (`8`), `type` (`low1`/`high1`/`low0`/`high0`) | `outWidth` | Finds first matching bit index. Stops on first `Z`/`E` before match and outputs `PRESENT=E`, `INDEX=E`. |

---

## 6. Base & BFH-Praktika Libraries (`std.base`, `std.bfh`)

- **`BaseLibrary` (`_ID = "Base"`, hidden)**: Registers canvas interaction tools (`Poke Tool`, `Edit Tool`, `Wiring Tool`, `Text Tool`, `Menu Tool`) plus non-simulated annotations `Text` (`_ID = "Text"`, multiline text + formula support) and `Image` (`_ID = "Image"`, embedded raster image with fit/stretch/cover and license/attribution metadata).
- **`BfhLibrary` (`_ID = "BFH-Praktika"`)**:
  - **`BinToBcd`** (`"Binary_to_BCD_converter"`): Input `binvalue` (`4..13` bits, default `9`), outputs decimal digit ports (`1`, `10`, `100`, ...) as 4-bit BCD nibbles (`delay = 1`; undefined inputs coerce to `-1`).
  - **`BcdToSevenSegmentDisplay`** (`"BCD_to_7_Segment_decoder"`): 4-bit `BCD_IN` → 7 active-high segment outputs `A..G` (`0..9` decoded; `10..15` or `Z`/`E` output `Z`, `delay = 1`).

---

## 7. Floating-Point Arithmetic Library (`com.cburch.logisim.std.arith.floating.FPArithmeticLibrary`, `_ID = "FPArithmetic"`)

- **Bit-Width Options (`fpwidth`)**: `{8 (MiniFloat 143), 16 (IEEE binary16), 32 (IEEE binary32, default), 64 (IEEE binary64)}`.
- **Delay**: `FpConstant` uses `delay = 1`; all other 17 components use `(width + 2)` (`FpToFp` uses `fpwidthout`; `FpToInt` uses integer `width`; `IntToFp` uses input integer `width`).
- **4-State / `NaN` / `ERR` Semantics**: Any `Z`, `E`, or `NIL` bit on a float input causes `toDoubleValueFromAnyFloat()` to decode as `NaN`; outputs emit the target format's known `NaN` bit pattern (or `0` on `FpToInt`) and raise `ERR = 1` (except `FpClassificator`, where `Z`/`E` reads `toLongValue() = -1` and asserts `NEGATIVE = 1`, `QUIET_NAN = 1`). `±Inf` propagates with `ERR = 0` unless an operation yields `NaN`.

| Component (`_ID`) | Class | Pins | Attributes & Defaults | Behavior |
|---|---|---|---|---|
| **FP Constant** (`"FPConstant"`) | `FpConstant` | `OUT` (`fpwidth`) | `fpwidth` (`32`), `value` (`0.0`) | Drives encoded constant float (`±0`, `±Inf`, `NaN`, finite). |
| **FP Adder** (`"FPAdder"`) | `FpAdder` | `IN0`, `IN1`, `OUT` (`fpwidth`), `ERR` (`1`) | `fpwidth` (`32`) | `IN0 + IN1` in IEEE `double`. |
| **FP Subtractor** (`"FPSubtractor"`) | `FpSubtractor` | `IN0`, `IN1`, `OUT`, `ERR` | `fpwidth` (`32`) | `IN0 - IN1` in IEEE `double`. |
| **FP Multiplier** (`"FPMultiplier"`) | `FpMultiplier` | `IN0`, `IN1`, opt `IN2` (`FMA`), `OUT`, `ERR` | `fpwidth` (`32`), `multiplyMode` (`multiply`/`fusedMultiplyAdd`) | `IN0 * IN1` or `fma(IN0, IN1, IN2)`. |
| **FP Divider** (`"FPDivider"`) | `FpDivider` | `IN0`, `IN1`, `OUT1` (quot), `OUT2` (rem), `ERR` | `fpwidth` (`32`) | `IN0 / IN1` and `IEEEremainder(IN0, IN1)` (`ERR = 1` if either is `NaN`, e.g., `x / 0`). |
| **FP Negator** (`"FPNegator"`) | `FpNegator` | `IN`, `OUT`, `ERR` | `fpwidth` (`32`) | `-IN` (flips sign bit including `±0.0`, `±Inf`). |
| **FP Exponentiator** (`"FPExponentiator"`) | `FpExponentiator` | `EXPO`, opt `BASE` (`arb`), `OUT`, `ERR` | `fpwidth` (`32`), `mode` (`arb`/`exp`/`expm1`) | `pow(BASE, EXPO)`, `exp(EXPO)`, or `expm1(EXPO)`. |
| **FP Logarithm** (`"FPLogarithm"`) | `FpLogarithm` | `ALOG`, opt `BASE` (`logxy`), `OUT`, `ERR` | `fpwidth` (`32`), `mode` (`logxy`/`log`/`log10`/`log1p`) | `log(ALOG)/log(BASE)`, `ln`, `log10`, or `ln(1+ALOG)`. |
| **FP Square Root** (`"FPSquareRoot"`) | `FpSquareRoot` | `IN0`, `OUT`, `ERR` | `fpwidth` (`32`) | `sqrt(IN0)` (`<0` → `NaN`, `ERR = 1`). |
| **FP Absolute** (`"FPAbsolute"`) | `FpAbsolute` | `IN0`, `OUT`, `ERR` | `fpwidth` (`32`) | `abs(IN0)`. |
| **FP Comparator** (`"FPComparator"`) | `FpComparator` | `IN0`, `IN1`, `GT`, `EQ`, `LT`, `ERR` (`1`) | `fpwidth` (`32`) | IEEE compare (`+0 == -0`); `NaN`/`Z`/`E` sets `GT=EQ=LT=0, ERR=1`. |
| **FP MinMax** (`"FPMinMax"`) | `FpMinMax` | `IN0`, `IN1`, `MIN`, `MAX`, `ERR` | `fpwidth` (`32`) | `min(IN0, IN1)` and `max(IN0, IN1)` (`-0.0 < +0.0`). |
| **FP Round** (`"FPRound"`) | `FpRound` | `IN`, `OUT`, `ERR` | `fpwidth` (`32`), `mode` (`ceil`/`floor`/`round`/`rint`/`truncate`) | Rounding modes preserving `±Inf`; `rint` ties-to-even. |
| **FP Trigonometry** (`"FPTrigonometry"`) | `FpTrigonometry` | `IN`, `SIN`, `TAN`, `COS`, `ERR` | `fpwidth` (`32`), `type` (`trig`/`arc`/`hyp`) | `sin`/`tan`/`cos`, `asin`/`atan`/`acos`, or `sinh`/`tanh`/`cosh` (radians). |
| **FP Classificator** (`"FPClassificator"`) | `FpClassificator` | `IN`, `NEGATIVE`, `ZERO`, `SUBNORMAL`, `NORMAL`, `INFINITE`, `QUIET_NAN` (`1`) | `fpwidth` (`32`) | Inspects sign/exp/fraction fields (`Z`/`E` triggers `NEGATIVE=1, QUIET_NAN=1`). |
| **FP to FP** (`"FPToFP"`) | `FpToFp` | `IN` (`fpwidthin`), `OUT` (`fpwidthout`), `ERR` | `fpwidthin` (`32`), `fpwidthout` (`32`) | Format precision conversion (`8/16/32/64` ↔ `8/16/32/64`). |
| **FP to Int** (`"FPToInt"`) | `FpToInt` | `IN` (`fpwidth`), `OUT` (`width`), `ERR` | `width` (`8`, 1..64), `fpwidth` (`32`), `mode` (`round`/etc.) | Rounds to `long` masked to `width` (`NaN`/`Z`/`E` → `OUT=0, ERR=1`; `±Inf` saturates with `ERR=0`). |
| **Int to FP** (`"IntToFP"`) | `IntToFp` | `IN` (`width`), `OUT` (`fpwidth`), `ERR` | `width` (`8`, 1..64), `fpwidth` (`32`), `mode` (`twosComplement`/`unsigned`) | Converts `BigInteger` (`floatValue()` at 32-bit, else `doubleValue()`); any `Z`/`E` → `NaN, ERR=1`. |

---

## 8. Memory Library (`com.cburch.logisim.std.memory.MemoryLibrary`, `_ID = "Memory"`)

- **Default Delay**: `MemoryLibrary.DELAY = 5` (Flip-Flops `5`, Register/Counter `8`, ShiftRegister/Random `4`, RAM/DualRAM/ROM `10`).
- **Startup State**: `Q = UNKNOWN` when `Memory_Startup_Unknown` preference enabled, else `0`.

| Component (`_ID`) | Class | Pins | Attributes & Defaults | Delay | Behavior & X/Z Handling |
|---|---|---|---|---|---|
| **D Flip-Flop** (`"D Flip-Flop"`) | `DFlipFlop` | `D`, `Clock`, `Q`, `!Q`, `Clear`, `Preset` (all 1-bit) | `trigger` (`rising`/`falling`/`high`/`low`, default `rising`), `label`, `labelfont`, `appearance` | `5` | Captures `D` on trigger only if `0`/`1` (`Z`/`E` holds state). Async `Clear=1→0`, `Preset=1→1`. `!Q = Q.not()` (`Q=Z → !Q=E`). |
| **T Flip-Flop** (`"T Flip-Flop"`) | `TFlipFlop` | `T`, `Clock`, `Q`, `!Q`, `Clear`, `Preset` (all 1-bit) | `trigger` (`rising`/`falling`, default `rising`), `label`, `labelfont`, `appearance` | `5` | Edge-triggered. `T=1` toggles `Q` (`Z` treated as `0`); `0`/`Z`/`E` holds. Async `Clear`/`Preset`. |
| **J-K Flip-Flop** (`"J-K Flip-Flop"`) | `JKFlipFlop` | `J`, `K`, `Clock`, `Q`, `!Q`, `Clear`, `Preset` (all 1-bit) | `trigger` (`rising`/`falling`), `label`, `labelfont`, `appearance` | `5` | Edge-triggered (`00` hold, `01→0`, `10→1`, `11` toggle; `Z`/`E` on `J`/`K` holds). Async `Clear`/`Preset`. |
| **S-R Flip-Flop** (`"S-R Flip-Flop"`) | `SRFlipFlop` | `S`, `R`, `Clock`, `Q`, `!Q`, `Clear`, `Preset` (all 1-bit) | `trigger` (`rising`/`falling`/`high`/`low`), `label`, `labelfont`, `appearance` | `5` | `00` hold, `01→0`, `10→1`, `11` → `ERROR` (ignored, holds `Q`); `Z`/`E` holds. Async `Clear`/`Preset`. |
| **Register** (`"Register"`) | `Register` | `OUT`, `IN` (`width`), `CK`, `CLR`, `EN` (`1`) | `width` (`8`, 1..64), `trigger` (`rising`/`falling`/`high`/`low`), `label`, `labelloc`, `labelfont`, `showInTab`, `appearance` | `8` | Async `CLR=1→0`. On trigger with `EN != 0`, latches `IN` verbatim (including `Z`/`E` bits). |
| **Counter** (`"Counter"`) | `Counter` | `OUT`, `IN` (`width`), `CK`, `CLR`, `LD`, `UD`, `EN`, `CARRY` (`1`) | `width` (`8`, 1..64), `max` (`0xFF`), `ongoal` (`wrap`/`stay`/`continue`/`load`), `trigger` (`rising`/`falling`), `label`, `showInTab`, `appearance` | `8` | Async `CLR=1→0, CARRY=0`. Edge `LD=1` loads `IN & max`; else `EN != 0` steps (`UD=0` down, else up). Undefined state → `E`. Combinational `CARRY = (val == goal)`. |
| **Shift Register** (`"Shift Register"`) | `ShiftRegister` | `IN` (`W`), `SH`, `CK`, `CLR`, `OUT` (`W`), opt `LD` + parallel `IN`/`OUT` stages | `width` (`1`, 1..64), `length` (`8`, 1..64), `parallel` (`true`), `trigger` (`rising`/`falling`), `label`, `appearance` | `4` | Async `CLR=1→0`. Edge `LD=1` loads parallel stages; else `SH != 0` shifts `IN` into stage 0 toward `OUT`. Preserves `Z`/`E`. |
| **Random Generator** (`"Random"`) | `Random` | `OUT` (`width`), `CK`, `NXT`, `RST` (`1`) | `width` (`8`, 1..64), `seed` (`0` time-based), `trigger` (`rising`/`falling`), `label`, `appearance` | `4` | `Xoshiro256PlusPlus` seeded via SplitMix64. `RST=1` resets; edge `NXT != 0` steps PRNG. |
| **RAM** (`"RAM"`) | `Ram` | `Addr` (`addrWidth`), `DataOut` (`1/2/4/8` × `dataWidth`), opt `DataIn`, `OE`, `WE`, `Clk`, `LE`, `BE`, `Clr` | `addrWidth` (`8`, 2..24), `dataWidth` (`8`, 1..64), `enables` (`byte`/`line`), `type` (`volatile`/`nonvolatile`), `clearpin`, `trigger`, `asyncread`, `readbehav` (`raw`/`war`), `byteenables`, `line` (`single`..`octo`), `misaligned`, `databus` (`bibus`/`bidir`/`bibusControlled`) | `10` | Supports separate or bidir bus, byte-enable or multi-word line-enable (`1..8` words), async or sync read (`raw`/`war`). `Clr=1` clears (`0` or `Z`). `OE=0` or undefined `Addr` → `Z` (except plain `bibus`); `E` or misaligned `Addr` → `E`. |
| **Dual Port RAM** (`"DualRAM"`) | `DualRam` | Dual A/B `Addr`, `DataOut`, opt `DataIn`, `OE`, `WE`, `Clk`, `LE`, `BE`, shared `Clr` | Same as `RAM` | `10` | Shared backing `MemContents`; simultaneous write collision logs warning and port B wins. |
| **ROM** (`"ROM"`) | `Rom` | `Addr` (`addrWidth`), `DataOut` (`1..8` × `dataWidth`) | `addrWidth` (`8`, 2..24), `dataWidth` (`8`, 1..64), `line` (`single`..`octo`), `misaligned`, `contents`, `label` | `10` | Combinational lookup. `E` or misaligned `Addr` → `E`; `Z` in `Addr` → `Z`. |

---

## 9. Input/Output & Extra I/O Libraries (`std.io`, `std.io.extra`)

### 9.1 Standard I/O (`com.cburch.logisim.std.io.IoLibrary`, `_ID = "I/O"`)

| Component (`_ID`) | Class | Pins | Key Attributes & Defaults | Behavior & X/Z Handling |
|---|---|---|---|---|
| **Button** (`"Button"`) | `Button` | `0`: `OUT` (`1`) | `facing` (`EAST`), `color` (`WHITE`), `press` (`active`/`passive`), `label` | Momentary `0`/`1` (`delay = 1`). |
| **Dip switch** (`"DipSwitch"`) | `DipSwitch` | `0..N-1`: `OUT` (`1`) | `facing` (`NORTH`), `number` (`8`, 1..32), `resetbehavior` (`open`/`closed`/`last`), `positions` (`0`) | Switch bank (`delay = 1`). |
| **Joystick** (`"Joystick"`) | `Joystick` | `0`: `X`, `1`: `Y` (`bits`) | `facing` (`EAST`), `bits` (`4`, 2..5), `color`, `bg` | Auto-centering analog-style stick (`1 .. 2^bits-1`, `delay = 1`). |
| **Keyboard** (`"Keyboard"`) | `Keyboard` | `CLR`, `CK`, `RE` (in,1); `AVL` (out,1, d=11); `OUT` (out,7 ASCII, d=9) | `buflen` (`32`, 1..256), `trigger` (`rising`/`falling`) | FIFO char buffer; async `CLR`; dequeues on edge with `RE != 0`. |
| **LED** (`"LED"`) | `Led` | `0`: `IN` (`1`) | `facing` (`WEST`), `color`, `offcolor`, `active` (`true`), `label` | Lights iff `IN == active`; `Z`/`E` stays off. |
| **LED Bar** (`"LedBar"`) | `LedBar` | `cols` × 1-bit (`column`) or 1 × `cols`-bit (`row`) | `inputtype` (`column`/`row`), `matrixcols` (`8`, 1..64), `height` (`3`), `color`, `offcolor`, `persist` (`0`) | Lights on `1`; holds `persist` ticks; `Z`/`E` draws error color. |
| **RGB LED** (`"RGBLED"`) | `RgbLed` | `RED`, `GREEN`, `BLUE` (in,1) | `facing` (`WEST`), `active` (`true`), `label` | Additive RGB channels (`Z`/`E` treated as inactive before active-low XOR). |
| **7-Segment Display** (`"7-Segment Display"`) | `SevenSegment` | `separate`: 7/8 × 1-bit (`A..G`, opt `DP`); `bus`: 1 × 7/8-bit | `color`, `offcolor`, `bg`, `active` (`true`), `decimalPoint` (`true`), `inputmode` (`separate`/`bus`), `busside` (`WEST`) | Segments glow when `pin == active`. |
| **Hex Digit Display** (`"Hex Digit Display"`) | `HexDigit` | `HEX` (in,4), opt `DP` (in,1) | `color`, `offcolor`, `bg`, `decimalPoint` (`true`) | Decodes `0..F` (`b`, `d`); `Z`/`E` blanks digit; invalid/DP behaves cleanly. |
| **LED Matrix** (`"DotMatrix"`) | `DotMatrix` | `column` (`cols` × `rows`b), `row` (`rows` × `cols`b), or `select` (`cols`, `rows`) | `inputtype`, `matrixcols` (`5`), `matrixrows` (`7`), `color`, `offcolor`, `persist` (`0`), `dotshape` (`square`/`circle`/`padded square`) | Matrix raster with optional persistence; `select` flags multi-row conflicts as error. |
| **TTY** (`"TTY"`) | `Tty` | `CLR`, `CK`, `WE` (in,1); `IN` (in,7 ASCII) | `rows` (`8`, 1..48), `cols` (`32`, 1..120), `trigger` (`rising`/`falling`), `color`, `bg` | Terminal display (`\f`, `\b`, `\n`, `\r`; undefined `IN` writes `'?'`). |
| **Port I/O** (`"PortIO"`) | `PortIo` | `input`/`output`/`inoutse`/`inoutme` (`1..64` bits) | `number` (`8`), `direction` (`inoutse`) | Bidirectional I/O (`delay = 1`; contention → `E`). |
| **Reptar Local Bus** (`"ReptarLB"`) | `ReptarLocalBus` | 10 ports (FPGA hardware bus) | `label` (`"LocalBus"`) | HDL/FPGA export only (`propagate()` throws `UnsupportedOperationException`). |
| **Telnet** (`"Telnet"`) | `Telnet` | `IN` (8), `OUT` (8), `CLK`, `WR`, `RD`, `AVAIL` | `telnetMode`, `port` (`8000`), `buflen` (`1024`), `trigger` | TCP socket serial interface (`RD=0` → `Z`). |
| **Real-Time Clock** (`"RealTimeClock"`) | `RealTimeClock` | `0`: `OUT` (`64`) | `facing` (`EAST`), `timeType` (ms/s), `porsize` | Outputs epoch ms or s via 10 ms Swing timer (`delay = 1`). |
| **Matrix Keypad** (`"MatrixKeypad"`) | `MatrixKeypad` | `ROW1..4` (in,1), `COL1..4` (out,1) | `mode` (`raw`/`pmod_kypd`), `size`, custom key labels | `raw` forwards pressed row (`Z` unpressed); `pmod_kypd` pulls up (`1` default, `0` pressed, `E` conflict). |
| **RGB Video** (`"RGB Video"`) | `Video` | `P_RST`, `P_CLK`, `P_WE` (1), `P_X`, `P_Y`, `P_DATA` (`3..24` bpp) | `cursor`, `reset` (async/sync), `color` (10 modes), `width` (`128`), `height` (`128`), `scale` (`2`) | Pixel framebuffer updated on rising `P_CLK` with `P_WE=1`. |

### 9.2 Extra I/O (`com.cburch.logisim.std.io.extra.ExtraIoLibrary`, `_ID = "Input/Output-Extra"`)

| Component (`_ID`) | Class | Pins | Key Attributes & Defaults | Behavior & X/Z Handling |
|---|---|---|---|---|
| **Switch** (`"Switch"`) | `Switch` | `0`: `IN`, `1`: `OUT` (`width` 1..64) | `facing`, `width` (`1`), `color` | SPST switch: open → `Z`, closed → forwards `IN` (`delay = 1`). |
| **Buzzer** (`"Buzzer"`) | `Buzzer` | `FREQ` (14), `ENABLE` (1), `VOL` (`vol_width`), `PW` (8) | `freq_measure` (`Hz`/`dHz`), `waveform` (`Sine`/`Square`/`Triangle`/`Sawtooth`/`Noise`), `channel`, `smooth_level/width` | Audio tone generator (`20..20000 Hz`). |
| **Slider** (`"Slider"`) | `Slider` | `0`: `OUT` (`width` 1..8) | `facing`, `width` (`8`), `radix`, `Direction` (`left_to_right`) | Outputs integer slider position (`0..2^width-1`, `delay = 1`). |
| **Digital oscilloscope** (`"Digital Oscilloscope"`) | `DigitalOscilloscope` | `CLK`, `1..N` ch, `EN`, `CLR` | `inputs` (`3`, 1..32), `nState` (`10`, 4..35), `frontlines`, `showclock`, `color` | Embedded canvas multi-channel logic trace widget. |
| **PLA** (`"PlaRom"`) | `PlaRom` | `in`, `out`, `CS` (1) | `inputs` (`4`), `and` (`4`), `outputs` (`4`), `Contents`, `Select` (`low`/`high`) | `Mem.DELAY = 10`; inactive `CS` → `Z`; unprogrammed/X/Z literal → `E`. |
| **Two-Way Switch** (`"TwoWaySwitch"`) | `TwoWaySwitch` | 3 ports (`width` 1..64) | `mode` (`1in2out`/`2in1out`), `facing`, `width` (`1`) | SPDT switch (`delay = 1`); unselected branch in `1in2out` drives `Z`. |
| **2-Pin LED** (`"TWOPINLED"`) | `TwoPinLed` | `Anode`, `Cathode` (in,1) | `color`, `offcolor`, `bipolar`, `reversecolor` | Forward lit when `Anode=1 && Cathode=0`; reverse lit (if `bipolar`) when `0 && 1`. |
| **NE555** (`"NE555"`) | `NE555` | `OUT` (1), plus `TRIG` (1) in monostable | `mode` (`astable`/`monostable`), `r1` (`71660 Ω`), `c1` (`10 µF`) | 10 ms timer RC oscillator (`Vcc=5V`, `R2=1kΩ`); `delay = 1`. |

---

## 10. TTL 74xx Library (`com.cburch.logisim.std.ttl.TtlLibrary`, `_ID = "TTL"`)

- **Count**: 85 `AbstractTtlGate` DIP ICs + 1 auxiliary `DisplayDecoder` class (`not registered in TtlLibrary.DESCRIPTIONS`).
- **Bit Width**: Fixed 1-bit per port.
- **Shared Attributes**: `facing` (`EAST`), `VccGndPorts` (`false`), `ShowInternalStructure` (`false`), `label` (`""`). (`74123` also exposes `1Rext`, `1Cext`, `2Rext`, `2Cext`).
- **Power Gating**: When `VccGndPorts == true` and `GND != 0` or `VCC != 1`, all `outputPorts` drive `Z` (`UNKNOWN`), delay `1` (`74640` also releases `INOUT` buses).

| Chip (`_ID`) | Class | DIP / Active Ports | Function, Pin/Edge Notes, Delay & X/Z Handling |
|---|---|---|---|
| `7400` | `Ttl7400` | 14 / 12 | Quad 2-in NAND (`delay=1`, `a.and(b).not()`). |
| `7402` | `Ttl7402` | 14 / 12 | Quad 2-in NOR right-to-left (`delay=1`, `a.or(b).not()`). |
| `7404` | `Ttl7404` | 14 / 12 | Hex inverter (`delay=1`, `Z/E → E`). |
| `7405` | `Ttl7405` | 14 / 12 | Hex open-drain inverter (`delay=1`, `0→Z`, `1→0`, `Z/E→E`). |
| `7408` | `Ttl7408` | 14 / 12 | Quad 2-in AND (`delay=1`). |
| `7410` | `Ttl7410` | 14 / 12 | Triple 3-in NAND (`delay=2`). |
| `7411` | `Ttl7411` | 14 / 12 | Triple 3-in AND (`delay=2`). |
| `7413` | `Ttl7413` | 14 / 10 | Dual 4-in NAND Schmitt trigger (`delay=3/4`, digital thresholds). |
| `7414` | `Ttl7414` | 14 / 12 | Hex inverter Schmitt trigger (`delay=1`). |
| `7418` | `Ttl7418` | 14 / 10 | Dual 4-in NAND Schmitt trigger (`delay=3/4`). |
| `7419` | `Ttl7419` | 14 / 12 | Hex inverter Schmitt trigger (`delay=1`). |
| `7420` | `Ttl7420` | 14 / 10 | Dual 4-in NAND (`delay=3/4`). |
| `7421` | `Ttl7421` | 14 / 10 | Dual 4-in AND (`delay=3/4`). |
| `7424` | `Ttl7424` | 14 / 12 | Quad 2-in NAND Schmitt trigger (`delay=1`). |
| `7427` | `Ttl7427` | 14 / 12 | Triple 3-in NOR (`delay=2`). |
| `7430` | `Ttl7430` | 14 / 9 | 8-in NAND (`delay=1`). |
| `7432` | `Ttl7432` | 14 / 12 | Quad 2-in OR (`delay=1`). |
| `7434` | `Ttl7434` | 14 / 12 | Hex buffer (`delay=1`, preserves `Z`/`E`). |
| `7436` | `Ttl7436` | 14 / 12 | Quad 2-in NOR (7400 pinout, `delay=1`). |
| `7438` | `Ttl7438` | 14 / 12 | Quad 2-in open-collector NAND (`1&1→0`, else `Z`, `delay=1`). |
| `7442` | `Ttl7442` | 16 / 14 | BCD to 1-of-10 active-low decoder (`10..15→all 1`, `Z/E→all Z`, `delay=1`). |
| `7443` | `Ttl7443` | 16 / 14 | Excess-3 to decimal active-low decoder (`3..12`, `delay=1`). |
| `7444` | `Ttl7444` | 16 / 14 | Gray to decimal active-low decoder (`delay=1`). |
| `7447` | `Ttl7447` | 16 / 14 | BCD to active-low 7-segment decoder + `BI/RBO` `INOUT` (`delay=3`). |
| `7451` | `Ttl7451` | 14 / 10 | Dual AND-OR-INVERT (`delay=3`). |
| `7454` | `Ttl7454` | 14 / 9 | 4-wide AND-OR-INVERT (`delay=3`). |
| `7458` | `Ttl7458` | 14 / 12 | Dual AND-OR (`delay=5`). |
| `7464` | `Ttl7464` | 14 / 12 | 4-2-3-2 AND-OR-INVERT (`delay=7`). |
| `7474` | `Ttl7474` | 14 / 12 | Dual rising-edge D FF w/ async active-low `nCLR`/`nPRE` (`delay=8`, both low→`Q=Z,nQ=E`). |
| `7476` | `Ttl7476` | 16 / 14 | Dual falling-edge JK FF (`VCC=5,GND=13`, `delay=8`). |
| `7485` | `Ttl7485` | 16 / 14 | 4-bit cascading magnitude comparator (`delay=1`). |
| `7486` | `Ttl7486` | 14 / 12 | Quad 2-in XOR (`delay=1`). |
| `7487` | `Ttl7487` | 14 / 10 | 4-bit True/Complement/Zero/One (`delay=1`, undefined `B/C` → `E`). |
| `7493` | `Ttl7493` | 14 / 8 | 4-bit falling-edge ripple counter (`mod 2` + `mod 8`, `delay=4`). |
| `74107` | `Ttl74107` | 14 / 12 | Dual falling-edge JK FF w/ async `nR` (`delay=8`). |
| `74123` | `Ttl74123` | 16 / 10 | Dual retriggerable monostable multivibrator (`Rext`, `Cext`, `tW=0.45*R*C`, `delay=4`). |
| `74125` | `Ttl74125` | 14 / 12 | Quad 3-state buffer, active-low `nOE` (`delay=1`, disabled→`Z`). |
| `74132` | `Ttl74132` | 14 / 12 | Quad 2-in NAND Schmitt trigger (`delay=1`). |
| `74138` | `Ttl74138` | 16 / 14 | 3-to-8 active-low decoder w/ `G1`, `nG2A`, `nG2B` (`delay=1`). |
| `74139` | `Ttl74139` | 16 / 14 | Dual 2-to-4 active-low decoder (`delay=1`). |
| `74148` | `Ttl74148` | 16 / 14 | 8-to-3 active-low priority encoder w/ `nEI`, `nGS`, `nEO` (`delay=1`). |
| `74151` | `Ttl74151` | 16 / 14 | 8-to-1 MUX w/ `Y`, `W` (`!Y`) & `nG` (`delay=1`). |
| `74153` | `Ttl74153` | 16 / 14 | Dual 4-to-1 MUX w/ `n1E`, `n2E` (`delay=1`). |
| `74157` | `Ttl74157` | 16 / 14 | Quad 2-to-1 MUX (`delay=1`). |
| `74158` | `Ttl74158` | 16 / 14 | Quad 2-to-1 inverting MUX (`delay=1`). |
| `74161` | `Ttl74161` | 16 / 14 | 4-bit sync counter w/ async `nCLR`, sync `nLOAD`, `EnP/EnT`, `RC0` (`delay=1`). |
| `74163` | `Ttl74163` | 16 / 14 | 4-bit sync counter w/ sync `nCLR` (`delay=1`). |
| `74164` | `Ttl74164` | 14 / 12 | 8-bit SIPO shift register (`A&B`, async `Clear`, `delay=4`). |
| `74165` | `Ttl74165` | 16 / 14 | 8-bit PISO shift register (async `Shift/Load`, `Clock Inhibit`, `delay=4`). |
| `74166` | `Ttl74166` | 16 / 14 | 8-bit PISO shift register (async `Clear`, sync `Shift/Load`, `delay=4`). |
| `74173` | `Ttl74173` | 16 / 14 | 4-bit D register w/ `nG1/nG2`, 3-state `nM/nN`, async `CLR` (`delay=1`). |
| `74175` | `Ttl74175` | 16 / 14 | Quad D FF w/ complementary `Q`/`nQ` & async `nCLR` (`delay=8`). |
| `74181` | `Ttl74181` | 24 / 22 | 4-bit ALU (`M`, `S3..0`, `nCi`, open-collector `A=B`, `Pn`, `Gn`, `Co`, `delay=1`). |
| `74182` | `Ttl74182` | 16 / 14 | Look-ahead carry generator (`delay=1`). |
| `74190` | `Ttl74190` | 16 / 14 | Sync BCD up/down counter w/ async `nPL`, `TC`, `nRC` (`delay=1`). |
| `74192` | `Ttl74192` | 16 / 14 | 4-bit up/down decade counter w/ `Carry`, `Borrow` (`delay=4`). |
| `74193` | `Ttl74193` | 16 / 14 | 4-bit up/down binary counter (`delay=4`). |
| `74194` | `Ttl74194` | 16 / 14 | 4-bit bidirectional universal shift register (`S1:S0`, `delay=1`). |
| `74240` | `Ttl74240` | 20 / 18 | Octal 3-state inverting buffers (`n1G`, `n2G`, `delay=1`). |
| `74241` | `Ttl74241` | 20 / 18 | Octal 3-state buffers w/ complementary `n1G`, `2G` (`delay=1`). |
| `74244` | `Ttl74244` | 20 / 18 | Octal 3-state buffers (`n1G`, `n2G`, `delay=1`). |
| `74245` | `Ttl74245` | 20 / 18 | Octal 3-state bidirectional transceiver (`DIR`, `nOE`, `delay=1`). |
| `74257` | `Ttl74257` | 16 / 14 | Quad 2-to-1 3-state MUX (`nOE`, `delay=1`). |
| `74259` | `Ttl74259` | 16 / 14 | 8-bit addressable latch (`A2..0`, `D`, `LE`, `MR`, `delay=1`). |
| `74266` | `Ttl74266` | 14 / 12 | Quad 2-in open-collector XNOR (`delay=1`). |
| `74273` | `Ttl74273` | 20 / 18 | Octal D FF w/ async `nCLR` (`delay=8`). |
| `74283` | `Ttl74283` | 16 / 14 | 4-bit binary full adder w/ fast carry (`delay=1`). |
| `74299` | `Ttl74299` | 20 / 18 | 8-bit universal shift register w/ 3-state I/O (`S1:S0`, `nOE1/2`, `delay=1`). |
| `74365` | `Ttl74365` | 16 / 14 | Hex 3-state buffer (`nOE1/2`, `delay=1`). |
| `74374` | `Ttl74374` | 20 / 18 | Octal edge D FF w/ 3-state `nOE` (`delay=1`). |
| `74377` | `Ttl74377` | 20 / 18 | Octal D FF w/ `nCLKen` (`delay=8`). |
| `74381` | `Ttl74381` | 20 / 18 | 4-bit ALU w/ push-pull `Gn`, `Pn` (`delay=1`). |
| `74390` | `Ttl74390` | 16 / 14 | Dual decade ripple counter (`÷2` + `÷5`, `delay=4`). |
| `74393` | `Ttl74393` | 14 / 12 | Dual 4-bit binary ripple counter (`delay=4`). |
| `74541` | `Ttl74541` | 20 / 18 | Octal 3-state buffers (`nOE1/2`, `delay=1`). |
| `74594` | `Ttl74594` | 16 / 14 | 8-bit shift reg + output latch (`nSRCLR`, `nRCLR`, `delay=1`). |
| `74595` | `Ttl74595` | 16 / 14 | 8-bit SIPO shift reg + 3-state output latch (`nOE`, `delay=1`). |
| `74640` | `Ttl74640` | 20 / 18 | Octal inverting 3-state transceiver (`DIR`, `nOE`, `delay=1`). |
| `74670` | `Ttl74670` | 16 / 14 | 4×4 3-state register file (`WA`, `RA`, `nWE`, `nOE`, `delay=1`). |
| `74688` | `Ttl74688` | 20 / 18 | 8-bit identity comparator (`nE`, `nP=Q`, `delay=1`). |
| `744017` | `Ttl744017` | 16 / 14 | Johnson decade counter w/ 10 decoded outputs + `Q5-9` (`delay=4`). |
| `744060` | `Ttl744060` | 16 / 12 | 14-stage binary ripple counter (`delay=4`). |
| `744075` | `Ttl744075` | 14 / 12 | Triple 3-in OR gate (`delay=1`). |
| `744094` | `Ttl744094` | 16 / 14 | 8-bit shift-and-store 3-state register (`STR`, `OE`, `QS1/QS2`, `delay=1`). |
| `747266` | `Ttl747266` | 14 / 12 | Quad 2-in push-pull XNOR gate (`delay=1`). |
| *(unregistered)* `DisplayDecoder` | `DisplayDecoder` | variable | `7-seg` active-low decoder (`en`, `LT`, `BI`, `RBI`, `multibit`, `delay=3`). |

---

## 11. HDL-IP, TCL & System-on-Chip Libraries (`std.hdl`, `std.tcl`, `soc`)

### 11.1 `HdlLibrary` (`com.cburch.logisim.std.hdl.HdlLibrary`, `_ID = "HDL-IP"`)

| Component (`_ID`) | Class | Pins | Attributes & Defaults | Delay & Behavior / X-Z Handling |
|---|---|---|---|---|
| **VHDL Entity** (`"VHDL Entity"`) | `VhdlEntityComponent` | West `in`, East `out`/`inout` parsed from VHDL `port(...)` (`std_logic`, `std_logic_vector`) | `content` (VHDL text), `label`, `labelfont`, `labelvisible` (`false`) | **Delay 1**. Bridges over TCP to QuestaSim/ModelSim; `'0'/'1'` → `0`/`1`, others → `Z`. If simulator stopped/disabled, drives `OUTPUT` pins to `Z` and throws `vhdlSimulationNotEnabled`. |
| **BLIF Component** (`"BLIFCircuit"`) | `BlifCircuitComponent` | West `.inputs`, East `.outputs` (multi-bit `name[n]` aggregated, sorted lexicographically) | `content` (BLIF text), `label`, `labelfont`, `labelvisible` (`false`) | **Delay 1**. Native `DenseLogicCircuit` simulation (`BUF`, `NOT`, `AND`, `OR`, `XOR`, `NAND`, `NOR`, `NXOR`, `ANDNOT`, `ORNOT`, `TRIS`, `TRISI`, `MUX`, `PULLUP`, `PULLDOWN`, `DFF`, `DLATCH`, `DFFSR`). Binary gates coerce `Z`/`E` to `0`; `BUS` merges `0+1→E`; sequential cells coerce stored `Q` to `0`/`1`. |

### 11.2 `TclLibrary` (`com.cburch.logisim.std.tcl.TclLibrary`, `_ID = "TCL"`)

| Component (`_ID`) | Class | Pins | Attributes & Defaults | Delay & Behavior / X-Z Handling |
|---|---|---|---|---|
| **TCL REDS console** (`"TclConsoleReds"`) | `TclConsoleReds` | 23 `IN` (`Hex0_obs`, `Hex1_obs`, `L0..L15_obs`, `Result_A/B_obs`, `seg7_obs`, `sysclk_i`, `rst_in`), 19 `OUT` (`S0..S15_sti`, `Val_A/B_sti`, `rst_o`) | `filePath`, `label`, `labelfont` | **Delay 1**. Bridges over socket to `tclsh`; triggers `sync_force` on any `sysclk_i` transition (including `Z`/edge), else `sync_examine`. |
| **TCL generic** (`"TclGeneric"`) | `TclGeneric` | Parsed from VHDL entity template (must include `sysclk_i` port) | `filePath`, `content`, `label`, `labelfont` | **Delay 1**. Same socket `force`/`examine`/`run` protocol. |

### 11.3 `Soc` (`com.cburch.logisim.soc.Soc`, `_ID = "Soc"`)
Bus-connected SoC components communicate synchronously via zero-tick `SocBusTransaction` (`WORD`/`HALF_WORD`/`BYTE` access) within `propagate`.

| Component (`_ID`) | Class | Pins | Key Attributes & Defaults | Behavior, Delay & X/Z Handling |
|---|---|---|---|---|
| **Risc V IM simulator** (`"Rv32im"`) | `Rv32imRiscV` | `Reset` (1), `Clock` (1), `IRQ0..IRQn` (1) | `resetVector` (`0x0`), `irqWidth` (`0`, 0..32), `plicBaseAddress` (`0x0C000000`), `stateVisible` (`true`), `SocBusSelection` | RV32IM CPU + embedded PLIC (`0x00400000` bytes). Rising `Clock` executes 1 instruction; active-high `Reset` clears registers/CSRs. |
| **Nios2s simulator** (`"Nios2"`) | `Nios2` | `clock`, `reset`, 12 custom-instruction ports (`dataa/b` 32b, `start`, `n` 8b, `a/b/c` 5b, `readra/b`, `writerc`, `result` 32b, `done`), `IRQ0..n` | `resetVector` (`0x0`), `exceptionVector` (`0x14`), `breakVector` (`0x30`), `irqWidth` (`0`), `SocBusSelection` | Nios II CPU; custom instruction drives outputs with **delay 5** (`START` cleared with delay 1); non-binary `DONE` halts; undefined `RESULT` writes `0`. |
| **SoC bus simulator** (`"SocBus"`) | `SocBus` | `Reset` (1) | `TraceSize` (`5`, 1..64), `TraceVisible` (`true`), `SocBusIdentifier` | Routes bus transactions across slaves/sniffers; logs up to `10000` traces. |
| **Memory simulator** (`"Socmem"`) | `SocMemory` | *(0 wire ports; bus slave)* | `StartAddress` (`0x0`), `MemSize` (`10` bits = 1 KiB up to `26` bits = 64 MiB), `SocBusSelection` | Sparse 32-bit word memory (`WORD`/`HALF_WORD`/`BYTE`); unwritten reads return random word. |
| **Parallel I/O expander** (`"SocPio"`) | `SocPio` | `Reset` (1), opt `IRQ` (1), `W` or `2*W` 1-bit I/O pins | `StartAddress`, `width` (`1`, practical 1..32), `direction` (`inputonly`/`bidir`/`outputonly`/`inout`), IRQ/edge-capture attrs | 24-byte MMIO (`DATA`, `DIR`, `IRQ_MASK`, `EDGE_CAPT`, `OUT_SET/CLEAR`). Wire outputs use **delay 10**; `bidir` input bits left high-Z (`!dir`). |
| **VGA screen** (`"SocVga"`) | `SocVga` | *(0 wire ports; slave + sniffer + DMA)* | `StartAddress`, `DisplayMode` (`160x120`..`1024x768`), `BufferAddress`, allowed mode flags | 4-byte mode register + framebuffer bus sniffer for live pixel rendering. |
| **DMA engine** (`"SocDma"`) | `SocDma` | `Reset` (1), `Clock` (1), `IRQ` (1) | `StartAddress`, `BurstSize` (`16`, 1..256), `SocBusSelection`, `DmaSrcBus`, `DmaDstBus` | 24-byte MMIO; transfers up to `BurstSize` words per rising `Clock` (hidden source read, visible dest write); `IRQ` **delay 1**. |
| **JTAG UART** (`"SocJtagUart"`) | `JtagUart` | `Clock`, `Reset`, `IRQ`, Keyboard/TTY handshake pins (10 ports) | `StartAddress`, `Write/ReadFifoSize` (`64`, 8..32768), `Write/ReadThreshold` (`8`), `SocBusSelection` | 8-byte MMIO (`DATA`, `CONTROL`); **delay 5** on all wire outputs. |

*(Note: `com.cburch.logisim.fpga` defines no component library; it implements FPGA board pin definitions, DRC, and VHDL/Verilog export.)*
