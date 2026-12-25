"""Draws the leaves, flowers and pots of her plant as small pictures with a clear background.
Run with Blender's own Python module: python scene.py OUT [leaf|flower|pot|all] [size] [samples]"""
import bpy, math, sys, random, json, os
from mathutils import Vector, Matrix
OUT, WHAT = sys.argv[1], sys.argv[2]
SIZE = int(sys.argv[3]) if len(sys.argv) > 3 else 400
SAMPLES = int(sys.argv[4]) if len(sys.argv) > 4 else 64
ONLY = sys.argv[5].split(",") if len(sys.argv) > 5 else None
CH = {  # pot glaze, flower
 "plain": ("#CE7B5B", "#F47F9F"), "first_pages": ("#F2A884", "#B9A6FF"), "wonder": ("#F2B13C", "#7C7DF2"), "bloom": ("#2FA893", "#FF8468"),
 "aura": ("#CF6385", "#F7A9BF"), "horizon": ("#F0796D", "#7466E6"), "rise": ("#4C49CC", "#FF8078"), "momentum": ("#247F7C", "#EE7A66"),
 "rooted": ("#7C4469", "#E88796"), "flourish": ("#2A6F98", "#F49A64"), "evergreen": ("#2F6F60", "#E8AC45"),
}
def lin(h):
    c = [int(h[i:i+2], 16) / 255 for i in (1, 3, 5)]
    return tuple((x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4) for x in c)
def mixc(a, b, t): return tuple(x * (1 - t) + y * t for x, y in zip(a, b))

def reset(scale, w, h, key=430, sky=.55):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"; s.cycles.device = "CPU"; s.cycles.samples = SAMPLES; s.cycles.use_denoising = True
    s.cycles.use_adaptive_sampling = True; s.render.film_transparent = True
    s.render.resolution_x, s.render.resolution_y = w, h
    s.render.image_settings.file_format = "PNG"; s.render.image_settings.color_mode = "RGBA"
    s.view_settings.view_transform = "Standard"; s.view_settings.look = "None"
    s.render.use_persistent_data = True
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); s.collection.objects.link(cam)
    cam.data.type = "ORTHO"; cam.data.ortho_scale = scale; s.camera = cam
    w_ = bpy.data.worlds.new("w"); s.world = w_; w_.use_nodes = True
    w_.node_tree.nodes["Background"].inputs[0].default_value = (.86, .9, 1, 1); w_.node_tree.nodes["Background"].inputs[1].default_value = sky
    def area(name, at, power, size, color):
        l = bpy.data.lights.new(name, "AREA"); l.energy = power; l.size = size; l.color = color
        o = bpy.data.objects.new(name, l); s.collection.objects.link(o); o.location = at
        o.rotation_euler = (Vector((0, 0, 0)) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    area("key", (-3.2, -4.0, 4.6), key, 1.6, (1, .95, .86)); area("rim", (3.6, 2.6, 2.6), 190, 2, (1, .93, .84)); area("fill", (3.5, -4, .6), 50, 4, (.85, .9, 1))
    return s, cam
def look(cam, at, tilt=0):
    d = 12; cam.location = (at[0], at[1] - d * math.cos(tilt), at[2] + d * math.sin(tilt)); cam.rotation_euler = (math.pi / 2 - tilt, 0, 0)

def grid(name, nu, nv, f, color):
    verts, faces, cols = [], [], []
    for i in range(nu + 1):
        for j in range(nv + 1):
            u, v = i / nu, j / nv * 2 - 1
            verts.append(f(u, v)); cols.append(color(u, v))
    for i in range(nu):
        for j in range(nv):
            a = i * (nv + 1) + j; faces.append((a, a + 1, a + nv + 2, a + nv + 1))
    m = bpy.data.meshes.new(name); m.from_pydata(verts, [], faces); m.update()
    at = m.color_attributes.new("c", "FLOAT_COLOR", "POINT")
    for i, c in enumerate(cols): at.data[i].color = (*c, 1)
    for p in m.polygons: p.use_smooth = True
    o = bpy.data.objects.new(name, m); bpy.context.scene.collection.objects.link(o); return o

def skin(rough, translucent, coat=0, sheen=0):
    m = bpy.data.materials.new("m"); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links
    b = n["Principled BSDF"]; at = n.new("ShaderNodeVertexColor"); at.layer_name = "c"
    noise = n.new("ShaderNodeTexNoise"); noise.inputs["Scale"].default_value = 9; noise.inputs["Detail"].default_value = 6
    bump = n.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = .12; bump.inputs["Distance"].default_value = .02
    fine = n.new("ShaderNodeTexNoise"); fine.inputs["Scale"].default_value = 70; fine.inputs["Detail"].default_value = 4
    hsv = n.new("ShaderNodeHueSaturation"); ramp = n.new("ShaderNodeMapRange"); ramp.inputs[3].default_value = .82; ramp.inputs[4].default_value = 1.18
    l.new(noise.outputs["Fac"], ramp.inputs[0]); l.new(ramp.outputs[0], hsv.inputs["Value"]); l.new(at.outputs["Color"], hsv.inputs["Color"])
    l.new(hsv.outputs[0], b.inputs["Base Color"]); l.new(fine.outputs["Fac"], bump.inputs["Height"]); l.new(bump.outputs[0], b.inputs["Normal"])
    b.inputs["Roughness"].default_value = rough; b.inputs["Coat Weight"].default_value = coat; b.inputs["Coat Roughness"].default_value = .12; b.inputs["Sheen Weight"].default_value = sheen
    if translucent:
        t = n.new("ShaderNodeBsdfTranslucent"); mx = n.new("ShaderNodeMixShader"); mx.inputs[0].default_value = translucent
        g = n.new("ShaderNodeHueSaturation"); g.inputs["Value"].default_value = 1.7; g.inputs["Saturation"].default_value = 1.1
        l.new(hsv.outputs[0], g.inputs["Color"]); l.new(g.outputs[0], t.inputs[0])
        l.new(b.outputs[0], mx.inputs[1]); l.new(t.outputs[0], mx.inputs[2]); l.new(mx.outputs[0], n["Material Output"].inputs[0])
    return m

def leaf_mesh(variant):
    r = random.Random(variant * 7 + 3); phase = r.random() * 6; fold = .30 + .1 * variant; droop = (.34, .2)[variant]; wide = (.335, .30)[variant]
    dark, mid, vein = (("#1E6B41", "#3E9A56", "#A9D98C"), ("#3A8F4C", "#7BC069", "#CDEBA6"))[variant]
    dark, mid, vein = lin(dark), lin(mid), lin(vein)
    def half(u): return wide * (max(0, math.sin(math.pi * u ** .78)) ** .82) * (1 - .22 * u) + .006
    def veins(u, v):
        a = abs(v); rib = math.exp(-((v * half(u)) / (.0085 * (1.25 - u))) ** 2)
        s = (u - .30 * a ** 1.25 - .02 * math.sin(a * 3)) / .098; d = abs(s - round(s)) * .098
        return rib, math.exp(-(d / .0065) ** 2) * (1 - a ** 3) * (0 if u < .06 or u > .95 else 1) * (1 if 1 <= round(s) <= 9 else 0)
    def f(u, v):
        x = u; c = v * half(u) * (1 + .012 * math.sin(u * 46 + (1 if v > 0 else 0)))
        rib, side = veins(u, v); s = (u - .30 * abs(v)) / .098
        n = fold * abs(c) - droop * u * u + .1 * u - .013 * rib - .008 * side + .012 * math.cos(2 * math.pi * s) * -1 * (abs(v) * (1 - abs(v))) * 1.6 + .02 * math.sin(u * 13 + phase + (2 if v > 0 else 0)) * abs(v) ** 2
        return (x, c, n)
    def color(u, v):
        rib, side = veins(u, v); c = mixc(dark, mid, .25 + .55 * abs(v) ** 1.6 + .2 * u)
        return mixc(c, vein, min(1, .75 * rib + .38 * side))
    return f, color

def leaves():
    s, cam = reset(2.2, SIZE, SIZE); look(cam, (0, 0, 0)); mat = skin(.42, .28, .18)
    for variant in (0, 1):
        o = grid("leaf", 150, 72, *leaf_mesh(variant)); o.data.materials.append(mat)
        stalk = grid("stalk", 12, 10, lambda u, v: (-.03 + u * .16, .016 * math.cos(v * math.pi), .016 * math.sin(v * math.pi) - .012), lambda u, v: lin("#7DB765")); stalk.data.materials.append(mat); stalk.parent = o
        for k in range(-13, 2):
            deg = k * 15; name = f"{variant}{-deg:+04d}"
            if ONLY and name not in ONLY: continue
            th = math.radians(-deg); side = 1 if math.cos(th) >= 0 else -1  # picture angle; up is negative
            L = Vector((math.cos(th), 0, math.sin(th))); N = Vector((0, -1, 0)); C = N.cross(L)
            # Turned a little about its own length, upper face to the light, and tipped towards us.
            roll = math.radians((24, -14)[variant]) * side; N2 = (N * math.cos(roll) + C * math.sin(roll)); C2 = N2.cross(L)
            pitch = math.radians((16, -12)[variant]); L2 = L * math.cos(pitch) + N2 * math.sin(pitch); N3 = L2.cross(C2) 
            o.matrix_world = Matrix((( L2.x, C2.x, N3.x, 0), (L2.y, C2.y, N3.y, 0), (L2.z, C2.z, N3.z, 0), (0, 0, 0, 1)))
            s.render.filepath = f"{OUT}/leaf_{variant}_{-deg}.png"; bpy.ops.render.render(write_still=True)
        o.hide_render = True; stalk.hide_render = True

def flowers():
    for id, (_, petal) in CH.items():
        if ONLY and id not in ONLY: continue
        s, cam = reset(2.3, SIZE, SIZE, 330, .38); look(cam, (0, 0, 0)); mat = skin(.5, .3, 0, .25); base = lin(petal); deep = mixc(base, lin("#8E1F4D") if petal[1] in "FE" else lin("#2A1C7A"), .42); pale = mixc(base, (1, 1, 1), .35)
        root = bpy.data.objects.new("root", None); s.collection.objects.link(root)
        for k in range(5):
            r = random.Random(k + 5); ph = r.random() * 6
            def f(u, v, ph=ph):
                rr = .05 + .95 * u; w = .555 * (.06 + .94 * math.sin(math.pi / 2 * min(1, u / .62)) ** 1.35) * (1 if u < .62 else max(0, 1 - ((u - .62) / .38) ** 2.5) ** .5)
                notch = .035 * math.exp(-(v / .3) ** 2) * u ** 8
                y = v * w; n = .62 * u ** .6 - .52 * u ** 2 + .16 * abs(v) ** 2 * w - .018 * math.exp(-(y / .02) ** 2) * (1 - u) + (.035 * math.sin(v * 7 + ph) * u ** 3 + .006 * math.sin(v * 38) * u + .10 * v * u) * w / .555
                return (rr - notch * w / .555, y, n - .12)
            def color(u, v):
                c = mixc(deep, base, min(1, (u / .55) ** 1.4)); c = mixc(c, pale, .55 * max(0, u - .45) + .1 * abs(v)); return mixc(c, deep, .16 * (.5 + .5 * math.sin(v * 38)) * (1 - u))
            o = grid(f"p{k}", 70, 50, f, color); o.data.materials.append(mat); o.parent = root; o.rotation_euler = (0, 0, math.radians(90 + 72 * k + r.uniform(-4, 4))); o.location.z = .006 * k
        gold = bpy.data.materials.new("g"); gold.use_nodes = True; gold.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*lin("#FFC531"), 1); gold.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = .55
        eye = grid('eye', 6, 40, lambda u, v: (u * .16 * math.cos(v * math.pi), u * .16 * math.sin(v * math.pi), .02), lambda u, v: deep); eye.data.materials.append(mat); eye.parent = root
        for i in range(46):
            a = i * 2.39996; rr = .017 * math.sqrt(i) ; bpy.ops.mesh.primitive_uv_sphere_add(radius=.030, segments=12, ring_count=8, location=(rr * math.cos(a), rr * math.sin(a), .13 + .06 - rr * .45)); b = bpy.context.object; b.data.materials.append(gold); b.parent = root; bpy.ops.object.shade_smooth()
        root.rotation_euler = (math.radians(90 - 20), 0, math.radians(-16))
        s.render.filepath = f"{OUT}/flower_{id}.png"; bpy.ops.render.render(write_still=True)

def pots():
    for id, (glaze, _) in CH.items():
        if ONLY and id not in ONLY: continue
        s, cam = reset(3.4, SIZE, int(SIZE * .7), 330, .4); look(cam, (.12, 0, .66), math.radians(13))
        prof = [(0, 0), (.56, 0), (.62, .02), (.66, .07), (.78, .40), (.87, .80), (.92, 1.12), (.935, 1.30), (.975, 1.33), (.995, 1.38), (.99, 1.44), (.955, 1.475), (.905, 1.46), (.885, 1.40), (.87, 1.30), (.85, 1.2)]
        # A smooth line through the profile.
        pts = []
        for i in range(len(prof) - 1):
            p0, p1, p2, p3 = prof[max(0, i - 1)], prof[i], prof[i + 1], prof[min(len(prof) - 1, i + 2)]
            for q in range(6):
                t = q / 6; pts.append(tuple(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3) for a, b, c, d in zip(p0, p1, p2, p3)))
        pts.append(prof[-1]); n = len(pts) - 1; g = lin(glaze); hi = mixc(g, (1, 1, 1), .22)
        def f(u, v):
            r, z = pts[round(u * n)]; a = v * math.pi; r *= 1 + .004 * math.sin(z * 40) + .004 * math.sin(3 * a + z * 2); return (r * math.cos(a), r * math.sin(a), z)
        def color(u, v): r, z = pts[round(u * n)]; return mixc(g, hi, .15 + .5 * max(0, z - .9))
        o = grid("pot", n, 160, f, color); m = skin(.38, 0, .55); m.node_tree.nodes["Bump"].inputs["Strength"].default_value = .05; o.data.materials.append(m)
        rnd = random.Random(4)
        def soil(u, v): a = v * math.pi; r = u * .875; return (r * math.cos(a), r * math.sin(a), 1.30 + .07 * (1 - u * u) + .03 * math.sin(a * 5 + u * 9) * u + rnd.uniform(-.018, .018))
        e = grid("soil", 60, 160, soil, lambda u, v: mixc(lin("#3B271C"), lin("#6B4A35"), rnd.random() ** 2)); sm = skin(.95, 0); sm.node_tree.nodes["Bump"].inputs["Strength"].default_value = .9; sm.node_tree.nodes["Bump"].inputs["Distance"].default_value = .06; e.data.materials.append(sm)
        for i in range(170):
            a = rnd.uniform(0, 6.283); r = .84 * math.sqrt(rnd.random()); bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=rnd.uniform(.014, .036), location=(r * math.cos(a), r * math.sin(a), 1.35 + .05 * (1 - r))); c = bpy.context.object; c.scale = (1, rnd.uniform(.6, 1), rnd.uniform(.5, .9)); c.data.materials.append(sm)
            at = c.data.color_attributes.new("c", "FLOAT_COLOR", "POINT"); q = mixc(lin("#35221A"), lin("#7A573F"), rnd.random())
            for d in at.data: d.color = (*q, 1)
        bpy.ops.mesh.primitive_plane_add(size=30); bpy.context.object.is_shadow_catcher = True
        s.render.filepath = f"{OUT}/pot_{id}.png"; bpy.ops.render.render(write_still=True)
if WHAT in ("leaf", "all"): leaves()
if WHAT in ("flower", "all"): flowers()
if WHAT in ("pot", "all"): pots()
