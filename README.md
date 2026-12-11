# DEEDS NOT WORDS: 1909
### An Edwardian Open-World Social Justice Game for Primary 7 (Scotland / CfE Second Level)

**Play live (Remastered 3.0 beta, with Classroom Multiplayer built in):** [https://deeds.mrwilliams.co.uk/](https://deeds.mrwilliams.co.uk/)

*Deeds Not Words: 1909* is a GTA III-inspired, low-poly 3D open-world browser game built for school Chromebooks. Set in a 6-district Edwardian city blending 1909 Edinburgh and 1911 London, pupils explore the real historical debate between peaceful **Suffragists (NUWSS)** and militant **Suffragettes (WSPU)**—culminating in a playable 30+ marcher **Grand Protest March** to Parliament Square.

---

## Classroom Highlights

- **100% Non-Violent & Classroom Safe**: Zero weapons, health bars, or vehicle theft. Borrow Safety Bicycles, the WSPU 1910 Open-Top Motorcar, the Press Delivery Van, or hop aboard live Double-Decker Trams. Getting caught by patrolling Bobbies triggers a spinning *Votes for Women* front-page bail headline rather than violence.
- **Dual-Meter Historical Dilemma**: Balance **Public Support** (peaceful petitions, soapbox speeches, leafleting) against **Press Coverage** (rooftop banners, megaphone interruptions, pillar-box pamphlet raids, chaining to railings).
- **6-Mission Branching Campaign (~20–30 mins) + Free-Roam**: Features **Dr Elsie Inglis**, **Emmeline Pankhurst**, **Marion Wallace Dunlop**, and **Inspector MacLeod**, culminating in the Grand March Finale inspired by Edinburgh's 1909 *Gude Cause* Procession and London's 1911 Coronation Procession.
- **12 Hidden History Postcards**: Primary-source Scottish & UK suffrage facts and quotes tucked across all 6 districts.
- **P7 Accessibility & Teacher Tools**:
  - **Read-Aloud (Web Speech API)** on briefings, newspapers, postcards, and report cards.
  - **Dyslexia-Friendly Font Mode** & one-click **Classroom Mute (`M`)**.
  - **Street Gramophone Radio (`R`)**: Synthesized public-domain *March of the Women (1911)*, Edwardian ragtime, and ambience (100% Web Audio, works offline/behind school filters).
  - **Teacher Tools (Pause Menu `[Esc]`)**: Jump directly to any mission (`M1–M6` incl. branches), toggle **No-Arrest Explorer Mode** (ASN-friendly) or **Free-Roam**, open the **P7 Strategy Report Card** (with CfE Second Level reflection prompts, ready to screenshot or print/save as PDF), or reset local class saves.

---

## Controls

| Key / Input | Action |
| :--- | :--- |
| `WASD` / Arrow Keys | Move / Steer |
| `Shift` | Sprint |
| `Mouse Drag` | Orbit 3D chase camera |
| `E` | Interact / Accept Mission / Rally Citizens / Unfurl Banners |
| `F` | Borrow / Exit Vehicle or Board / Alight Tram |
| `Space` | Jump / Megaphone Chant / Ring Bell / Car Horn |
| `R` | Cycle Street Gramophone Radio |
| `M` | Classroom Mute Toggle |
| `P` | History Postcard Scrapbook |
| `Esc` | Pause Menu & Teacher Tools |

---

## Local Development & Verification

```bash
npm install
npm run dev          # Local Vite dev server
npm run typecheck    # TypeScript strict check
npm test             # Vitest unit tests (59 tests)
npm run build        # Production bundle -> dist/
npm run test:e2e     # Playwright SwiftShader E2E suite (34 tests across Tiers 1–4)
```
