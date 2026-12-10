"""Headless Blender: turn a detailed textured model into a low-poly game model.

Steps: join the meshes, copy them, decimate the copy to the triangle budget,
give it a fresh UV layout, bake the detailed model's colour onto it, and export
it as .glb. Draco and WebP compression happen afterwards in postprocess.py.

The colour is baked through an emission shader, so shiny or metal parts keep
their real colour instead of baking dark.

Run: blender -b --factory-startup --python blender_lowpoly.py -- \
       --src high.glb --dst low.glb --faces 3000 --tex 1024
"""

import argparse
import math
import sys

import bpy


def args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", required=True)
    ap.add_argument("--dst", required=True)
    ap.add_argument("--faces", type=int, default=3000, help="target triangles")
    ap.add_argument("--tex", type=int, default=1024, help="baked texture size")
    ap.add_argument("--samples", type=int, default=4)
    return ap.parse_args(argv)


def use_gpu_if_any(scene):
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        for kind in ("OPTIX", "CUDA"):
            prefs.compute_device_type = kind
            prefs.get_devices()
            gpus = [d for d in prefs.devices if d.type == kind]
            if gpus:
                for d in prefs.devices:
                    d.use = d.type == kind
                scene.cycles.device = "GPU"
                print(f"Baking on {kind}: {', '.join(d.name for d in gpus)}")
                return
    except Exception as e:  # no GPU support in this Blender build or driver
        print("GPU baking unavailable:", e)
    print("Baking on CPU")


def only_select(objs, active):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = active


def triangles(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


def emission_for_bake(obj):
    """Make each material emit its base colour (texture or flat colour)."""
    for slot in obj.material_slots:
        mat = slot.material
        if mat is None or not mat.use_nodes:
            continue
        nt = mat.node_tree
        out = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"), None)
        bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if out is None or bsdf is None:
            continue
        emit = nt.nodes.new("ShaderNodeEmission")
        src = bsdf.inputs["Base Color"]
        if src.is_linked:
            nt.links.new(src.links[0].from_socket, emit.inputs["Color"])
        else:
            emit.inputs["Color"].default_value = src.default_value
        nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])


def main():
    a = args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene

    bpy.ops.import_scene.gltf(filepath=a.src)
    meshes = [o for o in scene.objects if o.type == "MESH"]
    if not meshes:
        raise SystemExit(f"No mesh in {a.src}")
    only_select(meshes, meshes[0])
    if len(meshes) > 1:
        bpy.ops.object.join()
    high = bpy.context.view_layer.objects.active
    high.name = "High"
    # Unparent and apply transforms so both copies share one space
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in [o for o in scene.objects if o.type != "MESH"]:
        bpy.data.objects.remove(o, do_unlink=True)

    # Low-poly copy
    low = high.copy()
    low.data = high.data.copy()
    low.name = "Low"
    scene.collection.objects.link(low)
    only_select([low], low)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=1e-5)
    bpy.ops.object.mode_set(mode="OBJECT")
    before = triangles(low)
    if before > a.faces:
        mod = low.modifiers.new("Decimate", "DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = a.faces / before
        mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=mod.name)
    print(f"Triangles: {before} -> {triangles(low)}")

    # Fresh UVs on the low-poly copy
    while low.data.uv_layers:
        low.data.uv_layers.remove(low.data.uv_layers[0])
    low.data.uv_layers.new(name="UVMap")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.003,
                             area_weight=1.0, correct_aspect=True, scale_to_bounds=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(40))

    # Bake target material
    img = bpy.data.images.new("baked", a.tex, a.tex, alpha=False)
    mat = bpy.data.materials.new("Baked")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = 0.9
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    nt.nodes.active = tex
    low.data.materials.clear()
    low.data.materials.append(mat)

    emission_for_bake(high)
    use_gpu_if_any(scene)
    scene.cycles.samples = a.samples
    size = max(high.dimensions)
    bake = scene.render.bake
    bake.use_selected_to_active = True
    bake.use_cage = False
    bake.cage_extrusion = 0.01 * size
    bake.max_ray_distance = 0.05 * size
    bake.margin = 8
    bake.margin_type = "EXTEND"
    only_select([high, low], low)
    bpy.ops.object.bake(type="EMIT")

    img.pack()
    bpy.data.objects.remove(high, do_unlink=True)
    only_select([low], low)
    bpy.ops.export_scene.gltf(
        filepath=a.dst,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_image_format="JPEG",
        export_jpeg_quality=92,
        export_draco_mesh_compression_enable=False,
    )
    print(f"Wrote {a.dst}")


main()
