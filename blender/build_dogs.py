"""
Gremlin and Dua, the two dogs, built in Blender for MJP Tracker.

Run headless from the repo root:
    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
        --python blender/build_dogs.py -- [preview_dir]

Writes assets/dogs.glb (loaded by dogs.js) and blender/dogs.blend.

Gremlin: stockier, short broad muzzle, rose ears, short tail, darker mask,
         white chest.
Dua:     leaner and taller, long muzzle, floppy dark ears, grey muzzle,
         long tail.

Bodies are metaballs (organic blends of simple shapes) converted to a
smooth mesh and painted with vertex colours. Each tail is a chain of
segments (Tail_1 > Tail_2 > ...) so the web viewer can wag it.
Blender axes: +X is where the dog faces, +Y is its left, +Z up. Metres.
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
GLB = os.path.join(ROOT, "assets", "dogs.glb")
BLEND = os.path.join(HERE, "dogs.blend")
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
PREVIEW_DIR = argv[0] if argv else None

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
col = scene.collection
K = 1 / 0.575  # metaball radius -> visible surface radius (measured)


def srgb_to_lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hexrgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def mat(name, hexcol, rough=0.6, vcol=False, spec=0.5):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes["Principled BSDF"]
    p.inputs["Roughness"].default_value = rough
    p.inputs["Specular IOR Level"].default_value = spec
    if vcol:
        # coat colour comes from the mesh's vertex colours
        p.inputs["Base Color"].default_value = (1, 1, 1, 1)
        attr = nt.nodes.new("ShaderNodeVertexColor")
        attr.layer_name = "Col"
        nt.links.new(attr.outputs["Color"], p.inputs["Base Color"])
    else:
        p.inputs["Base Color"].default_value = tuple(srgb_to_lin(c) for c in hexrgb(hexcol)) + (1,)
    m.diffuse_color = tuple(srgb_to_lin(c) for c in hexrgb(hexcol)) + (1,)
    return m


# ---------------------------------------------------------------- metaball helpers
class Blob:
    def __init__(self, name):
        self.mb = bpy.data.metaballs.new(name)
        self.mb.resolution = 0.011
        self.mb.threshold = 0.6
        self.ob = bpy.data.objects.new(name, self.mb)
        col.objects.link(self.ob)

    def ell(self, c, rx, ry, rz, rot=None, neg=False, stiff=2.0):
        """Ellipsoid with surface semi-axes rx, ry, rz (metres)."""
        e = self.mb.elements.new(type="ELLIPSOID")
        e.co = c
        e.radius = K
        e.size_x, e.size_y, e.size_z = rx, ry, rz
        e.stiffness = stiff
        e.use_negative = neg
        if rot:
            e.rotation = rot
        return e

    def cap(self, p1, p2, r, stiff=2.0):
        """Capsule from p1 to p2 with surface radius r."""
        p1, p2 = Vector(p1), Vector(p2)
        d = p2 - p1
        e = self.mb.elements.new(type="CAPSULE")
        e.co = (p1 + p2) / 2
        e.radius = r * K
        e.size_x = max(1e-4, d.length / 2)
        e.rotation = Vector((1, 0, 0)).rotation_difference(d.normalized())
        e.stiffness = stiff
        return e

    def to_mesh(self, faces=9000):
        bpy.context.view_layer.objects.active = self.ob
        for o in bpy.context.selected_objects:
            o.select_set(False)
        self.ob.select_set(True)
        bpy.ops.object.convert(target="MESH")
        ob = bpy.context.view_layer.objects.active
        ob.select_set(False)
        n = len(ob.data.polygons)
        if n > faces:
            mod = ob.modifiers.new("decimate", "DECIMATE")
            mod.ratio = faces / n
            bpy.context.view_layer.objects.active = ob
            bpy.ops.object.modifier_apply(modifier=mod.name)
        for p in ob.data.polygons:
            p.use_smooth = True
        return ob


def ellipsoid_mesh(name, c, rx, ry, rz, m, rot=None, segs=(16, 10)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs[0], v_segments=segs[1], radius=1.0)
    bmesh.ops.scale(bm, vec=(rx, ry, rz), verts=bm.verts)
    if rot:
        bmesh.ops.rotate(bm, matrix=rot.to_matrix(), verts=bm.verts)
    bmesh.ops.translate(bm, vec=c, verts=bm.verts)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    me.materials.append(m)
    ob = bpy.data.objects.new(name, me)
    col.objects.link(ob)
    return ob


def ribbon_ear(name, pts, widths, outward, thick, m):
    """
    An ear as a thin, slightly cupped flap that follows a centre line `pts`
    (world points, root first), `widths` wide at each point. `outward` is
    the direction the ear's outer face looks (away from the head).
    """
    # smooth the path (Catmull-Rom, 3 steps a span) so folds bend instead of kinking
    raw = [Vector(p) for p in pts]
    pts, wid = [], []
    for i in range(len(raw) - 1):
        p0, p1, p2, p3 = raw[max(i - 1, 0)], raw[i], raw[i + 1], raw[min(i + 2, len(raw) - 1)]
        for k in range(3):
            u = k / 3
            pts.append(0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u
                              + (-p0 + 3 * p1 - 3 * p2 + p3) * u ** 3))
            wid.append(widths[i] + (widths[i + 1] - widths[i]) * u)
    pts.append(raw[-1])
    wid.append(widths[-1])
    widths = wid
    out = Vector(outward).normalized()
    bm = bmesh.new()
    front, back = [], []
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        # the ear's width always runs front-to-back (+X), so folds bend cleanly without twisting
        fx = Vector((1, 0, 0))
        side = (fx - t * fx.dot(t)).normalized()
        n = side.cross(t).normalized()             # ear's face normal
        if n.dot(out) < 0:
            n = -n
        w = widths[i]
        row_f, row_b = [], []
        for j in range(5):
            u = (j / 4) * 2 - 1
            cup = (1 - u * u) * w * 0.25           # middle bulges outward a little
            q = p + side * (u * w) + n * cup
            row_f.append(bm.verts.new(q + n * thick / 2))
            row_b.append(bm.verts.new(q - n * thick / 2))
        front.append(row_f)
        back.append(row_b)
    N = len(pts)
    for i in range(N - 1):
        for j in range(4):
            bm.faces.new((front[i][j], front[i + 1][j], front[i + 1][j + 1], front[i][j + 1]))
            bm.faces.new((back[i][j], back[i][j + 1], back[i + 1][j + 1], back[i + 1][j]))
        for j in (0, 4):
            bm.faces.new((front[i][j], back[i][j], back[i + 1][j], front[i + 1][j]))
    for i in (0, N - 1):
        bm.faces.new(front[i] + list(reversed(back[i])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    me.materials.append(m)
    ob = bpy.data.objects.new(name, me)
    col.objects.link(ob)
    return ob


def tail_chain(prefix, base, dirs, radii, m):
    """
    Tail as a chain of tapered segments. dirs: one vector per segment (its
    length and direction); radii: one more than dirs. Each segment's object
    origin is its joint, and each is parented to the one before, so rotating
    a segment about the vertical axis wags everything after it.
    """
    parent = None
    loc = Vector(base)
    objs = []
    for i, d in enumerate(dirs):
        d = Vector(d)
        bm = bmesh.new()
        r0, r1 = radii[i], radii[i + 1]
        res = bmesh.ops.create_cone(bm, cap_ends=False, segments=10, radius1=r0, radius2=r1, depth=d.length)
        bmesh.ops.translate(bm, vec=(0, 0, d.length / 2), verts=res["verts"])
        rot = Vector((0, 0, 1)).rotation_difference(d.normalized()).to_matrix()
        bmesh.ops.rotate(bm, matrix=rot, verts=bm.verts)
        joint = bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=r0)  # hides the seam
        if i == len(dirs) - 1:
            tip = bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=r1)
            bmesh.ops.translate(bm, vec=d, verts=tip["verts"])
        me = bpy.data.meshes.new("%s_%d" % (prefix, i + 1))
        bm.to_mesh(me)
        bm.free()
        for p in me.polygons:
            p.use_smooth = True
        me.materials.append(m)
        ob = bpy.data.objects.new("%s_%d" % (prefix, i + 1), me)
        col.objects.link(ob)
        if parent is None:
            ob.location = loc
        else:
            ob.parent = parent
            ob.location = Vector(dirs[i - 1])   # end of the previous segment, in its local space
        parent = ob
        objs.append(ob)
    return objs


def paint(ob, rules, base):
    """Vertex-colour the body: start from base, then blend each rule in by its weight."""
    me = ob.data
    ca = me.color_attributes.new("Col", "BYTE_COLOR", "POINT")
    me.color_attributes.active_color = ca
    for v, cd in zip(me.vertices, ca.data):
        c = Vector(hexrgb(base))
        for colour, weight in rules:
            w = max(0.0, min(1.0, weight(v.co)))
            if w > 0:
                c = c.lerp(Vector(hexrgb(colour)), w)
        cd.color_srgb = (c.x, c.y, c.z, 1.0)


def soft(d, r):
    """1 at distance 0, fading to 0 at distance r (smooth)."""
    t = max(0.0, 1 - d / r)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- the dogs
NOSE = mat("Nose", "#1c1616", rough=0.25, spec=0.6)
EYE = mat("Eye", "#2a170c", rough=0.08, spec=0.9)


def build_dog(name, P):
    coat = mat("Coat_" + name, P["coat"], rough=0.75, vcol=True, spec=0.25)
    tail_m = mat("Tail_" + name, P["coat"], rough=0.75, spec=0.25)
    ear_m = mat("Ear_" + name, P["ear"], rough=0.8, spec=0.2)

    b = Blob("Body_" + name)
    s = P["scale"]
    L, H, W = s["len"], s["height"], s["width"]  # body length, leg height factor, width factor

    # torso: chest, ribs, tucked waist, hips
    chest_x = 0.20 * L
    b.ell((chest_x, 0, 0.44 * H), 0.16 * L, 0.125 * W, 0.155 * H)
    b.ell((0.04 * L, 0, 0.44 * H), 0.19 * L, 0.125 * W, 0.13 * H)
    b.ell((-0.13 * L, 0, 0.465 * H), 0.13 * L, 0.10 * W, 0.10 * H)
    b.ell((-0.25 * L, 0, 0.47 * H), 0.12 * L, 0.11 * W, 0.115 * H)
    # neck and head
    neck_base = Vector((0.27 * L, 0, 0.52 * H))
    head = Vector(P["head"])
    b.cap(neck_base, head + Vector((-0.04, 0, -0.03)), P["neck_r"])
    b.ell(head, P["skull"][0], P["skull"][1], P["skull"][2])
    # cheeks (wider on Gremlin)
    for sd in (1, -1):
        b.ell(head + Vector((0.03, sd * P["cheek"][0], -0.04)), 0.05, P["cheek"][1], 0.045)
    # muzzle: from just under the eyes forward
    mz0 = head + Vector((P["skull"][0] * 0.55, 0, -0.035))
    mz1 = mz0 + Vector((P["muzzle_len"], 0, -P["muzzle_drop"]))
    b.cap(mz0, mz1, P["muzzle_r"])
    b.ell(mz1 + Vector((-0.01, 0, -0.025)), P["muzzle_len"] * 0.45, P["muzzle_r"] * 0.85, 0.022)  # lower jaw
    if P.get("jowls"):
        for sd in (1, -1):  # broad, deep upper lips (Gremlin)
            b.ell(mz1 + Vector((-0.02, sd * P["muzzle_r"] * 0.55, -0.02)), 0.045, P["jowls"], 0.04)
    # stop (dip between eyes and forehead)
    b.ell(head + Vector((P["skull"][0] * 0.9, 0, 0.055)), 0.03, 0.03, 0.03, neg=True)

    # legs
    fx = 0.215 * L
    rx = -0.26 * L
    lw = P["leg_r"]
    for sd in (1, -1):
        y = sd * 0.075 * W
        # front: shoulder -> elbow -> wrist -> paw
        b.cap((fx - 0.01, y, 0.44 * H), (fx + 0.005, y * 1.05, 0.27 * H), lw * 1.35)
        b.cap((fx + 0.005, y * 1.05, 0.27 * H), (fx + 0.01, y * 1.05, 0.06), lw)
        b.ell((fx + 0.035, y * 1.05, 0.025), 0.048, 0.034, 0.026)
        # rear: thigh -> stifle -> hock -> paw
        b.ell((rx + 0.01, y * 1.05, 0.39 * H), 0.085 * L, 0.055 * W, 0.12 * H)
        knee = Vector((rx + 0.05, y * 1.08, 0.25 * H))
        hock = Vector((rx - 0.05, y * 1.08, 0.12 * H))
        b.cap((rx, y * 1.05, 0.40 * H), knee, lw * 1.45)
        b.cap(knee, hock, lw * 0.95)
        b.cap(hock, (rx - 0.02, y * 1.08, 0.05), lw * 0.9)
        b.ell((rx + 0.005, y * 1.08, 0.025), 0.046, 0.033, 0.026)

    body = b.to_mesh(P["faces"])
    body.data.materials.append(coat)
    paint(body, P["paint"](head, mz1, chest_x, P["muzzle_r"]), P["coat"])

    parts = [body]
    # nose at the muzzle tip
    nose_c = mz1 + Vector((P["muzzle_r"] * 0.85, 0, 0.012))
    mr = P["muzzle_r"]
    parts.append(ellipsoid_mesh("Nose_" + name, nose_c, mr * 0.42, mr * 0.58, mr * 0.36, NOSE))
    # eyes
    for sd in (1, -1):
        e = head + Vector((P["skull"][0] * 0.70, sd * P["eye_y"], 0.018))
        parts.append(ellipsoid_mesh("Eye_%s_%s" % (name, "L" if sd > 0 else "R"), e, 0.0145, 0.0145, 0.0145, EYE,
                                    segs=(12, 8)))
    # ears
    for sd in (1, -1):
        path = [head + Vector((x, sd * y, z)) for x, y, z in P["ear_path"]]
        parts.append(ribbon_ear("Ear_%s_%s" % (name, "L" if sd > 0 else "R"), path, P["ear_w"],
                                (0, sd, 0.15), 0.008, ear_m))
    # tail
    tail = tail_chain("Tail_" + name, P["tail_base"], P["tail_dirs"], P["tail_r"], tail_m)

    root = bpy.data.objects.new(name, None)
    col.objects.link(root)
    for o in parts:
        o.parent = root
    tail[0].parent = root
    return root, body


DARK = "#5a3a26"

GREMLIN = dict(
    coat="#c4834a", ear="#9a5e34",
    scale=dict(len=0.95, height=0.92, width=1.22),
    head=(0.40, 0, 0.615), skull=(0.095, 0.1, 0.082), cheek=(0.065, 0.05), neck_r=0.088,
    muzzle_len=0.06, muzzle_drop=0.02, muzzle_r=0.06, eye_y=0.056, jowls=0.045,
    leg_r=0.034, faces=9000,
    # rose ears: up and out from the top of the skull, then folding over outward and forward
    ear_path=[(-0.035, 0.07, 0.06), (-0.04, 0.095, 0.095), (-0.035, 0.12, 0.108), (-0.015, 0.138, 0.09),
              (0.005, 0.145, 0.065)],
    ear_w=[0.032, 0.036, 0.032, 0.024, 0.008],
    tail_base=(-0.345, 0, 0.47), tail_dirs=[(-0.07, 0, 0.03), (-0.06, 0, 0.0)], tail_r=[0.03, 0.022, 0.012],
    paint=lambda head, tip, chest_x, mr: [
        ("#efe3d3", lambda p: soft(abs(p.y), 0.05) * soft(abs(p.z - 0.33), 0.12)   # white chest blaze
         * (1.0 if p.x > chest_x + 0.07 else 0.0)),
        ("#d9a676", lambda p: soft(p.z - 0.3, 0.06) * (1.0 if abs(p.y) < 0.06 else 0.4)),  # lighter belly
        ("#f2e8dc", lambda p: soft(p.z, 0.05) * (1.0 if p.x < 0 else 0.0)),             # white back toes
        ("#7a4c30", lambda p: soft(max(0, (p - tip).length - mr), 0.07)),        # darker muzzle
        (DARK, lambda p: soft(max(0, (p - tip).length - mr), 0.035)),             # black-ish mask round the nose and mouth
    ],
)

DUA = dict(
    coat="#c98b52", ear="#6b4430",
    scale=dict(len=1.06, height=1.06, width=1.06),
    head=(0.45, 0, 0.72), skull=(0.092, 0.08, 0.08), cheek=(0.045, 0.038), neck_r=0.08,
    muzzle_len=0.11, muzzle_drop=0.035, muzzle_r=0.047, eye_y=0.05,
    leg_r=0.03, faces=9000,
    # drop ears: from the top-side of the skull, hanging down outside the cheeks
    ear_path=[(-0.025, 0.065, 0.055), (-0.01, 0.093, 0.04), (0.0, 0.104, 0.0), (0.0, 0.106, -0.05),
              (-0.008, 0.1, -0.09)],
    ear_w=[0.028, 0.048, 0.055, 0.05, 0.026],
    tail_base=(-0.40, 0, 0.53),
    tail_dirs=[(-0.07, 0, 0.035), (-0.06, 0, 0.06), (-0.035, 0, 0.075), (-0.005, 0, 0.075), (0.02, 0, 0.06)],
    tail_r=[0.025, 0.021, 0.018, 0.015, 0.011, 0.007],
    paint=lambda head, tip, chest_x, mr: [
        ("#a07a5c", lambda p: 0.7 * soft(max(0, (p - tip).length - mr), 0.06) * (1.0 if p.z > tip.z - 0.005 else 0.2)),  # darker top of muzzle
        ("#c8bab0", lambda p: 0.75 * soft(max(0, (p - tip).length - mr), 0.05)),                    # frosted grey muzzle
        ("#d8cec4", lambda p: 0.9 * soft(max(0, (p - tip).length - mr), 0.06) * (1.0 if p.z < tip.z - 0.005 else 0.0)),  # greying chin
        ("#4e3424", lambda p: soft(max(0, (p - tip).length - mr), 0.015)),                          # dark lips round the nose
        ("#efe3d3", lambda p: soft(abs(p.y), 0.035) * soft(abs(p.z - 0.4), 0.1)
         * (1.0 if p.x > chest_x + 0.07 else 0.0)),                                                # small white chest
        ("#d9ab7c", lambda p: soft(p.z - 0.33, 0.07) * (1.0 if abs(p.y) < 0.06 else 0.4)),          # lighter belly
        ("#ead9c6", lambda p: soft(p.z, 0.06)),                                                     # pale feet
    ],
)

gremlin, gremlin_body = build_dog("Gremlin", GREMLIN)
dua, dua_body = build_dog("Dua", DUA)
# side by side, angled a little toward each other
gremlin.location = (0.02, 0.36, 0)
gremlin.rotation_euler = (0, 0, math.radians(-8))
dua.location = (-0.04, -0.36, 0)
dua.rotation_euler = (0, 0, math.radians(6))

os.makedirs(os.path.dirname(GLB), exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=GLB, export_format="GLB", export_yup=True, export_apply=True,
    export_materials="EXPORT", export_vertex_color="ACTIVE", export_all_vertex_colors=False,
    export_cameras=False, export_lights=False,
)
bpy.ops.wm.save_as_mainfile(filepath=BLEND, compress=True)
tris = 0
for o in col.objects:
    if o.type == "MESH":
        o.data.calc_loop_triangles()
        tris += len(o.data.loop_triangles)
print("WROTE", GLB, os.path.getsize(GLB), "bytes", "TRIS", tris)

# ---------------------------------------------------------------- previews
if PREVIEW_DIR:
    os.makedirs(PREVIEW_DIR, exist_ok=True)
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = 1100, 700
    w = bpy.data.worlds.new("W")
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.35, 0.38, 0.45, 1)
    w.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.9
    scene.world = w
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    sun.data.energy = 3.5
    sun.rotation_euler = (math.radians(40), math.radians(10), math.radians(30))
    col.objects.link(sun)
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    col.objects.link(cam)
    scene.camera = cam
    cam.data.lens = 50
    views = {
        "front3q": ((2.2, 1.6, 1.0), (0.05, 0, 0.42)),
        "side": ((0.0, 3.0, 0.55), (0.0, 0, 0.42)),
        "front": ((2.8, 0.0, 0.7), (0.0, 0, 0.45)),
        "gremlin_face": ((1.1, 0.55, 0.75), (0.4, 0.33, 0.6)),
        "dua_face": ((1.2, -0.5, 0.85), (0.42, -0.4, 0.68)),
        "rear3q": ((-2.0, -1.6, 1.0), (0.0, 0, 0.42)),
    }
    for vname, (pos, tgt) in views.items():
        cam.location = pos
        cam.rotation_euler = (Vector(tgt) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(PREVIEW_DIR, vname + ".png")
        bpy.ops.render.render(write_still=True)
    print("PREVIEWS", PREVIEW_DIR)
