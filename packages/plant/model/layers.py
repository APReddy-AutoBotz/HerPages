"""Turns the photographs from grow.py into what is shipped: a pot, and for each leaf only what it adds.

python layers.py IN OUT SHAPES.ts [kind,kind]
writes OUT/<kind>-<n>.webp (0 is the pot), OUT/<kind>.shade-<n>.webp, OUT/blossom-<n>.webp and SHAPES.ts.
Laid on top of each other in order, the pieces give the photograph again, shadows included. So a plant with any
number of leaves needs no more than a few small pictures, and a new leaf can open by itself.

The shade is where a plant with n leaves keeps the sun off the wall and the table behind it. It is white and only as
solid as the shade is deep, so that the app can give it the colour of the wall of any chapter.
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageFilter
src, out = sys.argv[1:3]
ORDER = ["shrub", "money", "anthurium", "periwinkle", "heart", "zebra"]
ONLY = sys.argv[4].split(",") if len(sys.argv) > 4 else ORDER
# The wall in the shade still has this much of the light of the wall in the sun. The same in room.py.
DIM = .28
def tone(v): return (np.power(DIM + (1 - DIM) * np.clip(v, 0, 1), 1 / 2.2) - DIM ** (1 / 2.2)) / (1 - DIM ** (1 / 2.2))
def mask(strength, path, q=72):
    a = (np.clip(strength, 0, 1) * 255 + .5).astype(np.uint8); im = np.full(a.shape + (4,), 255, np.uint8); im[..., 3] = a; Image.fromarray(im, "RGBA").save(path, quality=q, alpha_quality=q, method=6)
def shade(path, to):
    w = np.asarray(Image.open(path)).astype(np.float32); w = w[..., 0] if w.ndim == 3 else w
    mask(1 - tone(w / (np.percentile(w, 60) * .97)), to)

def read(path):
    a = np.asarray(Image.open(path).convert("RGBA"), dtype=np.float32) / 255; return a[..., :3], a[..., 3]
def soft(a, r): return np.asarray(Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), dtype=np.float32) / 255
def save(rgb, alpha, path, q=80):
    ys, xs = np.nonzero(alpha > .02); y0, y1, x0, x1 = max(0, ys.min() - 2), ys.max() + 3, max(0, xs.min() - 2), xs.max() + 3
    im = np.dstack([rgb, alpha])[y0:y1, x0:x1]; Image.fromarray((np.clip(im, 0, 1) * 255 + .5).astype(np.uint8), "RGBA").save(path, quality=q, method=6, alpha_quality=80)
    h, w = alpha.shape; return [round(float(v), 4) for v in (x0 / w, y0 / h, (x1 - x0) / w, (y1 - y0) / h)]
def grown(m, r): return np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(2 * r + 1))) > 127
def depths(m):
    """How many pixels every point lies inside the edge."""
    m = np.pad(m, 1); deep = m.astype(np.int32)
    for _ in range(80):
        inner = m.copy(); inner[1:] &= m[:-1]; inner[:-1] &= m[1:]; inner[:, 1:] &= m[:, :-1]; inner[:, :-1] &= m[:, 1:]
        if not inner.any(): break
        deep += inner; m = inner
    return deep[1:-1, 1:-1]
def places(seen, h):
    """Where the numbers go: well inside what can be seen of each leaf, and as far from each other as their leaves allow."""
    spots = []
    for m in seen:
        deep = depths(m); ys, xs = np.nonzero(deep >= max(1, min(6, deep.max() * .5))); pick = np.arange(0, len(xs), max(1, len(xs) // 400)); spots.append((np.stack([xs, ys], 1)[pick].astype(float), deep[ys, xs][pick]))
    at = np.array([p[np.argmax(d)] for p, d in spots]); near = h * .066
    for _ in range(40):
        for i, (p, d) in enumerate(spots):
            gap = np.sqrt(((p[:, None] - np.delete(at, i, 0)[None]) ** 2).sum(2)).min(1); at[i] = p[np.argmax(np.minimum(gap / near, 1) * 4 + d / d.max())]
    # And how far it is from there to the edge of the leaf: a drop of water on it may be that large.
    return at, [float(d[np.argmin(((p - a) ** 2).sum(1))]) for (p, d), a in zip(spots, at)]

os.makedirs(out, exist_ok=True); kinds = {}
if os.path.exists(f"{src}/blossom.png"):
    row = Image.open(f"{src}/blossom.png")
    for i in range(4):
        one = row.crop((i * 360, 0, i * 360 + 360, 360)); a = np.asarray(one, np.float32) / 255
        # A soft shadow under it, so that it rests on its leaf. It falls to the lower left, as every shadow in the room does.
        under = soft(np.roll(a[..., 3], (12, -9), (0, 1)), 9) * .5; al = a[..., 3] + under * (1 - a[..., 3])
        col = a[..., :3] * (a[..., 3] / np.maximum(al, 1e-3))[..., None]
        Image.fromarray((np.dstack([col, al]).clip(0, 1) * 255).astype(np.uint8), "RGBA").resize((200, 200), Image.LANCZOS).save(f"{out}/blossom-{i}.webp", quality=84, method=6)
for kind in ORDER:
    if kind not in ONLY or not os.path.exists(f"{src}/{kind}/plant.json"): print(kind, "is left out"); continue
    told = json.load(open(f"{src}/{kind}/plant.json")); count = told["leaves"]; rgb, a = read(f"{src}/{kind}/s-00.png"); h, w = a.shape
    solid = a > .97; rows = np.nonzero(solid.any(1))[0]; cols = np.nonzero(solid.any(0))[0]
    # The shadow on the ground must be gone before the picture ends.
    side = np.minimum(1, np.minimum(np.arange(w), w - 1 - np.arange(w)) / (w * .3)); fade = (side * side * (3 - 2 * side))[None] * np.minimum(1, (h - 1 - np.arange(h)) / (h * .035))[:, None]
    fade = np.where(solid, 1, fade); a = a * fade
    rim = rows[0]; above = (np.arange(h) < rim)[:, None]; soil = ((np.arange(h) >= rim - 2) & (np.arange(h) < rim + h * .045))[:, None]
    def stem(srgb, sa, m):
        """A stem grows with its leaves. It is what nothing older and no leaf explains."""
        need = np.clip(sa - (m + a * (1 - m)), 0, 1) * above; need = np.where(soft(need, 1.2) > .15, need, 0)
        # Where it comes out of the earth, the photograph is taken as it is.
        foot = grown((need[rim - 5:rim] > .5).any(0)[None].repeat(3, 0), round(w * .02))[1] if (need[rim - 5:rim] > .5).any(0).sum() > 4 else np.zeros(w, bool)
        return np.maximum(need, soft((foot[None] & (np.arange(h) < rim + h * .045)[:, None]).astype(np.float32), 3) * soil * sa)
    boxes = [save(rgb, a, f"{out}/{kind}-0.webp")]; pm = rgb * a[..., None]; masks = []; shade(f"{src}/{kind}/w-00.png", f"{out}/{kind}.shade-0.webp")
    for n in range(1, count + 1):
        srgb, sa = read(f"{src}/{kind}/s-{n:02d}.png"); sa = sa * np.where(sa > .97, 1, fade); _, m = read(f"{src}/{kind}/m-{n:02d}.png"); m = np.where(m < .04, 0, m); masks.append(m)
        m = np.where((a < .03) & above & (m > 0), sa, m)  # with nothing behind it, the edge of a leaf is the edge in the photograph
        m = np.maximum(m, stem(srgb, sa, m))
        want = srgb * sa[..., None]; lum = lambda c: c @ np.array([.3, .59, .11], np.float32)
        # Its shade on the pot and on older leaves. Edges say nothing about shade, so they take it from beside them.
        sure = ~grown(a < .97, 2) & ~grown(m > 0, 2); dark = np.where(sure, np.clip(1 - (lum(want) + .02) / (lum(pm) + .02), 0, .9), 0)
        near = soft(sure.astype(np.float32), 2); dark = np.where(near > .02, soft(dark, 2) / np.maximum(near, .02), 0); dark = np.clip((dark - .04) * 1.05, 0, .9) * (a > .5) * (1 - m) * a
        leaf = np.clip((want - pm * (1 - m)[..., None]) / np.maximum(m, .05)[..., None], 0, 1); leaf = np.where((m > .85)[..., None], srgb, np.minimum(leaf, srgb + .12))
        al = m + dark * (1 - m); col = np.where(al[..., None] > 0, leaf * m[..., None] / np.maximum(al, 1e-3)[..., None], 0)
        boxes.append(save(col, al, f"{out}/{kind}-{n}.webp")); pm = col * al[..., None] + pm * (1 - al)[..., None]; a = al + a * (1 - al); shade(f"{src}/{kind}/w-{n:02d}.png", f"{out}/{kind}.shade-{n}.webp")
    left, seen = np.ones((h, w), np.float32), []
    for m in reversed(masks): v = m * left > .5; seen.append(v if v.sum() > 40 else m > .5); left = left * (1 - m)
    tags, rooms = places(seen[::-1], h)
    Image.fromarray((np.dstack([pm / np.maximum(a, 1e-3)[..., None], a]).clip(0, 1) * 255).astype(np.uint8), "RGBA").save(f"{src}/{kind}/check.png")
    tops = [int(min((np.nonzero((m > .5).any(1))[0][:1].tolist() or [h])[0] for m in masks[:n])) if n else int(rows[0]) for n in range(count + 1)]
    kinds[kind] = dict(shape=round(w / h, 4), line=told["line"], pot=[round(float(v), 4) for v in (cols[0] / w, rows[0] / h, cols[-1] / w, rows[-1] / h)], tops=[round(min(t, rows[0]) / h, 3) for t in tops],
                       leaves=[dict(box=b, tag=[round(t[0] / w, 4), round(t[1] / h, 4)], room=round(r / h, 4)) for b, t, r in zip(boxes[1:], tags, rooms)], base=boxes[0])
    print(kind, count, sum(os.path.getsize(f"{out}/{kind}-{n}.webp") for n in range(count + 1)) >> 10, "KB,", sum(os.path.getsize(f"{out}/{kind}.shade-{n}.webp") for n in range(count + 1)) >> 10, "KB of shade")
if len(sys.argv) > 3:
    body = ",\n".join(f"  {k}: {{\n    shape: {v['shape']}, line: {v['line']}, pot: {v['pot']}, base: {v['base']},\n    tops: {v['tops']},\n    leaves: [\n" + "\n".join(f"      {{ box: {l['box']}, tag: {l['tag']}, room: {l['room']} }}," for l in v["leaves"]) + "\n    ],\n  }" for k, v in kinds.items())
    open(sys.argv[3], "w").write('// Written by model/layers.py. All numbers are parts of the picture\'s width or height.\nimport type { KindShape } from "./plant.js";\n\nexport const SHAPES = {\n' + body + ",\n} as const satisfies Record<string, KindShape>;\n")
