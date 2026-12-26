"""The light in her room: the sun through a window on the wall, and the shade of leaves that stand outside it.

python room.py SCANS OUT   writes OUT/patch.webp and OUT/leaves.webp. SCANS holds Poly Haven's pachira_aquatica_01 (CC0).

Both pictures are white and only as solid as the light or the shade is strong, so the app can give the light and the
shade the two colours of any chapter. They show a wall 1 wide and 1.2 high whose lower fifth is the table, looked at
the way grow.py looks at a plant: straight on, from 9 degrees above. The sun stands where it stands there too, to the
right at 52 degrees and 30 degrees high, so the shade of every plant falls the same way as the light.
"""
import bpy, math, os, sys
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image
SCANS, OUT = sys.argv[1:3]
W, H, SAMPLES, TILT, MIDDLE = 800, 960, 16, math.radians(9), .36
# The wall in the shade still has this much of the light of the wall in the sun. The same in layers.py.
DIM = .28
AZ, EL = math.radians(52), math.radians(30); sunward = Vector((math.sin(AZ) * math.cos(EL), -math.cos(AZ) * math.cos(EL), math.sin(EL)))
# The window: from where to where its light falls on the wall, how high its upper right corner is and how high it is, and its bars.
LEFT, RIGHT, TOP, HIGH, BAR, ACROSS, UPRIGHT = -.46, .46, .90, .76, .035, (.26, .62), (.56,)
# The plants outside: how tall the group of four is, where its shade falls on the wall, and how far away it stands. Farther is softer.
TALL, AT, AWAY = 1.5, (-.36, .64), 2.2

def scene(what):
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene
    me = bpy.data.meshes.new("room"); me.from_pydata([(-6, -6, 0), (6, -6, 0), (6, 0, 0), (-6, 0, 0), (-6, 0, 6), (6, 0, 6)], [], [(0, 1, 2, 3), (3, 2, 5, 4)]); s.collection.objects.link(bpy.data.objects.new("room", me))
    # Plaster: nothing shines, and the wall is not perfectly even.
    mat = bpy.data.materials.new("plaster"); mat.use_nodes = True; n, l = mat.node_tree.nodes, mat.node_tree.links; b = n["Principled BSDF"]; b.inputs["Roughness"].default_value = 1; b.inputs["Specular IOR Level"].default_value = 0; b.inputs["Base Color"].default_value = (.8, .8, .8, 1); me.materials.append(mat)
    g = n.new("ShaderNodeNewGeometry"); grain = n.new("ShaderNodeTexNoise"); grain.inputs["Scale"].default_value = 24; grain.inputs["Detail"].default_value = 8; l.new(g.outputs["Position"], grain.inputs["Vector"]); bump = n.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = .22; bump.inputs["Distance"].default_value = .006; l.new(grain.outputs[0], bump.inputs["Height"]); l.new(bump.outputs[0], b.inputs["Normal"])
    sun = bpy.data.lights.new("sun", "SUN"); sun.energy = 3; sun.angle = math.radians(1); o = bpy.data.objects.new("sun", sun); o.rotation_euler = sunward.to_track_quat("Z", "Y").to_euler(); s.collection.objects.link(o)
    if what == "patch":
        # Everything around the window and its bars keeps the sun off. Each piece is given by where its shade falls on the wall.
        side = 1.1; slope = sunward.z / sunward.x; top = lambda x: TOP + slope * (x - RIGHT)
        def through(x, z): k = (side - x) / sunward.x; return Vector((side, sunward.y * k, z + sunward.z * k))
        def strip(xa, xb, low, high):
            m = bpy.data.meshes.new("p"); m.from_pydata([through(*c) for c in ((xa, top(xa) + low), (xb, top(xb) + low), (xb, top(xb) + high), (xa, top(xa) + high))], [], [(0, 1, 2, 3)]); o = bpy.data.objects.new("p", m); s.collection.objects.link(o); o.visible_camera = False
        strip(-9, LEFT, -9, 9); strip(RIGHT, 9, -9, 9); strip(LEFT - .1, RIGHT + .1, 0, 9); strip(LEFT - .1, RIGHT + .1, -9, -HIGH)
        for at in ACROSS: strip(LEFT - .1, RIGHT + .1, -HIGH * at - BAR / 2, -HIGH * at + BAR / 2)
        for at in UPRIGHT: x = LEFT + (RIGHT - LEFT) * at; strip(x - BAR / 2, x + BAR / 2, -9, 9)
    else:
        before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f"{SCANS}/pachira_aquatica_01/pachira_aquatica_01.gltf"); trees = [o for o in set(bpy.data.objects) - before if o.type == "MESH"]
        for o in trees: o.data.transform(o.matrix_world); o.parent = None; o.matrix_world = Matrix()
        p = [v.co for o in trees for v in o.data.vertices]; lo, hi = (Vector([f(c[i] for c in p) for i in range(3)]) for f in (min, max)); k = TALL / (hi.z - lo.z)
        for o in trees: o.data.transform(Matrix.Scale(k, 4) @ Matrix.Translation(-(lo + hi) / 2)); o.location = Vector((AT[0], 0, AT[1])) + sunward * AWAY; o.visible_camera = False
    s.render.engine = "CYCLES"; s.cycles.samples = SAMPLES; s.cycles.use_denoising = True; s.cycles.max_bounces = 0; s.cycles.transparent_max_bounces = 24
    s.render.resolution_x, s.render.resolution_y = W, H; s.view_settings.view_transform = "Raw"; s.render.image_settings.color_mode = "BW"; s.render.image_settings.color_depth = "16"
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); s.collection.objects.link(cam); s.camera = cam; cam.data.type = "ORTHO"; cam.data.ortho_scale = max(1, H / W)
    cam.location = Vector((0, 0, MIDDLE)) + Vector((0, -math.cos(TILT), math.sin(TILT))) * 4; cam.rotation_euler = (math.pi / 2 - TILT, 0, 0)
    s.render.filepath = f"{OUT}/{what}.png"; bpy.ops.render.render(write_still=True)
    a = np.asarray(Image.open(f"{OUT}/{what}.png")).astype(np.float32); os.remove(f"{OUT}/{what}.png"); return a[..., 0] if a.ndim == 3 else a

def tone(v): return (np.power(DIM + (1 - DIM) * np.clip(v, 0, 1), 1 / 2.2) - DIM ** (1 / 2.2)) / (1 - DIM ** (1 / 2.2))
def mask(strength, name, q=70):
    a = (np.clip(strength, 0, 1) * 255 + .5).astype(np.uint8); im = np.full(a.shape + (4,), 255, np.uint8); im[..., 3] = a; Image.fromarray(im, "RGBA").save(f"{OUT}/{name}.webp", quality=q, alpha_quality=q, method=6)

os.makedirs(OUT, exist_ok=True)
# Where the wall meets the table in the picture. The table takes the sun a little less than the wall does.
line = round((.5 + MIDDLE * math.cos(TILT) / (H / W)) * H)
def even(a):
    lit = np.percentile(a[:line], 99); a = a / lit; a[line:] /= max(np.percentile(a[line:], 99), 1e-3); return a
mask(tone(even(scene("patch"))), "patch")
shade = 1 - tone(even(scene("leaves")) / .97)
# On a screen wider than a phone the shade would end at the edge of its picture, so there it fades out.
x = np.arange(W); edge = np.clip(np.minimum(x, W - 1 - x) / (W * .1), 0, 1); mask(shade * (edge * edge * (3 - 2 * edge))[None], "leaves")
