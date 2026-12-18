# Nook Desktop v2 on other Unix systems

This archive runs Nook Desktop v2 on a system-installed Electron, for platforms without
official Electron builds (FreeBSD and other BSDs) or if you prefer your
distribution's Electron.

Requirements: Electron 30 or newer (tested with 45), PulseAudio or PipeWire
for sound, and optionally `gdbus` (GLib) for tray detection.

Install under a prefix, e.g. `/usr/local`:

    tar -xzf nook-desktop-v2-<version>-unix-app.tar.gz
    cd nook-desktop-v2-<version>
    cp -R bin share /usr/local/

Or run it in place: `./bin/nook-desktop-v2`. The launcher picks the newest
`electronNN` (or `electron`) on your PATH; set `ELECTRON=/path/to/electron`
to choose one.

Platform notes:

- **FreeBSD**: `pkg install electronNN` (any recent version), or use the port
  skeleton in `packaging/freebsd` of the source tree.
- **OpenBSD / NetBSD**: neither currently packages Electron, so it can't run
  there until an Electron port exists.
- The tray icon needs a StatusNotifierItem host (KDE, XFCE with the
  status-notifier plugin, waybar, ...). Without one, minimize works normally.
