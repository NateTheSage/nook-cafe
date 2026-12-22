# Roadmap

What Nook Café might do next, roughly in order. Nothing here is promised;
suggestions are welcome in the issues.

Some things stay the same whatever is on this list:

- Nook Café ships no music. It plays music from the existing music servers
  and keeps a copy for the person using it (see
  [Music sources](DEVELOPMENT.md#music-sources)).
- No analytics, accounts or tracking. The only requests are for music and
  the daily update check, which can be turned off.
- No Nintendo names or artwork in the app's own branding.

## 2.0.x: after the release

Small releases that fix what 2.0.0 turns up.

- [ ] **Windows and macOS on real machines.** Both are built by CI but haven't
      been run on real hardware. Check install, the tray or menu bar, open on
      startup, close to tray and the update notice.
- [ ] **Our own Flatpak repository, on GitHub Pages.** Flathub isn't an
      option: its rules require disclosing AI-written code and packaging
      (much of 2.0 was written with an AI assistant) and leave acceptance to
      the reviewers, and they turn away apps that may infringe trademarks or
      copyright. Instead:
      - Publishing a GitHub release also publishes its Flatpaks, signed, to
        a Flatpak repository on GitHub Pages
        (`natethesage.github.io/nook-cafe`).
      - People install once from a `.flatpakref` link, and from then on
        `flatpak update` and their software center keep Nook Café up to
        date. The runtime still comes from Flathub.
      - The site's front page is Nook Café's download page, for every
        system, with Flatpak as one of the Linux choices.
      - The `.flatpak` files on the releases stay standalone: like the
        other downloads, they say when a new version is out, and you
        install the newer file.
      - Needs a signing key kept as a GitHub secret, and Pages turned on.
- [ ] **Snap Store.** Register the name and publish, so snaps update on their
      own. Every new name and every upload is reviewed before it goes
      public. The listing comes from the snap's own details, so it has to
      stay clear of Nintendo names (the package descriptions already are).
      Snap has no equivalent of our own Flatpak repository: snapd only
      installs from Canonical's store.
- [ ] **AUR.** `nook-cafe-bin`, published by CI with each release from
      `packaging/arch` (built and checked in an Arch container on every
      build). Needs an AUR account and its SSH key as a GitHub secret; the
      first package will be 2.0.3, the first release whose downloads
      include the license file.
- [x] **AppImage updates.** The AppImages carry AppImage's own update
      information, with a `.zsync` file beside each on the release, so
      Gear Lever, AppImageLauncher and AppImageUpdate can update them from
      the latest release, downloading only what changed
      (`packaging/appimage/add-update-info.sh`).
- [x] **Build tools.** The GitHub actions are on their current major
      versions, linting moved from `standard` to its maintained successor
      `neostandard` (ESLint 10), and `npm audit` is clean: the remaining
      findings were in electron-builder's own dependencies, which are
      overridden until electron-builder 27 is out (see `MAINTAINING.md`).
- [x] **Project health.** `SECURITY.md` with private vulnerability
      reporting, issue forms (bug reports ask for the OS and package type),
      and a short `CONTRIBUTING.md`.

## 2.1: trust and polish

- [ ] **Signed Windows builds,** so SmartScreen stops warning. Free signing
      for open-source projects is available (for example the SignPath
      Foundation); Azure Trusted Signing is a low-cost option.
- [ ] **Notarized macOS builds,** so macOS opens the app without the
      Privacy & Security step. Needs an Apple Developer account.
- [ ] **Media keys and the desktop's media controls:** play and pause from
      the keyboard, the Windows media overlay, macOS Now Playing and Linux
      MPRIS widgets, with the game and hour shown.
- [ ] **Volume and mute in the tray menu.**
- [ ] **Seasons by date:** an option to switch to the snowy or cherry
      blossom version of a game automatically at the right time of year
      (no network needed).
- [ ] **Night Owl, and following the system's dark mode.** Night Owl is
      The Perch after closing time: a dark look in the same warm palette
      (dark coffee backgrounds, tan text, the leaf green for buttons and
      links).
      - **Follow the system** is what makes it practical: a choice in the
        look picker that shows The Perch while the desktop is in light
        mode and Night Owl while it's in dark mode, switching as the
        desktop does (Electron's `nativeTheme` on every platform). New
        installs start on it; The Perch, Night Owl and Classic stay
        available as fixed choices.
      - Every color pair checked for contrast, and night versions of the
        pieces drawn for light backgrounds: the tray icon and the tune
        editor's background.
      - The download page follows the visitor's system the same way
        (`prefers-color-scheme`).
- [ ] **Accessibility pass:** screen reader labels for the sliders and the
      tune editor, and a check with NVDA, VoiceOver and Orca.
- [ ] **Screenshots in CI:** move the README and promo image scripts into
      `scripts/` so they can be regenerated after UI changes.

## 2.2 and later: ideas

- **Automatic updates** for the builds that can do it safely (Windows and
  macOS once signed), using signed update files. The AppImage already
  updates through AppImage tools. The update
  notice stays for every other package.
- **Weather mode:** choose the rainy or snowy version from the local weather.
  Opt-in only, because it means another network request.
- **Town tune sharing:** copy a tune as a short code and paste one in.
- **Sleep timer** and **quiet hours** (no chime at night).
- **More K.K. options:** pick the days and times K.K. plays, not only
  Saturday nights.
- **Translations,** whenever native speakers come along; no release waits
  on them. The five existing languages each miss 14 newer strings, which
  show in English for now, and the newer strings that are there (the
  first-run download offer, update notices, rain sounds) could use a
  review. New languages from the community are welcome too (Japanese,
  Korean, Portuguese and Dutch have come up most): a translation file and a
  line in `app/main/i18n/languages.json` (see `CONTRIBUTING.md`).
  `npm run test:unit` checks them and lists what's missing.
- **Music source health:** if a server goes away, say so clearly and fall back
  to another source, instead of failing track by track.

## Under the hood

Work that makes the rest easier.

- [x] **Settings in one place.** The main process owns the settings
      (`src/main/preferences.js`) and checks every change; they no longer
      travel through the hidden player window.
- [x] **Drop jQuery.** The window's script uses the DOM directly, so the
      app has no vendored libraries left.
- **Staying on Electron.** A lighter runtime (Tauri, Wails) would shrink
  the download to about a tenth, but it would use each system's own browser
  engine, which on Linux varies by distribution. Bundling Chromium means
  Nook Café works the same everywhere, and about 100 MB is small even on an
  SD card, so we're keeping Electron. Worth revisiting only if that changes.
