# Project: DEEDS NOT WORDS: 1909
### An Edwardian Open-World Social Justice Game (GTA III Style) for Scottish P7 Pupils

- **Project Root**: `/home/antigravity/deeds-not-words-1909`
- **Original Request**: `/home/antigravity/.agents/teamwork/ORIGINAL_REQUEST.md`
- **Design Plan Reference**: `/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/76091089-6cfa-4730-930c-c3c4f491eee8/implementation_plan.md`
- **Survey Artifacts**:
  - Spec Miner: `/home/antigravity/.agents/teamwork/teamwork_preview_spec_miner_survey_1/handoff.md`
  - Env & Asset Pipeline: `/home/antigravity/.agents/teamwork/teamwork_preview_explorer_survey_2/handoff.md`
  - Architecture & Contracts: `/home/antigravity/.agents/teamwork/teamwork_preview_explorer_survey_3/handoff.md`

---

## Architecture

- **Stack**: Vite (`^8.4.1`) + TypeScript (`^5.8.3`, strict) + Three.js (`0.187.0` + `@types/three@0.187.0`) + Vitest (`^5.1.2`) + Playwright (`@playwright/test@1.65.2`, matching pre-installed `/opt/ms-playwright/chromium-1255` with zero browser downloads).
- **Chromebook & Classroom Safeguards**:
  - `base: './'` in `vite.config.ts`; all asset references strictly relative (`./assets/art/*.png`); **zero external CDN links** (system font stacks only).
  - WebGLRenderer pixel ratio capped at `Math.min(window.devicePixelRatio, 1.5)`; **no realtime shadow maps** (instanced contact shadows); `THREE.InstancedMesh` + `MeshLambertMaterial` for buildings, trees, gaslamps, railings, pillar boxes; target `< 80` draw calls/frame; `dt` clamped `<= 0.05s`; WebGL context-loss recovery.
  - **Strict Non-Violence Invariant**: Zero weapons, injuries, blood, health bars, vehicle theft, or arson. Vehicles are borrowed from WSPU/Press depots or public trams; citizens step aside safely; arrests trigger a spinning Edwardian front-page newspaper (*"ARRESTED — Bailed Out by WSPU!"*) and respawn outside Calton Bail House.
- **Decoupled Pure Core vs. Adapters**:
  - Pure Node/Vitest-testable TypeScript modules (`src/types/game.ts`, `src/world/cityData.ts`, `src/data/{missions,postcards,newspapers}.ts`, `src/state/store.ts`, `src/core/missionDirector.ts`) have ZERO imports from `three` or `document`.
  - Three.js world & entity modules (`textures.ts`, `cityBuilder.ts`, `markers.ts`, `player.ts`, `vehicles.ts`, `npcs.ts`) and UI/Audio adapters (`soundEngine.ts`, `tts.ts`, `minimap.ts`, `hud.ts`, `modals.ts`) depend ONLY on M1 contracts and NEVER import each other across peer milestones.
  - `src/main.ts` wires all modules together and publishes a strictly read-only frozen `window.__DNW_STATE__` telemetry getter (`src/core/telemetry.ts`) with zero mutation/cheat methods.

### Authoritative Design Decisions (Ambiguities Resolved)
- **Coordinate System (A01)**: `600m × 600m` centered at origin `[-300, +300]` (`WORLD_HALF_SIZE = 300`, `WORLD_PLAYABLE_LIMIT = 290`). Fixed road corridors at `X/Z ∈ {-200, 0, +200}` (22m boulevards) and `±100` (10m alleys); buildings strictly inset into block interiors.
- **12 History Postcards (A02)**: Split "1918 & 1928 Acts" into `#11: 1918 Representation of the People Act` and `#12: 1928 Equal Franchise Act` (exactly 12 postcards, 2 per district, P7 reading level, age-appropriate framing, verified historical dates & primary-source quotes/statutory titles).
- **Dual-Meter Semantics (A03)**: Non-punishing for P7 learners — Suffragist deeds grow Public Support strongly (+small Press); Suffragette deeds grow Press Coverage strongly (+0 to +4 Support, never punishing drops). Both clamped `[0, 100]`.
- **Campaign Profile Formula (A04)**: `diff = publicSupport - pressCoverage`; `diff >= 15` (or both M2 & M4 Suffragist and `diff > 0`) → `'suffragist'`; `diff <= -15` (or both M2 & M4 Suffragette and `diff < 0`) → `'suffragette'`; else `'balanced'`.
- **Beacon Colours (A05)**: **Gold** = Main/Joint mandatory missions (`M1`, `M3`, `M5`, `M6`); **Green** = Suffragist branch (`M2A`, `M4A`); **Purple** = Suffragette branch (`M2B`, `M4B`).
- **Save Schema (A06)**: `localStorage` key `'deeds_not_words_save_v1'`, `PersistedSaveV1` JSON with `try/catch` corruption & blocked-storage resilience; `alertStars` resets to `0` on reload.
- **GitHub Visibility (A07)**: ✅ **APPROVED by user (2026-12-07T20:55Z)** — public repo `https://github.com/dochtie/deeds-not-words-1909` (empty, branch `main`) already exists. Push there and deploy via `.github/workflows/deploy.yml` to GitHub Pages (expected URL `https://dochtie.github.io/deeds-not-words-1909/`). Do NOT run `gh repo create` (repo exists).
- **Art Asset Pipeline (A08)**: Deterministic Python generator (`scripts/generate_art.py`) using pre-installed `playwright 1.65.2` Chromium (2× supersampling) + `PIL 13.0.0` (Lanczos downsample + `optimize=True`) rendering multi-layer comic-inked SVG-2 Edwardian illustrations with paper-grain filters, halftones, and `Liberation Serif`/`DejaVu Serif` typography, followed by mandatory `view_file` visual QC on all 6 PNGs.

---

## Code Layout

```text
/home/antigravity/deeds-not-words-1909/
├── PROJECT.md                          # Orchestrator-owned living spec & milestone tracker
├── TEST_INFRA.md                       # E2E Testing Track architecture & feature matrix
├── TEST_READY.md                       # E2E Testing Track completion signal
├── package.json                        # [M1] Vite, TS, Three.js, Vitest, @playwright/test@1.65.2
├── tsconfig.json                       # [M1] Strict TS (ES2022, bundler resolution)
├── vite.config.ts                      # [M1] base: './', build & vitest config
├── index.html                          # [M1] Semantic mount roots, zero external CDNs
├── .gitignore                          # [M1]
├── .github/workflows/deploy.yml        # [M1] GitHub Pages workflow (main -> dist -> deploy-pages)
├── scripts/generate_art.py             # [M2] Deterministic 2x supersampled SVG-2 -> PNG art generator
├── public/assets/art/                  # [M2]
│   ├── title_splash.png                # 1280x720 GTA multi-panel Edwardian collage (<= 450KB)
│   ├── portrait_pankhurst.png          # 512x512 Emmeline Pankhurst (<= 150KB)
│   ├── portrait_inglis.png             # 512x512 Dr Elsie Inglis (<= 150KB)
│   ├── portrait_dunlop.png             # 512x512 Marion Wallace Dunlop (<= 150KB)
│   ├── portrait_macleod.png            # 512x512 Inspector MacLeod (<= 150KB)
│   └── poster_votes.png                # 512x768 "VOTES FOR WOMEN — DEEDS NOT WORDS" (<= 150KB)
├── src/
│   ├── types/game.ts                   # [M1 PURE] All shared types, enums, contracts
│   ├── world/
│   │   ├── cityData.ts                 # [M1 PURE] 600x600 districts, roads, AABBs, landmarks, tram loop, collision math
│   │   ├── cityData.test.ts            # [M1 VITEST] Spatial bounds, AABB sliding, spline continuity
│   │   ├── textures.ts                 # [M2 3D] Procedural Canvas textures + ./assets/art/poster_votes.png loader
│   │   ├── cityBuilder.ts              # [M2 3D] Instanced city, 6 landmarks, props, golden-hour sky, barricades
│   │   ├── markers.ts                  # [M2 3D] Mission beacons, floating [E] prompt, spinning postcards, skyline banners
│   │   └── entities/
│   │       ├── player.ts               # [M3 3D] Articulated player, outfit/sash customisation, chase cam + orbit
│   │       ├── vehicles.ts             # [M3 3D] Bicycle, WSPU Motorcar, Press Van, 2 live Trams, safe dismount
│   │       └── npcs.ts                 # [M3 3D] 45+ citizens, Bobbies/Inspector MacLeod, 4★+ Black Maria, M6 30+ March AI
│   ├── data/
│   │   ├── missions.ts                 # [M1 PURE] 6 missions (incl. M2A/M2B & M4A/M4B branches), dialogues, anchors
│   │   ├── missions.test.ts            # [M1 VITEST] Mission graph + all waypoints/postcards clear of AABBs
│   │   ├── postcards.ts                # [M1 PURE] 12 Scottish & UK Suffrage History Postcards + primary quotes
│   │   ├── newspapers.ts               # [M1 PURE] Dynamic Edwardian front-page newspaper generator
│   │   └── newspapers.test.ts          # [M1 VITEST] Newspaper generation across events & profiles
│   ├── state/
│   │   ├── store.ts                    # [M1 PURE] Reactive GameStore, localStorage v1, meters, profile, heat/bail
│   │   └── store.test.ts               # [M1 VITEST] Clamping, profile calc, save/load corruption resilience
│   ├── core/
│   │   ├── missionDirector.ts          # [M1 PURE] Mission step evaluator, branching, chant rhythm, M6 march, LOS decay
│   │   ├── missionDirector.test.ts     # [M1 VITEST] Full headless campaign playthroughs (Suffragist/Suffragette/Balanced/M6)
│   │   ├── input.ts                    # [M3 DOM] Keyboard (WASD/Arrows/Shift/Space/E/F/R/M/P/Esc) + Mouse orbit + Touch
│   │   └── telemetry.ts                # [M6 READ-ONLY] Frozen window.__DNW_STATE__ snapshot getter
│   ├── audio/
│   │   ├── soundEngine.ts              # [M4 AUDIO] Web Audio Street Gramophone (3 stations+Off), Mute, 12 procedural SFX
│   │   └── soundEngine.test.ts         # [M4 VITEST] Radio cycling, mute, graceful no-AudioContext fallback
│   ├── ui/
│   │   ├── tts.ts                      # [M5 UI] Web Speech Read-Aloud controller (en-GB, cancel-on-close, fallback)
│   │   ├── minimap.ts                  # [M5 UI] Live rotating 2D <canvas> GTA radar
│   │   ├── hud.ts                      # [M5 UI] Wanted Stars, Support/Press bars, Objective, Radio dial, Mute, Touch UI
│   │   └── modals.ts                   # [M5 UI] Title/Char Select, Briefings, Spinning Newspaper, Scrapbook, Report Card, Pause/Teacher Tools
│   ├── styles/main.css                 # [M5 CSS] Edwardian-GTA tokens, responsive Chromebook layout, .dyslexia-mode, @media print
│   └── main.ts                         # [M6 ENTRY] WebGLRenderer (DPR <= 1.5), fixed-step loop, module wiring, context-loss recovery
└── e2e/                                # [E2E TRACK] Opaque-box Playwright E2E suite (Tiers 1-4; Tier 5 in M7)
    ├── playwright.config.ts
    ├── helpers/app.ts
    └── specs/
```

---

## Feature Inventory

Every single Survey feature (`F01–F55`) is assigned a Milestone (zero unassigned):

| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| F01 | Vite + TypeScript + Three.js Scaffold | `package.json`, strict `tsconfig.json`, `vite.config.ts`, `index.html`, `three`, `vitest`, `@playwright/test@1.65.2` | M1 | survey_1 |
| F02 | Relative Base Path & Zero External CDN | `base: './'`, relative `./assets/...` paths, zero external CDN requests | M1, M6 | survey_1 |
| F03 | Chromebook 60fps WebGL Optimization | DPR cap `<= 1.5`, instanced geometry, `< 80` draw calls, no shadow maps, context-loss recovery | M2, M6 | survey_1, survey_3 |
| F04 | GitHub Pages CI/CD Workflow | `.github/workflows/deploy.yml` for `dochtie/deeds-not-words-1909` (push gated on confirmation) | M1 | survey_1 |
| F05 | Vitest Core Logic Test Suite | Unit tests for store, spatial clearance, AABB collision, newspapers, missions, audio | M1, M4 | survey_1, survey_3 |
| F06 | 600m × 600m 6-District Edwardian Grid | `[-300, +300]` road/alley grid, pavements, golden-hour sky & fog, perimeter clamp | M1, M2 | survey_1, survey_3 |
| F07 | District NW: Princes Parade & Gardens | Dr Elsie Inglis's Bookshop (Safe House), Princes Gothic Monument, gardens, tram corridor | M1, M2 | survey_1 |
| F08 | District NE: Fleet Press Quarter | Fleet Press Hall, wall street posters, rooftop banner point, Press Delivery Van depot | M1, M2 | survey_1 |
| F09 | District CW: WSPU HQ & Tea Rooms | Emmeline Pankhurst's WSPU HQ, Tea Rooms (Safe House), Motorcar & Bicycle depot | M1, M2 | survey_1 |
| F10 | District CE: Market Square & Clocktower | Market Clocktower, Soapbox Podium, crowds, red pillar boxes | M1, M2 | survey_1 |
| F11 | District SW: Royal Mile & Bail House | Narrow bicycle alleys, Assembly Arch, Calton Police Station & Bail House respawn | M1, M2 | survey_1 |
| F12 | District SE: Parliament Square | Parliament Palace & Gothic Clocktower, wrought-iron Railings, MP Stage, `3★+` barricades | M1, M2 | survey_1 |
| F13 | Procedural Canvas 3D Textures & Wall Decals | Cobblestone, tram rail, sandstone, red brick, slate roof, shopfront, grass, bunting, `poster_votes.png` wall decals | M2 | survey_1 |
| F14 | Street Furniture & Landmarks | District signs, instanced gaslamps, railings, pillar boxes, benches, trees, overhead tricolour banners | M2 | survey_1 |
| F15 | AABB Building Collision & Sliding | Sub-stepped circle-vs-AABB resolution (`resolveCircleAABB`) for player & vehicles | M1, M3 | survey_1, survey_3 |
| F16 | Articulated 3rd-Person Player Character | Animated walking/running/jumping Edwardian avatar, customisable outfit & sash, megaphone/placard wave | M3 | survey_1 |
| F17 | GTA-Style 3rd-Person Chase Camera | Smoothly damped chase camera with optional mouse-drag orbit and vehicle/march pull-back | M3 | survey_1 |
| F18 | Keyboard, Mouse & Touch Input Manager | Unified `WASD`/Arrows, `Shift`, `Space`, `E`, `F`, `R`, `M`, `P`, `Esc`, mouse orbit, touch D-pad/buttons, `blur` reset | M3, M5 | survey_1 |
| F19 | Edwardian Safety Bicycle | Borrowable nimble bicycle fitting Royal Mile alleys, ringing bell (`Space`), `F` mount/dismount | M3 | survey_1 |
| F20 | WSPU 1910 Open-Top Campaign Motorcar | Vintage open-top car with Purple-White-Green bunting, headlights, arcade drift, `AHOOGA!` horn (`Space`) | M3 | survey_1 |
| F21 | Press Delivery Van | Sturdy delivery van at Fleet Press Quarter with arcade physics + horn | M3 | survey_1 |
| F22 | 2 Live Autonomous Double-Decker Trams | Two animated trams on closed chamfered loop spline, stopping at 4 stops, `F` to board/alight safely | M1, M3 | survey_1, survey_3 |
| F23 | Vehicle Borrowing & Non-Violent Physics | Depot borrowing only, zero vehicle theft, pedestrians step aside safely | M3 | survey_1 |
| F24 | ~45 Animated Edwardian Citizens & Supporter Conversion | Patrolling citizens visibly gain Purple-White-Green sashes and cheer when leafleted/rallied | M3 | survey_1 |
| F25 | Patrolling Bobbies, Vision Cones & Inspector MacLeod | Peace patrols at `0★`, LOS vision cones, whistle alerts, chase pursuit, Explorer Mode safe | M3 | survey_1 |
| F26 | `3★+` Police Barricades & `4★–5★` Black Maria Vans | Dynamic Parliament barricades at `3★+` + cruising Black Maria police vans at `4★–5★` | M2, M3 | survey_1 |
| F27 | Grand March Formation AI (Mission 6) | 30+ visible 3D marchers & banner-bearers forming rows behind player breadcrumb trail + `Space` onlooker recruitment | M3 | survey_1, survey_3 |
| F28 | Dual-Meter Strategy System | Public Support (0–100) vs Press Coverage (0–100) + tactical tally + Campaign Profile | M1 | survey_1 |
| F29 | 1★–5★ Constable Alert ("Heat") & Cooldown Escape | 0–5 star escalation + 12s LOS break / tram / bike alley / Safe House escape | M1, M3, M6 | survey_1 |
| F30 | Safe Houses (WSPU Tea Rooms & Bookshop) | Instant `0★` alert reset on entry/interaction with narrative toast | M1, M6 | survey_1 |
| F31 | Non-Violent Arrest & Spinning Newspaper Bail Flow | Catch → Spinning Newspaper (*"ARRESTED — Bailed Out by WSPU!"*), +Press, `arrestCount++`, `0★`, Calton Bail House respawn | M1, M5, M6 | survey_1 |
| F32 | 6-Mission Branching Campaign Director | Linear + branching graph (`M1 → M2A|M2B → M3 → M4A|M4B → M5 → M6`), beacons, progression, unlock logic | M1, M2, M6 | survey_1 |
| F33 | Mission 1: *Hot Off the Press* | Borrow bike → Fleet Press bundles → 8 leaflets in Market Square → Bookshop | M1, M6 | survey_1 |
| F34 | Mission 2: *Voice of the People* (Branching) | M2A Suffragist (10 petitions + soapbox speech) OR M2B Suffragette (Motorcar → Parliament MP megaphone + escape `2★`) | M1, M6 | survey_1 |
| F35 | Mission 3: *Deeds on the Skyline* | Unfurl 3 giant 3D *"VOTES FOR WOMEN"* banners (Clocktower, Fleet Press, Princes Monument) + evade Bobbies | M1, M2, M6 | survey_1 |
| F36 | Mission 4: *The Pillar-Box & The Petition* (Branching) | M4A Suffragist (Motorcar to 4 guilds/tea rooms) OR M4B Suffragette (4 red pillar-box pamphlet raids + Parliament Railings chant challenge under `4★`) | M1, M6 | survey_1 |
| F37 | Mission 5: *Breaking the Cordon* | Smuggle *Gude Cause* Silk Banner past Inspector MacLeod's boulevard cordon to Assembly Arch via tram/alleys | M1, M6 | survey_1 |
| F38 | Mission 6: *The Grand March* (Finale) | Lead 30+ marchers from Assembly Arch → Princes Parade → Market Square → Parliament Square, chant to recruit, deliver Petition → Report Card | M1, M3, M6 | survey_1 |
| F39 | 12 Hidden History Postcards | Spinning glowing 3D collectibles (2 per district) with verified dates, P7 summaries & primary-source quotes | M1, M2, M6 | survey_1 |
| F40 | 6 Custom GTA-Style Illustrated PNG Assets | `title_splash.png`, 4 character portraits, `poster_votes.png` generated via 2× supersampled SVG-2→PNG + visual QC | M2 | survey_1, survey_2 |
| F41 | Web Audio Street Gramophone Radio (3 Stations) | Station 1 (*The March of the Women*, 1911), Station 2 (Edwardian Ragtime), Station 3 (City Ambience / Off); `R` cycle | M4 | survey_1 |
| F42 | Procedural Web Audio SFX Suite | 12 SFX (whistle, tram bell, car horn, bike bell, leaflet, megaphone, crowd cheer, banner unfurl, newspaper press, mission fanfare, postcard pickup, chant) | M4 | survey_1, survey_3 |
| F43 | Instant Classroom Mute Toggle (`M`) | One-click HUD button + `M` hotkey silencing audio & TTS immediately | M4, M5, M6 | survey_1 |
| F44 | Edwardian-meets-GTA Design System | Parchment/ink/WSPU Purple (`#6A1B9A`)/White (`#FAF8F2`)/Green (`#1B7A43`) responsive Chromebook CSS | M5 | survey_1 |
| F45 | GTA Multi-Panel Title & Character Select Screen | `title_splash.png`, Start/Continue, outfit & sash customisation, quick accessibility toggles | M5 | survey_1 |
| F46 | Live Rotating 2D `<canvas>` GTA Minimap | Rotating radar with streets, districts, player arrow, GPS pin + edge chevron, Bobbies, vehicles, Safe Houses, Postcards | M5 | survey_1 |
| F47 | Main Gameplay HUD | 1★–5★ Bobby badges, Support/Press meters, Objective, District, Radio dial, Mute, Postcard count, Pause, `[E]`/`[F]` prompt, speedometer, Touch controls | M5 | survey_1 |
| F48 | Mission Briefing Cards | Portrait, alignment badge, concise P7 briefing, Read-Aloud TTS, Accept / Branch choice | M5 | survey_1 |
| F49 | Dynamic Spinning Front-Page Newspaper Overlay | Spinning Edwardian newspaper reacting to pupil choices/arrests with `poster_votes.png`/portrait & Read-Aloud | M1, M5 | survey_1 |
| F50 | History Postcard Scrapbook (`P`) | 12-card grid with locked silhouettes/district hints, unlocked primary quotes, Read-Aloud TTS | M5 | survey_1 |
| F51 | End-of-Game P7 Strategy Report Card | Campaign profile, Support/Press, Marchers, Arrests, Postcards (`X/12`), 3 CfE reflection prompts, Read-Aloud, print/screenshot layout | M5 | survey_1 |
| F52 | Read-Aloud Text-to-Speech (Web Speech API) | `en-GB` Read-Aloud button on Briefings, Newspapers, Postcards, Report Card; cancel-on-close; graceful fallback | M5 | survey_1 |
| F53 | Dyslexia-Friendly Mode | `.dyslexia-mode` open sans-serif font stack + generous spacing across HUD & modals, persisted in save | M5 | survey_1 |
| F54 | Pause Menu & Teacher Tools Drawer (`Esc`) | Resume, Dyslexia/Mute/Touch toggles, Mission Jump (`M1`–`M6` incl. branches), Free-Roam, No-Arrest Explorer Mode, View Report Card, Reset Save | M5, M6 | survey_1 |
| F55 | `localStorage` Auto-Save (`deeds_not_words_save_v1`) | Auto-save on state transitions, schema validation & corruption/blocked-storage resilience | M1 | survey_1 |

**Feature Inventory Cross-Check**: 55 / 55 features assigned (`F01–F55`, zero unassigned).

---

## Milestones

| # | Name | Scope | Dependencies | Status | Sub-Orchestrator Conv ID |
|---|------|-------|--------------|--------|--------------------------|
| M1 | Foundation, Spatial City Data & Core State | Project scaffold, `.github/workflows/deploy.yml`, `game.ts`, `cityData.ts`, `missions.ts`, `postcards.ts`, `newspapers.ts`, `store.ts`, `missionDirector.ts` + Vitest tests | none | DONE (gate PASS iter 2: tsc clean, Vitest 51/51, auditor CLEAN — see `.agents/teamwork/orchestrator_2/GATE_STATUS.md`) | `08a72be0f7946b29610c7200369c0fec` (retired) |
| M2 | Custom GTA Art Assets, Procedural Textures & 3D World | `scripts/generate_art.py`, 6 PNGs (`public/assets/art/*.png`) + visual QC, `textures.ts`, `cityBuilder.ts`, `markers.ts` | M1 | IMPLEMENTED (pending integrated M2–M6 gate) | `orchestrator_3` (`worker_m2_r2` done) |
| M3 | 3D Entities & Unified Input | `player.ts`, `vehicles.ts` (incl. 2 live trams), `npcs.ts` (45+ citizens, Bobbies/MacLeod, Black Maria, M6 30+ March AI), `input.ts` | M1 | IMPLEMENTED (pending integrated M2–M6 gate) | `orchestrator_3` (`worker_m3_r2` done) |
| M4 | Web Audio Engine ("Street Gramophone" & SFX) | `soundEngine.ts` (3 stations + Off, Classroom Mute, 12 procedural SFX) + `soundEngine.test.ts` | M1 | IMPLEMENTED (pending integrated M2–M6 gate) | `orchestrator_3` (`worker_m4_r2` done) |
| M5 | Edwardian-GTA UI, Minimap, HUD, Modals & Accessibility | `main.css`, `tts.ts`, `minimap.ts`, `hud.ts`, `modals.ts` (all `data-testid`s, Dyslexia mode, Read-Aloud, Report Card, Teacher Tools) | M1 | IMPLEMENTED (pending integrated M2–M6 gate) | `orchestrator_3` (`worker_m5_r2` done) |
| M6 | Main Engine Integration, Telemetry & Build Verification | `main.ts`, read-only `telemetry.ts` (`window.__DNW_STATE__`), full `npm test` + `npm run build` + `vite preview` verification | M2, M3, M4, M5 | BLOCKED: Iter 1 Gate FAIL (SwiftShader MSAA/modal render saturation, `btn-new-campaign` visible, `drawCalls` 88–97 > 80) — remediating in `worker_m7_r1` | `orchestrator_3` (`worker_m6_r1` done, `auditor_m6_r1` CLEAN) |
| M7 | Final Milestone: E2E Verification (Tiers 1–4) & Tier 5 Adversarial Hardening | Phase 1: fix M2–M6 gate findings + pass 100% E2E Tiers 1–4 + 9-view visual QC; Phase 2: Tier 5 white-box Challenger-initiated hardening + GitHub Pages deploy + whole-project audit | M6, E2E Track (`TEST_READY.md`) | IN_PROGRESS (Phase 1: `worker_m7_r1`) | `orchestrator_3` (`worker_m7_r1`) |
| E2E | E2E Testing Track (Parallel) | Opaque-box requirement-driven Playwright E2E suite (`TEST_INFRA.md`, `e2e/**`, Tiers 1–4) → publishes `TEST_READY.md` | M1 (types/contracts; can draft specs in parallel with M1) | DONE (`TEST_READY.md` published — 34 tests / 15 files, `tsc` clean, Reviewers APPROVE, Auditor CLEAN) | `d39db6c64f942c8f4f2917e45d7908f1` (verified by `orchestrator_3`) |

---

## Interface Contracts

All cross-module TypeScript contracts, `data-testid` catalogs, and read-only `window.__DNW_STATE__` telemetry schema are locked per `/home/antigravity/.agents/teamwork/teamwork_preview_explorer_survey_3/handoff.md` (§ 2.4 Contracts A–H).

### Summary of Cross-Module Boundaries
1. **M1 (`src/types/game.ts`, `src/world/cityData.ts`, `src/data/*`, `src/state/store.ts`, `src/core/missionDirector.ts`) ↔ All Downstream Milestones**:
   - M1 MUST implement Contracts A, B, and C verbatim (all exported types, `CITY_LAYOUT`, `getDistrictAt`, `isPointInSolidBuilding`, `resolveCircleAABB`, `findNearestSafePoint`, `sampleClosedSpline`, `GameStore`, `MissionDirector`, `MISSIONS`, `POSTCARDS`, `createMissionNewspaper`, `createArrestNewspaper`).
   - Every mission `startPos`, `step.interactPos`, `POSTCARDS[i].position`, `safeHouses[i].entryPos`, `vehicleSpawns[i].position`, `tramStops[i].position`, `playerStart`, and `bailHouseRespawn` MUST be verified by Vitest to lie strictly inside `[-290, +290]` and outside all solid building AABBs with safe clearance (`>= 1.5m`, vehicles `>= 2.5m`).
2. **M2 (`textures.ts`, `cityBuilder.ts`, `markers.ts`) ↔ M6 (`main.ts`)**:
   - Contract D: `createProceduralTextures()`, `buildEdwardianCity(layout, textures)`, `createWorldMarkers(layout)`.
   - M2 owns `public/assets/art/{title_splash,portrait_pankhurst,portrait_inglis,portrait_dunlop,portrait_macleod,poster_votes}.png`.
3. **M3 (`player.ts`, `vehicles.ts`, `npcs.ts`, `input.ts`) ↔ M6 (`main.ts`)**:
   - Contract E: `InputManager`, `PlayerController`, `VehicleManager`, `NpcManager`.
4. **M4 (`soundEngine.ts`) ↔ M6 (`main.ts`)**:
   - Contract F: `SoundEngine` (`unlock`, `setStation`, `getStation`, `setMuted`, `isMuted`, `playSfx`, `setPaused`, `dispose`).
5. **M5 (`tts.ts`, `minimap.ts`, `hud.ts`, `modals.ts`, `main.css`) ↔ M6 (`main.ts`) & E2E Track**:
   - Contract G: `ReadAloudController`, `MinimapRenderer`, `HudController`, `ModalController`.
   - Contract H: Verbatim `data-testid` attributes on Title, HUD, Briefing, Newspaper, Scrapbook, Report Card, and Pause/Teacher Tools (incl. `teacher-jump-m1`, `teacher-jump-m2a`, `teacher-jump-m2b`, `teacher-jump-m3`, `teacher-jump-m4a`, `teacher-jump-m4b`, `teacher-jump-m5`, `teacher-jump-m6`).
6. **M6 (`telemetry.ts`, `main.ts`) ↔ E2E Track**:
   - Contract H: Frozen read-only `window.__DNW_STATE__` getter (zero mutators/cheats); clean `npm run build` + `vite preview` with relative `./` paths and SwiftShader WebGL2 compatibility (`--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist`).
