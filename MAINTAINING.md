# Maintaining Nook Café

## The routine

| When | What | How |
| --- | --- | --- |
| Every push | Lint, unit tests, end-to-end tests | CI (`.github/workflows/build.yml`) |
| Pull requests, tags | All packages built, packaged app smoke-tested | CI |
| Mondays | Dependency update PRs | Renovate (`renovate.json`) |
| Mondays | Is our Electron still supported? | CI (`electron-support.yml`), or `npm run check:electron` |
| About every 2 months | Upgrade Electron by one major | The checklist below |
| Each August | New Flatpak runtime branch (e.g. 25.08 → 26.08) | `packaging/flatpak` |

Electron supports only its **three newest major versions**, and a new major
ships about every 8 weeks, so each one gets security fixes for roughly six
months. Upgrading one major at a time keeps each jump small. The weekly check
warns once we are on the oldest supported major and fails once we are past
it.

Renovate works with both GitHub and Gitea. Install the Renovate app on
whichever host is the main repository (with a push mirror, only the main one).

## Upgrading Electron

1. **Read the breaking changes** for each major you cross:
   <https://www.electronjs.org/docs/latest/breaking-changes>. The parts of
   Electron this app depends on most:
   - `BrowserWindow` (transparent, frameless, `minimize`/`hide`/`setSkipTaskbar`)
   - `Tray`, `Menu`, `nativeImage` (tray icon and menu)
   - `net.fetch` and streaming bodies (`src/main/library.js`)
   - `contextBridge`, `ipcMain.handle`, `webPreferences` (sandboxing)
   - `app.setLoginItemSettings`, `powerMonitor`, `requestSingleInstanceLock`
   - the fuses in `package.json` → `build.electronFuses`
2. **Upgrade:** `npm install --save-dev electron@<major>`. If electron-builder
   complains, upgrade it too (`npm install --save-dev electron-builder@latest`).
3. **Test:** `npm run lint && npm test`.
4. **Packaged build:** `npm run dist:linux`, then
   `xvfb-run -a sh test/packaged-smoke.sh dist/linux-unpacked/nook-cafe`
   (drop `xvfb-run -a` on a desktop). It checks that the fused app starts,
   can't be run as plain Node.js, and has every fuse set as `package.json`
   asks (`test/check-fuses.js`).
5. **Flatpak:** build and install it with `./install.sh` (needs
   [flatpak-node-generator](https://github.com/flatpak/flatpak-builder-tools)),
   then start it once. If the Electron BaseApp has a newer branch, move
   `base-version` and `runtime-version` together in
   `packaging/flatpak/io.github.NateTheSage.nook-cafe.yml`.
6. **FreeBSD port:** set `ELECTRON_VER` in
   `packaging/freebsd/audio/nook-cafe/Makefile` to the newest
   `devel/electronNN` in the ports tree. The Unix launcher
   (`packaging/unix/nook-cafe`) runs on any Electron 30 or newer. Update
   that comment if a new API raises the minimum.
7. **By hand, on real desktops** (what CI can't see):
   - tray icon and menu on KDE, on GNOME with the AppIndicator extension, and
     on Windows; the menu bar icon on macOS
   - minimize, close to tray / taskbar, Quit, and launching a second time
   - the window on Wayland and on X11 (transparency, no stray frame)
   - open on startup actually starting the app, hidden, after logging in
8. **Note it** in `app/release-log.json` when it changes anything users see.

## Releasing

1. Bump `version` in `package.json` (and `npm install --package-lock-only`).
2. Add the release to `app/release-log.json` (shown in the app) and to the
   `<releases>` in `packaging/flatpak/io.github.NateTheSage.nook-cafe.metainfo.xml`.
3. Commit and push to `main`. Then, on GitHub, open **Actions → Release →
   Run workflow**, enter the version and run it. It builds and tests every
   package, and only if all of them succeed does it tag the commit `vX.Y.Z`
   and make a **draft** release with the packages, a `SHA256SUMS` file and
   the notes from `app/release-log.json`. Before the draft it records a
   build attestation for every file (see the README for checking one, and
   the repository's *Attestations* page). It refuses to run if the version
   doesn't match `package.json`, the tag already exists, or the release log
   has no entry for it.
   (Pushing a `vX.Y.Z` tag yourself does the same. If you made the draft by
   hand first, CI attaches the packages to it.)
4. Edit the draft's title and notes, try the downloads, then publish.
   Releases are immutable: once published, files can't be added or
   replaced and the tag can't be reused, so never publish before CI has
   attached the packages. A mistake means a new version.
5. Publishing starts **Actions → Site**, which updates the download page
   on GitHub Pages and puts the release's Flatpaks in the Flatpak
   repository there. Check that it succeeded: that's when Flatpak users get
   the update. (Without Pages it skips with a notice, and without the
   `FLATPAK_GPG_PRIVATE_KEY` secret it publishes only the download page.)
6. Downstream:
   - **AUR:** once it's set up, publishing also starts **Actions → AUR**,
     which updates `nook-cafe-bin` (see [AUR](#aur) below). Check that it
     succeeded.
     (Until it's set up, it checks the package but doesn't push.)
   - **Snap Store:** automatic once its secret is set (see
     [Snap Store](#snap-store) below); check that Actions → Snap Store
     passed.
   - **FreeBSD:** bump `DISTVERSION` and run `make makesum`.

### A hotfix for an earlier release

When `main` already holds work for the next minor release, fix the last
release on a branch of its own instead:

1. Branch `hotfix/X.Y.Z` from the last release's tag (for example
   `git switch -c hotfix/2.0.3 v2.0.2`) and add only the fix.
2. Bump the version and add the release notes there, as in steps 1–2.
3. Push the branch, then run **Actions → Release** on it (pick the branch
   under "Use workflow from"). The rest is the same.
4. Afterwards, add the same release-log and metainfo entries on `main`, so
   the next release's changelog includes the hotfix, and make sure the fix
   itself is on `main` too.

## Site

GitHub Pages serves Nook Café's site at
<https://natethesage.github.io/nook-cafe/>: the download page (`site/`),
the Flatpak repository, the pacman repository (`arch/`), the APT
repository (`apt/`) and the DNF repository's index (`rpm/`).
`.github/workflows/site.yml` rebuilds it for each published release. To
see the page locally, `npm run site` builds it into `dist/site` for the
current version (add `-- --flatpak` for the version with the repositories'
sections). Pages takes sites up to 1 GB; the Site run logs the size (about
230 MB for the pacman repository and 200 MB for the APT repository, plus
the Flatpak repository; the DNF index is a few KB). Every repository keeps
only the latest release, so the size stays about the same.

### The download page

**Live since 2.0.2.** It links straight to the latest release's downloads
for Windows, Mac and Linux; the README links to it. Pages is set to
Settings → Pages → Source: *GitHub Actions*, and Actions → Site → Run
workflow, with the latest release's tag, republishes it by hand.

If the Flatpak repository's secret were ever missing, the page would drop
the repository's section and start Linux with the AppImage and the
`.flatpak` file.

### Flatpak repository

**Live since 2.0.2,** signed with the key in
`packaging/flatpak/nook-cafe.asc` (fingerprint `958032F3 E74D3D92 CEE73087
10323BBF 820FB5D5`). The README's Flatpak section shows how to install from
it and how to move to it from the `.flatpak` file.

Copies installed from <https://natethesage.github.io/nook-cafe/> update
through Flatpak. `.github/workflows/site.yml` rebuilds the repository
from each published release's `.flatpak` files
(`packaging/flatpak/publish-repo.sh`), signs it, and deploys it to GitHub
Pages with the download page, which then shows how to install from it. The repository only holds the latest release: Flatpak downloads
whatever an installed copy is missing, so any older version can update.

### Setting it up (done; kept for reference)

1. **Make a signing key** on your own computer, not in CI. It needs GnuPG
   (installed on most Linux systems; `brew install gnupg` on macOS):

   ```sh
   export GNUPGHOME=$(mktemp -d)
   gpg --batch --passphrase '' --quick-gen-key "Nook Cafe Flatpak repository" rsa4096 sign never
   gpg --armor --export > nook-cafe.asc
   gpg --armor --export-secret-keys > nook-cafe-private.asc
   ```

2. **Store the private key** as the repository secret
   `FLATPAK_GPG_PRIVATE_KEY` (Settings → Secrets and variables → Actions,
   or `gh secret set FLATPAK_GPG_PRIVATE_KEY < nook-cafe-private.asc`).
   Keep a copy somewhere safe, such as a password manager, then delete the
   file and the `GNUPGHOME` folder.
3. **Commit the public key** as `packaging/flatpak/nook-cafe.asc`. The
   workflow refuses to sign with any other key.
4. **Turn on Pages,** if the download page isn't live yet: Settings →
   Pages → Source: *GitHub Actions*.
5. **Publish the latest release:** Actions → Site → Run workflow, with its
   tag (e.g. `v2.0.2`).

### Keep the key

Every installed copy trusts this one key. If it's lost, the repository can't
be updated any more, and everyone would have to remove Nook Café's remote
and install again. If it leaks, someone could sign updates for it: make a
new key, publish, and tell users to reinstall. Never replace it otherwise.

### pacman repository

Built by the Site workflow's `arch` job, in an Arch Linux container, with
`packaging/arch/publish-repo.sh`. It makes the `nook-cafe` package for
x86_64 and aarch64 from the release's tarballs (the same recipe as the AUR
package, `packaging/arch/PKGBUILD`, named `nook-cafe` by
`prepare.sh --repo`), signs each package and the database with the Flatpak
repository's key, then installs it from the finished repository with
signatures required and checks what it installed. Only the latest release
is kept. It needs nothing beyond the Flatpak key: with the
`FLATPAK_GPG_PRIVATE_KEY` secret, both repositories are published.

The package's `nook-cafe` command is a launcher that sets
`NOOK_UPDATED_BY=pacman`, so from 2.1.0 on the app leaves update notices
to pacman. The release's `.pacman` file (from electron-builder) is also
named `nook-cafe`, but its install script makes `/usr/bin/nook-cafe`
itself, so pacman won't replace it in place: people remove the file's copy
first, as the README says.

### APT and DNF repositories

Built by the Site workflow's publish job from the release's `.deb` and
`.rpm` files, signed with the same key:

- **APT** (`packaging/deb/publish-repo.sh`): the `.deb` files for amd64 and
  arm64 with their index, under `apt/` on the site, and `nook-cafe.sources`
  for people to put in `/etc/apt/sources.list.d`. The key is the site's
  `nook-cafe.gpg`, trusted for this repository only (`Signed-By`).
- **DNF** (`packaging/rpm/publish-repo.sh`): only the index (`repodata/`,
  signed) goes on the site, under `rpm/`, with `nook-cafe.repo`. The index
  points dnf at the release page for the packages themselves, so the site
  doesn't carry them. dnf checks the index's signature
  (`repo_gpgcheck=1`, with the site's `nook-cafe.asc`), each package's
  checksum in it, and each package's own signature (`gpgcheck=1`).
- **Signing the `.rpm` files:** the Build's release job signs them
  (`packaging/rpm/sign.sh`) before the checksums and attestation, so the
  release's copies are the signed ones. The Release workflow passes it the
  `FLATPAK_GPG_PRIVATE_KEY` secret, for that step alone; a release stops
  without it. Releases before 2.3.0 have unsigned `.rpm` files, so the
  Site workflow publishes them without the DNF repository (the page
  offers the `.rpm` file instead, `NOOK_SITE_NO_DNF`).
- **openSUSE:** zypper ignores the index's pointer to the release page, so
  it can't use the DNF repository; see the roadmap.

Before publishing, the workflow serves the finished site locally and
installs from both repositories as the page says, in fresh Debian 12 and
13 and Ubuntu 24.04 containers (`packaging/deb/check-repo.sh`) and Fedora
41 and latest (`packaging/rpm/check-repo.sh`), with dependencies from each
distribution. The checks also make sure apt refuses the repository with
another key, dnf refuses an index that was changed, and the installed
package carries its signature. To run them
yourself, serve a built site and pass its address and the site's real one.

Installed from either repository, the app leaves updates to apt or dnf: it
looks for `/etc/apt/sources.list.d/nook-cafe.sources` or
`/etc/yum.repos.d/nook-cafe.repo` when it runs from `/opt/Nook Café`
(`updatedByStore` in `src/main/updates.js`). A `.deb` or `.rpm` installed
by hand, with neither file, still shows its own update notice.

## AUR

**Not set up yet; a future item** (see the roadmap). Until then, Arch users
have the pacman repository above. (New AUR accounts were paused in December 2026
while the AUR dealt with automated sign-ups; the Arch news feed and the
aur-general list say when registration reopens.) Until it is, the
README's Arch Linux section offers the pacman repository and the
`.pacman` file; when the package is on the AUR, add it there (e.g. "or from
the AUR with your helper: `yay -S nook-cafe-bin`").

`nook-cafe-bin` on the AUR is built from the release's Linux tarballs, with
the recipe in `packaging/arch/PKGBUILD`. Every CI build checks it: the
`arch` job builds the package from that run's tarball in an Arch Linux
container, runs `namcap` and installs it (`packaging/arch/check.sh`), and a
release isn't drafted unless it passes. When a release is published,
`.github/workflows/aur.yml` fills in the version and the checksums from the
release's `SHA256SUMS` (`packaging/arch/prepare.sh`), checks the package
again against the real downloads, and pushes `PKGBUILD` and `.SRCINFO` to
the AUR. Change the recipe here, not on the AUR: each release overwrites it.

### Setting it up (once)

1. Make an account on <https://aur.archlinux.org>.
2. Make an SSH key just for publishing, and add its public half to the
   account (My Account → SSH Public Key):

   ```sh
   ssh-keygen -t ed25519 -N '' -C 'nook-cafe AUR publishing' -f aur-nook-cafe
   ```

3. Store the private half (`aur-nook-cafe`) as the repository secret
   `AUR_SSH_PRIVATE_KEY`, then delete the file. Without the secret the AUR
   workflow still builds and checks the package, but doesn't push.
4. The AUR package carries `LICENSE` beside `PKGBUILD` (2.0.2's
   downloads don't include it), and the workflow pushes all three.
5. The first push creates `nook-cafe-bin` on the AUR, with you as its
   maintainer. To publish the current release, run Actions → AUR → Run
   workflow with its tag.

The AUR's host key is checked against the fingerprint Arch published
(Ed25519 `SHA256:RFzBCUItH9LZS0cKB5UE6ceAYhBD5C8GeOBip8Z11+4`); if Arch ever
changes it, update `aur.yml`.

## Snap Store

**A future item, not set up yet** (the account exists). Until it is, the
README only offers the `.snap` files, installed with `--dangerous` and
never updated by snapd; the app's own notice says when a new version is
out. When Nook Café is
in the store, change the README's snap row to `sudo snap install nook-cafe`
(updates on its own) and keep the file as the alternative.

The store is the only way snaps update on their own: snapd installs only
from Canonical's Snap Store, so there's no equivalent of our own Flatpak
repository. CI already builds what the store needs. The `snap` job makes
`nook-cafe-<version>-linux-amd64.snap` and `-arm64.snap` on runners of
each architecture (strict confinement, `core24`, grade `stable`, from
`build.snapcraft` in `package.json`), and the release carries both. Copies
from the store don't show the app's update notice, since the store updates
them; copies installed from a file (revision `x1`, `x2`...) do
(`src/main/updates.js`).

### Setting it up (once)

1. **Make a Snap Store account** at <https://snapcraft.io> (an Ubuntu One
   account). Its display name is shown publicly as the snap's publisher,
   so pick one you're happy to have on the listing; it doesn't have to be
   your legal name.
2. **Install snapcraft and log in** on a Linux machine:

   ```sh
   sudo snap install snapcraft --classic
   snapcraft login
   ```

3. **Register the name:** `snapcraft register nook-cafe`. New names are
   reviewed by hand, usually within a business day. If `nook-cafe` isn't
   available, choose another and set it as `build.linux.executableName` in
   `package.json` so the snap's name matches.
4. **Upload the latest release** by hand, both architectures, from its
   downloads:

   ```sh
   snapcraft upload --release=stable nook-cafe-<version>-linux-amd64.snap
   snapcraft upload --release=stable nook-cafe-<version>-linux-arm64.snap
   ```

   Each upload goes through the store's automatic review first. If it's
   held for a person to look at (for example over an interface the snap
   uses), the dashboard says why; ask in the
   [store-requests](https://forum.snapcraft.io/c/store-requests)
   category of the Snapcraft forum.
5. **Fill in the listing** on the dashboard (snapcraft.io → My snaps →
   nook-cafe → Listing): the icon (`icons/nook.png`), a few screenshots,
   the website (<https://natethesage.github.io/nook-cafe/>), the source and
   issue links, and the license (ISC). The summary and description start
   from the snap's own details. Snaps from 2.1.0 on have the neutral ones;
   2.0.2's still name the games, so if you start with 2.0.2, rewrite them
   on the dashboard. Keep the listing clear of Nintendo names, like the
   other package descriptions.

6. **Let CI upload releases:** make store credentials limited to this
   snap and to uploading and releasing it:

   ```sh
   snapcraft export-login --snaps nook-cafe \
     --acls package_access,package_push,package_update,package_release \
     --expires 2027-12-31 snap-credentials
   ```

   Store the file's contents (not its path) as the repository secret
   `SNAPCRAFT_STORE_CREDENTIALS`, then delete the file. They expire on the
   date given; make new ones and replace the secret before then.

### Releasing to it

`.github/workflows/snap-store.yml` uploads each published release's snaps
and releases them to `stable`. It only takes the latest release, checks
the snaps against its `SHA256SUMS` and checks each one's name, version and
architecture before uploading. Releases before 2.1.0 have no arm64 snap,
so for those it uploads amd64 alone. Without the secret it checks the
snaps and stops with a warning instead of uploading.

To upload by hand, or to give testers a build first: Actions → Snap Store
→ Run workflow, with the tag and a channel (`candidate`, `beta` or
`edge`). Then, when it's ready for everyone:

```sh
snapcraft promote nook-cafe --from-channel candidate --to-channel stable
```

If the store's review holds an upload, the job fails with its reason.
Nothing is released until the review passes, and the dashboard shows
what's waiting.

## Known follow-ups

- **Build tool overrides.** electron-builder 26 depends on versions of
  `tar`, `minimatch` and `semver` with known advisories, and only
  electron-builder 27 (still in alpha) moves past them. `overrides` in
  `package.json` replaces just those vulnerable ranges with the versions 27
  uses, which keep the same API. When upgrading to electron-builder 27, delete
  the `overrides` block, reinstall, and check that `npm audit` stays clean.
  None of these packages ship inside the app.
- **`@electron/fuses`** stays on the same 1.x version electron-builder uses,
  so `test/check-fuses.js` reads the fuses with the code that wrote them.
  Move it to 2.x together with electron-builder 27.

## Tests

- `npm run test:unit`: sources and the download library, against a local
  fake music server (`test/helpers/music-server.js`). A few seconds.
- `npm run test:e2e`: the real app driven by Playwright, against the same fake
  server, so no network is needed and no real server is touched. About a
  minute. Needs Xvfb when headless (`xvfb-run`), a D-Bus session
  (`dbus-run-session`), and Python with PyGObject (`python3-gi`) for the fake
  tray host, which also reads the tray icon and menu the way a desktop does.
  The Wayland startup test runs when `weston` is installed and is skipped
  otherwise. `test/run-e2e.sh` starts Xvfb and D-Bus itself when they are
  missing.
- `test/packaged-smoke.sh <binary>`: a packaged, fused build (see above).

The app only accepts the fake server address (`NOOK_TEST_MUSIC_SERVER`) when
running unpackaged, and only as `http://127.0.0.1:<port>`.
