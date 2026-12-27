"""Takes scanned plants apart leaf by leaf and photographs how each one grows.

Run with Blender's own Python module: python grow.py MODELS OUT KIND [height] [samples] [stages,...]
MODELS holds Poly Haven's scans as MODELS/<name>/<name>.gltf. Writes OUT/KIND/s-<n>.png, the plant with its
first n leaves, OUT/KIND/m-<n>.png, only the part that is new, and OUT/KIND/w-<n>.png, the wall and the table
behind it with its shadow on them. layers.py turns those into what is shipped. A stage of -1 photographs nothing
and only writes OUT/KIND/plant.json.

The plant stands on a table in front of a wall, in the sun that room.py lets through the window: from the right,
52 degrees round and 30 degrees high. So a plant and the light of the room it is shown in belong together.
"""
import bpy  # first: it brings bmesh and mathutils
import bmesh, json, math, os, sys
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree

MODELS, OUT, KIND = sys.argv[1:4]
H = int(sys.argv[4]) if len(sys.argv) > 4 else 800
SAMPLES = int(sys.argv[5]) if len(sys.argv) > 5 else 48
ONLY = [int(n) for n in sys.argv[6].split(",")] if len(sys.argv) > 6 else None
SHAPE = .86  # width of a picture to its height

# pot: (scan, height it is scaled to); body: (scan, words in the names of its meshes, scale, sideways, depth, turn)
KINDS = {
    "heart": dict(own="potted_plant_02", leaves="leaves", units=20, turn=25, stalks=True, black=True, swap=True, smaller=.8),
    "shrub": dict(own="potted_plant_01", leaves="leaves", stem="stem", units=24, black=True),
    "zebra": dict(own="potted_plant_04", leaves="_04_plant", units=17, bright=1.05, core=True, smaller=.84),
    "money": dict(pot=("potted_plant_02", ("_pot", "_dirt")), pot_size=.27, grown=.42, body=[("pachira_aquatica_01", "k_a", 0, 0, 0), ("pachira_aquatica_01", "s_a", 0, 0, 0)], leaves="leaves", stem="bark", units=13),
    "periwinkle": dict(pot=("potted_plant_01", ("_pot", "_pebbles")), pot_size=.34, grown=.52, body=[("periwinkle_plant", f"_{n}_", x, y, t) for n, x, y, t in (("01", 0, 0, 0), ("02", -.05, -.03, 70), ("03", .05, -.05, 150), ("04", 0, -.08, 220))], leaves="periwinkle", units=22, twigs=True, greener=True, bare=True, black=True),
    "anthurium": dict(pot=("potted_plant_04", ("_pot", "_dirt", "_ground")), pot_size=.52, grown=.66, body=[("anthurium_botany_01", "_01_a", 0, 0, 0), ("anthurium_botany_01", "_01_c", 0, 0, 65)], leaves="anthurium", units=15),
}
K = KINDS[KIND]

def load(name):
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f"{MODELS}/{name}/{name}.gltf")
    meshes = [o for o in set(bpy.data.objects) - before if o.type == "MESH"]
    for o in meshes: o.data.transform(o.matrix_world); o.parent = None; o.matrix_world = Matrix()
    return meshes
def span(meshes):
    p = [v.co for o in meshes for v in o.data.vertices]
    return Vector([min(c[i] for c in p) for i in range(3)]), Vector([max(c[i] for c in p) for i in range(3)])

bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene
if "own" in K:
    every = load(K["own"]); leafy = [o for o in every if K["leaves"] in o.name]; stems = [o for o in every if K.get("stem") and K["stem"] in o.name]
    pot = [o for o in every if o not in leafy and o not in stems]
else:
    name, words = K["pot"]; every = load(name); pot = [o for o in every if any(w in o.name for w in words)]
    for o in every:
        if o not in pot: bpy.data.objects.remove(o)
    lo, hi = span(pot); size = 1 / (hi.z - lo.z)
    for o in pot: o.data.transform(Matrix.Scale(size * K.get("pot_size", .42), 4) @ Matrix.Translation((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z)))
    soil = [o for o in pot if "dirt" in o.name or "ground" in o.name]; level = span(soil)[1].z - .012 if soil else K.get("pot_size", .42) * .72
    leafy, stems, fit = [], [], 0
    foot = {}
    for scan, word, x, y, turn in K["body"]:
        got = load(scan); mine = [o for o in got if f"{o.name.split(chr(46))[0]}_".find(word + "_" if word[-1] != "_" else word) >= 0]
        for o in got:
            if o not in mine: bpy.data.objects.remove(o)
        lo, hi = span([o for o in mine if K.get("stem", "~") in o.name] or mine); low = [v.co for o in mine for v in o.data.vertices if v.co.z < lo.z + .03]
        cx, cy = sum(c.x for c in low) / len(low), sum(c.y for c in low) / len(low); fit = fit or K["grown"] / (span(mine)[1].z - lo.z)
        # A trunk and its crown are one plant, so the crown takes the place found for the trunk.
        cx, cy, base = foot.setdefault(scan, (cx, cy, lo.z)) if K.get("stem") else (cx, cy, lo.z)
        for o in mine:
            o.data.transform(Matrix.Translation((x, y, level)) @ Matrix.Rotation(math.radians(turn), 4, "Z") @ Matrix.Scale(fit, 4) @ Matrix.Translation((-cx, -cy, -base)))
            (stems if K.get("stem") and K["stem"] in o.name else leafy).append(o)

if K.get("greener"):  # the scan caught some leaves turning yellow
    import numpy as np
    for img in bpy.data.images:
        if f"{K['leaves']}_plant_diff" not in (img.name + img.filepath).lower(): continue
        px = np.array(img.pixels[:], dtype=np.float32).reshape(-1, 4); r_, g_, b_ = px[:, 0].copy(), px[:, 1].copy(), px[:, 2].copy()
        old = np.clip((np.minimum(r_, g_) - b_) * 4, 0, 1) * np.clip((r_ - g_ * .8) * 6, 0, 1) * (g_ > .25) * (g_ > r_ * .62)
        px[:, 0] = r_ * (1 - old) + g_ * .42 * old; px[:, 1] = g_ * (1 - old) + g_ * .72 * old; px[:, 2] = b_ * (1 - old) + g_ * .2 * old
        img.pixels = px.ravel().tolist(); img.update(); break
for m in bpy.data.materials:
    if not m.use_nodes: continue
    b = m.node_tree.nodes.get("Principled BSDF")
    if not b: continue
    if any(m.name in [x.name for x in o.data.materials] for o in leafy):
        # Light passes through a leaf, which is most of what makes it look alive.
        n, l = m.node_tree.nodes, m.node_tree.links; src = b.inputs["Base Color"].links[0].from_socket if b.inputs["Base Color"].links else None
        if src:
            hsv = n.new("ShaderNodeHueSaturation"); hsv.inputs["Value"].default_value = K.get("bright", 1.0); hsv.inputs["Saturation"].default_value = 1.18
            l.new(src, hsv.inputs["Color"]); l.new(hsv.outputs[0], b.inputs["Base Color"])
            t = n.new("ShaderNodeBsdfTranslucent"); l.new(hsv.outputs[0], t.inputs[0]); mx = n.new("ShaderNodeMixShader"); mx.inputs[0].default_value = .3
            clear = n.new("ShaderNodeBsdfTransparent"); cut = n.new("ShaderNodeMixShader"); out = n["Material Output"] if "Material Output" in n else next(x for x in n if x.type == "OUTPUT_MATERIAL")
            alpha = b.inputs["Alpha"].links[0].from_socket if b.inputs["Alpha"].links else None
            if K.get("black"):  # the scan's picture ends in black, just inside the edge of the mesh
                bw = n.new("ShaderNodeSeparateColor"); bw.mode = "HSV"; l.new(src, bw.inputs[0]); alpha = bw.outputs[2]
            elif alpha: l.remove(b.inputs["Alpha"].links[0]); b.inputs["Alpha"].default_value = 1
            l.new(b.outputs[0], mx.inputs[1]); l.new(t.outputs[0], mx.inputs[2])
            if alpha:
                edge = n.new("ShaderNodeMapRange"); edge.inputs[1].default_value, edge.inputs[2].default_value = (.012, .05) if K.get("black") else (.55, .9); l.new(alpha, edge.inputs[0]); alpha = edge.outputs[0]
                l.new(alpha, cut.inputs[0]); l.new(clear.outputs[0], cut.inputs[1]); l.new(mx.outputs[0], cut.inputs[2]); l.new(cut.outputs[0], out.inputs[0])
            else: l.new(mx.outputs[0], out.inputs[0])

# Every loose piece of the leaf meshes, then pieces joined into as many leaves as the plant is to have.
pieces, held = [], {}
for o in leafy:
    bm = bmesh.new(); bm.from_mesh(o.data); weld = {}; group = {}
    key = lambda v: (round(v.co.x, 5), round(v.co.y, 5), round(v.co.z, 5))
    for v in bm.verts: weld.setdefault(key(v), []).append(v)
    seen = set()
    for v in bm.verts:
        if v in seen: continue
        stack, own = [v], []; seen.add(v)
        while stack:
            a = stack.pop(); own.append(a.index)
            for b in [e.other_vert(a) for e in a.link_edges] + weld[key(a)]:
                if b not in seen: seen.add(b); stack.append(b)
        pieces.append((o, own, [o.data.vertices[i].co.copy() for i in own]))
    bm.free()
def middle(c): return sum(c, Vector()) / len(c)
if K.get("bare"):  # its own blossoms go, because on her plant a flower means something remarkable
    def pink(o, own):
        uv = o.data.uv_layers.active.data; own = set(own); at = [uv[l.index].uv for l in o.data.loops if l.vertex_index in own]
        r, g, b = np.mean([px[int(p.y % 1 * (high - 1)) * wide + int(p.x % 1 * (wide - 1)), :3] for p in at], axis=0); return r > .25 and r > g * 1.4 and b > g
    wide, high = next(i for i in bpy.data.images if "diff" in (i.name + i.filepath) and K["leaves"] in (i.name + i.filepath)).size
    pieces = [p for p in pieces if not pink(p[0], p[1])]
if K.get("core"):  # the middle of the scan that no camera was meant to see
    pieces.remove(max(pieces, key=lambda p: len(p[1])))
if K.get("twigs"):  # bare wood belongs to the stem, not to a leaf
    def reach(p): return max(c.z for c in p[2]) - min(c.z for c in p[2])
    wood = [p for p in pieces if reach(p) > .07]; pieces = [p for p in pieces if p not in wood]
    tree = KDTree(sum(len(p[2]) for p in wood)); [tree.insert(c, i) for i, p in enumerate(wood) for c in p[2]]; tree.balance()
    for o, own, pts in pieces:  # each leaf belongs to the twig it is closest to
        twig = min((tree.find(c)[1:] for c in pts), key=lambda f: f[1])[0]; at = held[o.name, own[0]] = [(twig, sum(c.z for c in pts) / len(pts))]
        while True:  # and a twig that starts in the air brings the branch it grows from
            start = min(wood[twig][2], key=lambda c: c.z); below = [i for i, q in enumerate(wood) if min(c.z for c in q[2]) < start.z - .005]
            if start.z < level + .02 or not below: break
            twig = min(below, key=lambda i: min((c - start).length for c in wood[i][2])); at.append((twig, start.z + .01))
    for i, (o, own, _) in enumerate(wood):
        keep = set(own); c = o.copy(); c.data = o.data.copy(); s.collection.objects.link(c); bm = bmesh.new(); bm.from_mesh(c.data); bm.verts.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.index not in keep], context="VERTS"); bm.to_mesh(c.data); bm.free(); c["twig"] = i; stems.append(c)
units = [dict(parts=[(o, own)], pts=pts[::max(1, len(pts) // 60)]) for o, own, pts in pieces]
def far(a, b): return min((p - q).length for p in a["pts"][::3] for q in b["pts"][::3]) + .35 * (middle(a["pts"]) - middle(b["pts"])).length
def size(u): lo = [min(p[i] for p in u["pts"]) for i in range(3)]; hi = [max(p[i] for p in u["pts"]) for i in range(3)]; return (Vector(hi) - Vector(lo)).length
if K.get("stalks"):  # first each stalk finds the one leaf at its upper end
    def broad(u):
        c = middle(u["pts"]); d = max((p - c for p in u["pts"]), key=lambda v: v.length).normalized()
        return max((p - c - d * (p - c).dot(d)).length for p in u["pts"]) / size(u)
    blades = sorted(units, key=broad)[len(units) // 2:]; stalks = [u for u in units if u not in blades]
    for u in stalks:
        free = [b for b in blades if not b.get("held")] or blades
        b = min(free, key=lambda b: min((p - q).length for p in u["pts"] for q in b["pts"])); b["held"] = True; b["parts"] += u["parts"]; b["pts"] += u["pts"]
    units = blades
while len(units) > K["units"]:
    u = min(units, key=lambda u: size(u) * len(u["pts"]) ** .2); rest = [v for v in units if v is not u]; v = min(rest, key=lambda v: far(u, v) * (1 + size(v)))
    v["parts"] += u["parts"]; v["pts"] += u["pts"]; units = rest
print("UNITS", KIND, len(pieces), "->", len(units))

if K.get("smaller"):  # the scan's own pot is heavy for a plant of this height
    a, b = span(pot); rim = Matrix.Translation(((a.x + b.x) / 2, (a.y + b.y) / 2, b.z))
    for o in pot: o.data.transform(rim @ Matrix.Scale(K["smaller"], 4) @ rim.inverted())
lo, hi = span(pot + leafy + stems); top = hi.z
centre = span(pot); axis = Vector(((centre[0].x + centre[1].x) / 2, (centre[0].y + centre[1].y) / 2, 0))
view = Matrix.Rotation(math.radians(K.get("turn", 0)), 4, "Z") @ Matrix.Translation(-axis)
for o in pot + leafy + stems: o.data.transform(view)
for u in units: u["pts"] = [view @ p for p in u["pts"]]
# Low leaves come first and the sides take turns, so the plant is balanced at every size.
units.sort(key=lambda u: middle(u["pts"]).z); order, side = [], 1
while units:
    near = units[:4]; pick = max(near, key=lambda u: side * middle(u["pts"]).x); order.append(pick); units.remove(pick); side = -side

leaves, carries = [], []
if K.get("swap"): order[0], order[1] = order[1], order[0]  # the very first leaf has to be one she can see
for i, u in enumerate(order):
    made = []; carries.append([t for o, own in u["parts"] if held for t in held[o.name, own[0]]])
    for o in {o.name for o, _ in u["parts"]}:
        src = bpy.data.objects[o]; keep = {i for q, own in u["parts"] if q.name == o for i in own}
        c = src.copy(); c.data = src.data.copy(); s.collection.objects.link(c); bm = bmesh.new(); bm.from_mesh(c.data); bm.verts.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.index not in keep], context="VERTS"); bm.to_mesh(c.data); bm.free(); made.append(c)
    leaves.append(made)
for o in leafy: bpy.data.objects.remove(o)

everything = pot + stems + [o for made in leaves for o in made]
lo, hi = span(everything); tall = hi.z - lo.z; tilt = math.radians(9)
s.render.engine = "CYCLES"; s.cycles.samples = SAMPLES; s.cycles.use_denoising = True; s.cycles.seed = 1; s.cycles.use_adaptive_sampling = True; s.cycles.adaptive_threshold = .05; s.cycles.adaptive_min_samples = 8; s.cycles.max_bounces = 5; s.cycles.transparent_max_bounces = 12; s.render.film_transparent = True; s.render.use_persistent_data = True
s.render.resolution_y = H; s.render.resolution_x = round(H * SHAPE); s.render.image_settings.color_mode = "RGBA"; 
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); s.collection.objects.link(cam); s.camera = cam; cam.data.type = "ORTHO"
wide = max(abs(lo.x), abs(hi.x)) * 2; frame = max(tall * 1.1, wide * 1.04 / SHAPE); cam.data.ortho_scale = frame if SHAPE < 1 else frame * SHAPE
mid = Vector((0, 0, lo.z - frame * .045 + frame / 2)); cam.location = mid + Vector((0, -math.cos(tilt), math.sin(tilt))) * 8 * tall; cam.rotation_euler = (math.pi / 2 - tilt, 0, 0); cam.data.clip_end = 100 * tall
world = bpy.data.worlds.new("w"); s.world = world; world.use_nodes = True; world.node_tree.nodes["Background"].inputs[1].default_value = 0
s.view_settings.view_transform = "AgX"; s.view_settings.look = "AgX - Medium High Contrast"
# The sun comes from the right through a window, as it does on every wall of the app (see room.py).
unit = tall / .56; az, el = math.radians(52), math.radians(30); sunward = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
sun = bpy.data.lights.new("sun", "SUN"); sun.energy = K.get("sun", 7.6); sun.angle = math.radians(1.2); sun.color = (1, .89, .74); sun = bpy.data.objects.new("sun", sun); sun.rotation_euler = sunward.to_track_quat("Z", "Y").to_euler(); s.collection.objects.link(sun)
softs = []
def lamp(at, power, size, colour):
    l = bpy.data.lights.new("l", "AREA"); l.energy = power * unit * unit; l.size = size * unit; l.color = colour; o = bpy.data.objects.new("l", l); s.collection.objects.link(o); softs.append(o)
    o.location = mid + Vector(at) * unit; o.rotation_euler = (mid - o.location).to_track_quat("-Z", "Y").to_euler()
lamp((.5, -2.4, 2.6), 78, 3.2, (.9, .95, 1)); lamp((-2.4, -1.9, .4), 30, 2.6, (.92, .95, 1)); lamp((.3, -3, -.1), 13, 3, (1, .96, .92))
# On the table the plant leaves only a soft shade. The hard shadow of the sun is a picture of its own, because it takes the colour of the wall.
bpy.ops.mesh.primitive_plane_add(size=40 * tall, location=(0, 0, lo.z)); ground = bpy.context.object; ground.is_shadow_catcher = True
own = bpy.data.collections.new("own"); s.collection.children.link(own)
for o in everything: own.objects.link(o)
sun.light_linking.receiver_collection = own

plain = bpy.data.materials.new("plain"); plain.use_nodes = True; plain.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (.8, .8, .8, 1); plain.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 1; plain.node_tree.nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value = 0
deep = max(.17 * unit, max(max(abs(v.co.x), abs(v.co.y)) for o in pot for v in o.data.vertices) + .05 * unit); far = 20 * tall
me = bpy.data.meshes.new("room"); me.from_pydata([(-far, -far, lo.z), (far, -far, lo.z), (far, deep, lo.z), (-far, deep, lo.z), (-far, deep, far), (far, deep, far)], [], [(0, 1, 2, 3), (3, 2, 5, 4)]); me.materials.append(plain); room = bpy.data.objects.new("room", me); s.collection.objects.link(room); own.objects.link(room); room.hide_render = True
WIDER = 1.6  # the picture of the shadow ends at the same right edge and is wider, because the shadow falls to the left

def shadow(path):
    """Where the plant keeps the sun off the wall and the table."""
    room.hide_render = False; ground.hide_render = True
    for o in everything: o.visible_camera = False; o.is_holdout = False
    for o in softs: o.hide_render = True
    old = (cam.location.copy(), cam.data.ortho_scale, s.render.resolution_x, s.render.resolution_y, s.cycles.samples, s.cycles.max_bounces, s.view_settings.view_transform, s.render.film_transparent)
    high = frame; across = frame * SHAPE; cam.location = cam.location - Vector((across * (WIDER - 1) / 2, 0, 0)); s.render.resolution_y = 300; s.render.resolution_x = round(300 * SHAPE * WIDER); cam.data.ortho_scale = max(high, across * WIDER)
    s.cycles.samples = 24; s.cycles.max_bounces = 0; s.cycles.use_denoising = True; s.view_settings.view_transform = "Raw"; s.render.film_transparent = False; s.render.filepath = path; bpy.ops.render.render(write_still=True)
    cam.location, cam.data.ortho_scale, s.render.resolution_x, s.render.resolution_y, s.cycles.samples, s.cycles.max_bounces, s.view_settings.view_transform, s.render.film_transparent = old
    room.hide_render = True; ground.hide_render = False
    for o in everything: o.visible_camera = True
    for o in softs: o.hide_render = False

def show(n, only_new):
    height = max([v.co.z for made in leaves[:n] for o in made for v in o.data.vertices], default=-1e9)
    for o in pot + stems: o.is_holdout = only_new
    ground.hide_render = only_new
    for i, made in enumerate(leaves):
        for o in made: o.hide_render = i >= n; o.is_holdout = only_new and i < n - 1
    for o in stems:  # a stem is only as tall as the leaves it carries
        o.hide_render = n == 0 or ("twig" in o and all(t != o["twig"] for c in carries[:n] for t, _ in c))
        old = o.modifiers.get("cut")
        if old: o.modifiers.remove(old)
        reach = max([middle([v.co for v in o2.data.vertices]).z for made in leaves[:n] for o2 in made], default=0)
        if "twig" in o: reach = max([z for c in carries[:n] for t, z in c if t == o["twig"]], default=0)
        if n and n < len(leaves):
            g = o.vertex_groups.get("up") or o.vertex_groups.new(name="up"); g.remove(range(len(o.data.vertices))); g.add([v.index for v in o.data.vertices if v.co.z < reach], 1, "REPLACE")
            m = o.modifiers.new("cut", "MASK"); m.vertex_group = "up"
where = f"{OUT}/{KIND}"; os.makedirs(where, exist_ok=True)
# How far down the photograph the wall meets the table, as a part of its height.
line = .5 - (deep * math.sin(tilt) + (lo.z - mid.z) * math.cos(tilt)) / frame
json.dump(dict(leaves=len(leaves), line=round(line, 4)), open(f"{where}/plant.json", "w"))
for n in range(len(leaves) + 1):
    if ONLY and n not in ONLY: continue
    show(n, False); s.cycles.samples = SAMPLES; s.cycles.use_denoising = True; s.render.filepath = f"{where}/s-{n:02d}.png"; bpy.ops.render.render(write_still=True)
    shadow(f"{where}/w-{n:02d}.png")
    if n: show(n, True); s.cycles.samples = 16; s.cycles.use_denoising = False; s.render.filepath = f"{where}/m-{n:02d}.png"; bpy.ops.render.render(write_still=True)
