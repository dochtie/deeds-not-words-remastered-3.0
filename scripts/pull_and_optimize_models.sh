#!/usr/bin/env bash
set -euo pipefail

# Pulls raw Hunyuan3D-2 GLBs from Google Drive outbox, optimizes via headless Blender 4.0,
# and applies Edgebreaker Draco mesh compression via @gltf-transform/cli.
OUTBOX_FOLDER_ID="${1:-1-wRXno-kGArN7FF3rIQJQKME1UsTp9nD}"
RAW_DIR="${2:-/tmp/dnw3_raw_glbs}"
PRE_DRACO_DIR="/tmp/dnw3_pre_draco"
OUT_DIR="public/assets/models"

mkdir -p "$RAW_DIR" "$PRE_DRACO_DIR" "$OUT_DIR"

echo "Listing raw GLBs in Google Drive outbox ($OUTBOX_FOLDER_ID)..."
FILES_JSON=$(gdrive --json readonly ls "$OUTBOX_FOLDER_ID")

echo "$FILES_JSON" | jq -r '.[] | select(.name | endswith(".glb")) | "\(.id)\t\(.name)"' | while IFS=$'\t' read -r file_id file_name; do
  stem="${file_name%.glb}"
  raw_path="$RAW_DIR/$file_name"
  pre_path="$PRE_DRACO_DIR/$file_name"
  out_path="$OUT_DIR/$file_name"

  echo "Downloading $file_name ($file_id)..."
  gdrive readonly download "$file_id" --out "$raw_path"

  echo "Optimizing $stem with headless Blender 4.0..."
  blender --background --python scripts/optimize_glb.py -- \
    --input "$raw_path" \
    --output "$pre_path" \
    --spec scripts/asset_specs.json \
    --name "$stem"

  echo "Draco-compressing $stem..."
  npx --yes @gltf-transform/cli draco "$pre_path" "$out_path" --method edgebreaker
done

echo "=== Optimized Draco GLB sizes ==="
ls -lh "$OUT_DIR"/*.glb 2>/dev/null || echo "No GLB files found yet in outbox."
du -sh "$OUT_DIR"
