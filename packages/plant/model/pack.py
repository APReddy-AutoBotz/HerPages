"""Turns the renders into the small pictures that are shipped: cropped of stray shadow, softened where they overlap."""
from PIL import Image, ImageFilter, ImageChops
import os,sys,glob
src,dst=sys.argv[1],sys.argv[2]; os.makedirs(dst,exist_ok=True); total=0
def save(im,name,q=82):
    global total; p=f"{dst}/{name}.webp"; im.save(p,quality=q,method=6,alpha_quality=88); total+=os.path.getsize(p)
def shaded(im,dx,dy,blur,strength):
    a=im.getchannel("A"); sh=ImageChops.offset(a,dx,dy).filter(ImageFilter.GaussianBlur(blur)).point(lambda v:int(v*strength))
    base=Image.new("RGBA",im.size,(16,38,24,0)); base.putalpha(sh); base.alpha_composite(im); return base
for f in sorted(glob.glob(f"{src}/leaf_*.png")):
    _,v,n=os.path.basename(f)[:-4].split("_"); save(shaded(Image.open(f),5,9,5,.2),f"leaf-{v}-{n.replace('-','m')}")
for f in glob.glob(f"{src}/flower_*.png"):
    save(shaded(Image.open(f),4,8,6,.22),f"flower-{os.path.basename(f)[7:-4]}")
for f in glob.glob(f"{src}/pot_*.png"):
    im=Image.open(f); w,h=im.size; r,g,b,a=im.split(); m=Image.new("L",(w,h),0); px=m.load()
    for x in range(w):
        for y in range(h):
            e=min(x/(w*.16),(w-1-x)/(w*.16),(h-1-y)/(h*.12),1); px[x,y]=int(255*(e*e*(3-2*e)))
    # The pot itself is solid; only its shadow fades out towards the edge.
    solid=a.point(lambda v:255 if v>215 else 0); im.putalpha(ImageChops.lighter(ImageChops.multiply(a,m),ImageChops.multiply(a,solid))); save(im,f"pot-{os.path.basename(f)[4:-4]}",84)
print(len(os.listdir(dst)),"pictures",total>>10,"KB")
