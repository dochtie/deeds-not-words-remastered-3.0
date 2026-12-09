#!/usr/bin/env python3
"""Step 3: make each raw mesh game-ready.

For every WORK/raw/<name>.glb this:
  * drops the normal and metal/roughness maps and makes the material matte
    (the game draws with MeshLambertMaterial, which ignores them), so the file
    stays small;
  * scales it to real metres, stands it on y = 0 and centres it. With
    assets.json it matches one size ('fit' + 'metres'); with catalogue.json it
    fits the model inside the [x, y, z] 'size' box, turning it a quarter turn
    first if its long side lies across the box (and by 'yaw' degrees if given);
  * characters (kind "character") come already rigged and sized from
    WORK/rigged/<name>.glb and are only compressed, so the skeleton and
    animations stay intact;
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
TEXTURE_SIZES = (1024, 768, 512, 384, 256, 128)
# Size budget per kind of asset when the catalogue entry gives no "kb"
KIND_BUDGET_KB = {"prop": 100, "vehicle": 180, "character": 180, "building": 200, "landmark": 320}
# Largest texture worth shipping per kind
KIND_MAX_TEX = {"prop": 512, "vehicle": 1024, "character": 1024, "building": 1024, "landmark": 1024}

NOTICE_SF3D = """These 3D models were generated for Deeds Not Words: 1909 with
Stable Fast 3D (reference pictures by SDXL-Turbo, or supplied by the teacher),
then reduced, rescaled and compressed with glTF Transform.
Powered by Stability AI. Stable Fast 3D is licensed under the Stability AI
Community License, Copyright (c) Stability AI Ltd. All Rights Reserved.
"""

NOTICE_TRELLIS = """These 3D models were generated for Deeds Not Words: 1909.
Reference pictures: FLUX.1 [schnell] by Black Forest Labs (Apache 2.0), or
supplied by the teacher. 3D: TRELLIS.2 by Microsoft (MIT), with BiRefNet (MIT)
for background removal. Reduced, re-baked and rigged in Blender, compressed
with glTF Transform.
"""


def prepare(src: Path, dst: Path, asset: dict, keep_normal_map: bool) -> dict:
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

    if "size" in asset:
        target = np.array(asset["size"], dtype=float)
        ext = mesh.bounds[1] - mesh.bounds[0]
        # Long side across the box: a quarter turn about the vertical axis
        if (ext[0] - ext[2]) * (target[0] - target[2]) < 0 and abs(target[0] - target[2]) > 0.1 * target.max():
            mesh.apply_transform(trimesh.transformations.rotation_matrix(np.pi / 2, [0, 1, 0]))
        if asset.get("yaw"):
            mesh.apply_transform(trimesh.transformations.rotation_matrix(np.radians(asset["yaw"]), [0, 1, 0]))
        ext = mesh.bounds[1] - mesh.bounds[0]
        if ext.min() <= 0:
            raise ValueError(f"{src.name}: empty mesh")
        s = float((target / ext).min())
    else:
        ext = mesh.bounds[1] - mesh.bounds[0]
        size = ext[1] if asset["fit"] == "height" else max(ext[0], ext[2])
        if size <= 0:
            raise ValueError(f"{src.name}: empty mesh")
        s = float(asset["metres"]) / size
    lo, hi = mesh.bounds
    mesh.apply_translation([-(lo[0] + hi[0]) / 2, -lo[1], -(lo[2] + hi[2]) / 2])
    mesh.apply_scale(s)
    mesh.export(dst)
    dims = (mesh.bounds[1] - mesh.bounds[0]).round(2).tolist()
    info = {"triangles": int(len(mesh.faces)), "size_m": dict(zip("xyz", dims))}
    if "size" in asset:
        # How much of the box each side fills: 1.0 is a perfect fit
        info["fill"] = dict(zip("xyz", (np.array(dims) / np.array(asset["size"])).round(2).tolist()))
    return info


def rigged_info(src: Path) -> dict:
    scene = trimesh.load(src, force="scene", process=False)
    dims = (scene.bounds[1] - scene.bounds[0]).round(2).tolist()
    tris = sum(len(g.faces) for g in scene.geometry.values() if hasattr(g, "faces"))
    return {"triangles": int(tris), "size_m": dict(zip("xyz", dims)), "rigged": True}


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
    ap.add_argument("--budget-kb", type=int, default=None,
                    help="size budget for every asset (default: 150 KB, or per kind in catalogue.json)")
    ap.add_argument("--keep-normal-map", action="store_true")
    ap.add_argument("--gltf-transform", default="gltf-transform",
                    help="command to run glTF Transform, e.g. 'npx gltf-transform'")
    args = ap.parse_args()

    gt = args.gltf_transform.split()
    if not shutil.which(gt[0]):
        raise SystemExit(f"{gt[0]} not found: npm install -g @gltf-transform/cli")

    cfg = json.loads(args.assets.read_text())
    is_catalogue = any("size" in a for a in cfg["assets"])
    only = {s.strip() for s in args.only.split(",") if s.strip()}
    assets = [a for a in cfg["assets"] if not only or a["name"] in only]

    args.out.mkdir(parents=True, exist_ok=True)
    manifest_path = args.out / "manifest.json"
    manifest = json.loads(manifest_path.read_text()) if manifest_path.exists() else {}

    with tempfile.TemporaryDirectory() as tmp:
        for a in assets:
            name = a["name"]
            kind = a.get("kind", "prop")
            budget = args.budget_kb or a.get("kb") or (KIND_BUDGET_KB.get(kind, 150) if is_catalogue else 150)
            max_tex = KIND_MAX_TEX.get(kind, 512) if is_catalogue else 512
            final = args.out / f"{name}.glb"
            if kind == "character":
                src = args.work / "rigged" / f"{name}.glb"
                if not src.exists():
                    print(f"{name}: no rigged model, skipped")
                    continue
                mid = src
                info = rigged_info(src)
            else:
                raw = args.work / "raw" / f"{name}.glb"
                if not raw.exists():
                    print(f"{name}: no raw mesh, skipped")
                    continue
                mid = Path(tmp) / f"{name}.glb"
                info = prepare(raw, mid, a, args.keep_normal_map)
            for tex in [t for t in TEXTURE_SIZES if t <= max_tex]:
                compress(gt, mid, final, tex)
                kb = final.stat().st_size / 1024
                if kb <= budget:
                    break
            info.update({"file": final.name, "kb": round(kb, 1), "texture_px": tex, "kind": kind})
            manifest[name] = info
            flag = "" if kb <= budget else f"  (over {budget} KB budget)"
            if min(info.get("fill", {"x": 1}).values()) < 0.7:
                flag += f"  (check its shape: fills {info['fill']} of its box)"
            print(f"{name}: {info['triangles']} tris, {kb:.0f} KB, texture {tex}px, "
                  f"{info['size_m']}{flag}")

    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n")
    (args.out / "NOTICE.txt").write_text(NOTICE_TRELLIS if is_catalogue else NOTICE_SF3D)


if __name__ == "__main__":
    main()
