#!/usr/bin/env python3
"""
Headless Blender 4.0 GLB optimization pipeline for Deeds Not Words: 1909 (Remastered 3.0).

Usage:
  blender --background --python scripts/optimize_glb.py -- \
    --input /tmp/dnw3_raw_glbs/edinburgh_tram.glb \
    --output public/assets/models/edinburgh_tram.glb \
    --spec scripts/asset_specs.json \
    --name edinburgh_tram
"""

import argparse
import json
import math
import os
import sys

import bpy
from mathutils import Vector


def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    parser = argparse.ArgumentParser(description="Optimize raw Hunyuan3D-2 GLB for Three.js")
    parser.add_argument("--input", required=True, help="Path to raw input .glb")
    parser.add_argument("--output", required=True, help="Path to optimized output .glb")
    parser.add_argument("--spec", default="scripts/asset_specs.json", help="Path to asset_specs.json")
    parser.add_argument("--name", default=None, help="Asset key in asset_specs.json")
    parser.add_argument("--rotate-y", type=float, default=None, help="Override yaw rotation in degrees")
    return parser.parse_args(argv)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_world_bbox(objs):
    mins = Vector((math.inf, math.inf, math.inf))
    maxs = Vector((-math.inf, -math.inf, -math.inf))
    for obj in objs:
        if obj.type != "MESH":
            continue
        for corner in obj.bound_box:
            wc = obj.matrix_world @ Vector(corner)
            mins.x = min(mins.x, wc.x)
            mins.y = min(mins.y, wc.y)
            mins.z = min(mins.z, wc.z)
            maxs.x = max(maxs.x, wc.x)
            maxs.y = max(maxs.y, wc.y)
            maxs.z = max(maxs.z, wc.z)
    return mins, maxs


def count_tris(obj):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_obj = obj.evaluated_get(depsgraph)
    mesh = eval_obj.to_mesh()
    mesh.calc_loop_triangles()
    tri_count = len(mesh.loop_triangles)
    eval_obj.to_mesh_clear()
    return tri_count


def downscale_images(max_size: int):
    for img in bpy.data.images:
        if img.size[0] == 0 or img.size[1] == 0:
            continue
        w, h = img.size[0], img.size[1]
        scale = min(1.0, max_size / float(max(w, h)))
        new_w = max(64, int(round(w * scale)))
        new_h = max(64, int(round(h * scale)))
        if new_w != w or new_h != h:
            img.scale(new_w, new_h)
            img.pack()


def export_glb(filepath: str, jpeg_quality: int, use_draco: bool):
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="JPEG",
        export_jpeg_quality=jpeg_quality,
        export_draco_mesh_compression_enable=use_draco,
        export_draco_mesh_compression_level=6,
        export_draco_position_quantization=11,
        export_draco_normal_quantization=8,
        export_draco_texcoord_quantization=10,
    )


def main():
    args = parse_args()
    asset_name = args.name or os.path.splitext(os.path.basename(args.input))[0]

    spec = {
        "targetHeight": 2.0,
        "maxExtent": 4.0,
        "targetTris": 2000,
        "textureSize": 512,
        "jpegQuality": 78,
        "rotateY": 0.0,
    }
    if os.path.exists(args.spec):
        with open(args.spec, "r", encoding="utf-8") as fh:
            all_specs = json.load(fh)
            if asset_name in all_specs:
                spec.update(all_specs[asset_name])

    rotate_y = float(args.rotate_y if args.rotate_y is not None else spec.get("rotateY", 0.0))

    clear_scene()
    bpy.ops.import_scene.gltf(filepath=args.input)

    mesh_objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not mesh_objs:
        raise RuntimeError(f"No mesh objects found in {args.input}")

    bpy.ops.object.select_all(action="DESELECT")
    for o in mesh_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = mesh_objs[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(mesh_objs) > 1:
        bpy.ops.object.join()

    obj = bpy.context.view_layer.objects.active
    obj.name = asset_name

    # Apply target yaw rotation (around Blender Z-up -> glTF Y-up)
    if abs(rotate_y) > 1e-3:
        obj.rotation_mode = 'XYZ'
        obj.rotation_euler[2] += math.radians(rotate_y)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)

    # Remove loose vertices safely without corrupting UV loop arrays
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.delete_loose()
    bpy.ops.object.mode_set(mode="OBJECT")

    # Normalize origin: center X/Y, sit bottom at Z = 0
    mins, maxs = get_world_bbox([obj])
    size = maxs - mins
    obj.location.x -= 0.5 * (mins.x + maxs.x)
    obj.location.y -= 0.5 * (mins.y + maxs.y)
    obj.location.z -= mins.z
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)

    # Scale uniformly to match target height & max extent
    target_h = float(spec["targetHeight"])
    max_extent = float(spec["maxExtent"])
    scale_by_h = target_h / max(size.z, 1e-4)
    longest_dim = max(size.x, size.y, size.z, 1e-4)
    scale_factor = min(scale_by_h, max_extent / longest_dim)
    obj.scale = (scale_factor, scale_factor, scale_factor)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    # Re-snap base to Z = 0 after scaling
    mins2, maxs2 = get_world_bbox([obj])
    obj.location.z -= mins2.z
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)

    # Decimate to target triangle count while preserving UVs
    before_tris = count_tris(obj)
    target_tris = int(spec["targetTris"])
    if before_tris > target_tris:
        ratio = max(0.01, min(1.0, target_tris / float(before_tris)))
        mod = obj.modifiers.new(name="Decimate", type="DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=mod.name)

    # Apply a clean Triangulate modifier (never corrupts Blender 4.0 glTF loop counts)
    tri_mod = obj.modifiers.new(name="Triangulate", type="TRIANGULATE")
    bpy.ops.object.modifier_apply(modifier=tri_mod.name)

    after_tris = count_tris(obj)
    bpy.ops.object.shade_smooth()
    try:
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    except Exception:
        pass
    obj.data.validate(verbose=False)
    obj.data.update()

    # Downscale embedded textures cleanly before export
    downscale_images(int(spec["textureSize"]))

    os.makedirs(os.path.dirname(os.path.abspath(args.output)), exist_ok=True)
    jpeg_q = int(spec["jpegQuality"])

    # Try Draco first; fallback cleanly to uncompressed glTF if Blender's Draco encoder errors out
    used_draco = True
    export_glb(args.output, jpeg_q, use_draco=True)
    if not os.path.exists(args.output) or os.path.getsize(args.output) < 2048:
        used_draco = False
        export_glb(args.output, jpeg_q, use_draco=False)

    out_kb = os.path.getsize(args.output) / 1024.0
    final_size = maxs2 - mins2
    print(
        f"[OK] {asset_name}: {before_tris:,} -> {after_tris:,} tris | "
        f"X={final_size.x:.2f}m Y(h)={final_size.z:.2f}m Z={final_size.y:.2f}m | "
        f"{out_kb:.1f} KB (draco={used_draco}) -> {args.output}"
    )


if __name__ == "__main__":
    main()
