# Developing Nook Café

How to build and test Nook Café, how it fits together, and where its music
comes from. For upgrading Electron and making a release, see
[MAINTAINING.md](../MAINTAINING.md).

## Building and testing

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
npm run site         # the download page (site/) in dist/site, to preview
npm run screenshots  # retake docs/screenshots/promo*.png from the app
```

Retake the screenshots after changing how the window looks: the README and
software centers (the Flatpak's listing) show them.

| Platform | Packages | Notes |
| --- | --- | --- |
| Windows | NSIS installer (x64 + arm64 in one), portable exe, zip | Unsigned. Build on Windows (or Linux with a working Wine). |
| macOS | Universal dmg and zip | Unsigned; build on macOS. |
| Debian, Ubuntu, Mint | `.deb` | |
| Fedora, RHEL, openSUSE | `.rpm` | Built without `.build-id` links so it can sit beside other Electron apps. |
| Arch, Manjaro | `.pacman`, and the signed pacman repository on GitHub Pages (natethesage.github.io/nook-cafe/arch) | CI checks the recipe (`packaging/arch`) on every build; publishing a release puts the `nook-cafe` package in the repository. The AUR (`nook-cafe-bin`) is a future item. |
| Any Linux | AppImage, `.tar.gz`, snap, Flatpak | CI gives the AppImages update information and `.zsync` files for AppImage update tools (`packaging/appimage`). CI builds the `.flatpak` bundles from `packaging/flatpak`; publishing a release puts them in the signed Flatpak repository on GitHub Pages (natethesage.github.io/nook-cafe). |
| FreeBSD | Port skeleton in `packaging/freebsd` | Runs `nook-cafe-<version>-unix-app.tar.gz` on the `electronNN` port. |
| Other Unix | `nook-cafe-<version>-unix-app.tar.gz` | Needs a system Electron 30+. OpenBSD and NetBSD don't package Electron yet. |

Electron 45 only ships x64 and arm64, so there are no 32-bit or ARMv7 builds.
`.github/workflows/build.yml` builds everything on each platform's own runner.
[MAINTAINING.md](../MAINTAINING.md) covers the tests, upgrading Electron and
releasing.

The Flatpak (`io.github.NateTheSage.nook-cafe`; the 1.x app was
`camp.nook.nookdesktop`) is built by CI from
`packaging/flatpak/io.github.NateTheSage.nook-cafe.yml`, which also holds the
desktop entry and metainfo; the steps are at the top of the manifest, and
`./install.sh` builds and installs it locally. The offline npm sources are
generated from `package-lock.json` on every build. Nook Café isn't submitted
to Flathub (see [the roadmap](ROADMAP.md)).

## How it fits together

- `index.js` – main process: windows, tray, IPC, startup.
- `src/main/library.js` – downloads, the local music cache and background sync.
- `src/main/settings.js` – settings, one small JSON file per key, written atomically.
- `src/main/preferences.js` – the user's settings: names, stored shapes,
  defaults and allowed values. The main process owns them: both pages get
  them from it, the window sends changes to it (`settings:set`), and it checks
  each change, saves it and sends it to both pages (`settings:changed`). To
  add a setting, add it here, give it a control in the window, and have the
  player react to it if it changes what's heard.
- `src/main/sources.js` – music sources and what each one provides.
- `src/main/tray.js` – tray icon (StatusNotifierItem/AppIndicator on Linux).
- `src/main/updates.js` – the daily "a new version is out" check.
- `src/main/autostart.js` – open on startup (login items, XDG autostart, Flatpak portal).
- `src/preload/` – the only bridge between the windows and the rest of the app.
  Both windows run sandboxed with context isolation and no Node.js access.
- `src/main/app-protocol.js` – serves the pages from `nook://app/`, read-only
  and limited to the `app/` folder.
- `app/main` – the window you see (both looks are in `app/main/css/main.css`);
  `app/hidden` – the audio player, with the town tune and beeps in `notes.js`.

## Security notes

- Both windows are sandboxed with context isolation and no Node.js access;
  `src/preload/` is the only bridge, and the main process only accepts
  messages from Nook's own pages. Only the main window can change settings,
  and only to values `src/main/preferences.js` allows; the player can't
  change any.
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
  packages; keep Electron current. `src/main/updates.js` only tells users a
  new version is out: once a day it asks GitHub's API for the latest release
  (no data about the user beyond the request; drafts and pre-releases are
  ignored) and offers a link to the release page, which it builds from the
  version number rather than taking a URL from the response. Copies from the
  Flatpak repository and the Snap Store don't check (a `.flatpak` file, or a
  snap installed from a file, revision `x<n>`, does), and users can turn it
  off in settings.
- AppImage update tools (Gear Lever, AppImageLauncher, AppImageUpdate) find
  the newest AppImage through the update information CI writes into each
  one: the latest GitHub release's `.zsync` file for the same
  architecture. The `.zsync` file holds the AppImage's SHA-1 and the tools
  check the download against it, so these updates are as trustworthy as
  the release itself (HTTPS from GitHub; releases are immutable once
  published). They aren't signed separately.
- The Flatpak repository on GitHub Pages is signed with its own GPG key,
  and Flatpak checks every update against it. The key lives only in the
  `FLATPAK_GPG_PRIVATE_KEY` secret, which only the publishing workflow
  (`.github/workflows/site.yml`) can read; the build jobs, which run
  npm and electron-builder, never see it. The workflow only publishes the
  latest release, checks the files against its `SHA256SUMS`, and refuses a
  key that doesn't match `packaging/flatpak/nook-cafe.asc`.
- Publishing a GitHub release (not a draft or pre-release) is what makes
  installed copies show the notice, so publish only once its packages are
  attached.

## Music sources

Nook Café does not ship any music. It streams and caches it from:

- **Nook** (mn6's server) – every game, the rain sounds and all K.K. songs.
- **AC Music Extension** (acmusicext.com) – the four main games, with loop
  points from the [Animal Crossing Music extension](https://github.com/animal-crossing-music-extension/ac-music-extension)
  (zlib license) for seamless looping.

The preferred source is chosen in settings; anything it lacks comes from the
other. Everything that plays is kept on disk. Rain and the selected game
download automatically; the rest downloads as it plays, or all at once if you
accept the first-run offer or press "download all" in settings. Both servers
are run by volunteers, so the downloader is deliberately gentle (two files at
a time, never the same file twice).

## Keeping a copy of the music

`npm run mirror-audio -- <folder>` copies every track from mn6's server into
`<folder>` (`--source acmusicext` copies the other server instead), so the
collection survives if a server goes away. Re-run it to resume.

The music is Nintendo's copyright. A copy is for your own use, as a backup;
don't publish or host it unless you have the right to. Please run it rarely:
both servers are run by volunteers.
