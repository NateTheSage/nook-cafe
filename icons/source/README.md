# Icon sources

An original leaf drawing (not Nintendo's logo).

- `leaf.svg`: app icon (`nook.png`, `nook.ico`, `nook.icns`).
- `leaf-tray.svg`: tray icon (`nookTray.png`, 32 px). Bolder midrib, no shadow.
- `leaf-template.svg`: macOS menu bar template (`nookTemplate.png` 16 px,
  `nookTemplate@2x.png` 32 px). Black with a transparent midrib; macOS tints it.

The PNGs are rendered at 1024 px, trimmed and padded (8% for the app icon,
none for the tray), then scaled. `nook.ico` holds 16–256 px, `nook.icns`
16–512 px (made with `png2icns`).
