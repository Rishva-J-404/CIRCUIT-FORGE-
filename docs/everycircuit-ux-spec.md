# EveryCircuit UX & Visual Language Specification (Clean-Room)

> Observed live on `https://everycircuit.com/app` across Desktop (`1440x900`), Tablet (`768x1024`), and Mobile (`390x844`). Only UX behavior, layout geometry, color/typography tokens, and network metadata were observed—no minified JS/WASM source or SVGs were copied.

---

## 1. Captured Screenshots

- **Desktop (`1440x900`):** [everycircuit-desktop-1440x900.png](file:///c:/Users/NEAVISHRISHVA%20J/Music/StudyNest/circuitforge/docs/screenshots/everycircuit-desktop-1440x900.png) — Shows left `Components` sidebar (`190.8 px`), top oscilloscope with `0.1 s Δ` timebase pill and expanded `Max/Min/Range/Freq/RMS` table, live `100 Hz` Sine -> `220 Ω` -> glowing green LED -> Ground circuit, and bottom Simulation/Action bar.
- **Tablet (`768x1024`):** [everycircuit-tablet-768x1024.png](file:///c:/Users/NEAVISHRISHVA%20J/Music/StudyNest/circuitforge/docs/screenshots/everycircuit-tablet-768x1024.png) — Shows `Components` collapsed into the top horizontal icon rail, selected `220 Ω` Resistor highlighted in `#FFFF00`, bottom-left Parameter Editor (`v Resistor`, blue focus ring `#043AA3`), contextual component buttons (`W`, `R`, `C`, `Del`), and bottom-right canvas-rendered Analog Rotary Dial (`1..9`, `#FFFF00` pointer, `+`/`−` step buttons).
- **Mobile (`390x844`):** [everycircuit-mobile-390x844.png](file:///c:/Users/NEAVISHRISHVA%20J/Music/StudyNest/circuitforge/docs/screenshots/everycircuit-mobile-390x844.png) — Shows horizontal top-bar overflow, collapsed accordion strip, full-width scaled oscilloscope (`Max/Min/Range/Freq/RMS`), active schematic, and compact bottom controls.

---

## 2. Layout Architecture & Breakpoint Behavior

### 2.1 Desktop Shell (`1440x900`)
1. **Top Bar (`42.8 px` tall, `#22272C`):**
   - Left icon tabs (`Examples`, `Workspace`, `Community`, `Bookmarks`, `Trash` — `180 px`).
   - Center promo banner + `Upgrade` button.
   - Right actions (`+ New circuit`, `Search`, `Sign up`, `Log in`, `⋮` overflow menu with `User manual`, `Full screen`, `Settings`, `What's new`, `Gallery`, `Code of conduct`).
   - *Settings modal* holds 2 toggles: `Conventional current` (checked by default) and `IEC symbols` (unchecked).
2. **Accordion Sub-Header (`30.8 px` tall, `y = 42.8 px`, `#22272C`):**
   - Collapsible workspace/social panels (`Community`, `Circuit [Save]`, `Muse AI beta`, `Components`).
   - When `Components` is collapsed on desktop/tablet, remaining sub-header width renders a horizontally scrollable inline quick-place icon rail.
3. **Left Component Palette (`190.8 px` wide expanded, `#17181B`):**
   - Search bar (`30 px` tall, `#111214` fill, `#2E353C` border) + 13 collapsible categories containing 54 components (`22x22 px` buttons, `12 px` intra-category gap, `16.8 px` inter-category gap).
4. **Main Canvas (`#000000`):**
   - Subtle dark minor dot grid (`#141414`) with faint major square markers (`#232323`).
   - Oscilloscope panel occupies the upper canvas region when probes are active.
5. **Bottom-Left Floating Parameter Editor (`208 px` wide) & Bottom-Right Analog Rotary Dial:**
   - Appears when a component or node is selected; collapses cleanly with `v <ComponentName>`.
   - Contains `Label`, waveform toggle buttons (`Constant`, `Sine`, `Pulse` as `26x26 px` `.choice-underlined` icons), and editable SI-prefixed parameter rows (`220 Ω`, `100 Hz`, `5 V`, `520 nm`).
   - Numeric focus spawns a canvas-rendered circular **Analog Rotary Dial** (`105 px` diameter, `#2C2C2C` outer ring, `#141414` center, digits `1–9`, `#FFFF00` pointer triangle, `+`/`−` step circles). Wavelength parameters switch the dial to a color-spectrum dot ring.
6. **Bottom Simulation & Action Bar (`36 px` tall):**
   - Left (when component selected): `30x30 px` contextual buttons (`Show/Hide waveform: W`, `Rotate: R`, `Flip: F`, `Cut: C`, `Delete: Del`) spaced on a `40 px` pitch (`10 px` gap).
   - Center/Left-adjacent (`224.25 px`): `Simulation` label + `Pause/Run (Space)`, `Rewind (Esc)`, `Simulation speed (S)` + `Frequency-domain (F)` when AC sources exist.
   - Right (`120 px`): `Take a screenshot` (Dark/Light PNG export modal), `Undo (Ctrl+Z)`, `Redo`.

### 2.2 Tablet (`768x1024`) & Mobile (`390x844`) Observations & CircuitForge Improvements
- **Observed limitations in EveryCircuit:**
  - EveryCircuit keeps a fixed `1036 px` top bar that clips/scrolls horizontally below `1024 px`.
  - On `390x844` mobile, opening `Components` (`190.8 px`) squeezes the canvas to `206 px` wide, colliding the Parameter Editor and Rotary Dial, and triggering OverlayScrollbars on the `36 px` bottom bar when parameters are open.
- **CircuitForge Responsive Plan:**
  - Remove social/community/promo/login/Examples/Muse-AI clutter so the top bar fits cleanly at all 3 breakpoints (`1440x900`, `768x1024`, `390x844`) without horizontal overflow.
  - Render Component Palette and Parameter Editor as **overlay drawers / bottom sheets** on `< 900 px` screens with `>= 44x44 px` touch hit targets instead of squeezing the canvas.

---

## 3. Interaction Grammar

| Action | Desktop / Mouse & Keyboard | Touch / Mobile |
|---|---|---|
| **Place component** | Click icon in sidebar/rail -> places onto canvas | Tap icon -> drops at viewport center or tap target |
| **Wire terminals** | Click terminal A, then click terminal B (auto-orthogonal routing + junction dots) | Tap terminal A, tap terminal B |
| **Select / Deselect** | Click component/wire (`#FFFF00` highlight); click background to clear | Tap component/wire; tap background |
| **Move** | Drag selected component(s) on grid; wires follow orthogonally | Touch-drag component |
| **Rotate / Flip / Cut / Delete** | `R` (Rotate), `F` (Flip), `C` (Cut), `Del` (Delete) or click `30x30` contextual buttons | Tap contextual action bar icons |
| **Pan / Zoom** | Drag empty canvas to pan; scroll wheel to zoom around cursor | Single-finger drag to pan; two-finger pinch to zoom |
| **Edit value** | Click parameter field + type SI value (`1k`, `220`, `100n`) + `Enter`, OR drag circular Analog Rotary Dial / `+`/`−` | Tap row -> drag Analog Rotary Dial ring smoothly |
| **Toggle probe & axis** | `W` (`Show/Hide waveform`), toggle time/Y scaling via `0.1 s Δ` draggable pill, `▼`/`▲` stats drawer | Tap eye button / scope pill |
| **Simulation control** | `Space` (Play/Pause), `Esc` (Rewind), `S` (Speed rotary dial), `Ctrl+Z` (Undo) | Tap Play/Pause, Rewind, Speed dial |

---

## 4. Visual Language & Simulation Feedback

- **Voltage Color Coding:**
  - Positive nodes/wires: `#40EA40` (bright green)
  - Neutral / `0 V` Ground: `#595959` neutral gray wire with `#8080FF` `0 V` label
  - Negative nodes/wires: `#8080FF` (periwinkle/indigo)
- **Current Flow Animation:** Bright `#40EA40` circular dots (`~4-5 px` diameter, `~16 px` spacing) travel along conducting paths in conventional current direction (`+` to `−`), with speed and visual intensity proportional to current magnitude.
- **Component Illumination:** Active LEDs emit a radial `#24FF00` bloom halo; switches, lamps, and 7-segment displays animate state continuously on the canvas.
- **Oscilloscope Rendering:**
  - Dual Y-axes (`V` left, `mA` right), faded historical sweep trail behind active sample markers at the right edge, floating mini-waveform probe badges anchored near probed nodes/components.
  - Expandable measurement strip (`#1C1C1C`) displaying `Max`, `Min`, `Range`, `Freq`, and `RMS` per channel.

---

## 5. Network Metadata & Save/Export Findings

- **Method & Tooling Note:** Captured via Playwright `page.networkRequests()` across Desktop, Tablet, and Mobile sessions (Playwright's browser sandbox does not expose `.har` export, `page.evaluate` is disabled, and `rea-agents` CLI `7.0.0` requires `Node.js >= 24.22.1` while the host runs `Node.js v24.14.0`).
- **Observed Requests (Metadata Only):**
  - Shell & fonts: `GET /app`, `everycircuit.css`, `overlayscrollbars.min.css`, Google Fonts `Montserrat (400, 700)`.
  - Local simulation engine: `GET /wasm/sim_mt.js?v=edcddb23a40ce988` (`200`), `GET /wasm/sim_mt.wasm?v=edcddb23a40ce988` (`200`).
  - Icons & thumbnails: `GET /images/devices/symbol_*.svg` (`200`), `GET /images/symbols/symbol_*.svg` (`200`), `GET /thumbnail/<id>` (`200`).
- **Save / Export Findings:**
  - Simulation, component editing, and `Save` validation run locally in-browser with **0** `POST`/`PUT` API calls as a guest (`LOGIN_REQUIRED` for cloud Save/Public publishing, Bookmarks, and Comments).
  - **No JSON/netlist import/export exists in EveryCircuit's UI**—only `Take a screenshot` (`circuit.png` Dark/Light PNG export) and `Share` URL modal. CircuitForge will add full clean-room **local JSON import/export + IndexedDB persistence + Dark/Light PNG export** directly.
