#!/usr/bin/env python3
"""Step 1: make reference pictures for each asset with SDXL-Turbo.

For every asset in assets.json this writes WORK/images/<name>/cand_<n>.png.
If you put your own picture at INPUTS/<name>.png (or .jpg/.webp) it is copied
in as the only candidate instead, so you can use art from anywhere.

Usage: python generate_images.py --work /content/work [--inputs DIR] [--only tram,bench]
"""

from __future__ import annotations

import argparse
import json
import shutil
from pathlib import Path

HERE = Path(__file__).resolve().parent


def own_image(inputs: Path | None, name: str) -> Path | None:
    if inputs is None or not inputs.is_dir():
        return None
    for ext in (".png", ".jpg", ".jpeg", ".webp"):
        p = inputs / f"{name}{ext}"
        if p.exists():
            return p
    return None


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", required=True, type=Path)
    ap.add_argument("--inputs", type=Path, default=None)
    ap.add_argument("--assets", type=Path, default=HERE / "assets.json")
    ap.add_argument("--only", default="", help="comma-separated asset names")
    ap.add_argument("--candidates", type=int, default=4)
    ap.add_argument("--steps", type=int, default=4)
    ap.add_argument("--force", action="store_true", help="remake pictures that already exist")
    args = ap.parse_args()

    cfg = json.loads(args.assets.read_text())
    only = {s.strip() for s in args.only.split(",") if s.strip()}
    assets = [a for a in cfg["assets"] if not only or a["name"] in only]

    todo = []
    for a in assets:
        out = args.work / "images" / a["name"]
        mine = own_image(args.inputs, a["name"])
        if mine:
            if out.exists():
                shutil.rmtree(out)
            out.mkdir(parents=True)
            shutil.copy(mine, out / f"cand_0{mine.suffix.lower()}")
            print(f"{a['name']}: using your picture {mine.name}")
            continue
        if out.exists() and any(out.glob("cand_*")) and not args.force:
            print(f"{a['name']}: pictures already made (use --force to remake)")
            continue
        todo.append(a)

    if not todo:
        return

    import torch
    from diffusers import AutoPipelineForText2Image

    pipe = AutoPipelineForText2Image.from_pretrained(
        "stabilityai/sdxl-turbo", torch_dtype=torch.float16, variant="fp16"
    ).to("cuda")
    pipe.set_progress_bar_config(disable=True)

    for a in todo:
        out = args.work / "images" / a["name"]
        if out.exists():
            shutil.rmtree(out)
        out.mkdir(parents=True)
        prompt = f"{a['prompt']}, {cfg['style']}"
        for n in range(args.candidates):
            g = torch.Generator("cuda").manual_seed(1909 + n)
            img = pipe(
                prompt=prompt,
                num_inference_steps=args.steps,
                guidance_scale=0.0,
                width=512,
                height=512,
                generator=g,
            ).images[0]
            img.save(out / f"cand_{n}.png")
        print(f"{a['name']}: {args.candidates} pictures")


if __name__ == "__main__":
    main()
