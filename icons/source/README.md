# Icon sources

The icon is mn6's original pixel-art Tom Nook (`nook-original.png`),
recoloured to match the app's purple theme by `recolor.py`:

- `nook.png` (512 px), `nook.ico` (16–256 px), `nook.icns` (16–512 px):
  the face on a dark purple rounded square with a lavender rim, so it stands
  out on light and dark taskbars alike. Made from `badge-1024.png`.
- `nookTray.png` (32 px) and `nookTray@2x.png` (64 px): the face alone with a
  thin dark ring. Made from `tray-512.png`.
- `nookTemplate.png` / `nookTemplate@2x.png`: mn6's original black macOS
  menu bar template (macOS tints it), unchanged.

To regenerate:

    python3 icons/source/recolor.py icons/source/nook-original.png /tmp/nook-icons
    cd /tmp/nook-icons
    for s in 16 24 32 48 64 128 256 512; do convert badge-1024.png -filter Lanczos -resize ${s}x$s n$s.png; done
    cp n512.png <repo>/icons/nook.png
    convert n16.png n24.png n32.png n48.png n64.png n128.png n256.png <repo>/icons/nook.ico
    png2icns <repo>/icons/nook.icns n16.png n32.png n48.png n128.png n256.png n512.png
    convert tray-512.png -filter Lanczos -resize 32x32 <repo>/icons/nookTray.png
    convert tray-512.png -filter Lanczos -resize 64x64 <repo>/icons/nookTray@2x.png

(`convert` is ImageMagick; `png2icns` is from icnsutils; the script needs Pillow.)
