"""
Paints copper_roof.webp in code: a verdigris standing-seam copper roof that tiles exactly.

The FLUX candidates for this texture were painted in perspective (tiles shrinking towards the
top), so no crop of them tiles cleanly. This draws the same look flat: four copper pans per
2 m tile, each with its own patina shade, long rain streaks, raised seams with a light and a
shadow side and a soft ink line, staggered cross-joins and a little warm copper showing
through at the seams. All noise is periodic, so the texture has no joins.

  python tools/textures/paint_copper.py [--out public/assets/textures]
"""

import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
SIZE = 512
PANS = 4  # pans per tile across (one tile is 2 m: 0.5 m pans)


def periodic_noise(rng: np.random.Generator, sigma_x: float, sigma_y: float) -> np.ndarray:
    """Gaussian-blurred white noise via FFT, so it wraps at the edges. Scaled to 0..1."""
    white = rng.standard_normal((SIZE, SIZE))
    fy = np.fft.fftfreq(SIZE)[:, None]
    fx = np.fft.fftfreq(SIZE)[None, :]
    kernel = np.exp(-2 * (np.pi ** 2) * ((fx * sigma_x) ** 2 + (fy * sigma_y) ** 2))
    out = np.real(np.fft.ifft2(np.fft.fft2(white) * kernel))
    out -= out.min()
    return out / out.max()


def hex_rgb(h: str) -> np.ndarray:
    return np.array([int(h[i : i + 2], 16) for i in (1, 3, 5)], dtype=np.float64)


def paint(seed: int = 1909) -> Image.Image:
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:SIZE, 0:SIZE].astype(np.float64)
    pan_w = SIZE / PANS
    pan = (x // pan_w).astype(int)
    u = (x % pan_w) / pan_w  # 0..1 across each pan

    # Patina: per-pan shade, broad blotches, long vertical rain streaks, fine grain
    shades = [hex_rgb(h) for h in ("#6bb5a0", "#5ea894", "#78bfa8", "#64ae99")]
    base = np.stack([shades[p % len(shades)] for p in pan.ravel()]).reshape(SIZE, SIZE, 3)
    blotch = periodic_noise(rng, 40, 40)
    streak = periodic_noise(rng, 2.5, 60)
    grain = periodic_noise(rng, 1.2, 1.2)
    light = hex_rgb("#a6dcc6")
    deep = hex_rgb("#3f8577")
    col = base
    col = col + (light - col) * (np.clip(blotch - 0.55, 0, 1) * 1.4)[..., None]
    col = col + (deep - col) * (np.clip(0.45 - blotch, 0, 1) * 1.2)[..., None]
    col = col + (deep - col) * (np.clip(streak - 0.5, 0, 1) * 0.9)[..., None]
    col = col * (0.95 + grain * 0.1)[..., None]

    # Pans dish slightly: a touch lighter in the middle, darker into the seams
    dish = 1.0 - 0.1 * (np.abs(u - 0.5) * 2) ** 3
    col = col * dish[..., None]

    # Staggered cross-joins: one per pan, at a different height in each
    join_y = [rng.uniform(0.15, 0.85) * SIZE for _ in range(PANS)]
    for p in range(PANS):
        jy = join_y[p]
        dy = (y - jy + SIZE / 2) % SIZE - SIZE / 2
        in_pan = pan == p
        shadow = in_pan & (dy >= 0) & (dy < 3)
        lit = in_pan & (dy >= -2) & (dy < 0)
        col[shadow] *= 0.72
        col[lit] = col[lit] * 0.7 + light * 0.3

    # Standing seams: a raised rib at each pan edge, lit on the left, shaded on the right,
    # an ink line down the middle and a glint of bare copper on the crown
    d = ((x + 0.5) % pan_w)  # distance from the seam at the start of the pan
    d = np.minimum(d, pan_w - d) * np.where(((x + 0.5) % pan_w) < pan_w / 2, 1, -1)
    rib_w = 5.0
    on_rib = np.abs(d) < rib_w
    copper = hex_rgb("#c07a45")
    ink = hex_rgb("#1f3b38")
    lit_side = on_rib & (d < 0)
    shade_side = on_rib & (d >= 0)
    col[lit_side] = col[lit_side] * 0.55 + light * 0.45
    col[shade_side] = col[shade_side] * 0.62
    warm = on_rib & (np.abs(d) < 2.0) & (grain > 0.55)
    col[warm] = col[warm] * 0.5 + copper * 0.5
    ink_line = np.abs(np.abs(d) - rib_w) < 0.9
    col[ink_line] = col[ink_line] * 0.4 + ink * 0.6
    # Soft shadow the rib casts on the pan beside it
    cast = (d > rib_w) & (d < rib_w + 6)
    col[cast] *= (0.8 + 0.2 * (d[cast] - rib_w) / 6)[..., None]

    # Painterly: gentle posterise so it sits with the other hand-painted textures
    col = np.round(col / 6) * 6
    return Image.fromarray(np.clip(col, 0, 255).astype(np.uint8), "RGB")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(HERE.parent.parent / "public" / "assets" / "textures"))
    args = ap.parse_args()
    out = Path(args.out)
    img = paint()
    path = out / "copper_roof.webp"
    img.save(path, "WEBP", quality=86, method=6)
    manifest_path = out / "manifest.json"
    manifest = json.loads(manifest_path.read_text())
    avg = np.asarray(img).reshape(-1, 3).mean(axis=0)
    manifest["copper_roof"] = {
        "file": "copper_roof.webp",
        "mode": "tile",
        "tile_m": [2.0, 2.0],
        "px": [SIZE, SIZE],
        "kb": round(path.stat().st_size / 1024, 1),
        "candidate": "painted in code (tools/textures/paint_copper.py)",
        "avg": "#%02x%02x%02x" % tuple(int(c) for c in avg),
    }
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"wrote {path} ({manifest['copper_roof']['kb']} KB), avg {manifest['copper_roof']['avg']}")


if __name__ == "__main__":
    main()
