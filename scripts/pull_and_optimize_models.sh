#!/usr/bin/env bash
set -euo pipefail

# Pulls raw Hunyuan3D-2 GLBs from Google Drive outbox and optimizes them via headless Blender 4.0
OUTBOX_FOLDER_ID="${1:-1-wRXno-kGArN7FF3rIQJQKME1UsTp9nD}"
RAW_DIR="${2:-/tmp/dnw3_raw_glbs}"
OUT_DIR="public/assets/models"

mkdir -p "$RAW_DIR" "$OUT_DIR"

echo "Listing raw GLBs in Google Drive outbox ($OUTBOX_FOLDER_ID)..."
FILES_JSON=$(gdrive --json readonly ls "$OUTBOX_FOLDER_ID")

echo "$FILES_JSON" | jq -r '.[] | select(.name | endswith(".glb")) | "\(.id)\t\(.name)"' | while IFS=$'\t' read -r file_id file_name; do
  stem="${file_name%.glb}"
  raw_path="$RAW_DIR/$file_name"
  out_path="$OUT_DIR/$file_name"

  echo "Downloading $file_name ($file_id)..."
  gdrive readonly download "$file_id" --out "$raw_path"

  echo "Optimizing $stem with headless Blender 4.0..."
  blender --background --python scripts/optimize_glb.py -- \
    --input "$raw_path" \
    --output "$out_path" \
    --spec scripts/asset_specs.json \
    --name "$stem"
done

echo "=== Optimized GLB sizes ==="
ls -lh "$OUT_DIR"/*.glb 2>/dev/null || echo "No GLB files found yet in outbox."
