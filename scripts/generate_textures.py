#!/usr/bin/env python3
"""
Remastered 3.0 Seamless PBR Texture Generator for Deeds Not Words: 1909.

Synthesizes seamlessly tileable stylized-painterly Albedo + Tangent-Space Normal maps
for every architectural and ground surface in Edwardian Edinburgh:
  - cobblestone (Edinburgh whinstone / granite setts)
  - tram_rail   (cobbled tramway with twin recessed steel rails + brass conduit studs)
  - pavement    (weathered Yorkstone flagstones with mossy mortar joints)
  - sandstone   (Craigleith Edinburgh ashlar stonework + carved Edwardian sash windows & lintels)
  - red_brick   (Victorian Fleet Press kiln-fired red brick + arched industrial windows)
  - shopfront   (Edwardian mahogany & heritage-green timber shopfronts + glowing leaded glass)
  - slate_roof  (overlapping riven Scottish/Welsh blue-grey slate shingles)
  - garden_grass (Princes Street Gardens lush golden-hour lawn with painterly blades & clover)

Outputs compact JPEG/WebP files into public/assets/textures/.
"""

import math
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "public", "assets", "textures")
os.makedirs(OUT_DIR, exist_ok=True)


def periodic_value_noise(size: int, grid: int, seed: int) -> np.ndarray:
    """Seamlessly tileable smooth 2D value noise in [0, 1]."""
    rng = np.random.default_rng(seed)
    base = rng.random((grid, grid), dtype=np.float32)
    coords = np.linspace(0, grid, size, endpoint=False, dtype=np.float32)
    ix = np.floor(coords).astype(np.int32)
    fx = coords - ix
    # Smoothstep
    ux = fx * fx * (3.0 - 2.0 * fx)
    ix0 = ix % grid
    ix1 = (ix + 1) % grid

    iy0 = ix0[:, None]
    iy1 = ix1[:, None]
    ux_col = ux[:, None]
    ux_row = ux[None, :]

    v00 = base[iy0, ix0[None, :]]
    v10 = base[iy0, ix1[None, :]]
    v01 = base[iy1, ix0[None, :]]
    v11 = base[iy1, ix1[None, :]]

    top = v00 * (1.0 - ux_row) + v10 * ux_row
    bot = v01 * (1.0 - ux_row) + v11 * ux_row
    return top * (1.0 - ux_col) + bot * ux_col


def fbm_periodic(size: int, octaves=(8, 16, 32, 64), weights=(0.45, 0.28, 0.17, 0.10), seed=42) -> np.ndarray:
    acc = np.zeros((size, size), dtype=np.float32)
    wsum = 0.0
    for idx, (g, w) in enumerate(zip(octaves, weights)):
        acc += w * periodic_value_noise(size, g, seed + idx * 97)
        wsum += w
    return acc / max(wsum, 1e-6)


def height_to_normal(height: np.ndarray, strength: float = 3.5) -> Image.Image:
    """Computes a seamless tangent-space normal map from a periodic [0,1] heightfield."""
    h = height.astype(np.float32)
    # Periodic Sobel derivatives
    dx = (
        (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * 2.0
        + (np.roll(np.roll(h, -1, axis=1), -1, axis=0) - np.roll(np.roll(h, 1, axis=1), -1, axis=0))
        + (np.roll(np.roll(h, -1, axis=1), 1, axis=0) - np.roll(np.roll(h, 1, axis=1), 1, axis=0))
    ) * (strength / 8.0)
    dy = (
        (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * 2.0
        + (np.roll(np.roll(h, -1, axis=0), -1, axis=1) - np.roll(np.roll(h, 1, axis=0), -1, axis=1))
        + (np.roll(np.roll(h, -1, axis=0), 1, axis=1) - np.roll(np.roll(h, 1, axis=0), 1, axis=1))
    ) * (strength / 8.0)

    nx = -dx
    ny = -dy
    nz = np.ones_like(h)
    norm = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    r = np.clip((nx / norm * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    g = np.clip((ny / norm * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    b = np.clip((nz / norm * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    return Image.fromarray(np.stack([r, g, b], axis=-1), mode="RGB")


def save_pair(name: str, albedo: Image.Image, height: np.ndarray, normal_strength: float = 3.5, quality: int = 84):
    albedo_path = os.path.join(OUT_DIR, f"{name}_albedo.jpg")
    normal_path = os.path.join(OUT_DIR, f"{name}_normal.jpg")
    albedo.convert("RGB").save(albedo_path, "JPEG", quality=quality, optimize=True)
    normal = height_to_normal(height, strength=normal_strength)
    normal.save(normal_path, "JPEG", quality=82, optimize=True)
    ak = os.path.getsize(albedo_path) / 1024.0
    nk = os.path.getsize(normal_path) / 1024.0
    print(f"  [TEX] {name:14s} | albedo {ak:5.1f} KB | normal {nk:5.1f} KB")


def build_cobblestone(size: int = 512):
    """Edinburgh granite whinstone setts — rich warm/cool grey stone variation + dark mortar."""
    grain = fbm_periodic(size, (16, 32, 64, 128), (0.35, 0.3, 0.2, 0.15), seed=101)
    macro = fbm_periodic(size, (4, 8, 16), (0.5, 0.3, 0.2), seed=202)

    albedo = np.zeros((size, size, 3), dtype=np.float32)
    # Dark earthy mortar bed
    albedo[:, :, 0] = 48 + grain * 18
    albedo[:, :, 1] = 43 + grain * 16
    albedo[:, :, 2] = 40 + grain * 15
    height = np.full((size, size), 0.15, dtype=np.float32) + grain * 0.08

    rows, cols = 16, 8
    row_h = size // rows
    col_w = size // cols
    rng = np.random.default_rng(1909)

    y_idx = np.arange(size)[:, None]
    x_idx = np.arange(size)[None, :]

    for r in range(rows):
        y0 = r * row_h
        offset = (r % 2) * (col_w // 2) + int(rng.integers(-3, 4))
        for c in range(-1, cols + 1):
            x0 = c * col_w + offset
            pad_x = int(rng.integers(3, 5))
            pad_y = int(rng.integers(3, 5))
            # Per-sett warm/cool granite tint
            tone = rng.uniform(0.76, 1.18)
            warmth = rng.uniform(-8, 10)
            base_r = (114 + warmth) * tone
            base_g = (107 + warmth * 0.5) * tone
            base_b = (100 - warmth * 0.4) * tone

            # Periodic coordinate distance inside rounded sett
            cx = (x0 + col_w * 0.5) % size
            cy = (y0 + row_h * 0.5) % size
            dx = np.abs(((x_idx - cx + size / 2) % size) - size / 2)
            dy = np.abs(((y_idx - cy + size / 2) % size) - size / 2)
            hw = col_w * 0.5 - pad_x
            hh = row_h * 0.5 - pad_y

            # Superellipse pillow shape for authentic worn cobbles
            nx = np.clip(dx / max(hw, 1.0), 0.0, 2.0)
            ny = np.clip(dy / max(hh, 1.0), 0.0, 2.0)
            dist = (nx ** 4 + ny ** 4) ** 0.25
            mask = dist < 1.0
            if not np.any(mask):
                continue

            dome = np.clip(1.0 - dist ** 2.6, 0.0, 1.0)
            stone_h = 0.35 + 0.55 * dome + (grain - 0.5) * 0.14
            # Subtle golden-hour wear sheen on top crown
            crown_hi = np.clip((dome - 0.35) * 1.4, 0.0, 1.0) * 18.0
            edge_ao = 0.72 + 0.28 * np.clip(dome * 1.8, 0.0, 1.0)

            height[mask] = np.maximum(height[mask], stone_h[mask])
            albedo[mask, 0] = np.clip((base_r * edge_ao[mask] + (grain[mask] - 0.5) * 28 + crown_hi[mask]) * (0.9 + 0.2 * macro[mask]), 20, 235)
            albedo[mask, 1] = np.clip((base_g * edge_ao[mask] + (grain[mask] - 0.5) * 26 + crown_hi[mask] * 0.9) * (0.9 + 0.2 * macro[mask]), 20, 230)
            albedo[mask, 2] = np.clip((base_b * edge_ao[mask] + (grain[mask] - 0.5) * 24 + crown_hi[mask] * 0.75) * (0.9 + 0.2 * macro[mask]), 20, 225)

    img = Image.fromarray(albedo.astype(np.uint8), mode="RGB")
    return img, np.clip(height, 0.0, 1.0)


def build_tram_rail(size: int = 512):
    """Cobbled Edinburgh tramway with twin recessed steel rails & center cable-slot conduit."""
    cobble_img, height = build_cobblestone(size)
    arr = np.array(cobble_img, dtype=np.float32)

    # Darken center tramway bed slightly (oil/soot wear)
    arr[:, 76 : size - 76] *= 0.84

    # Twin recessed steel tram rails
    for rx in (128, size - 128):
        # Dark recessed flange groove
        arr[:, rx - 14 : rx + 14] = [26, 25, 29]
        height[:, rx - 14 : rx + 14] = 0.08
        # Brushed steel rail crown
        arr[:, rx - 10 : rx - 1] = [175, 182, 192]
        arr[:, rx - 8 : rx - 4] = [228, 234, 242]
        height[:, rx - 10 : rx - 1] = 0.96
        # Check rail outer lip
        arr[:, rx + 4 : rx + 11] = [122, 128, 136]
        height[:, rx + 4 : rx + 11] = 0.85

    # Authentic 1909 Edinburgh Cable Tramway center cable slot!
    mid = size // 2
    arr[:, mid - 9 : mid + 9] = [92, 95, 102]
    height[:, mid - 9 : mid + 9] = 0.75
    arr[:, mid - 3 : mid + 3] = [18, 17, 20]
    height[:, mid - 3 : mid + 3] = 0.05
    # Brass inspection hatch studs along conduit
    for y in range(24, size, 64):
        arr[y - 5 : y + 5, mid - 12 : mid - 6] = [156, 132, 82]
        arr[y - 5 : y + 5, mid + 6 : mid + 12] = [156, 132, 82]
        height[y - 5 : y + 5, mid - 12 : mid - 6] = 0.88
        height[y - 5 : y + 5, mid + 6 : mid + 12] = 0.88

    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB"), height


def build_pavement(size: int = 512):
    """Weathered Scottish Yorkstone paving slabs with subtle mossy seams."""
    grain = fbm_periodic(size, (8, 16, 32, 64), (0.4, 0.3, 0.2, 0.1), seed=303)
    speck = fbm_periodic(size, (32, 64, 128), (0.4, 0.35, 0.25), seed=404)

    arr = np.zeros((size, size, 3), dtype=np.float32)
    height = np.full((size, size), 0.78, dtype=np.float32) + (grain - 0.5) * 0.12

    rows, cols = 4, 4
    rh, cw = size // rows, size // cols
    rng = np.random.default_rng(77)

    for r in range(rows):
        y0, y1 = r * rh, (r + 1) * rh
        shift = (r % 2) * (cw // 2)
        for c in range(-1, cols + 1):
            x0 = c * cw + shift
            tone = rng.uniform(0.90, 1.10)
            warm = rng.uniform(-7, 7)
            for dy in range(rh):
                yy = (y0 + dy) % size
                for dx in range(cw):
                    xx = (x0 + dx) % size
                    edge = min(dx, cw - 1 - dx, dy, rh - 1 - dy)
                    if edge < 3:
                        # Recessed mortar seam with hint of Scottish moss
                        moss = max(0.0, grain[yy, xx] - 0.52) * 55.0
                        arr[yy, xx] = [78 - moss * 0.3, 76 + moss * 0.5, 68 - moss * 0.3]
                        height[yy, xx] = 0.18
                    else:
                        bevel = min(1.0, (edge - 2) / 6.0)
                        gval = (grain[yy, xx] - 0.5) * 24 + (speck[yy, xx] - 0.5) * 14
                        arr[yy, xx, 0] = np.clip((188 + warm + gval) * tone * (0.90 + 0.10 * bevel), 40, 240)
                        arr[yy, xx, 1] = np.clip((177 + warm * 0.7 + gval) * tone * (0.90 + 0.10 * bevel), 40, 232)
                        arr[yy, xx, 2] = np.clip((156 + gval * 0.8) * tone * (0.90 + 0.10 * bevel), 40, 215)
                        height[yy, xx] = 0.65 + 0.25 * bevel + (grain[yy, xx] - 0.5) * 0.08

    return Image.fromarray(arr.astype(np.uint8), mode="RGB"), np.clip(height, 0, 1)


def build_sandstone(size: int = 512):
    """Craigleith Edinburgh sandstone ashlar facade with carved Edwardian sash windows, sills & cornices."""
    grain = fbm_periodic(size, (8, 16, 32, 64), (0.35, 0.3, 0.2, 0.15), seed=505)
    weather = fbm_periodic(size, (4, 8, 16), (0.5, 0.3, 0.2), seed=606)

    arr = np.zeros((size, size, 3), dtype=np.float32)
    height = np.full((size, size), 0.65, dtype=np.float32) + (grain - 0.5) * 0.10

    # Ashlar sandstone courses (16 courses)
    courses = 16
    ch = size // courses
    rng = np.random.default_rng(19091)
    for r in range(courses):
        y0, y1 = r * ch, (r + 1) * ch
        blocks = 4
        bw = size // blocks
        offset = (r % 2) * (bw // 2)
        for c in range(-1, blocks + 1):
            x0 = c * bw + offset
            tone = rng.uniform(0.92, 1.07)
            for dx in range(bw):
                xx = (x0 + dx) % size
                if dx < 2:
                    arr[y0:y1, xx] = [132, 118, 96]
                    height[y0:y1, xx] = 0.30
                else:
                    g = (grain[y0:y1, xx] - 0.5) * 26
                    w = (weather[y0:y1, xx] - 0.5) * 24
                    arr[y0:y1, xx, 0] = np.clip((209 + g - w * 0.5) * tone, 70, 245)
                    arr[y0:y1, xx, 1] = np.clip((191 + g * 0.9 - w * 0.5) * tone, 65, 235)
                    arr[y0:y1, xx, 2] = np.clip((158 + g * 0.8 - w * 0.4) * tone, 55, 210)
        # Horizontal ashlar mortar joint
        arr[y0 : y0 + 2, :] = [126, 112, 92]
        height[y0 : y0 + 2, :] = 0.25

    img = Image.fromarray(arr.astype(np.uint8), mode="RGB")
    draw = ImageDraw.Draw(img)
    h_img = Image.fromarray((np.clip(height, 0, 1) * 255).astype(np.uint8), mode="L")
    hdraw = ImageDraw.Draw(h_img)

    # Molded stone stringcourses between storeys
    for sy in (0, 256):
        draw.rectangle([0, sy, size, sy + 14], fill=(224, 208, 178))
        draw.rectangle([0, sy + 14, size, sy + 18], fill=(116, 102, 82))
        hdraw.rectangle([0, sy, size, sy + 14], fill=240)
        hdraw.rectangle([0, sy + 14, size, sy + 18], fill=55)

    # 2x2 grid of Georgian/Edwardian 6-over-6 sash windows
    win_xs = (64, 320)
    win_ys = (46, 302)
    ww, wh = 128, 176
    for wy in win_ys:
        for wx in win_xs:
            # Carved stone pediment lintel & keystone
            draw.rectangle([wx - 14, wy - 20, wx + ww + 14, wy - 4], fill=(228, 213, 184))
            draw.rectangle([wx - 10, wy - 4, wx + ww + 10, wy], fill=(118, 104, 84))
            draw.rectangle([wx + ww // 2 - 12, wy - 24, wx + ww // 2 + 12, wy - 2], fill=(236, 222, 194))
            hdraw.rectangle([wx - 14, wy - 20, wx + ww + 14, wy - 4], fill=245)
            # Stone sill with drop shadow
            draw.rectangle([wx - 14, wy + wh, wx + ww + 14, wy + wh + 14], fill=(226, 210, 182))
            draw.rectangle([wx - 12, wy + wh + 14, wx + ww + 12, wy + wh + 20], fill=(110, 96, 78))
            hdraw.rectangle([wx - 14, wy + wh, wx + ww + 14, wy + wh + 14], fill=245)

            # Deep recessed wooden window box & warm interior gaslit glass
            draw.rectangle([wx, wy, wx + ww, wy + wh], fill=(42, 48, 56))
            hdraw.rectangle([wx, wy, wx + ww, wy + wh], fill=40)

            # Warm golden-hour reflection / gaslight gradient in panes
            warm_lit = ((wx + wy) // 64) % 2 == 0
            for py in range(wy + 8, wy + wh - 8):
                t = (py - wy) / float(wh)
                if warm_lit:
                    c = (int(110 + 95 * t), int(96 + 75 * t), int(78 + 38 * t))
                else:
                    c = (int(78 + 48 * (1 - t)), int(96 + 50 * (1 - t)), int(112 + 46 * (1 - t)))
                draw.line([(wx + 8, py), (wx + ww - 8, py)], fill=c)

            # Diagonal painterly glass highlight
            draw.polygon([(wx + 12, wy + 12), (wx + 58, wy + 12), (wx + 12, wy + 82)], fill=(185, 200, 210))

            # Crisp cream painted Edwardian sash mullions
            cream = (242, 234, 216)
            draw.rectangle([wx + 4, wy + 4, wx + ww - 4, wy + 12], fill=cream)
            draw.rectangle([wx + 4, wy + wh - 12, wx + ww - 4, wy + wh - 4], fill=cream)
            draw.rectangle([wx + 4, wy + 4, wx + 12, wy + wh - 4], fill=cream)
            draw.rectangle([wx + ww - 12, wy + 4, wx + ww - 4, wy + wh - 4], fill=cream)
            # Meeting rail + vertical glazing bars
            draw.rectangle([wx + 6, wy + wh // 2 - 5, wx + ww - 6, wy + wh // 2 + 5], fill=cream)
            draw.rectangle([wx + ww // 2 - 3, wy + 8, wx + ww // 2 + 3, wy + wh - 8], fill=cream)
            draw.rectangle([wx + 6, wy + wh // 4, wx + ww - 6, wy + wh // 4 + 4], fill=cream)
            draw.rectangle([wx + 6, wy + (3 * wh) // 4, wx + ww - 6, wy + (3 * wh) // 4 + 4], fill=cream)
            hdraw.rectangle([wx + 4, wy + wh // 2 - 5, wx + ww - 4, wy + wh // 2 + 5], fill=160)

    return img, np.array(h_img, dtype=np.float32) / 255.0


def build_red_brick(size: int = 512):
    """Victorian Fleet Press kiln-fired red brick with limestone mortar & arched industrial windows."""
    grain = fbm_periodic(size, (16, 32, 64, 128), (0.35, 0.3, 0.2, 0.15), seed=707)
    soot = fbm_periodic(size, (4, 8, 16), (0.5, 0.3, 0.2), seed=808)

    arr = np.zeros((size, size, 3), dtype=np.float32)
    height = np.full((size, size), 0.22, dtype=np.float32)
    # Pale warm lime mortar
    arr[:, :, 0] = 178 + (grain - 0.5) * 18
    arr[:, :, 1] = 166 + (grain - 0.5) * 16
    arr[:, :, 2] = 148 + (grain - 0.5) * 14

    rows, cols = 32, 12
    rh, cw = size // rows, size // cols
    rng = np.random.default_rng(19092)
    for r in range(rows):
        y0 = r * rh
        shift = (r % 2) * (cw // 2)
        for c in range(-1, cols + 1):
            x0 = c * cw + shift
            tone = rng.uniform(0.76, 1.18)
            clinker = 0.72 if rng.random() < 0.12 else 1.0
            for dy in range(2, rh - 1):
                yy = (y0 + dy) % size
                for dx in range(2, cw - 1):
                    xx = (x0 + dx) % size
                    g = (grain[yy, xx] - 0.5) * 26
                    s = 0.85 + 0.22 * soot[yy, xx]
                    arr[yy, xx, 0] = np.clip((152 + g) * tone * clinker * s, 35, 220)
                    arr[yy, xx, 1] = np.clip((68 + g * 0.6) * tone * clinker * s, 22, 145)
                    arr[yy, xx, 2] = np.clip((52 + g * 0.5) * tone * clinker * s, 18, 120)
                    height[yy, xx] = 0.75 + (grain[yy, xx] - 0.5) * 0.15

    img = Image.fromarray(arr.astype(np.uint8), mode="RGB")
    draw = ImageDraw.Draw(img)
    h_img = Image.fromarray((np.clip(height, 0, 1) * 255).astype(np.uint8), mode="L")
    hdraw = ImageDraw.Draw(h_img)

    # Stone cornice bands
    for sy in (0, 256):
        draw.rectangle([0, sy, size, sy + 12], fill=(202, 186, 160))
        hdraw.rectangle([0, sy, size, sy + 12], fill=240)

    # Arched Victorian factory / printworks windows
    for wy in (50, 306):
        for wx in (64, 320):
            ww, wh = 128, 168
            # Stone sill & brick voussoir arch border
            draw.pieslice([wx - 8, wy - 8, wx + ww + 8, wy + 76], 180, 360, fill=(198, 182, 156))
            draw.rectangle([wx - 10, wy + wh, wx + ww + 10, wy + wh + 14], fill=(204, 188, 162))
            hdraw.rectangle([wx - 10, wy + wh, wx + ww + 10, wy + wh + 14], fill=245)
            # Dark iron multi-pane window
            draw.pieslice([wx, wy, wx + ww, wy + 68], 180, 360, fill=(214, 174, 102))
            draw.rectangle([wx, wy + 34, wx + ww, wy + wh], fill=(194, 152, 86))
            hdraw.rectangle([wx, wy + 34, wx + ww, wy + wh], fill=40)
            # Iron muntins (3x4 grid)
            iron = (38, 36, 40)
            draw.rectangle([wx, wy + 34, wx + 6, wy + wh], fill=iron)
            draw.rectangle([wx + ww - 6, wy + 34, wx + ww, wy + wh], fill=iron)
            for gx in (wx + ww // 3, wx + (2 * ww) // 3):
                draw.rectangle([gx - 2, wy + 6, gx + 2, wy + wh], fill=iron)
            for gy in (wy + 46, wy + 88, wy + 130):
                draw.rectangle([wx, gy - 2, wx + ww, gy + 2], fill=iron)

    return img, np.array(h_img, dtype=np.float32) / 255.0


def build_shopfront(size: int = 512):
    """Ornate Edwardian Edinburgh shopfront: heritage bottle-green/mahogany timber, brass fascia & glowing display windows."""
    sand_img, sand_h = build_sandstone(size)
    arr = np.array(sand_img, dtype=np.float32)
    h_arr = sand_h.copy()

    img = Image.fromarray(arr.astype(np.uint8), mode="RGB")
    draw = ImageDraw.Draw(img)
    h_img = Image.fromarray((np.clip(h_arr, 0, 1) * 255).astype(np.uint8), mode="L")
    hdraw = ImageDraw.Draw(h_img)

    # Lower half (y=256..512): Edwardian timber shopfront!
    # Heritage deep forest-green painted woodwork & mahogany stallriser
    draw.rectangle([0, 256, size, 512], fill=(32, 62, 50))
    hdraw.rectangle([0, 256, size, 512], fill=175)

    # Molded cornice + gilded Edwardian fascia signboard
    draw.rectangle([0, 256, size, 272], fill=(22, 42, 34))
    draw.rectangle([12, 276, size - 12, 316], fill=(26, 46, 38), outline=(218, 178, 86), width=3)
    hdraw.rectangle([0, 256, size, 272], fill=245)
    hdraw.rectangle([12, 276, size - 12, 316], fill=205)

    # Decorative brass rosettes & pilaster columns
    for px in (0, 244, 488):
        draw.rectangle([px, 270, px + 24, 512], fill=(44, 78, 62))
        draw.rectangle([px + 4, 280, px + 20, 502], outline=(196, 158, 76), width=2)
        hdraw.rectangle([px, 270, px + 24, 512], fill=235)

    # Two warm candlelit display windows + leaded stained transom glass
    for wx in (32, 276):
        ww = 204
        # Stained transom strip (purple, cream, green suffragette nod!)
        draw.rectangle([wx, 324, wx + ww, 352], fill=(238, 224, 186))
        for i in range(6):
            tx = wx + i * (ww // 6)
            col = [(118, 52, 148), (242, 232, 206), (36, 128, 74)][i % 3]
            draw.rectangle([tx + 2, 326, tx + ww // 6 - 2, 350], fill=col)
        # Main glowing golden-amber shop window
        for py in range(358, 468):
            t = (py - 358) / 110.0
            c = (int(248 - 35 * t), int(214 - 55 * t), int(136 - 58 * t))
            draw.line([(wx, py), (wx + ww, py)], fill=c)
        # Window reflection diagonal & wooden mullions
        draw.polygon([(wx + 8, 362), (wx + 76, 362), (wx + 8, 444)], fill=(255, 244, 212))
        draw.rectangle([wx, 356, wx + ww, 468], outline=(206, 166, 80), width=4)
        draw.rectangle([wx + ww // 2 - 3, 356, wx + ww // 2 + 3, 468], fill=(32, 58, 46))
        hdraw.rectangle([wx, 356, wx + ww, 468], fill=55)

        # Panelled mahogany stallriser below window
        draw.rectangle([wx, 474, wx + ww, 508], fill=(76, 42, 26), outline=(176, 138, 66), width=2)
        hdraw.rectangle([wx, 474, wx + ww, 508], fill=215)

    return img, np.array(h_img, dtype=np.float32) / 255.0


def build_slate_roof(size: int = 512):
    """Overlapping riven Scottish/Welsh blue-grey roof slates with subtle lichen & bevel shadows."""
    grain = fbm_periodic(size, (16, 32, 64, 128), (0.35, 0.3, 0.2, 0.15), seed=909)
    arr = np.zeros((size, size, 3), dtype=np.float32)
    height = np.zeros((size, size), dtype=np.float32)

    rows, cols = 16, 12
    rh, cw = size // rows, size // cols
    rng = np.random.default_rng(19093)

    for r in range(rows):
        y0 = r * rh
        shift = (r % 2) * (cw // 2)
        for c in range(-1, cols + 1):
            x0 = c * cw + shift
            tone = rng.uniform(0.82, 1.18)
            purple_shift = rng.uniform(-5, 6)
            for dy in range(rh):
                yy = (y0 + dy) % size
                # Sloping overlap height (higher at bottom edge, sharp step into next row)
                slope_h = 0.30 + 0.65 * (dy / float(rh))
                lip_shadow = 0.68 if dy < 3 else (1.08 if dy > rh - 3 else 1.0)
                for dx in range(cw):
                    xx = (x0 + dx) % size
                    seam = 0.55 if dx < 2 else 1.0
                    g = (grain[yy, xx] - 0.5) * 20
                    arr[yy, xx, 0] = np.clip((68 + purple_shift + g) * tone * lip_shadow * seam, 18, 165)
                    arr[yy, xx, 1] = np.clip((76 + g) * tone * lip_shadow * seam, 22, 175)
                    arr[yy, xx, 2] = np.clip((92 + purple_shift * 0.5 + g) * tone * lip_shadow * seam, 28, 195)
                    height[yy, xx] = slope_h * (0.25 if dx < 2 else 1.0)

    return Image.fromarray(arr.astype(np.uint8), mode="RGB"), np.clip(height, 0, 1)


def build_garden_grass(size: int = 512):
    """Princes Street Gardens lush stylized golden-hour Scottish lawn with subtle mowing stripes & clover."""
    macro = fbm_periodic(size, (4, 8, 16), (0.5, 0.3, 0.2), seed=1111)
    blades = fbm_periodic(size, (32, 64, 128), (0.35, 0.35, 0.30), seed=2222)

    y_idx = np.arange(size)[:, None]
    x_idx = np.arange(size)[None, :]
    # Subtle Edwardian park lawn mowing bands
    stripes = 0.96 + 0.05 * np.sin((x_idx / float(size)) * math.pi * 4.0)

    arr = np.zeros((size, size, 3), dtype=np.float32)
    arr[:, :, 0] = np.clip((66 + macro * 34 + (blades - 0.5) * 26) * stripes, 25, 165)
    arr[:, :, 1] = np.clip((116 + macro * 38 + (blades - 0.5) * 32) * stripes, 50, 195)
    arr[:, :, 2] = np.clip((52 + macro * 18 + (blades - 0.5) * 18) * stripes, 20, 125)

    # Delicate tiny white clover & buttercup flecks
    rng = np.random.default_rng(19094)
    for _ in range(140):
        fx = int(rng.integers(0, size))
        fy = int(rng.integers(0, size))
        col = (232, 228, 206) if rng.random() < 0.72 else (238, 208, 92)
        arr[fy % size, fx % size] = col
        arr[(fy + 1) % size, fx % size] = col

    height = 0.45 + 0.35 * blades + 0.15 * macro
    return Image.fromarray(arr.astype(np.uint8), mode="RGB"), np.clip(height, 0, 1)


def main():
    print(f"Generating Remastered 3.0 seamless PBR texture pairs into {OUT_DIR}...")
    builders = [
        ("cobblestone", build_cobblestone, 4.2, 84),
        ("tram_rail", build_tram_rail, 4.4, 86),
        ("pavement", build_pavement, 3.2, 82),
        ("sandstone", build_sandstone, 3.6, 85),
        ("red_brick", build_red_brick, 3.8, 84),
        ("shopfront", build_shopfront, 3.4, 86),
        ("slate_roof", build_slate_roof, 4.0, 82),
        ("garden_grass", build_garden_grass, 2.2, 80),
    ]
    for name, fn, n_str, qual in builders:
        albedo, height = fn(512)
        save_pair(name, albedo, height, normal_strength=n_str, quality=qual)
    print("Done generating all 8 seamless PBR texture pairs!")


if __name__ == "__main__":
    main()
