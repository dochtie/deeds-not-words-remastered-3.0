#!/usr/bin/env python3
"""Stage 1: reference pictures for every catalogue asset with FLUX.1-schnell (Apache 2.0).

Writes WORK/images/<name>/cand_<n>.png (1024 px). A picture you supply at
INPUTS/<name>.png (or .jpg/.webp) is used as the only candidate instead.

Usage: python generate_images_flux.py --work DIR [--inputs DIR] [--only a,b] [--candidates 4] [--force]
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


def prompt_for(cfg: dict, asset: dict) -> str:
    style_key = {"prop": "object", "landmark": "building"}.get(asset["kind"], asset["kind"])
    return f"{asset['prompt']}. {cfg['style'][style_key]}"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", required=True, type=Path)
    ap.add_argument("--inputs", type=Path, default=None)
    ap.add_argument("--catalogue", type=Path, default=HERE / "catalogue.json")
    ap.add_argument("--only", default="")
    ap.add_argument("--candidates", type=int, default=4)
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()

    cfg = json.loads(args.catalogue.read_text())
    only = {s.strip() for s in args.only.split(",") if s.strip()}
    assets = [a for a in cfg["assets"] if not only or a["name"] in only]

    todo = []
    for a in assets:
        out = args.work / "images" / a["name"]
        mine = own_image(args.inputs, a["name"])
        if mine:
            shutil.rmtree(out, ignore_errors=True)
            out.mkdir(parents=True)
            shutil.copy(mine, out / f"cand_0{mine.suffix.lower()}")
            print(f"{a['name']}: using your picture {mine.name}")
        elif out.exists() and any(out.glob("cand_*")) and not args.force:
            print(f"{a['name']}: pictures already made")
        else:
            todo.append(a)
    if not todo:
        return

    import torch
    from diffusers import FluxPipeline

    pipe = FluxPipeline.from_pretrained("black-forest-labs/FLUX.1-schnell", torch_dtype=torch.bfloat16)
    free, _ = torch.cuda.mem_get_info()
    if free > 60e9:
        pipe.to("cuda")
    else:
        pipe.enable_model_cpu_offload()
    pipe.set_progress_bar_config(disable=True)

    for a in todo:
        out = args.work / "images" / a["name"]
        shutil.rmtree(out, ignore_errors=True)
        out.mkdir(parents=True)
        prompt = prompt_for(cfg, a)
        # Characters are tall: a portrait frame keeps the whole body large in the picture
        w, h = (768, 1152) if a["kind"] == "character" else (1024, 1024)
        for n in range(args.candidates):
            img = pipe(
                prompt,
                guidance_scale=0.0,
                num_inference_steps=4,
                max_sequence_length=256,
                width=w,
                height=h,
                generator=torch.Generator("cpu").manual_seed(1909 + n),
            ).images[0]
            img.save(out / f"cand_{n}.png")
        print(f"{a['name']}: {args.candidates} pictures")


if __name__ == "__main__":
    main()
