# Nook Café

Animal Crossing hourly music on the hour, with rain, town tunes and K.K.
Slider, for Windows, macOS, Linux and FreeBSD.

Nook Café is a refreshed continuation of Nook Desktop by mn6, built on the
Flatpak fork by OpenSauce04. It has a new look, The Perch (the classic Nook Desktop
look is one click away in settings), a current Electron, a tray icon with
close-to-tray, automatic music downloads, a second music source, hardened
security and packages for most platforms. Settings and downloads from earlier
Nook versions carry over. See [Credits](#credits).

<p align="center">
  <img alt="nook desktop promotional" src="https://i.imgur.com/NnNdJ0d.png" />
</p>

### From the original Nook Desktop (mn6)

<p>Hi there! Google Chrome is releasing a new version of the extension manifest which makes extensions like Nook impossible/very inconvenient to use. So, I've created a desktop version of the app with a bunch of new features.</p>
<p>I've added the following:</p>
<ul>
    <li>New slick interface</li>
    <li>New rain sounds (in-game, no-thunder)</li>
    <li>Town tunes (and customization)</li>
    <li>Multilingual support (EN, ES, DE, IT, FR and CN for now)</li>
    <li>Offline mode</li>
    <li>Population growing snowy and cherry blossom themes</li>
    <li>New horizons rainy and snowy themes</li>
    <li>Pocket camp themes</li>
    <li>Random mode</li>
    <li>All K.K. songs released</li>
</ul>

## Development

Requires Node.js 22 or newer.

```sh
npm install
npm start            # run from source
npm run lint
npm test             # unit + end-to-end tests (offline; see MAINTAINING.md)
npm run dist:linux   # AppImage, deb, rpm, pacman, tar.gz (x64 + arm64)
npm run dist:snap    # snap (core24); needs snapcraft and LXD
npm run dist:win     # one installer for x64 + arm64, portable exe, zips
npm run dist:mac     # universal (Intel + Apple Silicon) dmg and zip; run on macOS
npm run dist:unix    # platform-neutral app + launcher for BSD / system Electron
```

| Platform | Packages | Notes |
| --- | --- | --- |
| Windows | NSIS installer (x64 + arm64 in one), portable exe, zip | Unsigned. Build on Windows (or Linux with a working Wine). |
| macOS | Universal dmg and zip | Unsigned; build on macOS. |
| Debian, Ubuntu, Mint | `.deb` | |
| Fedora, RHEL, openSUSE | `.rpm` | Built without `.build-id` links so it can sit beside other Electron apps. |
| Arch, Manjaro | `.pacman`, AUR recipe in `packaging/arch` | |
| Any Linux | AppImage, `.tar.gz`, snap, Flatpak | Flatpak is built from the Flathub packaging repo. |
| FreeBSD | Port skeleton in `packaging/freebsd` | Runs `nook-cafe-<version>-unix-app.tar.gz` on the `electronNN` port. |
| Other Unix | `nook-cafe-<version>-unix-app.tar.gz` | Needs a system Electron 30+. OpenBSD and NetBSD don't package Electron yet. |

Electron 45 only ships x64 and arm64, so there are no 32-bit or ARMv7 builds.
`.github/workflows/build.yml` builds everything on each platform's own runner.
[MAINTAINING.md](MAINTAINING.md) covers the tests, upgrading Electron and
releasing.

Before publishing, replace the placeholder maintainer address
(`maintainer@example.invalid`) in `package.json`, `packaging/arch/PKGBUILD`
and the FreeBSD Makefile.

The Flatpak is built from its Flathub packaging repo (`cafe.nook.NookCafe`,
not yet submitted; the 1.x app was `camp.nook.nookdesktop`);
after changing dependencies, regenerate its offline sources with
`./update-lock.sh <path-to-that-repo>`.

### How it fits together

- `index.js` – main process: windows, tray, IPC, startup.
- `src/main/library.js` – downloads, the local music cache and background sync.
- `src/main/sources.js` – music sources and what each one provides.
- `src/main/tray.js` – tray icon (StatusNotifierItem/AppIndicator on Linux).
- `src/main/autostart.js` – open on startup (login items, XDG autostart, Flatpak portal).
- `src/preload/` – the only bridge between the windows and the rest of the app.
  Both windows run sandboxed with context isolation and no Node.js access.
- `src/main/app-protocol.js` – serves the pages from `nook://app/`, read-only
  and limited to the `app/` folder.
- `app/main` – the window you see; `app/hidden` – the audio player.

### Security notes

- Both windows are sandboxed with context isolation and no Node.js access;
  `src/preload/` is the only bridge, and the main process only accepts
  messages from Nook's own pages.
- Packaged builds flip Electron fuses ("electronFuses" in `package.json`): no
  `ELECTRON_RUN_AS_NODE`, no `NODE_OPTIONS`, no `--inspect`, app code only from
  the packaged archive (with integrity checks on macOS and Windows), cookie
  encryption on, and no extra privileges for `file://`
  (`grantFileProtocolExtraPrivileges` off). The pages load from a private
  `nook://app/` scheme instead of `file://`; it serves only the files in
  `app/`, read-only, and nothing else on disk is reachable from the windows.
- Downloads give up when a transfer stalls (not after a fixed time, so slow
  connections work), are capped at 64 MB, and must be real Ogg audio.
- There is no auto-updater, so security fixes reach users through new
  packages; keep Electron current.

### Music sources

Nook Café does not ship any music. It streams and caches it from:

- **Nook** (mn6's server) – every game, the rain sounds and all K.K. songs.
- **AC Music Extension** (acmusicext.com) – the four main games, with loop
  points from the [Animal Crossing Music extension](https://github.com/animal-crossing-music-extension/ac-music-extension)
  (zlib licence) for seamless looping.

The preferred source is chosen in settings; anything it lacks comes from the
other. Everything that plays is kept on disk. Rain and the selected game download
automatically; "download all" fetches the rest. Both servers are run by volunteers, so the
downloader is deliberately gentle (two files at a time, never the same file twice).

### Keeping a copy of the music

`npm run mirror-audio -- <folder>` copies every track from mn6's server into
`<folder>`, with the same paths as the server (`new-leaf/3pm.ogg`,
`kk-slider-desktop/Agent K.K..ogg`, `rain/rain.ogg`, ...). About 500 files;
re-run it to resume. `--source acmusicext` copies the other server instead.
The music is Nintendo's: keep the copy for yourself unless you have the right
to host it.

### Tray on GNOME

Stock GNOME has no tray. Install the "AppIndicator and KStatusNotifierItem
Support" extension (preinstalled on Ubuntu) to get the tray icon. Without it,
closing the window minimizes it to the taskbar and the music keeps playing;
quit from Settings, or turn off "Keep playing when the window is closed".

## Credits

- **mn6** – created Nook, from the original browser extension to Nook Desktop.
- **OpenSauce04** – Flatpak and Linux support, tray icon, chime tuning.
- **NoodleSushi** (open on startup), **Ardi C. (Zaski)** (French translation),
  **albanobattistella** (Italian translation), **Alban Zekthi** (Wild World /
  City Folk labels).
- Music hosted by mn6 and by the
  [Animal Crossing Music extension](https://github.com/animal-crossing-music-extension/ac-music-extension)
  project, whose loop points (zlib licence) Nook uses.

The same list appears in the app under "credits" (`app/credits.json`).
Animal Crossing music and K.K. Slider are © Nintendo. Nook Café is a fan project and
is not affiliated with Nintendo.
