# 3D asset pipeline (Google Colab)

This folder turns text prompts (or your own pictures) into small, game-ready `.glb` models on a free Colab GPU. Nothing here runs in the game or on the Chromebooks. It only makes files.

**Open in Colab:** <https://colab.research.google.com/github/dochtie/deeds-not-words-1909/blob/main/tools/asset-pipeline/asset_pipeline.ipynb>

The notebook explains the one-time Hugging Face token setup. After that, use **Runtime → Run all**.

| Step | Tool | Output |
| --- | --- | --- |
| Reference pictures | SDXL-Turbo (or your own picture in Drive `my-pictures/<name>.png`) | `work/images/<name>/cand_N.png` |
| Picture → mesh | Stable Fast 3D, triangle remesh to the `vertices` budget, 1024 px baked texture | `work/raw/<name>.glb` |
| Game-ready | trimesh (real-metre scale, base on y = 0, matte, no normal map) + glTF Transform (Draco, WebP, 512 px or smaller to fit 150 KB) | `models/<name>.glb`, `models/manifest.json` |

- `assets.json` holds the list of models: prompt, real size in metres, and vertex budget.
- `generate_images.py`, `make_3d.py` and `postprocess.py` are the three steps. The notebook runs them in order.
- Models need `GLTFLoader` with a `DRACOLoader` in three.js. Ship the Draco decoder files with the game so it still works behind school web filters.

## High-quality route: TRELLIS 2 + Blender (Colab Pro, A100)

**Open in Colab:** <https://colab.research.google.com/github/dochtie/deeds-not-words-1909/blob/main/tools/asset-pipeline/trellis_pipeline.ipynb>

It uses the same pictures and the same `assets.json`. `make_3d_trellis.py` builds a detailed model (about 200k triangles, 2048 px texture) with TRELLIS 2. `blender_lowpoly.py` then decimates it in headless Blender to the triangle budget, re-unwraps it and bakes the colour onto it. `postprocess.py` finishes it as before. Results go to `trellis-models/`, and the preview shows them beside the Stable Fast 3D versions.

Extra one-time step: request access to Meta's DINOv3 model on Hugging Face (approved by hand). The first run compiles several GPU libraries (about 25–35 minutes).

## Licences

- **Stable Fast 3D:** Stability AI Community Licence (credit: *Powered by Stability AI*).
- **TRELLIS 2 and BiRefNet:** MIT. TRELLIS 2's default background remover (RMBG-2.0) is non-commercial, so the script swaps in the MIT BiRefNet it is built on.
- **nvdiffrast:** non-commercial only, which covers school use.
- **Not used:** Hunyuan3D, because its licence excludes the UK.
