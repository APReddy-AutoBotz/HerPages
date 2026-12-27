"""A drop of water, as it lies on a leaf in the sun that comes from the right.

python drop.py OUT   writes OUT/drop.webp, 128 pixels square with the drop 96 across in its middle.

Water on a leaf is a small lens. The sun enters it at the upper right, where its skin shines in one point and its
inside is dark, and gathers at the lower left, where it is brightest. Its shadow falls to the lower left. The picture
is only light and dark that let the leaf show through, so it sits on a leaf of any green, and on a petal.
"""
import sys
import numpy as np
from PIL import Image
SIZE, ACROSS, FINER = 128, 96, 4
n = SIZE * FINER; y, x = np.mgrid[0:n, 0:n].astype(np.float32); x = (x + .5) / FINER; y = (y + .5) / FINER
r = ACROSS / 2; cx = cy = SIZE / 2; left, top = cx - r, cy - r
away = lambda px, py: np.hypot(x - (left + px * ACROSS), y - (top + py * ACROSS)) / ACROSS
ramp = lambda d, stops: np.interp(d, [s[0] for s in stops], [s[1] for s in stops])
inside = np.clip((r - np.hypot(x - cx, y - cy)) * 1.5 + .5, 0, 1)
edge = np.clip(r - np.hypot(x - cx, y - cy), 0, None) / ACROSS  # how far inside the skin, as a part of the drop

layers = []  # colour, how solid
# Its shadow on the leaf, a little smaller than itself and soft.
off = np.hypot(x - (cx - .125 * ACROSS), y - (cy + .165 * ACROSS)); layers.append(((0, .11, .07), .62 * np.clip((r * .95 - off) / (ACROSS * .16) + .5, 0, 1) * (1 - inside)))
# The dark of its inside where the sun comes in, and the light it gathers on the far side.
layers.append(((0, .15, .10), ramp(away(.66, .30), [(0, .44), (.45, .20), (.72, 0)]) * inside))
layers.append(((1, 1, 1), ramp(away(.30, .76), [(0, .62), (.30, .27), (.58, 0)]) * inside))
# Its skin: dark along the upper right, light along the lower left.
turn = ((x - cx) - (y - cy)) / (r * 1.414)  # 1 at the upper right, -1 at the lower left
rim = np.clip(1 - edge / .075, 0, 1) ** 1.6 * inside
layers.append(((0, .12, .08), .42 * rim * np.clip(turn, 0, 1))); layers.append(((1, 1, 1), .34 * rim * np.clip(-turn, 0, 1)))
# The sun itself, mirrored in one point.
layers.append(((1, 1, 1), ramp(away(.70, .23), [(0, 1), (.055, .95), (.12, 0)]) * inside))

rgb = np.zeros((n, n, 3), np.float32); alpha = np.zeros((n, n), np.float32)
for colour, a in layers:
    rgb = rgb * (1 - a)[..., None] + np.array(colour, np.float32) * a[..., None]; alpha = a + alpha * (1 - a)
out = np.dstack([rgb / np.maximum(alpha, 1e-4)[..., None], alpha]).clip(0, 1)
small = out.reshape(SIZE, FINER, SIZE, FINER, 4)
# Averaged with the colour weighed by how solid it is, so that no edge turns grey.
a = small[..., 3].mean((1, 3)); c = (small[..., :3] * small[..., 3:]).mean((1, 3)) / np.maximum(a, 1e-4)[..., None]
Image.fromarray((np.dstack([c, a]).clip(0, 1) * 255 + .5).astype(np.uint8), "RGBA").save(f"{sys.argv[1]}/drop.webp", quality=92, alpha_quality=95, method=6)
