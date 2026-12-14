"""
MJP-01: a low-poly F1 car for MJP Tracker, built in Blender.

Run headless from the repo root:
    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
        --python blender/build_car.py -- [preview_dir]

Writes assets/mjp-car.glb (loaded by car.js) and blender/mjp-car.blend.
If preview_dir is given, it also renders a few check images there.

Blender axes: +X is the nose, +Y is the car's left, +Z is up. Units are metres.
The look is PS1-era on purpose: few polygons, flat shading, flat colours.
The FFVII-style filter itself (low resolution, 15-bit colour, dither,
vertex wobble) is applied live in the browser by car.js.
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
GLB = os.path.join(ROOT, "assets", "mjp-car.glb")
BLEND = os.path.join(HERE, "mjp-car.blend")
FONT = os.path.join(HERE, "PressStart2P.ttf")  # converted from vendor/materia-ui/fonts (OFL)

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
PREVIEW_DIR = argv[0] if argv else None

# ---------------------------------------------------------------- scene reset
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
col = scene.collection


# ---------------------------------------------------------------- materials
def hexrgb(h):
    h = h.lstrip("#")
    srgb = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    # Blender colours are linear; convert from sRGB
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb) + (1.0,)


MATS = {}


def mat(name, hexcol, rough=0.6, metal=0.0, emit=0.0, two_sided=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = not two_sided  # exported as glTF doubleSided
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = hexrgb(hexcol)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    if emit:
        p.inputs["Emission Color"].default_value = hexrgb(hexcol)
        p.inputs["Emission Strength"].default_value = emit
    m.diffuse_color = hexrgb(hexcol)  # for workbench previews
    MATS[name] = m
    return m


# Colours come from Materia UI's tokens. "Livery" is recoloured in the browser
# to follow the site's window theme; this blue is the Classic-blue default.
mat("Livery", "#1230c8", rough=0.45)
mat("Pearl", "#eceef2", rough=0.4)          # --mako-border-light
mat("Stripe", "#38c8e8", rough=0.4)         # --mako-ink-label (cyan)
mat("Carbon", "#22242e", rough=0.7)
mat("Dark", "#06060a", rough=0.9)
mat("Tyre", "#141418", rough=0.95)
mat("Rim", "#4a4c5c", rough=0.4, metal=0.6)
mat("Band", "#f0e442", rough=0.6)           # --mako-ink-yellow
mat("Number", "#f0e442", rough=0.5, emit=0.35)
mat("Helmet", "#f0f0f4", rough=0.3)
mat("Visor", "#38c8e8", rough=0.1, emit=0.6)
mat("TailLight", "#e83838", rough=0.3, emit=3.0)
mat("Orb_Green", "#5ce46c", rough=0.15, emit=1.6)    # magic
mat("Orb_Blue", "#6088f4", rough=0.15, emit=1.6)     # support
mat("Orb_Red", "#e83838", rough=0.15, emit=1.6)      # summon
mat("Orb_Yellow", "#f0e442", rough=0.15, emit=1.6)   # command
mat("Orb_Purple", "#a868f0", rough=0.15, emit=1.6)   # independent
# Florida palm
mat("Trunk", "#a07c4c", rough=0.9)
mat("TrunkDark", "#6e5232", rough=0.9)
mat("Frond", "#46b04e", rough=0.8, two_sided=True)
mat("FrondDark", "#2a7a3c", rough=0.8, two_sided=True)
mat("Coconut", "#5c3c1e", rough=0.7)


def new_obj(name, bm, mats):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(MATS[m])
    ob = bpy.data.objects.new(name, me)
    col.objects.link(ob)
    return ob


# ---------------------------------------------------------------- primitives
def loft(name, sections, band_mats, cap=True):
    """
    Skin a tube through cross-sections along X.
    Each section is (x, wb, wm, zm, wt, zb, zt[, yc]): half-width at the bottom,
    widest half-width wm at height zm, half-width at the top, bottom z, top z,
    and an optional sideways offset yc for the ring centre.
    band_mats names a material for each of the 10 bands around the ring.
    """
    names = sorted(set(band_mats), key=band_mats.index)
    bm = bmesh.new()
    rings = []
    for sec in sections:
        x, wb, wm, zm, wt, zb, zt = sec[:7]
        yc = sec[7] if len(sec) > 7 else 0.0  # sideways offset of the ring centre
        sx = wm - wt
        c1 = (wt + sx * 0.55, zm + (zt - zm) * 0.7)  # rounded shoulder
        half = [(wb, zb), (wm, zm), c1, (wt, zt)]
        ring = [(0, zb)] + half + [(0, zt)] + [(-y, z) for y, z in reversed(half)]
        rings.append([bm.verts.new((x, yc + y, z)) for y, z in ring])
    n = len(rings[0])
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            j = (i + 1) % n
            f = bm.faces.new((a[i], a[j], b[j], b[i]))
            f.material_index = names.index(band_mats[i])
    if cap:
        for r, rev in ((rings[0], False), (rings[-1], True)):
            f = bm.faces.new(list(reversed(r)) if rev else r)
            f.material_index = names.index(band_mats[0])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return new_obj(name, bm, names)


def box(name, center, size, m, rot=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if rot:
        bmesh.ops.rotate(bm, matrix=rot, verts=bm.verts)
    bmesh.ops.translate(bm, vec=center, verts=bm.verts)
    return new_obj(name, bm, [m])


def prism(name, pts, axis, mid, thick, m):
    """Extrude a 2D outline. axis 'Y': pts are (x, z); axis 'Z': pts are (x, y)."""
    bm = bmesh.new()

    def v(p, off):
        a, b = p
        return (a, mid + off, b) if axis == "Y" else (a, b, mid + off)

    lo = [bm.verts.new(v(p, -thick / 2)) for p in pts]
    hi = [bm.verts.new(v(p, thick / 2)) for p in pts]
    bm.faces.new(lo)
    bm.faces.new(list(reversed(hi)))
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((lo[i], hi[i], hi[j], lo[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return new_obj(name, bm, [m])


def strut(name, p1, p2, r, m, segs=6):
    p1, p2 = Vector(p1), Vector(p2)
    d = p2 - p1
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=r, radius2=r, depth=d.length)
    rot = Vector((0, 0, 1)).rotation_difference(d.normalized()).to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation((p1 + p2) / 2) @ rot, verts=bm.verts)
    return new_obj(name, bm, [m])


def orb(name, center, r, m):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=r)
    bmesh.ops.translate(bm, vec=center, verts=bm.verts)
    return new_obj(name, bm, [m])


def wing(name, x0, x1, y0, y1, z, t, m, lift=0.0):
    """A flat wing element from x0 (front) to x1, y0..y1, its outer end raised by lift."""
    bm = bmesh.new()
    pts = []
    for y in (y0, y1):
        dz = lift * (abs(y) - min(abs(y0), abs(y1))) / max(1e-6, abs(abs(y1) - abs(y0)))
        for x, zz in ((x0, z + dz), (x1, z + dz + t * 0.4)):
            pts.append(((x, y, zz), (x, y, zz + t)))
    (a0, a1), (b0, b1), (c0, c1), (d0, d1) = [(bm.verts.new(p), bm.verts.new(q)) for p, q in pts]
    for quad in ((a0, b0, d0, c0), (a1, c1, d1, b1), (a0, a1, b1, b0), (c0, d0, d1, c1),
                 (a0, c0, c1, a1), (b0, b1, d1, d0)):
        bm.faces.new(quad)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return new_obj(name, bm, [m])


def text(name, body, center, height, matrix, m):
    """Flat MJP lettering in Press Start 2P, height in metres, placed by a 3x3 rotation."""
    cu = bpy.data.curves.new(name, "FONT")
    cu.body = body
    cu.font = bpy.data.fonts.load(FONT)
    cu.align_x = "CENTER"
    cu.align_y = "CENTER"
    cu.extrude = 0.002
    cu.resolution_u = 1
    ob = bpy.data.objects.new(name, cu)
    col.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.convert(target="MESH")
    ob = bpy.context.view_layer.objects.active
    ob.select_set(False)
    me = ob.data
    ys = [v.co.y for v in me.vertices]
    xs = [v.co.x for v in me.vertices]
    s = height / (max(ys) - min(ys))
    cx, cy = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2
    me.transform(Matrix.Translation(Vector(center)) @ matrix.to_4x4() @ Matrix.Scale(s, 4)
                 @ Matrix.Translation((-cx, -cy, 0)))
    me.materials.clear()
    me.materials.append(MATS[m])
    return ob


def rot(axis, deg):
    return Matrix.Rotation(math.radians(deg), 3, axis)


# ---------------------------------------------------------------- chassis
LIV, PRL, STR, CAR = "Livery", "Pearl", "Stripe", "Carbon"

# bands: 0 bottom R, 1-3 side R, 4-5 top, 6-8 side L, 9 bottom L
loft("Nose", [
    (3.05, 0.06, 0.08, 0.22, 0.05, 0.17, 0.27),
    (2.60, 0.12, 0.16, 0.26, 0.13, 0.17, 0.37),
    (2.00, 0.15, 0.20, 0.32, 0.16, 0.19, 0.47),
    (1.50, 0.20, 0.26, 0.38, 0.20, 0.19, 0.56),
], [CAR, LIV, LIV, LIV, PRL, PRL, LIV, LIV, LIV, CAR])

loft("Body", [
    (1.50, 0.20, 0.26, 0.38, 0.20, 0.19, 0.56),
    (1.00, 0.30, 0.38, 0.42, 0.30, 0.10, 0.68),
    (0.50, 0.38, 0.44, 0.45, 0.32, 0.08, 0.75),
    (0.00, 0.40, 0.46, 0.45, 0.30, 0.08, 0.72),
    (-0.45, 0.38, 0.42, 0.50, 0.18, 0.08, 1.00),
    (-0.80, 0.32, 0.36, 0.55, 0.15, 0.08, 0.98),
    (-1.30, 0.26, 0.30, 0.50, 0.12, 0.08, 0.82),
    (-1.80, 0.18, 0.20, 0.40, 0.10, 0.10, 0.62),
    (-2.20, 0.12, 0.13, 0.35, 0.08, 0.14, 0.48),
    (-2.40, 0.06, 0.07, 0.30, 0.04, 0.18, 0.38),
], [CAR, LIV, LIV, STR, LIV, LIV, STR, LIV, LIV, CAR])

for side in (1, -1):
    s = "L" if side > 0 else "R"
    loft("Sidepod_" + s, [
        (0.78, 0.16, 0.20, 0.45, 0.16, 0.12, 0.58, side * 0.60),
        (0.30, 0.18, 0.24, 0.42, 0.18, 0.10, 0.62, side * 0.60),
        (-0.40, 0.17, 0.22, 0.38, 0.14, 0.10, 0.60, side * 0.55),
        (-1.00, 0.14, 0.18, 0.30, 0.10, 0.10, 0.52, side * 0.45),
        (-1.60, 0.08, 0.10, 0.25, 0.06, 0.12, 0.42, side * 0.30),
    ], [CAR, LIV, LIV, PRL, LIV, LIV, PRL, LIV, LIV, CAR])
    # dark intake mouth on the pod's leading face
    box("Intake_" + s, (0.79, side * 0.60, 0.40), (0.02, 0.30, 0.22), "Dark")

# cockpit opening, driver, airbox
prism("Cockpit", [(0.55, 0.0), (0.35, 0.25), (-0.30, 0.27), (-0.42, 0.12), (-0.42, -0.12),
                  (-0.30, -0.27), (0.35, -0.25)], "Z", 0.735, 0.03, "Dark")
orb("Helmet", (-0.12, 0.0, 0.82), 0.13, "Helmet")
box("Visor", (0.0, 0.0, 0.84), (0.04, 0.20, 0.05), "Visor")
box("Airbox", (-0.44, 0.0, 0.93), (0.03, 0.20, 0.10), "Dark")
orb("Materia_Crown", (-0.52, 0.0, 1.07), 0.065, "Orb_Purple")

# shark fin carries the side numbers
prism("Fin", [(-0.55, 0.90), (-0.62, 1.04), (-2.35, 1.00), (-2.35, 0.40), (-1.80, 0.55),
              (-1.30, 0.76), (-0.90, 0.90)], "Y", 0.0, 0.024, LIV)

# floor and diffuser
prism("Floor", [(1.10, 0.35), (0.80, 0.86), (-1.60, 0.86), (-2.30, 0.62), (-2.30, -0.62),
                (-1.60, -0.86), (0.80, -0.86), (1.10, -0.35)], "Z", 0.06, 0.03, CAR)
for i, y in enumerate((-0.45, -0.15, 0.15, 0.45)):
    strut("Diffuser_%d" % i, (-1.9, y, 0.08), (-2.45, y, 0.30), 0.012, CAR, segs=4)
wing("Diffuser", -1.90, -2.45, -0.62, 0.62, 0.07, 0.02, CAR, lift=0.0)

# halo
hc = bpy.data.curves.new("Halo", "CURVE")
hc.dimensions = "3D"
hc.bevel_depth = 0.028
hc.bevel_resolution = 0
hc.resolution_u = 3
sp = hc.splines.new("BEZIER")
halo_pts = [(-0.42, 0.30, 0.84), (-0.28, 0.31, 0.95), (0.12, 0.28, 0.97), (0.42, 0.14, 0.96),
            (0.52, 0.0, 0.95), (0.42, -0.14, 0.96), (0.12, -0.28, 0.97), (-0.28, -0.31, 0.95),
            (-0.42, -0.30, 0.84)]
sp.bezier_points.add(len(halo_pts) - 1)
for bp, p in zip(sp.bezier_points, halo_pts):
    bp.co = p
    bp.handle_left_type = bp.handle_right_type = "AUTO"
halo = bpy.data.objects.new("Halo", hc)
col.objects.link(halo)
hc.materials.append(MATS[CAR])
bpy.context.view_layer.objects.active = halo
halo.select_set(True)
bpy.ops.object.convert(target="MESH")
halo.select_set(False)
strut("Halo_Pylon", (0.52, 0.0, 0.95), (0.66, 0.0, 0.66), 0.03, CAR)

# mirrors
for side in (1, -1):
    s = "L" if side > 0 else "R"
    strut("Mirror_Stalk_" + s, (0.45, side * 0.36, 0.66), (0.40, side * 0.52, 0.72), 0.012, CAR, segs=4)
    box("Mirror_" + s, (0.40, side * 0.54, 0.74), (0.05, 0.14, 0.06), LIV)

# ---------------------------------------------------------------- wings
# front wing: main plane, two flaps, endplates, pillars
wing("FW_Main", 3.12, 2.70, -1.00, 1.00, 0.09, 0.03, PRL, lift=0.03)
for side in (1, -1):
    s = "L" if side > 0 else "R"
    wing("FW_Flap1_" + s, 2.86, 2.58, side * 0.22, side * 1.00, 0.15, 0.025, LIV, lift=0.04)
    wing("FW_Flap2_" + s, 2.70, 2.46, side * 0.30, side * 1.00, 0.21, 0.022, STR, lift=0.05)
    prism("FW_Endplate_" + s, [(3.14, 0.05), (3.10, 0.24), (2.80, 0.33), (2.42, 0.31), (2.40, 0.05)],
          "Y", side * 1.01, 0.022, LIV)
    strut("FW_Pillar_" + s, (2.80, side * 0.07, 0.12), (2.70, side * 0.07, 0.22), 0.02, CAR, segs=4)

# rear wing: main plane, DRS flap, endplates, beam wing, pylon, light
wing("RW_Main", -2.33, -2.70, -0.50, 0.50, 0.80, 0.03, PRL)
wing("RW_Flap", -2.48, -2.74, -0.50, 0.50, 0.88, 0.025, LIV, lift=0.0)
wing("RW_Beam", -2.30, -2.55, -0.40, 0.40, 0.42, 0.02, CAR)
for side in (1, -1):
    s = "L" if side > 0 else "R"
    prism("RW_Endplate_" + s, [(-2.25, 0.34), (-2.25, 0.86), (-2.40, 1.02), (-2.78, 1.02), (-2.78, 0.34)],
          "Y", side * 0.51, 0.022, LIV)
strut("RW_Pylon", (-2.42, 0.0, 0.42), (-2.55, 0.0, 0.80), 0.025, CAR, segs=4)
box("TailLight", (-2.60, 0.0, 0.31), (0.03, 0.14, 0.07), "TailLight")

# ---------------------------------------------------------------- MJP lettering
YEL = "Number"
# shark fin, both sides (reads front-to-back on each side)
text("MJP_Fin_L", "MJP", (-1.84, 0.0135, 0.87), 0.16, rot("Z", 180) @ rot("X", 90), YEL)
text("MJP_Fin_R", "MJP", (-1.84, -0.0135, 0.87), 0.16, rot("X", 90), YEL)
# nose top, readable from the front
slope = math.degrees(math.atan((0.47 - 0.37) / (2.60 - 2.00)))
text("MJP_Nose", "MJP", (2.30, 0.0, 0.432), 0.095, rot("Y", slope) @ rot("Z", 90), YEL)
# rear wing endplates
text("MJP_RW_L", "MJP", (-2.52, 0.523, 0.62), 0.14, rot("Z", 180) @ rot("X", 90), YEL)
text("MJP_RW_R", "MJP", (-2.52, -0.523, 0.62), 0.14, rot("X", 90), YEL)

# ---------------------------------------------------------------- suspension + wheels
WHEELS = {
    "FL": (1.80, 0.80, 0.30, "Orb_Green"),
    "FR": (1.80, -0.80, 0.30, "Orb_Blue"),
    "RL": (-1.75, 0.80, 0.38, "Orb_Red"),
    "RR": (-1.75, -0.80, 0.38, "Orb_Yellow"),
}
R = 0.36
for key, (x, y, w, orb_mat) in WHEELS.items():
    side = 1 if y > 0 else -1
    bm = bmesh.new()
    layers = [(R, w, 0), (0.30, w + 0.006, 1), (0.24, w + 0.012, 2)]  # tyre, band, rim
    for r, depth, mi in layers:
        res = bmesh.ops.create_cone(bm, cap_ends=True, segments=14, radius1=r, radius2=r, depth=depth)
        for f in {f for v in res["verts"] for f in v.link_faces}:
            f.material_index = mi
    bmesh.ops.rotate(bm, matrix=rot("X", 90), verts=bm.verts)
    hub = bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=0.075)
    bmesh.ops.translate(bm, vec=(0, side * (w / 2 + 0.02), 0), verts=hub["verts"])
    for f in {f for v in hub["verts"] for f in v.link_faces}:
        f.material_index = 3
    ob = new_obj("Wheel_" + key, bm, ["Tyre", "Band", "Rim", orb_mat])
    ob.location = (x, y, R)

    # wishbones: two arms top and bottom, plus a push rod
    inner_x = 0.25 if x > 0 else 0.25
    wy = y - side * (w / 2 + 0.03)
    bx = 0.40 if x > 0 else 0.35
    for z_in, z_out in ((0.48, 0.48), (0.22, 0.26)):
        for dx in (bx, -bx):
            strut("Arm_%s_%d_%d" % (key, int(z_in * 100), dx > 0),
                  (x + dx * (1 if x > 0 else 0.8), side * inner_x, z_in), (x, wy, z_out), 0.016, CAR, segs=4)
    strut("Pushrod_" + key, (x, wy, 0.24), (x - 0.15, side * 0.22, 0.58), 0.014, CAR, segs=4)

CAR_OBJECTS = list(col.objects)

# ---------------------------------------------------------------- Florida palm
# One low-poly palm, exported beside the car as its own root ("Palm").
# The web viewer clones it to line the track.
PALM_H = 5.2  # trunk height in metres
bm = bmesh.new()
rings = []
SEG = 8
for i in range(SEG + 1):
    t = i / SEG
    cx, cz = 0.55 * t * t, PALM_H * t          # trunk leans as it rises
    r = 0.24 + (0.13 - 0.24) * t
    rings.append([bm.verts.new((cx + r * math.cos(a), r * math.sin(a), cz))
                  for a in (k * math.tau / 6 for k in range(6))])
for i, (a, b) in enumerate(zip(rings, rings[1:])):
    for k in range(6):
        f = bm.faces.new((a[k], a[(k + 1) % 6], b[(k + 1) % 6], b[k]))
        f.material_index = i % 2                 # banded bark
bm.faces.new(list(reversed(rings[0])))
bm.faces.new(rings[-1])
top = Vector((0.55, 0.0, PALM_H))
FRONDS = 9
for k in range(FRONDS):
    ang = k * math.tau / FRONDS + 0.25 * math.sin(k * 2.7)
    length = 2.3 + 0.35 * math.sin(k * 1.9)
    lift = 1.1 + 0.3 * math.cos(k * 1.3)
    d = Vector((math.cos(ang), math.sin(ang), 0))
    perp = Vector((-d.y, d.x, 0))
    rows = []
    for j in range(6):
        t = j / 5
        w = 0.46 * math.sin(math.pi * min(1.0, 0.15 + t * 0.95)) + 0.015
        c = top + d * (length * t) + Vector((0, 0, lift * t - 2.0 * t * t))
        fold = Vector((0, 0, -0.35 * w))           # V-shaped leaf
        rows.append((bm.verts.new(c + perp * w + fold), bm.verts.new(c), bm.verts.new(c - perp * w + fold)))
    for (l0, c0, r0), (l1, c1, r1) in zip(rows, rows[1:]):
        for quad in ((l0, c0, c1, l1), (c0, r0, r1, c1)):
            f = bm.faces.new(quad)
            f.material_index = 2 + (k % 2)
for k in range(3):
    a = k * math.tau / 3 + 0.4
    res = bmesh.ops.create_uvsphere(bm, u_segments=6, v_segments=4, radius=0.12)
    bmesh.ops.translate(bm, vec=top + Vector((0.2 * math.cos(a), 0.2 * math.sin(a), -0.22)), verts=res["verts"])
    for f in {f for v in res["verts"] for f in v.link_faces}:
        f.material_index = 4
bmesh.ops.recalc_face_normals(bm, faces=[f for f in bm.faces if f.material_index in (0, 1, 4)])
palm = new_obj("Palm_Mesh", bm, ["Trunk", "TrunkDark", "Frond", "FrondDark", "Coconut"])
palm_root = bpy.data.objects.new("Palm", None)
col.objects.link(palm_root)
palm.parent = palm_root
palm_root.location = (0.0, 7.0, 0.0)  # beside the car in Blender; the web viewer places its own copies

# ---------------------------------------------------------------- tidy + export
for ob in col.objects:
    if ob.type == "MESH":
        for p in ob.data.polygons:
            p.use_smooth = False

# the car under one root ("MJP-01"); wheels stay separate nodes so the web viewer can spin them
root = bpy.data.objects.new("MJP-01", None)
col.objects.link(root)
for ob in CAR_OBJECTS:
    ob.parent = root

os.makedirs(os.path.dirname(GLB), exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=GLB, export_format="GLB", export_yup=True, export_apply=True,
    export_materials="EXPORT", export_cameras=False, export_lights=False,
)
bpy.ops.wm.save_as_mainfile(filepath=BLEND, compress=True)
print("WROTE", GLB, os.path.getsize(GLB), "bytes")
tris = 0
for o in col.objects:
    if o.type == "MESH":
        o.data.calc_loop_triangles()
        tris += len(o.data.loop_triangles)
print("TRIS", tris)

# ---------------------------------------------------------------- previews
if PREVIEW_DIR:
    os.makedirs(PREVIEW_DIR, exist_ok=True)
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "MATERIAL"
    scene.display.shading.show_cavity = False
    scene.render.resolution_x, scene.render.resolution_y = 1200, 700
    scene.world = bpy.data.worlds.new("W")
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    col.objects.link(cam)
    scene.camera = cam
    cam.data.lens = 50
    target = Vector((0.1, 0, 0.45))
    views = {
        "three_quarter": (5.5, 4.6, 2.6), "side": (0.1, 11.0, 0.9), "front": (7.5, 0.0, 1.4),
        "top": (0.1, 0.01, 9.5), "rear": (-6.5, -3.5, 2.6),
    }
    for vname, pos in views.items():
        cam.location = pos
        cam.rotation_euler = (target - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(PREVIEW_DIR, vname + ".png")
        bpy.ops.render.render(write_still=True)
    print("PREVIEWS", PREVIEW_DIR)
