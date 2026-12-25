"""Makes the app icon, the splash picture and the website's icon from one photograph of the plant.

python icon.py PLANT.png ASSETS SITE_ICON.png   PLANT is grow.py's heart plant with 14 leaves, 1400 pixels high.
"""
import sys
from PIL import Image, ImageDraw
photo, assets, site = sys.argv[1:4]
SKY, LOW = (232, 227, 254), (207, 196, 255)

# The shadow on the ground is half clear. Without it the plant stands by itself.
plant = Image.open(photo).convert("RGBA"); plant.putalpha(plant.getchannel("A").point(lambda v: 0 if v < 225 else round((v - 225) * 8.5)))
plant = plant.crop(plant.getchannel("A").point(lambda v: 255 if v > 200 else 0).getbbox())

def fit(size, part):
    """In the middle, filling `part` of the picture in its longer direction."""
    k = size * part / max(plant.size); small = plant.resize((round(plant.width * k), round(plant.height * k)), Image.LANCZOS)
    base = Image.new("RGBA", (size, size)); base.alpha_composite(small, ((size - small.width) // 2, (size - small.height) // 2)); return base
def sky(size):
    im = Image.new("RGB", (1, size)); im.putdata([tuple(round(a + (b - a) * y / size) for a, b in zip(SKY, LOW)) for y in range(size)]); return im.resize((size, size)).convert("RGBA")

fit(1024, .6).save(f"{assets}/icon-foreground.png"); fit(1024, .86).save(f"{assets}/splash.png")
icon = sky(1024); icon.alpha_composite(fit(1024, .78)); icon.convert("RGB").save(f"{assets}/icon.png")
tab = sky(192); tab.alpha_composite(fit(192, .9)); mask = Image.new("L", (768, 768)); ImageDraw.Draw(mask).rounded_rectangle((0, 0, 767, 767), 170, fill=255); tab.putalpha(mask.resize((192, 192), Image.LANCZOS)); tab.save(site)
