"""
Paints awning_wspu.webp in code: the WSPU's purple, white and green canvas awning.

The FLUX candidates blurred the stripe edges, so this draws it crisp: one 1.2 m repeat across
(purple, white, green, white, 0.3 m each) with canvas weave, sun-faded tops, soft fold shading
between stripes, and, in the bottom quarter, the hanging valance with a scalloped edge cut out
in the alpha channel and a darker hem. The top three quarters are the sloping canvas.

  python tools/textures/paint_awning.py [--out public/assets/textures]
"""

import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
W, H = 256, 256
VALANCE = 0.25  # bottom share of the image that is the valance
SCALLOPS = 4  # scallops per 1.2 m repeat (one per stripe)


def hex_rgb(h: str) -> np.ndarray:
    return np.array([int(h[i : i + 2], 16) for i in (1, 3, 5)], dtype=np.float64)


def paint(seed: int = 1903) -> Image.Image:
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:H, 0:W].astype(np.float64)
    u = (x + 0.5) / W  # 0..1 across one repeat
    v = (y + 0.5) / H  # 0 at the top (wall) .. 1 at the bottom (valance edge)

    colours = [hex_rgb("#6a2c91"), hex_rgb("#f6f1e2"), hex_rgb("#1f7a45"), hex_rgb("#f6f1e2")]
    stripe = np.minimum((u * 4).astype(int), 3)
    col = np.stack([colours[s] for s in stripe.ravel()]).reshape(H, W, 3)

    # Fold shading: each stripe bows slightly, darker where stripes are stitched together
    s_u = (u * 4) % 1.0
    fold = 1.0 - 0.12 * (np.abs(s_u - 0.5) * 2) ** 2.5
    col *= fold[..., None]
    stitch = (np.abs(s_u - 0.0) < 0.012) | (np.abs(s_u - 1.0) < 0.012)
    col[stitch] *= 0.78

    # Canvas weave and a gentle sun fade towards the wall
    weave = 1.0 + 0.035 * (np.sin(x * 2.2) * np.sin(y * 2.2))
    col *= weave[..., None]
    grain = rng.normal(0, 3.0, (H, W, 1))
    col += grain
    fade = np.clip(1 - v / (1 - VALANCE), 0, 1) ** 2 * 0.1
    col = col + (255 - col) * fade[..., None]

    # Valance: a seam line where it hangs from the canopy, a darker hem, scalloped edge
    top = 1 - VALANCE
    seam = np.abs(v - top) < 0.012
    col[seam] *= 0.6
    below = v > top
    col[below] *= 0.93
    sc_u = (u * SCALLOPS) % 1.0
    # Each scallop: a half-ellipse hanging down; edge at v = 1 - depth * (1 - (2s-1)^2)^.5 ...
    depth = 0.085
    edge = 1.0 - depth + depth * np.sqrt(np.clip(1 - (2 * sc_u - 1) ** 2, 0, 1))
    edge = np.minimum(edge, 0.985)
    hem = below & (v > edge - 0.028) & (v <= edge)
    col[hem] = col[hem] * 0.55 + hex_rgb("#2a1d36") * 0.45
    alpha = np.where(v <= edge, 255, 0)

    rgb = np.clip(np.round(col / 4) * 4, 0, 255).astype(np.uint8)
    return Image.fromarray(np.dstack([rgb, alpha.astype(np.uint8)]), "RGBA")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(HERE.parent.parent / "public" / "assets" / "textures"))
    args = ap.parse_args()
    out = Path(args.out)
    img = paint()
    path = out / "awning_wspu.webp"
    img.save(path, "WEBP", quality=90, method=6)
    manifest_path = out / "manifest.json"
    manifest = json.loads(manifest_path.read_text())
    rgb = np.asarray(img)[..., :3].reshape(-1, 3)[np.asarray(img)[..., 3].ravel() > 0]
    avg = rgb.mean(axis=0)
    manifest["awning_wspu"] = {
        "file": "awning_wspu.webp",
        "mode": "stripes",
        "tile_m": [1.2, 1.2],
        "px": [W, H],
        "kb": round(path.stat().st_size / 1024, 1),
        "candidate": "painted in code (tools/textures/paint_awning.py)",
        "avg": "#%02x%02x%02x" % tuple(int(c) for c in avg),
    }
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"wrote {path} ({manifest['awning_wspu']['kb']} KB), avg {manifest['awning_wspu']['avg']}")


if __name__ == "__main__":
    main()
