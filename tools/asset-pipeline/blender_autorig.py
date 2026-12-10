"""Headless Blender: auto-rig a generated storybook character and give it animations.

Every character is generated standing in an A-pose, so one standard humanoid
skeleton can be fitted from proportions plus the detected hand positions. Skin
weights are computed from distance to each bone, with long skirts blended
towards the hips so they don't tear when the legs move. The same animation set
is added to every character: idle, walk, run, cheer and placard.

Run: blender -b --factory-startup --python blender_autorig.py -- \
       --src lowpoly.glb --dst rigged.glb --height 1.75 [--facing auto|-y|+y]
"""

import argparse
import math
import sys

import bpy
from mathutils import Quaternion, Vector

FPS = 24


def parse():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", required=True)
    ap.add_argument("--dst", required=True)
    ap.add_argument("--height", type=float, default=1.75)
    ap.add_argument("--facing", default="auto", choices=["auto", "-y", "+y"])
    return ap.parse_args(argv)


def load_mesh(path, height):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    body = bpy.context.view_layer.objects.active
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in [o for o in bpy.context.scene.objects if o != body]:
        bpy.data.objects.remove(o, do_unlink=True)
    vs = [v.co for v in body.data.vertices]
    lo = Vector((min(v.x for v in vs), min(v.y for v in vs), min(v.z for v in vs)))
    hi = Vector((max(v.x for v in vs), max(v.y for v in vs), max(v.z for v in vs)))
    s = height / (hi.z - lo.z)
    c = (lo + hi) / 2
    for v in body.data.vertices:
        v.co = Vector(((v.co.x - c.x) * s, (v.co.y - c.y) * s, (v.co.z - lo.z) * s))
    body.data.update()
    body.name = "Body"
    return body


def detect_facing(body, H):
    """Toes and noses stick out at the front: compare the far ends in Y near the feet and the face."""
    feet = [v.co for v in body.data.vertices if v.co.z < 0.06 * H]
    face = [v.co for v in body.data.vertices if 0.84 * H < v.co.z < 0.93 * H and abs(v.co.x) < 0.06 * H]
    score = 0.0
    for pts in (feet, face):
        if pts:
            ys = sorted(p.y for p in pts)
            score += abs(ys[0]) - abs(ys[-1])  # >0 means more stuff towards -Y
    return -1.0 if score >= 0 else 1.0


def find_hands(body, H):
    hands = {}
    for side in (1, -1):
        pts = [v.co for v in body.data.vertices
               if 0.30 * H < v.co.z < 0.80 * H and v.co.x * side > 0.10 * H]
        if not pts:
            hands[side] = Vector((side * 0.22 * H, 0.0, 0.48 * H))
            continue
        tip = max(pts, key=lambda p: p.x * side)
        hands[side] = Vector((tip.x, 0.0, tip.z))
    return hands


def make_skeleton(H, hands, fwd):
    """Joint positions for a stylised humanoid (Z up, front is fwd * Y)."""
    j = {
        "hips": ((0, 0, 0.50 * H), (0, 0, 0.58 * H)),
        "spine": ((0, 0, 0.58 * H), (0, 0, 0.67 * H)),
        "chest": ((0, 0, 0.67 * H), (0, 0, 0.77 * H)),
        "neck": ((0, 0, 0.77 * H), (0, 0, 0.81 * H)),
        "head": ((0, 0, 0.81 * H), (0, 0, 1.0 * H)),
    }
    for side, tag in ((1, "L"), (-1, "R")):
        sh = Vector((side * 0.10 * H, 0, 0.76 * H))
        hand = hands[side]
        wrist = sh.lerp(hand, 0.86)
        elbow = sh.lerp(wrist, 0.5) + Vector((0, -fwd * 0.02 * H, 0))
        j[f"shoulder.{tag}"] = ((side * 0.02 * H, 0, 0.75 * H), tuple(sh))
        j[f"upper_arm.{tag}"] = (tuple(sh), tuple(elbow))
        j[f"forearm.{tag}"] = (tuple(elbow), tuple(wrist))
        j[f"hand.{tag}"] = (tuple(wrist), tuple(hand))
        hip = (side * 0.055 * H, 0, 0.48 * H)
        knee = (side * 0.055 * H, fwd * 0.01 * H, 0.26 * H)
        ankle = (side * 0.055 * H, 0, 0.05 * H)
        toe = (side * 0.055 * H, fwd * 0.07 * H, 0.01 * H)
        j[f"thigh.{tag}"] = (hip, knee)
        j[f"shin.{tag}"] = (knee, ankle)
        j[f"foot.{tag}"] = (ankle, toe)
    parents = {"spine": "hips", "chest": "spine", "neck": "chest", "head": "neck"}
    for tag in ("L", "R"):
        parents.update({f"shoulder.{tag}": "chest", f"upper_arm.{tag}": f"shoulder.{tag}",
                        f"forearm.{tag}": f"upper_arm.{tag}", f"hand.{tag}": f"forearm.{tag}",
                        f"thigh.{tag}": "hips", f"shin.{tag}": f"thigh.{tag}", f"foot.{tag}": f"shin.{tag}"})
    return j, parents


def build_armature(joints, parents):
    arm_data = bpy.data.armatures.new("Rig")
    rig = bpy.data.objects.new("Rig", arm_data)
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    eb = {}
    for name, (h, t) in joints.items():
        b = arm_data.edit_bones.new(name)
        b.head, b.tail = Vector(h), Vector(t)
        b.roll = 0
        eb[name] = b
    for name, p in parents.items():
        eb[name].parent = eb[p]
        eb[name].use_connect = False
    bpy.ops.object.mode_set(mode="OBJECT")
    return rig


def seg_dist(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / max(ab.length_squared, 1e-9)))
    return (a + ab * t - p).length


def smoothstep(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def skin(body, rig, joints, H):
    segs = {n: (Vector(h), Vector(t)) for n, (h, t) in joints.items()}
    groups = {n: body.vertex_groups.new(name=n) for n in joints}
    sh_x = abs(joints["upper_arm.L"][0][0])
    for v in body.data.vertices:
        p = v.co
        cand = {}
        for n, (a, b) in segs.items():
            side = 1 if n.endswith(".L") else -1 if n.endswith(".R") else 0
            if side and p.x * side < -0.02 * H:
                continue  # never let the left side pull the right side
            if n.split(".")[0] in ("upper_arm", "forearm", "hand"):
                if abs(p.x) < sh_x * 0.8:
                    continue  # arms don't drag the torso
                if seg_dist(p, a, b) > 0.07 * H:
                    continue  # nor a skirt or coat the hands hang beside
            if n.split(".")[0] in ("thigh", "shin", "foot") and p.z > 0.52 * H:
                continue
            if n in ("head", "neck") and p.z < 0.72 * H:
                continue
            d = seg_dist(p, a, b)
            cand[n] = 1.0 / (d + 0.01 * H) ** 4
        # Long skirts: anything below the hips and away from the leg line follows the hips
        if p.z < 0.5 * H:
            leg_d = min(seg_dist(p, *segs["thigh.L"]), seg_dist(p, *segs["thigh.R"]),
                        seg_dist(p, *segs["shin.L"]), seg_dist(p, *segs["shin.R"]))
            skirt = smoothstep(0.04 * H, 0.09 * H, leg_d)
            if skirt > 0:
                total = sum(cand.values()) or 1.0
                for k in cand:
                    cand[k] *= (1 - 0.9 * skirt)
                cand["hips"] = cand.get("hips", 0.0) + 0.9 * skirt * total
        top = sorted(cand.items(), key=lambda kv: -kv[1])[:3]
        s = sum(w for _, w in top) or 1.0
        for n, w in top:
            groups[n].add([v.index], w / s, "REPLACE")
    mod = body.modifiers.new("Armature", "ARMATURE")
    mod.object = rig
    body.parent = rig


def animate(rig, fwd):
    """Add the shared animation set as NLA tracks (one glTF animation each)."""
    pbs = rig.pose.bones
    for pb in pbs:
        pb.rotation_mode = "QUATERNION"
    rest = {pb.name: pb.bone.matrix_local.to_3x3() for pb in pbs}
    X = Vector((1, 0, 0))
    Y = Vector((0, 1, 0))
    Z = Vector((0, 0, 1))

    def q(name, axis, deg):
        local = (rest[name].inverted() @ axis).normalized()
        return Quaternion(local, math.radians(deg))

    def key(name, frame, quat=None, loc=None):
        pb = pbs[name]
        if quat is not None:
            pb.rotation_quaternion = quat
            pb.keyframe_insert("rotation_quaternion", frame=frame)
        if loc is not None:
            pb.location = loc
            pb.keyframe_insert("location", frame=frame)

    def clip(name, length, fn, steps=8):
        action = bpy.data.actions.new(name)
        rig.animation_data_create()
        rig.animation_data.action = action
        for i in range(steps + 1):
            t = i / steps
            frame = 1 + round(t * length * FPS)
            for pb in pbs:
                pb.rotation_quaternion = Quaternion()
                pb.location = Vector()
            fn(t)
            for pb in pbs:
                pb.keyframe_insert("rotation_quaternion", frame=frame)
                pb.keyframe_insert("location", frame=frame)
        track = rig.animation_data.nla_tracks.new()
        track.name = name
        track.strips.new(name, 1, action)
        rig.animation_data.action = None

    # Swinging a leg forward rotates it about X; the sign depends on which way the model faces.
    sgn = -fwd

    def gait(t, amp_leg, amp_arm, bob, knee):
        ph = 2 * math.pi * t
        for tag, off in (("L", 0.0), ("R", math.pi)):
            s = math.sin(ph + off)
            pbs[f"thigh.{tag}"].rotation_quaternion = q(f"thigh.{tag}", X, sgn * amp_leg * s)
            bend = knee * max(0.0, -math.sin(ph + off + 0.6))
            pbs[f"shin.{tag}"].rotation_quaternion = q(f"shin.{tag}", X, -sgn * bend)
            pbs[f"upper_arm.{tag}"].rotation_quaternion = q(f"upper_arm.{tag}", X, -sgn * amp_arm * s)
            pbs[f"forearm.{tag}"].rotation_quaternion = q(f"forearm.{tag}", X, sgn * amp_arm * 0.4)
        pbs["hips"].location = Vector((0, abs(math.sin(ph)) * bob, 0))
        pbs["chest"].rotation_quaternion = q("chest", Z, 4 * math.sin(ph))

    clip("idle", 2.0, lambda t: (
        pbs["chest"].__setattr__("rotation_quaternion", q("chest", X, sgn * 2 * math.sin(2 * math.pi * t))),
        pbs["head"].__setattr__("rotation_quaternion", q("head", Z, 6 * math.sin(2 * math.pi * t))),
    ))
    clip("walk", 1.0, lambda t: gait(t, 24, 18, 0.025, 35))
    clip("run", 0.62, lambda t: gait(t, 40, 38, 0.05, 70))

    def cheer(t):
        lift = 0.5 + 0.5 * math.sin(2 * math.pi * t)
        for tag, side in (("L", 1), ("R", -1)):
            # A-pose arms point down and out; raising them is a turn about the forward (Y) axis
            pbs[f"upper_arm.{tag}"].rotation_quaternion = q(f"upper_arm.{tag}", Y, -side * (85 + 20 * lift))
            pbs[f"forearm.{tag}"].rotation_quaternion = q(f"forearm.{tag}", Y, -side * 15 * lift)
        pbs["hips"].location = Vector((0, 0.04 * lift, 0))

    clip("cheer", 1.0, cheer)

    def placard(t):
        pump = 0.5 + 0.5 * math.sin(2 * math.pi * t)
        pbs["upper_arm.R"].rotation_quaternion = q("upper_arm.R", Y, 95 + 15 * pump)
        pbs["forearm.R"].rotation_quaternion = q("forearm.R", Y, 10)
        pbs["upper_arm.L"].rotation_quaternion = q("upper_arm.L", X, -sgn * 10)

    clip("placard", 1.2, placard)


def main():
    a = parse()
    body = load_mesh(a.src, a.height)
    H = a.height
    fwd = detect_facing(body, H) if a.facing == "auto" else (-1.0 if a.facing == "-y" else 1.0)
    print("Facing:", "-Y" if fwd < 0 else "+Y")
    hands = find_hands(body, H)
    joints, parents = make_skeleton(H, hands, fwd)
    rig = build_armature(joints, parents)
    skin(body, rig, joints, H)
    animate(rig, fwd)
    bpy.ops.object.select_all(action="DESELECT")
    body.select_set(True)
    rig.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=a.dst, export_format="GLB", use_selection=True, export_yup=True,
        export_skins=True, export_animations=True, export_animation_mode="NLA_TRACKS",
        export_image_format="JPEG", export_draco_mesh_compression_enable=False,
    )
    print("Wrote", a.dst)


main()
