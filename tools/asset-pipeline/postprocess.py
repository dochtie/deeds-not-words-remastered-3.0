#!/usr/bin/env python3
"""Step 3: make each raw mesh game-ready.

For every WORK/raw/<name>.glb this:
  * drops the normal and metal/roughness maps and makes the material matte
    (the game draws with MeshLambertMaterial, which ignores them), so the file
    stays small;
  * scales it to real metres from assets.json, stands it on y = 0 and centres it;
  * runs glTF Transform: Draco geometry, WebP texture, 512 px or smaller
    until the file fits the size budget (150 KB by default);
  * writes OUT/<name>.glb and OUT/manifest.json.

Needs: trimesh, and the gltf-transform CLI (npm install -g @gltf-transform/cli).
Usage: python postprocess.py --work /content/work --out /content/models
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import tempfile
from pathlib import Path

import numpy as np
import trimesh

HERE = Path(__file__).resolve().parent
TEXTURE_SIZES = (512, 384, 256, 128)

NOTICE = """These 3D models were generated for Deeds Not Words: 1909 with
Stable Fast 3D (reference pictures by SDXL-Turbo, or supplied by the teacher),
then reduced, rescaled and compressed with glTF Transform.
Powered by Stability AI. Stable Fast 3D is licensed under the Stability AI
Community License, Copyright (c) Stability AI Ltd. All Rights Reserved.
"""


def prepare(src: Path, dst: Path, fit: str, metres: float, keep_normal_map: bool) -> dict:
    mesh = trimesh.load(src, force="mesh", process=False)
    mat = getattr(mesh.visual, "material", None)
    if mat is not None and hasattr(mat, "metallicFactor"):
        if not keep_normal_map:
            mat.normalTexture = None
        mat.metallicRoughnessTexture = None
        mat.metallicFactor = 0.0
        mat.roughnessFactor = 0.9
        if mat.baseColorTexture is not None and mat.baseColorTexture.mode != "RGB":
            mat.baseColorTexture = mat.baseColorTexture.convert("RGB")

    lo, hi = mesh.bounds
    ext = hi - lo
    size = ext[1] if fit == "height" else max(ext[0], ext[2])
    if size <= 0:
        raise ValueError(f"{src.name}: empty mesh")
    s = metres / size
    mesh.apply_translation([-(lo[0] + hi[0]) / 2, -lo[1], -(lo[2] + hi[2]) / 2])
    mesh.apply_scale(s)
    mesh.export(dst)
    dims = (mesh.bounds[1] - mesh.bounds[0]).round(2).tolist()
    return {"triangles": int(len(mesh.faces)), "size_m": dict(zip("xyz", dims))}


def compress(gt: list[str], src: Path, dst: Path, tex: int) -> None:
    cmd = gt + [
        "optimize", str(src), str(dst),
        "--compress", "draco",
        "--texture-compress", "webp",
        "--texture-size", str(tex),
        "--simplify", "false",
        "--instance", "false",
        "--palette", "false",
    ]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(f"gltf-transform failed on {src.name}:\n{r.stdout}\n{r.stderr}")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", required=True, type=Path)
    ap.add_argument("--out", required=True, type=Path)
    ap.add_argument("--assets", type=Path, default=HERE / "assets.json")
    ap.add_argument("--only", default="")
    ap.add_argument("--budget-kb", type=int, default=150)
    ap.add_argument("--keep-normal-map", action="store_true")
    ap.add_argument("--gltf-transform", default="gltf-transform",
                    help="command to run glTF Transform, e.g. 'npx gltf-transform'")
    args = ap.parse_args()

    gt = args.gltf_transform.split()
    if not shutil.which(gt[0]):
        raise SystemExit(f"{gt[0]} not found: npm install -g @gltf-transform/cli")

    cfg = json.loads(args.assets.read_text())
    only = {s.strip() for s in args.only.split(",") if s.strip()}
    assets = [a for a in cfg["assets"] if not only or a["name"] in only]

    args.out.mkdir(parents=True, exist_ok=True)
    manifest_path = args.out / "manifest.json"
    manifest = json.loads(manifest_path.read_text()) if manifest_path.exists() else {}

    with tempfile.TemporaryDirectory() as tmp:
        for a in assets:
            name = a["name"]
            raw = args.work / "raw" / f"{name}.glb"
            if not raw.exists():
                print(f"{name}: no raw mesh, skipped")
                continue
            mid = Path(tmp) / f"{name}.glb"
            info = prepare(raw, mid, a["fit"], float(a["metres"]), args.keep_normal_map)
            final = args.out / f"{name}.glb"
            for tex in TEXTURE_SIZES:
                compress(gt, mid, final, tex)
                kb = final.stat().st_size / 1024
                if kb <= args.budget_kb:
                    break
            info.update({"file": final.name, "kb": round(kb, 1), "texture_px": tex})
            manifest[name] = info
            flag = "" if kb <= args.budget_kb else f"  (over {args.budget_kb} KB budget)"
            print(f"{name}: {info['triangles']} tris, {kb:.0f} KB, texture {tex}px, "
                  f"{info['size_m']}{flag}")

    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n")
    (args.out / "NOTICE.txt").write_text(NOTICE)


if __name__ == "__main__":
    main()
