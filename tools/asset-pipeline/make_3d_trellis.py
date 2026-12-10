#!/usr/bin/env python3
"""Step 2 (TRELLIS.2 route): turn each reference picture into a detailed textured model.

Run inside the TRELLIS.2 environment with the TRELLIS.2 repository on PYTHONPATH.
For each asset it picks the best picture (or the one in WORK/picks.json), cuts
out the background, generates the model and writes:
  * --lowpoly blender: HIGH/<name>.glb, a detailed model (about 200k triangles,
    2048 px texture) for blender_lowpoly.py to shrink and re-bake;
  * --lowpoly trellis: RAW/<name>.glb, shrunk by TRELLIS.2's own exporter.

Works with assets.json or catalogue.json (--assets). Models already made are
kept unless --force is given, so a long batch can be resumed.

Usage: python make_3d_trellis.py --images DIR --high DIR --raw DIR [--only tram] [--force]
"""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path

os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")

from PIL import Image  # noqa: E402

HERE = Path(__file__).resolve().parent


def use_mit_background_remover() -> None:
    """TRELLIS.2 asks for briaai/RMBG-2.0 (non-commercial, gated). Use the MIT
    BiRefNet it is built on instead, so no extra licence or sign-up is needed."""
    from trellis2.pipelines import rembg

    original = rembg.BiRefNet

    class MitBiRefNet(original):
        def __init__(self, model_name: str = "", **_):
            super().__init__("ZhengPeng7/BiRefNet")

    rembg.BiRefNet = MitBiRefNet


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--images", required=True, type=Path, help="folder of <name>/cand_N.png")
    ap.add_argument("--picks", type=Path, default=None, help="picks.json")
    ap.add_argument("--high", required=True, type=Path)
    ap.add_argument("--raw", required=True, type=Path)
    ap.add_argument("--assets", type=Path, default=HERE / "assets.json")
    ap.add_argument("--only", default="")
    ap.add_argument("--quality", default="1024_cascade",
                    choices=["512", "1024", "1024_cascade", "1536_cascade"])
    ap.add_argument("--lowpoly", default="blender", choices=["blender", "trellis"])
    ap.add_argument("--seed", type=int, default=1909)
    ap.add_argument("--force", action="store_true", help="remake models that already exist")
    args = ap.parse_args()

    import torch
    import o_voxel
    from make_3d import score

    use_mit_background_remover()
    from trellis2.pipelines import Trellis2ImageTo3DPipeline

    cfg = json.loads(args.assets.read_text())
    only = {s.strip() for s in args.only.split(",") if s.strip()}
    assets = [a for a in cfg["assets"] if not only or a["name"] in only]
    picks = json.loads(args.picks.read_text()) if args.picks and args.picks.exists() else {}

    pipe = Trellis2ImageTo3DPipeline.from_pretrained("microsoft/TRELLIS.2-4B")
    pipe.cuda()
    args.high.mkdir(parents=True, exist_ok=True)
    args.raw.mkdir(parents=True, exist_ok=True)

    for a in assets:
        name = a["name"]
        done = (args.high if args.lowpoly == "blender" else args.raw) / f"{name}.glb"
        if done.exists() and not args.force:
            print(f"{name}: already made, kept")
            continue
        folder = args.images / name
        cands = sorted(p for p in folder.glob("cand_*")
                       if p.suffix.lower() in {".png", ".jpg", ".jpeg", ".webp"})
        if not cands:
            print(f"{name}: no pictures, skipped")
            continue

        pipe.rembg_model.to("cuda")
        cut = {}
        for p in cands:
            img = Image.open(p)
            if img.mode == "RGBA" and img.getextrema()[3][0] < 255:
                cut[p] = img
            else:
                cut[p] = pipe.rembg_model(img.convert("RGB"))
        pipe.rembg_model.cpu()

        wanted = [p for p in cands if name in picks and p.stem == f"cand_{int(picks[name])}"]
        chosen = wanted[0] if wanted else max(cut, key=lambda p: score(cut[p]))
        why = "your pick" if wanted else "auto pick"
        cut[chosen].save(folder / "cutout_trellis.png")

        mesh = pipe.run(cut[chosen], seed=args.seed, pipeline_type=args.quality)[0]
        mesh.simplify(16777216)
        common = dict(
            vertices=mesh.vertices, faces=mesh.faces, attr_volume=mesh.attrs,
            coords=mesh.coords, attr_layout=mesh.layout, voxel_size=mesh.voxel_size,
            aabb=[[-0.5, -0.5, -0.5], [0.5, 0.5, 0.5]], remesh=True,
            remesh_band=1, remesh_project=0,
        )
        if args.lowpoly == "blender":
            glb = o_voxel.postprocess.to_glb(decimation_target=200000, texture_size=2048, **common)
            out = args.high / f"{name}.glb"
        else:
            glb = o_voxel.postprocess.to_glb(
                decimation_target=int(a.get("vertices") or a["tris"] // 2), texture_size=1024, **common)
            out = args.raw / f"{name}.glb"
        glb.export(out)
        print(f"{name}: {chosen.name} ({why}), {len(glb.faces)} triangles -> {out.name}")
        del mesh, glb
        torch.cuda.empty_cache()


if __name__ == "__main__":
    main()
