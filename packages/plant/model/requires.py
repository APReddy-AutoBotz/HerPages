"""Lists the pictures for the phone app and for the website, which can only load a picture whose name is written out.

python requires.py PICTURES APP.ts SITE.ts
"""
import os, re, sys
names = sorted((f for f in os.listdir(sys.argv[1]) if f.endswith(".webp")), key=lambda f: (f.rsplit("-", 1)[0], int(re.search(r"-(\d+)\.", f)[1])))
groups = {}
for f in names: groups.setdefault(f.rsplit("-", 1)[0], []).append(f'require("@herpages/plant/pictures/{f}")')
blossoms = groups.pop("blossom")
show = lambda items, pad: "[\n" + "".join(f"{pad}  {i},\n" for i in items) + f"{pad}]"
open(sys.argv[2], "w").write(f'''// Written by packages/plant/model/requires.py.
import type {{ PlantKind }} from "@herpages/plant";

/** The pot of each plant and then what each leaf adds. They are shipped inside the app, so nothing is fetched. */
export const PLANTS: Record<PlantKind, readonly number[]> = {{
{"".join(f"  {kind}: {show(items, '  ')},{chr(10)}" for kind, items in groups.items())}}};

export const BLOSSOMS: readonly number[] = {show(blossoms, "")};
''')

# The website shows one plant.
SITE = "heart"
own = [f for f in names if f.startswith((SITE + "-", "blossom-"))]; var = lambda f: f[:-5].replace("-", "")
listed = lambda word: ", ".join(var(f) for f in own if f.startswith(word + "-"))
open(sys.argv[3], "w").write("// Written by packages/plant/model/requires.py.\n" + "".join(f'import {var(f)} from "@herpages/plant/pictures/{f}";\n' for f in own) + f"""
export const KIND = "{SITE}";
/** The pot and then what each leaf adds. */
export const PLANT = [{listed(SITE)}].map((picture) => picture.src);
export const BLOSSOMS = [{listed("blossom")}].map((picture) => picture.src);
""")
