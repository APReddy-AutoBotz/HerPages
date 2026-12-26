"""Cuts six real blossoms out of a scanned periwinkle (sadabahar) and photographs them side by side.

python blossom.py MODELS OUT.png   MODELS holds Poly Haven's scans as MODELS/<name>/<name>.gltf. layers.py cuts the row up.
"""
import bpy  # first: it brings bmesh and mathutils
import bmesh, math, sys
import numpy as np
from mathutils import Matrix, Vector

MODELS, OUT = sys.argv[1:3]
COUNT, GAP, SIZE = 6, 2.3, 360
bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene
bpy.ops.import_scene.gltf(filepath=f"{MODELS}/periwinkle_plant/periwinkle_plant.gltf")
image = next(i for i in bpy.data.images if "diff" in i.name + i.filepath); W, H = image.size
pixels = np.array(image.pixels[:], dtype=np.float32).reshape(H, W, 4)

# A blossom is a piece of the scan that hangs together and is pink.
found = []
for o in [o for o in s.objects if o.type == "MESH"]:
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.index_update(); same, seen = {}, set()
    place = lambda v: tuple(round(c, 5) for c in v.co)
    for v in bm.verts: same.setdefault(place(v), []).append(v)
    uv = bm.loops.layers.uv.active
    for v in bm.verts:
        if v in seen: continue
        todo, piece = [v], []; seen.add(v)
        while todo:
            a = todo.pop(); piece.append(a)
            for b in [e.other_vert(a) for e in a.link_edges] + same[place(a)]:
                if b not in seen: seen.add(b); todo.append(b)
        red, green, blue = np.mean([pixels[int(l[uv].uv.y % 1 * (H - 1)), int(l[uv].uv.x % 1 * (W - 1)), :3] for q in piece for l in q.link_loops] or [[0, 0, 0]], axis=0)
        if red > .25 and red > green * 1.4 and blue > green and len(piece) > 20: found.append((len(piece), o, {q.index for q in piece}))
    bm.free()
found.sort(key=lambda f: -f[0]); keep = []
for k, (_, o, own) in enumerate(found[:COUNT]):
    q = o.copy(); q.data = o.data.copy(); s.collection.objects.link(q); bm = bmesh.new(); bm.from_mesh(q.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.index not in own], context="VERTS")
    facing = sum((f.normal * f.calc_area() for f in bm.faces), Vector()).normalized(); bm.to_mesh(q.data); bm.free()
    points = [o.matrix_world @ v.co for v in q.data.vertices]; centre = sum(points, Vector()) / len(points); r = max((p - centre).length for p in points)
    turn = (o.matrix_world.to_3x3() @ facing).normalized().rotation_difference(Vector((-.18, -1, .28)).normalized()).to_matrix().to_4x4()
    q.data.transform(Matrix.Translation((k * GAP, 0, 0)) @ Matrix.Scale(1 / r, 4) @ turn @ Matrix.Translation(-centre) @ o.matrix_world); q.matrix_world = Matrix(); keep.append(q)
for o in list(s.objects):
    if o not in keep: bpy.data.objects.remove(o)

# The scan's picture is black around each petal. Black becomes clear.
for m in bpy.data.materials:
    n, l = m.node_tree.nodes, m.node_tree.links; b = n["Principled BSDF"]; src = b.inputs["Base Color"].links[0].from_socket
    hsv = n.new("ShaderNodeSeparateColor"); hsv.mode = "HSV"; l.new(src, hsv.inputs[0])
    edge = n.new("ShaderNodeMapRange"); edge.inputs[1].default_value = .02; edge.inputs[2].default_value = .1; l.new(hsv.outputs[2], edge.inputs[0]); l.new(edge.outputs[0], b.inputs["Alpha"])
s.render.engine = "CYCLES"; s.cycles.samples = 48; s.cycles.use_denoising = True; s.render.film_transparent = True; s.view_settings.view_transform = "Standard"
cam = bpy.data.objects.new("camera", bpy.data.cameras.new("camera")); s.collection.objects.link(cam); s.camera = cam
cam.data.type = "ORTHO"; cam.data.ortho_scale = GAP * COUNT; cam.location = (GAP * (COUNT - 1) / 2, -10, 0); cam.rotation_euler = (math.pi / 2, 0, 0)
s.render.resolution_x = SIZE * COUNT; s.render.resolution_y = SIZE
w = bpy.data.worlds.new("sky"); s.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (.95, .96, 1, 1); w.node_tree.nodes["Background"].inputs[1].default_value = .8
# The sun stands where it stands for every plant and for the room: to the right, 52 degrees round and 30 degrees high.
az, el = math.radians(52), math.radians(30); sunward = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
sun = bpy.data.lights.new("sun", "SUN"); sun.energy = 3; sun.angle = .3; sun.color = (1, .93, .84); o = bpy.data.objects.new("sun", sun); o.rotation_euler = sunward.to_track_quat("Z", "Y").to_euler(); s.collection.objects.link(o)
s.render.filepath = OUT; bpy.ops.render.render(write_still=True)
