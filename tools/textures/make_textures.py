#!/usr/bin/env python3
"""Painted texture set for the remaster: generate, make seamless, preview, export.

Stages (run any of them; each skips work already done unless --force):
  generate  N candidates per texture: WORK/raw/<name>/cand_<n>.png, made with
            --engine flux   FLUX.1-schnell on a local GPU (Apache 2.0, free; Colab)
            --engine imagen Imagen 4 through the Gemini API (paid)
            --engine gemini Gemini's image model, optionally with style references
  seamless  each candidate is made to tile (min-cost seams, see make_seamless)
            and evened out: WORK/tiled/<name>/cand_<n>.png
  preview   WORK/preview/<group>.png sheets showing every candidate tiled 3 x 3
            (3 x 1 for bands and the sky), so the seams and repetition show
  export    the picked candidate (WORK/picks.json, default 0) is resized and
            written to public/assets/textures/<name>.webp with manifest.json

The API key is read from GEMINI_API_KEY if set; otherwise the request goes out
without one (in a Claude cloud session the network proxy adds it).

Usage:
  python make_textures.py generate --work DIR [--only cobbles,grass] [--candidates 4]
  python make_textures.py seamless preview --work DIR
  python make_textures.py export --work DIR --out public/assets/textures
"""

from __future__ import annotations

import argparse
import base64
import io
import json
import os
import ssl
import time
import urllib.error
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = Path(__file__).resolve().parent
API = "https://generativelanguage.googleapis.com/v1beta/models"
ASPECT = {"tile": "1:1", "facade": "1:1", "band": "1:1", "sky": "16:9"}


# ---------------------------------------------------------------- generation

def _post(url: str, body: dict, tries: int = 4) -> dict:
    headers = {"Content-Type": "application/json"}
    if os.environ.get("GEMINI_API_KEY"):
        headers["x-goog-api-key"] = os.environ["GEMINI_API_KEY"]
    cafile = os.environ.get("SSL_CERT_FILE") or os.environ.get("REQUESTS_CA_BUNDLE")
    ctx = ssl.create_default_context(cafile=cafile) if cafile else None
    data = json.dumps(body).encode()
    for attempt in range(tries):
        req = urllib.request.Request(url, data=data, headers=headers, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=180, context=ctx) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            detail = e.read().decode(errors="replace")[:600]
            if e.code in (429, 500, 503) and attempt < tries - 1:
                time.sleep(10 * (attempt + 1))
                continue
            raise RuntimeError(f"HTTP {e.code} from {url.split('/models/')[-1]}: {detail}") from None
    raise RuntimeError("unreachable")


def imagen(prompt: str, n: int, aspect: str, model: str) -> list[Image.Image]:
    body = {"instances": [{"prompt": prompt}],
            "parameters": {"sampleCount": n, "aspectRatio": aspect, "personGeneration": "dont_allow"}}
    out = _post(f"{API}/{model}:predict", body)
    preds = out.get("predictions", [])
    if not preds:
        raise RuntimeError(f"no images returned (often a safety filter): {json.dumps(out)[:300]}")
    return [Image.open(io.BytesIO(base64.b64decode(p["bytesBase64Encoded"]))).convert("RGB") for p in preds]


def gemini_image(prompt: str, refs: list[Path], model: str) -> Image.Image:
    parts = []
    for r in refs:
        parts.append({"inline_data": {"mime_type": "image/png",
                                      "data": base64.b64encode(r.read_bytes()).decode()}})
    lead = ("Match the painting style, brushwork and colour palette of the reference texture(s) exactly. "
            if refs else "")
    parts.append({"text": lead + "Paint a new texture: " + prompt})
    out = _post(f"{API}/{model}:generateContent",
                {"contents": [{"parts": parts}], "generationConfig": {"responseModalities": ["IMAGE"]}})
    for c in out.get("candidates", []):
        for p in c.get("content", {}).get("parts", []):
            blob = p.get("inline_data") or p.get("inlineData")
            if blob:
                return Image.open(io.BytesIO(base64.b64decode(blob["data"]))).convert("RGB")
    raise RuntimeError(f"no image returned: {json.dumps(out)[:300]}")


_FLUX = None
_FLUX_8BIT = False


def flux(prompt: str, n: int, mode: str, seed: int) -> list[Image.Image]:
    global _FLUX
    import torch
    if _FLUX is None:
        from diffusers import FluxPipeline, FluxTransformer2DModel
        repo = "black-forest-labs/FLUX.1-schnell"
        total = torch.cuda.get_device_properties(0).total_memory
        if total < 30e9 and _FLUX_8BIT:
            # Faster on ~24 GB cards, but a compressed model: only when asked
            from diffusers import BitsAndBytesConfig
            print(f"GPU has {total / 1e9:.0f} GB: loading FLUX in 8-bit (--flux-8bit)", flush=True)
            transformer = FluxTransformer2DModel.from_pretrained(
                repo, subfolder="transformer", torch_dtype=torch.bfloat16,
                quantization_config=BitsAndBytesConfig(load_in_8bit=True))
            _FLUX = FluxPipeline.from_pretrained(repo, transformer=transformer, torch_dtype=torch.bfloat16)
            _FLUX.enable_model_cpu_offload()
        elif total < 30e9:
            # Full model on a ~24 GB card: stream it to the GPU layer by layer.
            # Same pictures as an A100, several times slower.
            print(f"GPU has {total / 1e9:.0f} GB: full FLUX, streamed from RAM (slower than an A100)", flush=True)
            _FLUX = FluxPipeline.from_pretrained(repo, torch_dtype=torch.bfloat16)
            _FLUX.enable_sequential_cpu_offload()
        else:
            _FLUX = FluxPipeline.from_pretrained(repo, torch_dtype=torch.bfloat16)
            if torch.cuda.mem_get_info()[0] > 60e9:
                _FLUX.to("cuda")
            else:
                _FLUX.enable_model_cpu_offload()
        _FLUX.vae.enable_slicing()
        _FLUX.set_progress_bar_config(disable=True)
        print("FLUX loaded", flush=True)
    w, h = (1536, 864) if mode == "sky" else (1024, 1024)
    gens = [torch.Generator("cpu").manual_seed(seed + i) for i in range(n)]
    return _FLUX(prompt, guidance_scale=0.0, num_inference_steps=4, max_sequence_length=256,
                 width=w, height=h, num_images_per_prompt=n, generator=gens).images


def full_prompt(cfg: dict, t: dict) -> str:
    return f"{t['prompt']}. {cfg['style'][t['mode']]}"


def stage_generate(cfg, items, work: Path, args) -> None:
    for t in items:
        out = work / "raw" / t["name"]
        if out.exists() and any(out.glob("cand_*.png")) and not args.force:
            print(f"{t['name']}: already generated")
            continue
        out.mkdir(parents=True, exist_ok=True)
        for old in out.glob("cand_*.png"):
            old.unlink()
        prompt = full_prompt(cfg, t)
        if args.engine == "flux":
            imgs = flux(prompt, args.candidates, t["mode"], args.seed)
        elif args.engine == "imagen":
            imgs = imagen(prompt, args.candidates, ASPECT[t["mode"]], args.imagen_model)
        else:
            refs = [Path(p) for p in args.style_ref.split(",") if p.strip()] if args.style_ref else []
            imgs = [gemini_image(prompt, refs, args.gemini_model) for _ in range(args.candidates)]
        for i, img in enumerate(imgs):
            img.save(out / f"cand_{i}.png")
        print(f"{t['name']}: {len(imgs)} candidates", flush=True)


# ---------------------------------------------------------------- seamless

def _min_cut(cost: np.ndarray) -> np.ndarray:
    """Cheapest top-to-bottom path through cost (H x W): column index per row."""
    h, w = cost.shape
    acc = cost.copy()
    for y in range(1, h):
        prev = acc[y - 1]
        left = np.r_[np.inf, prev[:-1]]
        right = np.r_[prev[1:], np.inf]
        acc[y] += np.minimum(np.minimum(left, prev), right)
    path = np.empty(h, dtype=int)
    path[-1] = int(np.argmin(acc[-1]))
    for y in range(h - 2, -1, -1):
        x = path[y + 1]
        lo, hi = max(0, x - 1), min(w, x + 2)
        path[y] = lo + int(np.argmin(acc[y, lo:hi]))
    return path


def _wrap_x(a: np.ndarray, feather: int) -> np.ndarray:
    """Make the image wrap left-right.

    b is a rolled by half a width, so b's left and right edges are a's middle
    and join up perfectly when tiled. The result keeps a in the middle and b
    near the edges, switching along the cheapest |a - b| path in each band
    (so the switch follows mortar lines and outlines instead of cutting
    through them), softened over a few pixels."""
    h, w, _ = a.shape
    b = np.roll(a, w // 2, axis=1)
    diff = np.abs(a - b).sum(axis=2)
    mask = np.zeros((h, w), dtype=np.float32)
    lo1, hi1 = w // 8, 3 * w // 8
    lo2, hi2 = 5 * w // 8, 7 * w // 8
    left = lo1 + _min_cut(diff[:, lo1:hi1])
    right = lo2 + _min_cut(diff[:, lo2:hi2])
    xs = np.arange(w)[None, :]
    mask[(xs >= left[:, None]) & (xs < right[:, None])] = 1.0
    if feather > 0:
        m = Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(feather))
        mask = np.asarray(m, dtype=np.float32) / 255.0
    return a * mask[..., None] + b * (1 - mask[..., None])


def _even_out(a: np.ndarray, radius_frac: float = 0.25) -> np.ndarray:
    """Remove broad light and dark patches (painted lighting, vignettes) so the
    texture doesn't show a repeating blotch. Blurs a 3 x 3 tiling so the
    correction itself wraps."""
    h, w, _ = a.shape
    lum = a.mean(axis=2)
    big = np.tile(lum, (3, 3))
    img = Image.fromarray(np.clip(big, 0, 255).astype(np.uint8))
    blur = np.asarray(img.filter(ImageFilter.GaussianBlur(radius_frac * max(h, w))), dtype=np.float32)
    blur = blur[h:2 * h, w:2 * w]
    gain = lum.mean() / np.maximum(blur, 1.0)
    gain = 1 + 0.8 * (gain - 1)  # keep a little of the painted variation
    return a * gain[..., None]


def make_seamless(img: Image.Image, mode: str) -> Image.Image:
    a = np.asarray(img.convert("RGB"), dtype=np.float32)
    if mode == "sky":
        # Wide panorama: wrap left-right only, gentle feather
        a = _wrap_x(a, feather=max(4, a.shape[1] // 200))
    else:
        side = min(a.shape[:2])
        a = np.asarray(img.convert("RGB").resize((side, side), Image.LANCZOS), dtype=np.float32)
        if mode == "tile":
            a = _even_out(a)
        f = max(2, side // 256)
        a = _wrap_x(a, feather=f)
        if mode in ("tile", "facade"):
            a = _wrap_x(a.transpose(1, 0, 2), feather=f).transpose(1, 0, 2)
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def seam_score(img: Image.Image, mode: str) -> float:
    """Mean colour jump across the wrap edges, relative to jumps inside the
    image: about 1.0 means the joins are as smooth as the texture itself."""
    a = np.asarray(img.convert("RGB"), dtype=np.float32)
    inside = np.abs(np.diff(a, axis=1)).mean() + 1e-3
    jumps = [np.abs(a[:, 0] - a[:, -1]).mean()]
    if mode in ("tile", "facade"):
        inside = (inside + np.abs(np.diff(a, axis=0)).mean()) / 2
        jumps.append(np.abs(a[0] - a[-1]).mean())
    return float(max(jumps) / inside)


def stage_seamless(cfg, items, work: Path, args) -> None:
    for t in items:
        src = work / "raw" / t["name"]
        dst = work / "tiled" / t["name"]
        cands = sorted(src.glob("cand_*.png"))
        if not cands:
            print(f"{t['name']}: no candidates yet")
            continue
        dst.mkdir(parents=True, exist_ok=True)
        scores = []
        for c in cands:
            out = dst / c.name
            if not out.exists() or args.force or out.stat().st_mtime < c.stat().st_mtime:
                make_seamless(Image.open(c), t["mode"]).save(out)
            scores.append(f"{seam_score(Image.open(out), t['mode']):.2f}")
        print(f"{t['name']}: seamless, seam scores {', '.join(scores)}")


# ---------------------------------------------------------------- preview

def stage_preview(cfg, items, work: Path, args) -> None:
    groups: dict[str, list[dict]] = {}
    for t in items:
        groups.setdefault(t["group"], []).append(t)
    (work / "preview").mkdir(parents=True, exist_ok=True)
    picks = _picks(work)
    cell = 300
    for group, ts in groups.items():
        rows = []
        for t in ts:
            cands = sorted((work / "tiled" / t["name"]).glob("cand_*.png"))
            if not cands:
                continue
            tiles = []
            for c in cands:
                img = Image.open(c)
                reps = (3, 1) if t["mode"] in ("band", "sky") else (3, 3)
                tw = cell // reps[0] if t["mode"] != "sky" else cell
                th = max(1, round(tw * img.height / img.width))
                small = img.resize((tw, th), Image.LANCZOS)
                sheet = Image.new("RGB", (tw * reps[0], th * reps[1]))
                for i in range(reps[0]):
                    for j in range(reps[1]):
                        sheet.paste(small, (i * tw, j * th))
                if t["mode"] == "sky":
                    sheet = sheet.resize((cell, max(1, cell * sheet.height // sheet.width)))
                tiles.append((c.stem.split("_")[1], sheet))
            rows.append((t["name"], tiles))
        if not rows:
            continue
        label_h, pad = 22, 8
        row_h = max(s.height for _, tiles in rows for _, s in tiles) + label_h + pad
        width = max(len(tiles) for _, tiles in rows) * (cell + pad) + pad
        out = Image.new("RGB", (width, row_h * len(rows) + pad), (246, 241, 230))
        d = ImageDraw.Draw(out)
        for r, (name, tiles) in enumerate(rows):
            y = pad + r * row_h
            for k, (num, s) in enumerate(tiles):
                x = pad + k * (cell + pad)
                chosen = str(picks.get(name, 0)) == num
                d.text((x, y + 4), f"{name}  #{num}{'  (picked)' if chosen else ''}", fill=(40, 30, 30))
                out.paste(s, (x, y + label_h))
                if chosen:
                    d.rectangle([x - 3, y + label_h - 3, x + s.width + 2, y + label_h + s.height + 2],
                                outline=(106, 27, 154), width=3)
        path = work / "preview" / f"{group}.png"
        out.save(path)
        print(f"preview: {path}")


# ---------------------------------------------------------------- export

def _picks(work: Path) -> dict:
    p = work / "picks.json"
    return json.loads(p.read_text()) if p.exists() else {}


def stage_export(cfg, items, work: Path, args) -> None:
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    mpath = out / "manifest.json"
    manifest = json.loads(mpath.read_text()) if mpath.exists() else {}
    picks = _picks(work)
    for t in items:
        n = int(picks.get(t["name"], 0))
        src = work / "tiled" / t["name"] / f"cand_{n}.png"
        if not src.exists():
            print(f"{t['name']}: candidate {n} not ready, skipped")
            continue
        img = Image.open(src).convert("RGB")
        if t["mode"] == "sky":
            size = (t["px"], t["px"] // 2)
        else:
            size = (t["px"], t["px"])
        img = img.resize(size, Image.LANCZOS)
        dst = out / f"{t['name']}.webp"
        img.save(dst, "WEBP", quality=88, method=6)
        manifest[t["name"]] = {"file": dst.name, "mode": t["mode"], "tile_m": t["tile_m"],
                               "px": list(size), "kb": round(dst.stat().st_size / 1024, 1),
                               "candidate": n}
        print(f"{t['name']}: #{n} -> {dst.name} {size[0]}x{size[1]} {manifest[t['name']]['kb']} KB")
    mpath.write_text(json.dumps(dict(sorted(manifest.items())), indent=2) + "\n")


# ---------------------------------------------------------------- main

def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("stages", nargs="+", choices=["generate", "seamless", "preview", "export"])
    ap.add_argument("--work", required=True, type=Path)
    ap.add_argument("--out", default=str(HERE.parent.parent / "public" / "assets" / "textures"))
    ap.add_argument("--list", type=Path, default=HERE / "textures.json")
    ap.add_argument("--only", default="")
    ap.add_argument("--group", default="", help="only this group: ground, facade, roof, material, interior, sky")
    ap.add_argument("--candidates", type=int, default=4)
    ap.add_argument("--engine", default="flux", choices=["flux", "imagen", "gemini"])
    ap.add_argument("--seed", type=int, default=1909)
    ap.add_argument("--flux-8bit", action="store_true",
                    help="on GPUs under 30 GB, use an 8-bit FLUX (faster, compressed model)")
    ap.add_argument("--imagen-model", default="imagen-4.0-generate-001")
    ap.add_argument("--gemini-model", default="gemini-2.5-flash-image")
    ap.add_argument("--style-ref", default="", help="comma-separated reference textures for --engine gemini")
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()

    global _FLUX_8BIT
    _FLUX_8BIT = args.flux_8bit
    cfg = json.loads(args.list.read_text())
    only = {s.strip() for s in args.only.split(",") if s.strip()}
    items = [t for t in cfg["textures"]
             if (not only or t["name"] in only) and (not args.group or t["group"] == args.group)]
    if not items:
        raise SystemExit("nothing matches --only/--group")
    stages = {"generate": stage_generate, "seamless": stage_seamless,
              "preview": stage_preview, "export": stage_export}
    for s in ["generate", "seamless", "preview", "export"]:
        if s in args.stages:
            stages[s](cfg, items, args.work, args)


if __name__ == "__main__":
    main()
