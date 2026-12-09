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

Why not Hunyuan3D or TRELLIS? Hunyuan3D's licence excludes the UK. TRELLIS needs a fragile multi-library CUDA build. Stable Fast 3D fits a free T4, makes low-poly UV-textured meshes directly (so no Blender bake step is needed), and its Community Licence covers schools. Credit line: *Powered by Stability AI*.
