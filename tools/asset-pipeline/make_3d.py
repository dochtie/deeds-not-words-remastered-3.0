#!/usr/bin/env python3
"""Step 2: turn each reference picture into a low-poly textured mesh with Stable Fast 3D.

Run with the Stable Fast 3D repository on PYTHONPATH. For each asset it picks
the best candidate picture (or the one named in WORK/picks.json, for example
{"tram": 2}), removes the background, and writes WORK/raw/<name>.glb: about
'vertices' vertices from assets.json, UV-unwrapped, with a baked colour texture.

Usage: python make_3d.py --work /content/work [--only tram,bench] [--texture 1024]
"""

from __future__ import annotations

import argparse
import json
from contextlib import nullcontext
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent


def score(rgba: Image.Image) -> float:
    """Higher is better: one whole object, not cut off by the frame, sensibly sized."""
    from scipy import ndimage

    a = np.asarray(rgba)[:, :, 3] > 127
    cover = a.mean()
    if cover < 0.02:
        return -10.0
    labels, n = ndimage.label(a)
    sizes = np.bincount(labels.ravel())[1:] if n else np.array([0])
    largest = sizes.max() / max(sizes.sum(), 1)
    b = 4
    touches = a[:b].any() or a[-b:].any() or a[:, :b].any() or a[:, -b:].any()
    return float(largest - (0.6 if touches else 0.0) - abs(cover - 0.35))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", required=True, type=Path)
    ap.add_argument("--assets", type=Path, default=HERE / "assets.json")
    ap.add_argument("--only", default="")
    ap.add_argument("--texture", type=int, default=1024, help="bake size; shrunk later")
    args = ap.parse_args()

    import rembg
    import torch
    from sf3d.system import SF3D
    from sf3d.utils import remove_background, resize_foreground

    cfg = json.loads(args.assets.read_text())
    only = {s.strip() for s in args.only.split(",") if s.strip()}
    assets = [a for a in cfg["assets"] if not only or a["name"] in only]
    picks_file = args.work / "picks.json"
    picks = json.loads(picks_file.read_text()) if picks_file.exists() else {}

    # T4 GPUs have no fast bfloat16, so they run in full precision (still fits in 15 GB).
    major, _ = torch.cuda.get_device_capability()
    autocast = (
        (lambda: torch.autocast(device_type="cuda", dtype=torch.bfloat16))
        if major >= 8
        else nullcontext
    )

    model = SF3D.from_pretrained(
        "stabilityai/stable-fast-3d",
        config_name="config.yaml",
        weight_name="model.safetensors",
    )
    model.to("cuda").eval()
    session = rembg.new_session()

    raw = args.work / "raw"
    raw.mkdir(parents=True, exist_ok=True)

    for a in assets:
        name = a["name"]
        folder = args.work / "images" / name
        cands = sorted(p for p in folder.glob("cand_*") if p.suffix in {".png", ".jpg", ".jpeg", ".webp"})
        if not cands:
            print(f"{name}: no pictures, skipped")
            continue
        cut = {}
        for p in cands:
            img = remove_background(Image.open(p).convert("RGBA"), session)
            cut[p] = (img, score(img))
        wanted = [p for p in cands if name in picks and p.stem == f"cand_{int(picks[name])}"]
        if wanted:
            chosen = wanted[0]
            why = "your pick"
        else:
            chosen = max(cut, key=lambda p: cut[p][1])
            why = "auto pick"
        (folder / "picked.txt").write_text(chosen.name)
        img = resize_foreground(cut[chosen][0], 0.85)
        img.save(folder / "cutout.png")

        with torch.no_grad(), autocast():
            mesh, _ = model.run_image(
                img,
                bake_resolution=args.texture,
                remesh="triangle",
                vertex_count=int(a["vertices"]),
            )
        mesh.export(raw / f"{name}.glb", include_normals=True)
        print(f"{name}: {chosen.name} ({why}), {len(mesh.faces)} triangles")
        torch.cuda.empty_cache()


if __name__ == "__main__":
    main()
