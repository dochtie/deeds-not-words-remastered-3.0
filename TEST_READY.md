# E2E Test Suite Ready

> **Status**: **VERIFIED & READY** — Approved by Primary Reviewer (`reviewer_m6_r1_1`), Secondary Reviewer (`reviewer_m6_r1_2`), and Forensic Auditor (`auditor_m6_r1`: `CLEAN`).

## Test Runner
- **Command**: `PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright npx playwright test -c e2e/playwright.config.ts`
- **Typecheck**: `npx tsc -p e2e/tsconfig.json --noEmit` (verified exit code `0`)
- **Discovery**: `npx playwright test --list -c e2e/playwright.config.ts` (verified `34 tests in 15 files`)
- **Expected**: All tests pass with exit code `0` against `dist/` served via `vite preview` (or `BASE_URL`) using pre-installed Chromium `/opt/ms-playwright/chromium-1255` with SwiftShader WebGL2 flags.

## Coverage Summary
| Tier | Count | Description |
|------|------:|-------------|
| 1. Feature Coverage (`@tier1`) | 15 | Boot, relative `./` assets, 3D WebGL render & movement, 4 vehicle classes incl. 2 live trams, HUD/minimap/audio, 12-card Scrapbook, Dyslexia/TTS, Pause & 8 Teacher Jumps (5 spec files) |
| 2. Boundary & Corner (`@tier2`) | 10 | Corrupt/blocked `localStorage`, out-of-range clamping, missing TTS, WebGL context loss, `window.blur` & key mash, `F`-spam dismount, non-violence audit, `1280×720` & `1366×768` `.dyslexia-mode` viewport fit & modal freeze (3 spec files; 9 static blocks expanding to 10 runtime tests) |
| 3. Cross-Feature (`@tier3`) | 6 | Mission 1 + anti-farming + save round-trip, M2A/M2B branching + Alert/Safe House + M3, Radio/Mute/TTS/Touch Controls, Teacher Jump + Explorer Mode across M4A/M4B/M5 (4 spec files) |
| 4. Real-World Application (`@tier4`) | 3 | Full P7 classroom M6 Grand March + Strategy Report Card, Suffragist vs Suffragette campaign profiles, ASN learner journey + between-class Teacher Reset Save (3 spec files) |
| **Total** | **34** | **15 spec files covering 55/55 Features (`F01–F55`) & 15/15 Edge Cases (`E01–E15`)** |

## Feature Checklist
Full 55-feature (`F01–F55`) and 15-edge-case (`E01–E15`) traceability matrix is maintained in [`TEST_INFRA.md`](./TEST_INFRA.md) (§ 7.1 & § 7.2).

| Feature Area | Tier 1 | Tier 2 | Tier 3 | Tier 4 |
|--------------|:------:|:------:|:------:|:------:|
| Scaffold, Relative Paths & Chromebook WebGL (`F01–F05`) | ✓ | ✓ | ✓ | ✓ |
| 600m×600m 6-District Edwardian World & Landmarks (`F06–F15`) | ✓ | ✓ | ✓ | ✓ |
| Player, Camera, Input & 4 Vehicle Classes incl. Trams (`F16–F23`) | ✓ | ✓ | ✓ | ✓ |
| Citizens, Bobbies, Barricades, Black Maria & M6 Grand March (`F24–F27`) | ✓ | ✓ | ✓ | ✓ |
| Dual-Meter Strategy, Heat, Safe Houses & Non-Violent Bail (`F28–F31`) | ✓ | ✓ | ✓ | ✓ |
| 6-Mission Branching Campaign & 12 History Postcards (`F32–F39`) | ✓ | ✓ | ✓ | ✓ |
| 6 Custom GTA Art Assets, Web Audio Gramophone & SFX (`F40–F43`) | ✓ | ✓ | ✓ | ✓ |
| Edwardian-GTA UI, Minimap, Modals, TTS, Dyslexia, Teacher Tools & Save (`F44–F55`) | ✓ | ✓ | ✓ | ✓ |
