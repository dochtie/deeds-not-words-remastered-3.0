# E2E Test Infrastructure — DEEDS NOT WORDS: 1909

> **Suite Architecture**: Strictly opaque-box, requirement-driven Playwright E2E suite (`e2e/`) covering Tiers 1–4 across all **55 Features (`F01–F55`)** and **15 Edge Cases (`E01–E15`)** for the Scottish P7 Edwardian Social Justice 3D game (*DEEDS NOT WORDS: 1909*).

---

## 1. Purpose & Strict Opaque-Box / Anti-Cheating Rules

This E2E suite treats the built web application (`dist/` served via `vite preview`) as a true opaque box, simulating real P7 pupils and teachers on school Chromebooks.

### Permitted Observation & Interaction Surface
- **Real User Inputs**: Keyboard (`WASD`, Arrows, `Shift`, `Space`, `E`, `F`, `R`, `M`, `P`, `Escape`), Mouse drag (3rd-person chase camera orbit), Pointer/Touch (`hasTouch: true` D-pad & action controls), and real UI clicks (including Pause Menu → Teacher Tools).
- **Locked Contract H DOM Selectors**: Verbatim `data-testid` attributes defined in `e2e/helpers/app.ts` (`TEST_IDS`, 72 explicit selectors + 12 dynamic `scrapbook-card-<id>` cards).
- **Locked Contract H Read-Only Telemetry**: Strictly frozen read-only `window.__DNW_STATE__` (23 fields, zero mutators/teleporters/cheats).
- **Browser APIs**: Playwright network/console/pageerror monitors, Playwright PNG element/page screenshots, and standard `localStorage` (`deeds_not_words_save_v1`) / Web Speech browser-boundary setup (`addInitScript` for corruption/policy/missing-TTS testing and read-only `SpeechSynthesis.prototype` spying).

### Strictly Forbidden Practices
- **Zero imports from `src/`** anywhere under `e2e/`.
- **Zero state-mutating backdoors**: Never mutate game state via `page.evaluate`, never add cheat/teleport/complete methods to `window`.
- **Zero app mocking**: Never mock Three.js, game core logic, or local `./assets/art/*.png` responses in Tiers 1–4.
- **Never use `canvas.toDataURL()`** for WebGL blank-canvas verification (Three.js defaults to `preserveDrawingBuffer: false`). Always use Playwright element screenshots (`locator.screenshot({ type: 'png' })`) decoded via pure Node (`node:zlib`) in `expectCanvasRendered()`.
- **Zero skipped, empty, or tautological tests**: No `.skip`, `.fixme`, `expect(true).toBe(true)`, or silent catch blocks hiding assertion failures.

---

## 2. Runner & Pre-Installed Chromium Setup (Zero Browser Downloads)

- **Playwright Package**: `@playwright/test@1.65.2` (matches pre-installed `/opt/ms-playwright/chromium-1255`).
- **Browser Cache Path**: `PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright` (automatically defaulted in `e2e/playwright.config.ts` if `/opt/ms-playwright` exists).
- **IMPORTANT**: **DO NOT run `npx playwright install`** — Chromium 1255 is already pre-installed in `/opt/ms-playwright`.

### Headless WebGL 2.0 SwiftShader Flags & 2-vCPU Guardrails

Configured in [`e2e/playwright.config.ts`](./e2e/playwright.config.ts):

| Setting | Value | Rationale |
| :--- | :--- | :--- |
| Chromium Args | `--use-gl=angle`, `--use-angle=swiftshader`, `--enable-unsafe-swiftshader`, `--ignore-gpu-blocklist` | Enables software Vulkan SwiftShader WebGL 2.0 in headless Linux Chromium |
| `workers` / `fullyParallel` | `1` / `false` | Prevents 2-vCPU SwiftShader frame starvation & shader compile timeouts |
| `viewport` / `deviceScaleFactor` | `1280×720` / `1` | Tight Chromebook 16:9 baseline (specific specs also test `1366×768` & `deviceScaleFactor: 2`) |
| `timeout` / `expect.timeout` | `90_000ms` / `15_000ms` | Tolerates ~5–15 FPS software WebGL shader compile and 3D navigation |
| `actionTimeout` / `navigationTimeout` | `15_000ms` / `30_000ms` | Stable clicks/navigation without premature flakes |
| `video` / `trace` / `screenshot` | `'off'` / `'retain-on-failure'` / `'only-on-failure'` | Eliminates ffmpeg CPU contention against SwiftShader |
| Key Tap Hold (`pressKey`) | `>= 110ms` | Ensures at least 1–2 frames on 10–15 FPS SwiftShader register edge presses |

---

## 3. Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `BASE_URL` | `http://127.0.0.1:4173` | Optional URL of an already-running preview server. When set, Playwright skips starting its internal `webServer`. When unset, Playwright runs `npm run preview -- --host 127.0.0.1 --port 4173 --strictPort`. |
| `DNW_SCREENSHOT_DIR` | `./test-results/qc-screenshots` | Output directory for Visual QC screenshots captured by `captureQcScreenshot()`. |
| `PLAYWRIGHT_BROWSERS_PATH` | `/opt/ms-playwright` | Pre-installed Playwright browser binary cache (zero downloads). |
| `CI` | unset | When set, enables `forbidOnly`, disables `reuseExistingServer`, and sets `retries: 1`. |

---

## 4. Commands (Type-Check, Discovery & Progressive Tier Execution)

Run from `/home/antigravity/deeds-not-words-1909`:

```bash
# 1. Strict TypeScript check for E2E suite (isolated e2e/tsconfig.json)
npx tsc -p e2e/tsconfig.json --noEmit

# 2. Playwright spec discovery check (zero browser execution)
npx playwright test --list -c e2e/playwright.config.ts

# 3. Progressive tier execution (auto-launches vite preview on 127.0.0.1:4173)
npx playwright test -c e2e/playwright.config.ts --grep @tier1
npx playwright test -c e2e/playwright.config.ts --grep @tier2
npx playwright test -c e2e/playwright.config.ts --grep @tier3
npx playwright test -c e2e/playwright.config.ts --grep @tier4

# 4. Run full Tiers 1–4 suite
npx playwright test -c e2e/playwright.config.ts

# 5. Run against an already-running preview server + custom QC screenshot folder
BASE_URL=http://127.0.0.1:4173 DNW_SCREENSHOT_DIR=./test-results/qc-screenshots \
  npx playwright test -c e2e/playwright.config.ts
```

> **Note on `e2e/node-builtins.d.ts`**: Created as a minimal ambient shim because `node_modules/@types/node` was absent during E2E authoring. If M1 installs `@types/node`, `e2e/node-builtins.d.ts` can be deleted cleanly without changing any E2E code.

---

## 5. Visual QC Screenshot Manifest

Specs automatically capture full-viewport PNGs into `$DNW_SCREENSHOT_DIR` (default `test-results/qc-screenshots/`) for human/agent `view_file` visual inspection during M7:

| File | Captured By | Visual QC Inspection Criteria |
| :--- | :--- | :--- |
| `01_title_screen.png` | `tier1/01-boot-assets-title.spec.ts` | Multi-panel GTA `title_splash.png` crisp, outfit/sash selectors legible, Start CTA clear |
| `02_gameplay_3d.png` | `tier1/02-world-render-movement.spec.ts` | Live golden-hour 3D Edwardian city, crisp HUD bars, rotating 2D minimap, zero overlap |
| `03_mission_briefing.png` | `tier3/01-mission1-meters-newspaper-save.spec.ts` | Comic-inked Dr Elsie Inglis portrait, alignment badge, readable P7 briefing & Read-Aloud CTA |
| `04_newspaper_frontpage.png` | `tier3/01` or `tier3/02` (when triggered) | Edwardian front-page newspaper typography, dynamic headline, legible Continue button |
| `05_m6_grand_march.png` | `tier4/01-classroom-m6-grand-march-report.spec.ts` | 30+ 3D marchers & banners in formation behind player along Grand March route (`< 80` draw calls) |
| `06_strategy_report_card.png` | `tier4/01-classroom-m6-grand-march-report.spec.ts` | Complete P7 Strategy Report Card with 3 CfE prompts fitting single `1280×720` screen for Google Classroom |
| `07_dyslexia_1280x720.png` | `tier2/03-viewport-dyslexia-modal-pause.spec.ts` | `.dyslexia-mode` open sans-serif typography & generous spacing with zero HUD clipping at `1280×720` |
| `08_scrapbook_12_cards.png` | `tier4/03-classroom-asn-journey-and-reset.spec.ts` | 12-card History Postcard Scrapbook grid showing unlocked primary quotes & locked district hints |
| `09_pause_teacher_tools.png` | `tier4/01-classroom-m6-grand-march-report.spec.ts` | Pause Menu with expanded Teacher Tools Drawer displaying all 8 Mission Jumps, Explorer/Free-Roam & Reset |

---

## 6. Read-Only Telemetry & Helper Reference (`e2e/helpers/app.ts`)

- **23 Frozen Read-Only Fields (`DnwTelemetrySnapshot`)**: `screen`, `paused`, `playerPos`, `currentDistrict`, `activeVehicleKind`, `publicSupport`, `pressCoverage`, `alertStars`, `arrestCount`, `activeMissionId`, `activeStepIndex`, `stepProgress`, `completedSlots`, `collectedPostcardsCount`, `marchersRecruited`, `radioStation`, `muted`, `dyslexiaMode`, `noArrestMode`, `freeRoamMode`, `fps`, `drawCalls`, `webglOk`.
- **Diagnostics**: `attachDiagnostics`, `expectZeroRuntimeErrors`, `expectLocalOnlyAssets` (verifies zero external hosts, zero 4xx/5xx, valid PNG headers & Chromebook byte budgets for all 6 `./assets/art/*.png`).
- **PNG Canvas Verification**: Pure-Node `node:zlib` `decodePngRgba`, `analyzePngBuffer`, `expectCanvasRendered`, `comparePngBuffers`.
- **Real-Input & Steering**: `pressKey` (`>= 110ms`), `holdKey`, `holdKeys`, `holdKeyUntil`, `holdKeyUntilMoved`, `dragCamera`, `movePlayerTowards` (empirical basis-vector calibration + AABB sidestep), `searchNearbyAndInteract`.
- **Resilient UI Helpers**: `openPauseMenu`, `openTeacherTools` (handles collapsed or expanded drawer), `closePauseMenu`, `setToggleState` (works for `<button>` or `<input type="checkbox">`, scoped inside `modal-pause`), `toggleDyslexiaMode`, `enableExplorerMode`, `teacherJumpToMission` (handles briefing-first or direct-playing), `dismissNewspaperIfOpen` (spin-animation retry), `resetSaveViaTeacherTools` (handles `window.confirm` or inline confirmation).
- **Classroom Guards**: `assertTelemetryInvariants`, `assertViewportFit`, `assertZeroViolenceOnPage`, `installTtsSpy`, `stubMissingTts`, `captureQcScreenshot`.

---

## 7. Complete Traceability Matrices (`F01–F55` & `E01–E15`)

### 7.1 55-Feature Coverage Matrix (`F01–F55` — 55/55 Covered)

| ID | Feature | Spec File(s) | Tier(s) |
| :--- | :--- | :--- | :--- |
| **F01** | Vite + TS + Three.js Scaffold | `tier1/01-boot-assets-title.spec.ts` | `@tier1` |
| **F02** | Relative Base Path & Zero External CDN | `tier1/01-boot-assets-title.spec.ts` | `@tier1` |
| **F03** | Chromebook 60fps WebGL Optimization (`<80` draw calls, DPR `<=1.5`, context loss) | `tier1/02-world-render-movement.spec.ts`, `tier2/01-storage-tts-webgl-resilience.spec.ts` | `@tier1`, `@tier2` |
| **F04** | GitHub Pages Relative Subpath Runtime Contract | `tier1/01-boot-assets-title.spec.ts` | `@tier1` |
| **F05** | Core Logic Runtime Invariants (bounds, clamping, persistence) | `tier1/02`, `tier2/01`, `tier2/02`, `tier3/01`, `tier4/02` | `@tier1`–`@tier4` |
| **F06** | 600m × 600m 6-District Edwardian Grid & Perimeter Clamp | `tier1/02-world-render-movement.spec.ts`, `tier2/02-input-physics-nonviolence-bounds.spec.ts` | `@tier1`, `@tier2` |
| **F07** | District NW: Princes Parade & Gardens | `tier1/02`, `tier1/03`, `tier3/01` | `@tier1`, `@tier3` |
| **F08** | District NE: Fleet Press Quarter | `tier1/02`, `tier1/03` | `@tier1` |
| **F09** | District CW: WSPU HQ & Tea Rooms | `tier1/02`, `tier1/03`, `tier3/02` | `@tier1`, `@tier3` |
| **F10** | District CE: Market Square & Clocktower | `tier1/02`, `tier3/02` | `@tier1`, `@tier3` |
| **F11** | District SW: Royal Mile & Bail House | `tier1/02`, `tier3/04`, `tier4/01` | `@tier1`, `@tier3`, `@tier4` |
| **F12** | District SE: Parliament Square | `tier1/02`, `tier3/04`, `tier4/01` | `@tier1`, `@tier3`, `@tier4` |
| **F13** | Procedural Canvas 3D Textures & Wall Decals | `tier1/01`, `tier1/02` | `@tier1` |
| **F14** | Street Furniture & Landmarks | `tier1/02`, `tier3/04` | `@tier1`, `@tier3` |
| **F15** | AABB Building Collision & Sliding | `tier1/02`, `tier2/02` | `@tier1`, `@tier2` |
| **F16** | Articulated 3rd-Person Player Character & Customisation | `tier1/01`, `tier1/02`, `tier3/01` | `@tier1`, `@tier3` |
| **F17** | GTA-Style 3rd-Person Chase Camera & Mouse Orbit | `tier1/02-world-render-movement.spec.ts` | `@tier1` |
| **F18** | Keyboard, Mouse & Touch Input Manager | `tier1/02`, `tier2/02`, `tier3/03` | `@tier1`, `@tier2`, `@tier3` |
| **F19** | Edwardian Safety Bicycle | `tier1/03`, `tier3/01` | `@tier1`, `@tier3` |
| **F20** | WSPU 1910 Open-Top Campaign Motorcar | `tier1/03`, `tier3/02` | `@tier1`, `@tier3` |
| **F21** | Press Delivery Van | `tier1/03-vehicles-and-trams.spec.ts` | `@tier1` |
| **F22** | 2 Live Autonomous Double-Decker Trams | `tier1/03-vehicles-and-trams.spec.ts` | `@tier1` |
| **F23** | Vehicle Borrowing & Non-Violent Physics | `tier1/03`, `tier2/02` | `@tier1`, `@tier2` |
| **F24** | Animated Citizens & Anti-Farming Interaction | `tier3/01-mission1-meters-newspaper-save.spec.ts` | `@tier3` |
| **F25** | Patrolling Bobbies & Inspector MacLeod | `tier3/02`, `tier3/04` | `@tier3` |
| **F26** | `3★+` Police Barricades & `4★–5★` Black Maria Safety | `tier3/02`, `tier3/04` | `@tier3` |
| **F27** | Grand March Formation AI (30+ Marchers, `<80` draw calls) | `tier4/01-classroom-m6-grand-march-report.spec.ts` | `@tier4` |
| **F28** | Dual-Meter Strategy System (Support vs Press & Profile) | `tier1/04`, `tier2/01`, `tier3/01`, `tier4/02` | `@tier1`–`@tier4` |
| **F29** | `1★–5★` Constable Alert & Reload/Jump `0★` Reset | `tier2/01`, `tier3/02`, `tier3/04` | `@tier2`, `@tier3` |
| **F30** | Safe Houses (WSPU Tea Rooms & Bookshop) | `tier3/02-branching-m2-alert-safehouse-bail-m3.spec.ts` | `@tier3` |
| **F31** | Non-Violent Arrest & Bail Newspaper Framing | `tier2/02`, `tier3/02`, `tier4/02` | `@tier2`–`@tier4` |
| **F32** | 6-Mission Branching Campaign Director | `tier3/01`, `tier3/02`, `tier3/04`, `tier4/02` | `@tier3`, `@tier4` |
| **F33** | Mission 1: *Hot Off the Press* | `tier3/01-mission1-meters-newspaper-save.spec.ts` | `@tier3` |
| **F34** | Mission 2: *Voice of the People* (`M2A`/`M2B`) | `tier3/02`, `tier4/02` | `@tier3`, `@tier4` |
| **F35** | Mission 3: *Deeds on the Skyline* | `tier3/02-branching-m2-alert-safehouse-bail-m3.spec.ts` | `@tier3` |
| **F36** | Mission 4: *The Pillar-Box & The Petition* (`M4A`/`M4B`) | `tier3/04`, `tier4/02` | `@tier3`, `@tier4` |
| **F37** | Mission 5: *Breaking the Cordon* | `tier3/04-teacher-jump-explorer-m4-m5.spec.ts` | `@tier3` |
| **F38** | Mission 6: *The Grand March* (Finale) | `tier4/01-classroom-m6-grand-march-report.spec.ts` | `@tier4` |
| **F39** | 12 Hidden History Postcards | `tier1/05`, `tier4/03` | `@tier1`, `@tier4` |
| **F40** | 6 Custom GTA-Style Illustrated PNG Assets & Byte Budgets | `tier1/01-boot-assets-title.spec.ts` | `@tier1` |
| **F41** | Web Audio Street Gramophone Radio (3 Stations + Off) | `tier1/04`, `tier3/03` | `@tier1`, `@tier3` |
| **F42** | Procedural Web Audio SFX Suite (Zero External Audio) | `tier1/04`, `tier3/03` | `@tier1`, `@tier3` |
| **F43** | Instant Classroom Mute Toggle (`M`, HUD, Pause + TTS Cancel) | `tier1/04`, `tier3/03` | `@tier1`, `@tier3` |
| **F44** | Edwardian-meets-GTA Responsive Chromebook Design System | `tier1/01`, `tier2/03` | `@tier1`, `@tier2` |
| **F45** | GTA Multi-Panel Title & Character Select Screen | `tier1/01`, `tier2/01`, `tier3/01`, `tier4/03` | `@tier1`–`@tier4` |
| **F46** | Live Rotating 2D `<canvas>` GTA Minimap | `tier1/04-hud-minimap-audio.spec.ts` | `@tier1` |
| **F47** | Main Gameplay HUD (All Contract H Readouts & Controls) | `tier1/04`, `tier3/01`, `tier3/03` | `@tier1`, `@tier3` |
| **F48** | Mission Briefing Cards (Portraits, Badges, Read-Aloud, Accept) | `tier3/01`, `tier3/02`, `tier3/04` | `@tier3` |
| **F49** | Dynamic Spinning Front-Page Newspaper Overlay | `tier3/01`, `tier3/02` | `@tier3` |
| **F50** | History Postcard Scrapbook (`P`, 12 Cards, Hints & Quotes) | `tier1/05`, `tier2/03`, `tier4/03` | `@tier1`, `@tier2`, `@tier4` |
| **F51** | End-of-Game P7 Strategy Report Card (Metrics, 3 CfE Prompts) | `tier1/05`, `tier2/03`, `tier4/01`, `tier4/02` | `@tier1`, `@tier2`, `@tier4` |
| **F52** | Read-Aloud Text-to-Speech (Web Speech API, Cancel, Fallback) | `tier1/05`, `tier2/01`, `tier3/03`, `tier4/03` | `@tier1`–`@tier4` |
| **F53** | Dyslexia-Friendly Mode (`.dyslexia-mode`, Persistence, Fit) | `tier1/05`, `tier2/03`, `tier3/01`, `tier4/03` | `@tier1`–`@tier4` |
| **F54** | Pause Menu & Teacher Tools Drawer (All 8 Jumps, Explorer, Reset) | `tier1/05`, `tier2/03`, `tier3/04`, `tier4/01`, `tier4/03` | `@tier1`–`@tier4` |
| **F55** | `localStorage` Auto-Save (`deeds_not_words_save_v1`) & Recovery | `tier1/01`, `tier2/01`, `tier3/01`, `tier4/03` | `@tier1`–`@tier4` |

### 7.2 15 Edge-Case Coverage Matrix (`E01–E15` — 15/15 Covered)

| ID | Edge Case | Spec File(s) |
| :--- | :--- | :--- |
| **E01** | Corrupt JSON, wrong version, partial schema & blocked `localStorage` (`SecurityError`/`QuotaExceededError`) | `tier2/01-storage-tts-webgl-resilience.spec.ts` |
| **E02** | Out-of-range meters clamped `[0, 100]`, `alertStars` clamped `[0, 5]` & reset to `0` on reload | `tier2/01-storage-tts-webgl-resilience.spec.ts`, `tier3/01-mission1-meters-newspaper-save.spec.ts` |
| **E03** | `Space` multi-context dispatch: blocked during modals, zero page scroll, jump/horn/chant in world | `tier2/02`, `tier2/03`, `tier4/01` |
| **E04** | Vehicle `F`-spam dismount near walls/curbs without `NaN`, out-of-bounds, or wall trapping | `tier2/02-input-physics-nonviolence-bounds.spec.ts` |
| **E05** | Safe Tram boarding/alighting & non-trapping vehicle transitions | `tier1/03-vehicles-and-trams.spec.ts`, `tier2/02-input-physics-nonviolence-bounds.spec.ts` |
| **E06** | `window.blur` clears held keys (zero stuck-key drift) & rapid 30-key mash stability | `tier2/02-input-physics-nonviolence-bounds.spec.ts` |
| **E07** | M2A/M2B & M4A/M4B branch distinctiveness and direct Teacher Jump branch switching | `tier3/02`, `tier3/04`, `tier4/02` |
| **E08** | Non-violent alert/arrest handling during M3/M4B/M5 never soft-locks or breaks progression | `tier2/02`, `tier3/02`, `tier3/04` |
| **E09** | No-Arrest / Explorer Mode allows M4B & M5 progression without arrest soft-lock | `tier3/04-teacher-jump-explorer-m4-m5.spec.ts`, `tier4/03-classroom-asn-journey-and-reset.spec.ts` |
| **E10** | Missing `window.speechSynthesis` degrades cleanly (zero `ReferenceError`); `cancel()` on close & Mute | `tier2/01-storage-tts-webgl-resilience.spec.ts`, `tier3/03-audio-mute-tts-touch-controls.spec.ts` |
| **E11** | All 12 Postcard Scrapbook entries & Teacher Jump landing points stay clear & navigable inside `[-290, +290]` | `tier1/05`, `tier2/02`, `tier3/04`, `tier4/03` |
| **E12** | Relative `./assets/art/*.png` loading & zero external CDN requests | Enforced globally via `attachDiagnostics()` + `tier1/01-boot-assets-title.spec.ts` |
| **E13** | Web Audio `AudioContext` lazy unlock on first user gesture (zero autoplay console errors) | Enforced globally via `attachDiagnostics()` + `tier1/04`, `tier3/03` |
| **E14** | Chromebook `1280×720` & `1366×768` non-clipping & zero horizontal overflow with `.dyslexia-mode` ON | `tier2/03-viewport-dyslexia-modal-pause.spec.ts` |
| **E15** | Duplicate citizen farming prevented (rapid `E` in place cannot overflow progress/meters) | `tier3/01-mission1-meters-newspaper-save.spec.ts` |
