# Icon sources

The icon is mn6's original pixel-art Tom Nook (`nook-original.png`),
recoloured by `recolor.py` for each of the app's looks:

- **Café** (the default; used for installers and desktop entries):
  - `nook.png` (512 px), `nook.ico` (16–256 px), `nook.icns` (16–512 px):
    an espresso-and-latte face on a cream rounded square with a caramel rim.
    Made from `badge-1024.png`.
  - `nookTray.png` (32 px) and `nookTray@2x.png` (64 px): the face alone with
    a thin espresso ring, so it reads on light and dark panels. Made from
    `tray-512.png`.
- **Night Owl** (the dark look, chosen in Settings or by following the
  system's dark mode): the same files in `night/` (`nook.png`,
  `nookTray.png`, `nookTray@2x.png`): the face on a dark coffee badge, and in
  the tray with a tan ring so it reads on dark panels.
- **Classic** (the purple Nook Desktop look, chosen in Settings): the same
  files in `classic/`. The app switches the window and tray icons to match
  the look it shows.
- `nookTemplate.png` / `nookTemplate@2x.png`: mn6's original black macOS
  menu bar template (macOS tints it), unchanged and used by both looks.

To regenerate:

    python3 icons/source/recolor.py icons/source/nook-original.png /tmp/nook-icons cafe
    cd /tmp/nook-icons
    for s in 16 24 32 48 64 128 256 512; do convert badge-1024.png -filter Lanczos -resize ${s}x$s n$s.png; done
    cp n512.png <repo>/icons/nook.png
    convert n16.png n24.png n32.png n48.png n64.png n128.png n256.png <repo>/icons/nook.ico
    png2icns <repo>/icons/nook.icns n16.png n32.png n48.png n128.png n256.png n512.png
    convert tray-512.png -filter Lanczos -resize 32x32 <repo>/icons/nookTray.png
    convert tray-512.png -filter Lanczos -resize 64x64 <repo>/icons/nookTray@2x.png

(`convert` is ImageMagick; `png2icns` is from icnsutils; the script needs Pillow.)

For the night and classic sets, run the script with `night` or `classic`
and copy `n512.png`, `nookTray.png` and `nookTray@2x.png` into
`icons/night/` or `icons/classic/` the same way.
