"""Puts the app icon together from renders: a pot with three leaves.

icon.py LEAVES POT ASSETS   LEAVES holds scene.py's leaves at size 800 (0+030, 0+135, 1+090), POT is pot-plain.webp.
"""
from PIL import Image, ImageDraw, ImageFilter
import sys
leaves, pot_file, out = sys.argv[1:4]
S = 2048
SKY, LOW = (232, 227, 254), (207, 196, 255)

def plant(shadow):
    im = Image.new("RGBA", (S, S))
    pot = Image.open(pot_file).convert("RGBA")
    if not shadow: pot.putalpha(pot.getchannel("A").point(lambda v: 255 if v > 215 else 0).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(.7)))
    k = 1.92; pot = pot.resize((round(pot.width * k), round(pot.height * k)), Image.LANCZOS)
    x, y = S // 2 - round(298 * k), 1000; im.alpha_composite(pot, (x, y)); soil = (S // 2, y + 82 * k)
    d = ImageDraw.Draw(im); top = (S // 2 + 6, soil[1] - 330)
    for w, dx, c in ((40, 0, "#2C6B3C"), (30, -3, "#4F9A4E"), (9, -9, "#A8D98A")): d.line([(soil[0] + dx, soil[1]), (top[0] + dx, top[1])], fill=c, width=w)
    def leaf(name, at, size):
        p = Image.open(f"{leaves}/leaf_{name}.png").convert("RGBA").resize((size, size), Image.LANCZOS); im.alpha_composite(p, (round(at[0] - size / 2), round(at[1] - size / 2)))
    leaf("1_90", (top[0], top[1] + 14), 900)
    leaf("0_135", (soil[0], soil[1] - 150), 1060); leaf("0_30", (soil[0] + 4, soil[1] - 105), 1060)
    return im

def fit(im, height, size=1024, down=0):
    im = im.crop(im.getchannel("A").point(lambda v: 255 if v > 200 else 0).getbbox()); w = round(im.width * height / im.height)
    base = Image.new("RGBA", (size, size)); base.alpha_composite(im.resize((w, height), Image.LANCZOS), ((size - w) // 2, (size - height) // 2 + down)); return base

def sky(size):
    im = Image.new("RGB", (1, size)); im.putdata([tuple(round(a + (b - a) * y / size) for a, b in zip(SKY, LOW)) for y in range(size)]); return im.resize((size, size)).convert("RGBA")

bare = plant(False)
fit(bare, 600).save(f"{out}/icon-foreground.png"); fit(bare, 880).save(f"{out}/splash.png")
icon = sky(1024); icon.alpha_composite(fit(bare, 760)); icon.convert("RGB").save(f"{out}/icon.png")
tab = sky(192); tab.alpha_composite(fit(bare, 168, 192)); mask = Image.new("L", (768, 768)); ImageDraw.Draw(mask).rounded_rectangle((0, 0, 767, 767), 170, fill=255); tab.putalpha(mask.resize((192, 192), Image.LANCZOS)); tab.save(f"{out}/tab.png")
