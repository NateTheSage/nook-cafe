# Security policy

## Supported versions

Only the [latest release](https://github.com/NateTheSage/nook-cafe/releases/latest)
gets security fixes. Fixes ship as a new release, and installed copies show
an update notice within a day (Flathub and Snap Store installs update through
their store instead).

## Reporting a vulnerability

Please **don't open a public issue** for a security problem. Report it
privately on GitHub instead:
[Report a vulnerability](https://github.com/NateTheSage/nook-cafe/security/advisories/new)
(the **Security** tab → **Report a vulnerability**).

It helps to include:

- the Nook Café version and how it was installed (AppImage, Flatpak, Windows
  installer, ...)
- your operating system
- what an attacker could do, and the steps to show it

This is a small volunteer project, so expect a first reply within about a
week. Once a fix is released, the advisory is published with credit to you,
unless you'd rather not be named.

## What's in scope

- The app itself: the main process, the preload bridge, the `nook://app/`
  pages and the IPC between them
- How it downloads and stores music and checks for updates
- The packages and build scripts in this repository (`packaging/`,
  `.github/workflows/`)

Not in scope:

- The music servers Nook Café plays from. They are run by other people;
  problems with them can't be fixed here.
- Windows SmartScreen and macOS Gatekeeper warnings. The builds aren't
  signed yet (see the [roadmap](docs/ROADMAP.md)).
- Problems in Electron or Chromium themselves. Report those
  [to Electron](https://github.com/electron/electron/security/policy); we'll
  pick up the fix by upgrading.

How the app is hardened is described in
[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md#security-notes).
