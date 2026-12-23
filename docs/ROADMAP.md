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
- [x] **Our own Flatpak repository, on GitHub Pages,** live since 2.0.2.
      Flathub isn't an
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
      - Signed with its own key, kept as a GitHub secret
        (`packaging/flatpak/nook-cafe.asc` is the public half).
- [ ] **Snap Store.** Register the name and publish, so snaps update on their
      own (steps in MAINTAINING.md). CI uploads each release once the
      store credentials are a GitHub secret. New names are reviewed by hand, and
      every upload goes through the store's automatic review. The listing
      starts from the snap's own details, so it has to
      stay clear of Nintendo names (the package descriptions already are).
      Snap has no equivalent of our own Flatpak repository: snapd only
      installs from Canonical's store.
- [x] **Our own pacman repository, on GitHub Pages,** live since 2.0.2. New AUR accounts are
      paused (December 2026), so Arch users get a repository of ours
      instead, like the Flatpak one: `nook-cafe` for x86_64 and aarch64,
      built from `packaging/arch` with each release and signed with the
      Flatpak repository's key. Copies installed from it update with
      `pacman -Syu`, and from 2.0.3 on don't show the app's own update
      notice. Starts with 2.0.2 (the recipe carries the license file
      itself, since 2.0.2's downloads don't).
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

- [ ] **Build attestations:** CI records, for every file on a release,
      that this repository's workflow built it from a given commit
      (`actions/attest-build-provenance`), so anyone can check a download
      with `gh attestation verify`. Free, and tied to the repository, not
      to a person.
- [ ] **Clearer first-launch steps** for the unsigned Windows and macOS
      builds, wherever people download them: the README, the download
      page and the release notes, with what each warning looks like.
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

- **AUR.** `nook-cafe-bin`, for people who'd rather use an AUR helper than
  add our repository. CI already builds and checks the recipe on every
  build, and `.github/workflows/aur.yml` will publish it with each release
  once there's an AUR account (new accounts are paused for now) and its
  SSH key is a GitHub secret.
- **Signed Windows builds and notarized macOS builds: on hold.** Signing
  would make SmartScreen and Gatekeeper friendlier, but it names a
  publisher on every download, and the options don't fit yet:
  - **SignPath Foundation** signs open-source projects for free, as
    "SignPath Foundation", with nobody's name on it; they decide which
    projects to accept.
  - **A certificate of our own** (Certum's open-source one, a commercial
    one, or Azure Artifact Signing) is issued to a verified legal name:
    a person's, or a registered business's. Apple's notarization is the
    same: a person, or a legal entity (not a trade name).
  - Microsoft builds trust in a signature over months of downloads, so no
    certificate stops the warnings right away.

  Until then, the first-launch steps carry the load (2.1).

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
