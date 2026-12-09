# Deeds Not Words: 1909 — Storybook Remaster

This repository is a fork of `dochtie/deeds-not-words-1909`. The original stays untouched as the live classroom version and the rollback. This fork rebuilds every visual — streets, buildings, characters, vehicles, props and interiors — in one consistent **storybook** style. Gameplay, missions, history content and accessibility features stay as they are.

## Art direction

| Element | Rule |
| --- | --- |
| Shapes | Chunky and readable from a third-person camera. Slight exaggeration: big hats, thick window frames, rounded kerbs. No thin detail that shimmers at Chromebook resolutions. |
| Shading | Soft two- or three-band toon shading (`MeshToonMaterial` with a shared gradient ramp). Warm light, cool shadow. No realtime shadow maps; baked or painted contact shadows instead. |
| Textures | Hand-painted look: broad brush variation, soft edge highlights, no photo noise. 512 px tiles, one shared palette. Façades come from an atlas, not one texture per building. |
| Palette | Warm sandstone, soot-stained red brick, slate blue-grey roofs, deep green paintwork, brass. WSPU purple, white and green is reserved for the movement, so it always stands out. |
| Outlines | Keep the existing ink outlines (on in Sharp mode). Thicker on characters than on buildings. |
| Characters | Stylised Edwardians: slightly large heads, simple readable silhouettes (long skirts, coats, hats, custodian helmets). Skinned and animated (idle, walk, run, cheer, wave placard). |
| Sky and atmosphere | Painted gradient sky with soft clouds. Fog colour matches the horizon. Golden hour by default. |

## Performance budget (school Chromebooks, no touchscreen)

- **60 FPS** target at the Auto quality level. The existing auto resolution scaler stays.
- **Draw calls under 80** per frame (today: about 60). Merge geometry by material, instance repeated props, use texture atlases.
- **Texture memory under 64 MB** on the GPU: 512 px tiles, atlases, mipmaps, WebP downloads.
- **First load under 6 MB** in total, everything served from the game's own site (works behind school web filters). This includes the Draco decoder.
- **Characters:** one skinned draw call each near the camera. Distant crowd members use cheaper rigid versions, so the 30+ marchers in Mission 6 stay inside budget.
- `npm test`, `npm run build` and the Playwright suite must keep passing. Every phase ships with before/after screenshots.

## Phases

1. **Rendering foundation:** toon material factory and gradient ramp, lighting and palette, painted sky, colour grading. One place to swap every material.
2. **Texture set:** an offline painterly generator (`tools/texture-painter/`) makes every ground, wall, roof and trim texture plus the façade atlas, and replaces the in-browser canvas textures.
3. **Building kit:** each city block is split into individual house fronts with varied heights, windows, doors, shopfronts with awnings and signs, cornices, chimneys and dormer roofs. Collision boxes stay exactly as they are.
4. **Characters:** rigged, animated storybook characters built by script in Blender, with outfit variants for the player, citizens, constables, Inspector MacLeod, Dr Inglis, Mrs Pankhurst and Miss Wallace Dunlop.
5. **Vehicles, props and landmarks:** trams, motorcar, vans, bicycle, gas lamps, pillar boxes, benches and kiosks, and the 8 landmarks. Built in Blender by script, or generated with the Colab notebooks and re-baked.
6. **Interiors, effects and polish:** interiors, banners, particles, UI consistency, the full test suite, and a Chromebook check in the classroom.

## Tools

- `tools/asset-pipeline/`: Colab notebooks (Stable Fast 3D; TRELLIS 2 + Blender) for AI-generated models.
- `tools/texture-painter/`: offline storybook texture generator (Python). Its output is committed under `public/assets/tex/`.
- `tools/blender/`: headless Blender scripts that build characters, vehicles and props and export `.glb` under `public/assets/models/`.
