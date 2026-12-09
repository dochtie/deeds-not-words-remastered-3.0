#!/usr/bin/env python3
"""Build textures_colab.ipynb: a self-contained Colab notebook (the tool and the
texture list are embedded, so it needs no access to the private repository).

Usage: python build_notebook.py [out.ipynb]
"""

import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
TOOL = (HERE / "make_textures.py").read_text()
LIST = (HERE / "textures.json").read_text()
PICKS = json.dumps(json.loads((HERE / "picks.json").read_text()), separators=(", ", ": "))


def md(s):
    return {"cell_type": "markdown", "metadata": {}, "source": s.strip("\n").splitlines(True)}


def code(s):
    return {"cell_type": "code", "metadata": {"cellView": "form"}, "execution_count": None,
            "outputs": [], "source": s.strip("\n").splitlines(True)}


cells = [md(r"""
# Deeds Not Words: 1909 — storybook textures (FLUX)

Makes the remaster's painted textures: cobbles, pavements, grass, building fronts, roofs, interiors and the sky. It makes 4 options for each, turns each option into a seamless tile, and shows them tiled 3 × 3 so you can pick.

**Runtime → Change runtime type → A100 GPU** (an L4 also works with the same full model, several times slower). Then **Runtime → Run all**.

Everything is saved in **My Drive → DeedsNotWords-3D → textures**. It uses the same Hugging Face token as the 3D notebooks (`HF_TOKEN` secret, or paste it when asked).

### Picking
1. Look at the sheets under step 3. Each option has a number.
2. Type your choices into `PICKS` in step 1, e.g. `{"cobbles": 2, "grass": 0}`. Anything you leave out uses option 0.
3. Run step 4. Then tell Claude the textures are ready: Claude reads them from your Drive.
"""),
code(r"""
#@title 1 · Settings
#@markdown Which group to make (all = everything, about 10–15 minutes on an A100)
GROUP = "all"  #@param ["all", "ground", "facade", "roof", "material", "interior", "sky"]
#@markdown Or just these textures, comma-separated (overrides GROUP)
ONLY = ""  #@param {type:"string"}
CANDIDATES = 4  #@param {type:"integer"}
#@markdown Make new options even where some already exist
REMAKE = False  #@param {type:"boolean"}
#@markdown Your choices, e.g. `{"cobbles": 2, "grass": 0}` (filled in with the current picks)
PICKS = __PICKS__  #@param {type:"raw"}
#@markdown Only matters on an L4: tick for a faster but compressed (8-bit) FLUX
FAST_8BIT_ON_L4 = False  #@param {type:"boolean"}
"""),
code(r"""
#@title 2 · Set up (about 3 minutes)
import json, os, subprocess, sys
from pathlib import Path

gpu = subprocess.run("nvidia-smi --query-gpu=name,memory.total --format=csv,noheader,nounits",
                     shell=True, capture_output=True, text=True)
if gpu.returncode:
    raise RuntimeError("No GPU. Choose Runtime > Change runtime type > A100 GPU, then Runtime > Run all.")
name, mb = [s.strip() for s in gpu.stdout.strip().splitlines()[0].split(",")]
print(f"GPU: {name}, {int(mb) // 1024} GB")
if "T4" in name or int(mb) < 20000:
    raise RuntimeError("FLUX needs an A100 or L4. Choose Runtime > Change runtime type > A100 GPU.")

token = os.environ.get("HF_TOKEN")
if not token:
    try:
        from google.colab import userdata
        token = userdata.get("HF_TOKEN")
    except Exception as e:
        print(f"No HF_TOKEN secret ({type(e).__name__}).")
if not token:
    from getpass import getpass
    token = getpass("Paste your Hugging Face read token: ").strip()
os.environ["HF_TOKEN"] = token

import urllib.request, urllib.error
try:
    urllib.request.urlopen(urllib.request.Request(
        "https://huggingface.co/black-forest-labs/FLUX.1-schnell/resolve/main/model_index.json",
        headers={"Authorization": f"Bearer {token}"}), timeout=30)
    print("FLUX access: OK")
except urllib.error.HTTPError as e:
    raise RuntimeError(f"Hugging Face refused FLUX.1-schnell (HTTP {e.code}). Open "
                       "https://huggingface.co/black-forest-labs/FLUX.1-schnell while signed in, "
                       "accept its licence (instant), then run again.")

def run(cmd):
    # Run a command and show its output here as it happens
    print("$", cmd)
    p = subprocess.Popen(cmd, shell=True, text=True, stdout=subprocess.PIPE,
                         stderr=subprocess.STDOUT, env={**os.environ, "PYTHONUNBUFFERED": "1"})
    for line in p.stdout:
        print(line, end="")
    if p.wait():
        if p.returncode in (137, -9):
            raise RuntimeError("Colab ran out of memory (RAM). Choose Runtime > Change runtime type > A100 GPU, then Run all.")
        raise RuntimeError(f"This step failed (exit {p.returncode}). The lines above say why; send them to Claude.")

run(f"{sys.executable} -m pip install -q 'diffusers>=0.32' accelerate sentencepiece protobuf bitsandbytes")

from google.colab import drive
drive.mount("/content/drive")
HOME = Path("/content/drive/MyDrive/DeedsNotWords-3D/textures")
WORK, OUT = HOME / "work", HOME / "export"
for d in (WORK, OUT):
    d.mkdir(parents=True, exist_ok=True)

TOOLS = Path("/content/texture-tools")
TOOLS.mkdir(exist_ok=True)
(TOOLS / "make_textures.py").write_text(__TOOL__)
(TOOLS / "textures.json").write_text(__LIST__)
old = HOME / "textures.json"
if old.exists() and old.read_text() != __LIST__:
    old.rename(HOME / "textures.previous.json")  # keep any edits; this notebook's list is newer
if not old.exists():
    old.write_text(__LIST__)
print("Saving to", HOME)
print("To change a prompt, edit DeedsNotWords-3D/textures/textures.json in Drive and run again.")
"""),
code(r"""
#@title 3 · Make the options and show them tiled
from IPython.display import Image as Show, display

sel = f'--only "{ONLY}"' if ONLY.strip() else (f"--group {GROUP}" if GROUP != "all" else "")
cmd = (f'cd {TOOLS} && python make_textures.py generate seamless preview --work "{WORK}" '
       f'--list "{HOME}/textures.json" --engine flux --candidates {CANDIDATES} {sel}'
       + (" --force" if REMAKE else "") + (" --flux-8bit" if FAST_8BIT_ON_L4 else ""))
run(cmd)
for p in sorted((WORK / "preview").glob("*.png")):
    print(p.stem)
    display(Show(filename=str(p)))
"""),
code(r"""
#@title 4 · Save your picks for the game
picks_file = WORK / "picks.json"
saved = json.loads(picks_file.read_text()) if picks_file.exists() else {}
saved.update({k: int(v) for k, v in (PICKS or {}).items()})
picks_file.write_text(json.dumps(saved, indent=2))
run(f'cd {TOOLS} && python make_textures.py preview export --work "{WORK}" '
    f'--list "{HOME}/textures.json" --out "{OUT}" {sel}')
print("\nDone. Tell Claude the textures are ready: they're in My Drive > DeedsNotWords-3D > textures > export.")
"""),
md(r"""
*FLUX.1 [schnell] is by Black Forest Labs, Apache 2.0 licence: the textures are yours to use.*
"""),
]

src = json.dumps(cells)
src = src.replace(json.dumps("__TOOL__")[1:-1], json.dumps(repr(TOOL))[1:-1])
src = src.replace(json.dumps("__LIST__")[1:-1], json.dumps(repr(LIST))[1:-1])
src = src.replace("__PICKS__", json.dumps(PICKS)[1:-1])
nb = {"nbformat": 4, "nbformat_minor": 0,
      "metadata": {"accelerator": "GPU",
                   "colab": {"provenance": [], "gpuType": "A100", "name": "textures_colab.ipynb"},
                   "kernelspec": {"name": "python3", "display_name": "Python 3"},
                   "language_info": {"name": "python"}},
      "cells": json.loads(src)}
out = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / "textures_colab.ipynb"
out.write_text(json.dumps(nb, indent=1, ensure_ascii=False) + "\n")
print(out)
