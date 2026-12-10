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
- **Draw calls under 80** per frame. Measured in December 2026 at the start of a new game: 114 before the remaster, the same before and after the texture set. With the shader-rigged characters (the whole crowd is one draw call plus its outline) and the merged vehicles it is 65.
- **Texture memory under 64 MB** on the GPU: 512 px tiles, atlases, mipmaps, WebP downloads.
- **First load under 6 MB** in total, everything served from the game's own site (works behind school web filters). This includes the Draco decoder.
- **Characters:** one skinned draw call each near the camera. Distant crowd members use cheaper rigid versions, so the 30+ marchers in Mission 6 stay inside budget.
- `npm test`, `npm run build` and the Playwright suite must keep passing. Every phase ships with before/after screenshots.

## Phases

1. **Rendering foundation:** toon material factory and gradient ramp, lighting and palette, painted sky, colour grading. One place to swap every material.
2. **Texture set (city done, interiors to wire in):** 29 painted textures (ground, façade bays, ground-floor bands, shopfronts, roofs, materials, interiors, sky) made with FLUX.1-schnell on Colab, four candidates each, picked by eye from tiled previews. The GCP trial credit does not cover Imagen, so Imagen was not used. `make_textures.py` makes each pick seamless (min-cut overlap joins that keep whole repeats, colour evening that removes painted vignettes, perspective undo for ground painted at an angle, per-pick crops in `textures.json`) and exports WebP at 512 px plus `manifest.json`, about 1.3 MB in all and about 28 MB on the GPU. In the game, `paintedTextures.ts` loads them behind flat placeholders of each texture's average colour, and `facadeMaterial.ts` maps whole window bays and storeys onto every block, a ground-floor band (one shop per bay in the shopping streets) under the upper storeys, and world-space slate and stone on roofs and landmarks. They replace the in-browser canvas textures, apart from tram rails, bunting, posters and chalk. The three interiors (Commons Chamber, press cellar, tea rooms) get painted floors, panelling, wallpaper, brick and carpet, loaded the first time a room is entered. Two textures are painted in code instead, because no FLUX candidate tiled cleanly: the WSPU awning (`paint_awning.py`, crisp purple, white and green stripes with a scalloped valance) and the verdigris copper roof (`paint_copper.py`, used on the market clock tower and the Parliament turrets).
3. **Building kit:** each city block is split into individual house fronts with varied heights, windows, doors, shopfronts with awnings and signs, cornices, chimneys and dormer roofs. Collision boxes stay exactly as they are.
4. **Characters (done, in code):** every person is one shared, shader-rigged mesh (`storybookCharacter.ts`): four bodies (lady, gent, constable, worker), ten hats, sashes in each society's colours, capes, creels, aprons, moustaches, gown hoods and painted faces, chosen per instance (`characterLooks.ts`). Limbs swing in the vertex shader, so the 140 citizens, constables, marchers, mission givers, the player and the Members in the Commons Chamber cost one draw call per crowd plus its ink outline, culled to the view and 170 m each frame. Preview: `tools/preview/characters.html`. The original plan follows, kept in case the asset factory is revisited: storybook characters (the player outfits, citizens, constables, Inspector MacLeod, Dr Inglis, Mrs Pankhurst and Miss Wallace Dunlop) generated in an A-pose by the asset factory, then auto-rigged on one shared skeleton with shared animations (idle, walk, run, cheer, placard).
5. **Vehicles (done, in code), props and landmarks:** `vehicleModels.ts` builds a rounded open-top tram, tourer, motor cab, press van, bicycle and Black Maria with spoked wheels, brass lamps and curved mudguards, each one vertex-coloured geometry, so a whole fleet is one instanced draw call. Per-car paint tints only the body panels. Preview: `tools/preview/vehicles.html`. Street furniture (done, in code): `streetFurnitureModels.ts` builds 32 storybook props (gas lamps, street trees, kiosks, bill columns, cab shelters, clocks, fountains, carts, barrows, crates, benches, planters, pigeons and more) with a baked ink outline; `streetFurniture.ts` places about a thousand of them by rule along kerbs, junctions, shop fronts, gardens and the market, keeping clear of roads, doors and mission spots, and draws them all as one BatchedMesh with per-piece distance fade, swaying leaves and lit lanterns. Nothing collides, so gameplay is unchanged; the five disguise kiosks stay where they were. Still to do: the 8 landmarks, generated by the asset factory.
6. **Interiors, effects and polish:** interiors, banners, particles, UI consistency, the full test suite, and a Chromebook check in the classroom.

## Tools

- `tools/textures/`: `textures.json` lists every texture; `make_textures.py` generates, makes seamless, previews and exports them to `public/assets/textures/` (WebP plus `manifest.json`).
- `tools/asset-pipeline/`: the asset factory. `catalogue.json` lists every model. Reference pictures come from Imagen or FLUX.1-schnell; 3D from TRELLIS (TRELLIS 2 once Meta approves DINOv3, TRELLIS 1 until then). `blender_lowpoly.py` cuts each model to its triangle budget and re-bakes it, `blender_autorig.py` rigs characters, and `postprocess.py` fits and compresses everything into `public/assets/models/`. Runs on Colab Pro or on GCP.
- Every asset is generated from a list, never modelled by hand, so the whole set can be remade when the style changes.
