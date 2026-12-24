# Recolour mn6's original Tom Nook icon (nook-original.png) into one of the
# app's looks, and build the app icon (rounded "badge") and the tray icon
# (face with a thin dark ring, so it reads on light and dark panels).
#
#   python3 icons/source/recolor.py icons/source/nook-original.png <outdir> [cafe|night|classic]
#
# Writes face.png, badge-1024.png and tray-512.png; see README.md for the
# sizes and formats made from them.

import os
import sys
from PIL import Image, ImageDraw, ImageFilter

src, outdir = sys.argv[1], sys.argv[2]
look = sys.argv[3] if len(sys.argv) > 3 else 'cafe'
os.makedirs(outdir, exist_ok=True)
img = Image.open(src).convert('RGBA')

PALETTES = {
    # Café: espresso mask, latte fur, on a cream badge with a caramel rim.
    'cafe': dict(dark=(74, 46, 28), light=(226, 190, 140), white=(255, 250, 238),
                 top=(255, 247, 228), bottom=(240, 220, 184), rim=(176, 132, 84),
                 ring=(74, 46, 28)),
    # Night Owl: the same face on a dark coffee badge, and a tan ring so the
    # tray icon reads on dark panels.
    'night': dict(dark=(74, 46, 28), light=(226, 190, 140), white=(255, 250, 238),
                  top=(70, 50, 35), bottom=(31, 21, 14), rim=(155, 122, 88),
                  ring=(239, 220, 191)),
    # Classic: the purple Nook Desktop look.
    'classic': dict(dark=(52, 22, 96), light=(196, 172, 245), white=(250, 246, 255),
                    top=(58, 30, 102), bottom=(22, 7, 43), rim=(124, 98, 170),
                    ring=(22, 7, 43)),
}
P = PALETTES[look]
DARK, LIGHT, WHITE = P['dark'], P['light'], P['white']

def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))

def recolor(px):
    r, g, b, a = px
    if a == 0:
        return px
    if r > 200 and g > 200:            # whites: outline, eye whites, highlights
        return WHITE + (a,)
    t = max(0.0, min(1.0, (r - 40) / (146 - 40)))   # blue ramp: 40 = darkest, 146 = lightest
    t = t ** 0.85
    return lerp(DARK, LIGHT, t) + (a,)

face = Image.new('RGBA', img.size)
face.putdata([recolor(p) for p in img.get_flattened_data()])
face.save(f'{outdir}/face.png')

# Badge: rounded square in the look's colors, a rim, and the face on top.
N = 1024
badge = Image.new('RGBA', (N, N), (0, 0, 0, 0))
grad = Image.new('RGBA', (N, N))
top, bottom = P['top'], P['bottom']
for y in range(N):
    c = lerp(top, bottom, y / (N - 1))
    ImageDraw.Draw(grad).line([(0, y), (N, y)], fill=c + (255,))
mask = Image.new('L', (N, N), 0)
m = 40   # margin
ImageDraw.Draw(mask).rounded_rectangle([m, m, N - m, N - m], radius=210, fill=255)
badge.paste(grad, (0, 0), mask)
rim = Image.new('L', (N, N), 0)
ImageDraw.Draw(rim).rounded_rectangle([m, m, N - m, N - m], radius=210, outline=255, width=14)
badge.paste(Image.new('RGBA', (N, N), P['rim'] + (255,)), (0, 0), rim)
f = face.resize((int(N * 0.80), int(N * 0.80)), Image.NEAREST)
badge.alpha_composite(f, ((N - f.width) // 2, (N - f.height) // 2 + 12))
badge.save(f'{outdir}/badge-1024.png')

# Tray: face only, with a thin dark ring so it also reads on light panels.
alpha = face.split()[3].point(lambda v: 255 if v > 40 else 0)
ring = alpha.filter(ImageFilter.MaxFilter(25))
tray = Image.composite(Image.new('RGBA', face.size, P['ring'] + (255,)), Image.new('RGBA', face.size, (0, 0, 0, 0)), ring)
tray.alpha_composite(face)
tray.save(f'{outdir}/tray-512.png')
