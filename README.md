# Nook Café

[![Build](https://github.com/NateTheSage/nook-cafe/actions/workflows/build.yml/badge.svg)](https://github.com/NateTheSage/nook-cafe/actions/workflows/build.yml)

Cozy hourly game music for your desktop, with rain, town tunes and K.K. on
Saturday nights. A continuation of Nook Desktop.

Nook Café plays the Animal Crossing hourly music on the hour, on Windows,
macOS, Linux and FreeBSD. It is a refreshed continuation of Nook Desktop by
mn6, built on the Flatpak fork by OpenSauce04. Settings and downloaded music
from earlier Nook versions carry over. See [Credits](#credits).

<p align="center">
  <img alt="Nook Café's home, settings, K.K. playlist and town tune windows in the new look, The Perch" src="docs/screenshots/promo.png" width="270" />
  <img alt="The same windows in the dark look, Night Owl" src="docs/screenshots/promo-night.png" width="270" />
  <img alt="The same windows in the original look, Classic Nook Desktop" src="docs/screenshots/promo-classic.png" width="270" />
</p>
<p align="center"><em>The new look, The Perch, its dark version, Night Owl, and the original, Classic Nook Desktop.</em></p>

## What's new in Nook Café

**Looks**
- A new default look, **The Perch**: warm cream and coffee colors, the
  Nunito font and a matching icon that is easier to spot on the taskbar and in
  the tray.
- **Night Owl** (2.2): The Perch after closing time, in dark coffee and tan.
  New installs **follow the system**, showing The Perch while the desktop is
  in light mode and Night Owl in dark mode; either can also be chosen to
  stay put.
- The original purple look is still there as **Classic Nook Desktop**, under
  *look* in settings. The window and tray icons change with the look.
- Text and controls meet WCAG AA contrast, and focus rings appear when you
  move around with the keyboard (not on every click).

**Music**
- On first run, Nook Café offers to download all the music at once (about
  650 MB) so everything plays without an internet connection. Say *not now*
  and it keeps your game's music and the rain, and downloads the rest the
  first time it plays; the "download all" buttons in settings are there
  whenever you change your mind.
- A second music source, AC Music Extension, with seamless loops for the main
  four games.
- Faster, more reliable downloads that resume, include the rain, and give up
  cleanly on a stalled connection. A *download rain sounds* button gets just
  the rain.

**Desktop**
- A tray icon on Linux (StatusNotifierItem/AppIndicator: KDE, Cinnamon, XFCE,
  Ubuntu GNOME, waybar and more), with play/pause and show/hide.
- Closing the window keeps the music playing, in the tray or minimized to
  the taskbar; turn it off in settings. Opening Nook Café again brings back
  the existing window.
- Native Wayland support, and open on startup works on Linux and in the
  Flatpak.
- A note in the window and the tray when a new version is out, linking to its
  download page. Nook Café asks GitHub once a day and installs nothing itself;
  turn it off with *Check for updates* in settings.

**Under the hood**
- A current Electron, with sandboxed windows and nothing loaded from remote
  servers except music and the daily update check (see [security notes](docs/DEVELOPMENT.md#security-notes)).
- Packages for most platforms (see the table below).
- Unit and end-to-end tests run on every push.

<details>
<summary>From the original Nook Desktop (mn6)</summary>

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
</details>

## Installing

Download Nook Café from its [download page](https://natethesage.github.io/nook-cafe/)
or the [latest release](https://github.com/NateTheSage/nook-cafe/releases/latest).
It tells you when a newer version is out.

| System | Download |
| --- | --- |
| Windows | `win-setup.exe` (installer), `win-portable.exe`, or a `win-x64` / `win-arm64` zip |
| macOS | `mac-universal.dmg` (Intel and Apple silicon) |
| Linux | `.AppImage`, `.deb`, `.rpm`, `.pacman`, `.flatpak`, `.snap` or `.tar.gz`, for x86_64 or arm64 |
| FreeBSD and other Unix | `unix-app.tar.gz`, which runs on your system's Electron |

`SHA256SUMS` lists every file's checksum. From 2.2 on, every file also has a
build attestation, a signed record that this repository's release workflow
built it, so you can check that a download is the real thing with the
[GitHub CLI](https://cli.github.com/):

```bash
gh attestation verify nook-cafe-2.2.0-win-setup.exe --repo NateTheSage/nook-cafe
```

### Opening it the first time on Windows and macOS

The Windows and macOS builds aren't signed by Microsoft or Apple yet, so each
asks once before opening Nook Café:

- **Windows:** your browser may say the file "isn't commonly downloaded":
  choose *Keep* (in Edge, under *…*, then *Show more* and *Keep anyway*).
  Opening it, a blue window says **"Windows protected your PC"**: Microsoft
  Defender SmartScreen "prevented an unrecognized app from starting". Choose
  *More info*; it shows "Unknown publisher" and a *Run anyway* button.
- **macOS 15 Sequoia and later:** drag Nook Café into Applications and open
  it. macOS says **"Nook Café" Not Opened**: "Apple could not verify "Nook
  Café" is free of malware". Choose *Done*, open *System Settings → Privacy &
  Security*, scroll down to "Nook Café was blocked to protect your Mac", and
  choose *Open Anyway*, then *Open Anyway* again and your password.
- **macOS 14 and earlier:** Control-click the app, choose *Open*, then *Open*
  again.
- If macOS says the app **"is damaged and can't be opened"**, run
  `xattr -dr com.apple.quarantine "/Applications/Nook Café.app"` in
  Terminal, then open it again.

Each asks only the first time. The Mac disk image's window shows these steps
too.

### Which Linux package?

Every Linux package is the same app; pick the one that suits your system.
Nook Café's own repositories (APT, DNF, pacman and Flatpak) keep it up to
date along with the rest of your system. Installed from a downloaded file
instead, it shows a notice when a new version is out, and you update by
installing the newer file the same way.

| Package | Best for | Install |
| --- | --- | --- |
| `.deb` | Debian, Ubuntu, Mint, Pop!\_OS | See [Debian and Ubuntu](#debian-and-ubuntu) below |
| `.rpm` | Fedora, RHEL, openSUSE | See [Fedora](#fedora) below (openSUSE: `sudo zypper install ./nook-cafe-*.rpm`) |
| pacman | Arch, Manjaro, EndeavourOS | See [Arch Linux](#arch-linux) below |
| Flatpak | Any distribution with Flatpak, including immutable ones (Silverblue, SteamOS, Bazzite) | See [Flatpak](#flatpak) below |
| `.AppImage` | Trying it without installing anything | `chmod +x nook-cafe-*.AppImage`, then run it |
| `.snap` | Ubuntu and other systems with snapd | `sudo snap install --dangerous nook-cafe*.snap` |
| `.tar.gz` | Anything else | Unpack it anywhere and run `nook-cafe` inside |

Notes:

- **Snap** needs `--dangerous` because the file isn't from the Snap Store,
  so it doesn't update on its own.
- **AppImage** carries update information, so
  [Gear Lever](https://github.com/mijorus/gearlever), AppImageLauncher or
  AppImageUpdate can keep it up to date from the releases, downloading only
  what changed.
- **arm64** (Raspberry Pi 4 and 5, ARM laptops): every package also comes
  in an arm64 version (`arm64` or `aarch64` in the file name).

### Flatpak

Nook Café has its own Flatpak repository. Install from it once, and
`flatpak update` and your software center keep it up to date. On the
[download page](https://natethesage.github.io/nook-cafe/#flatpak), choose
*open in your software center*, or run:

```sh
flatpak install --user https://natethesage.github.io/nook-cafe/nook-cafe.flatpakref
```

The repository is signed, and Flatpak checks every update against its key
(fingerprint `958032F3 E74D3D92 CEE73087 10323BBF 820FB5D5`).

You can also download the `.flatpak` file from the release and install it
with `flatpak install --user nook-cafe-*.flatpak`. Like the other files, it
tells you when a new version is out, and you update by installing the
newer file.

To move from the file to the repository, remove the file's copy first
(`flatpak uninstall --user io.github.NateTheSage.nook-cafe`; your settings
are kept), then install from the repository.

The runtime comes from Flathub, which Flatpak sets up the first
time if it isn't there yet. Nook Café itself isn't on Flathub. Settings from
the 1.x Flatpak (`camp.nook.nookdesktop`) don't carry over to the new app ID.

### Debian and Ubuntu

Nook Café has its own APT repository, for Debian, Ubuntu, Linux Mint,
Pop!\_OS and the like, on amd64 and arm64. Add it once, and `apt upgrade`
(and your software updater) keep Nook Café up to date:

```sh
sudo install -d -m 0755 /etc/apt/keyrings
sudo wget -qO /etc/apt/keyrings/nook-cafe.gpg https://natethesage.github.io/nook-cafe/nook-cafe.gpg
sudo wget -qO /etc/apt/sources.list.d/nook-cafe.sources https://natethesage.github.io/nook-cafe/apt/nook-cafe.sources
sudo apt update
sudo apt install nook-cafe
```

The repository is signed with the same key as the others (fingerprint
`958032F3 E74D3D92 CEE73087 10323BBF 820FB5D5`), and apt trusts the key for
this repository alone.

You can also download the `.deb` from the release, and open it in your
software center or run `sudo apt install ./nook-cafe-*.deb`. Then it tells
you when a new version is out. To move to the repository, add it as above:
the next update comes from it.

### Fedora

Nook Café has its own DNF repository, for Fedora and the like, on x86_64
and aarch64. Add it once, and `dnf upgrade` (and your software center)
keep Nook Café up to date:

```sh
sudo curl -fsSLo /etc/yum.repos.d/nook-cafe.repo https://natethesage.github.io/nook-cafe/rpm/nook-cafe.repo
sudo dnf install nook-cafe
```

The first time, dnf asks you to trust its key: check that the fingerprint is
`958032F3 E74D3D92 CEE73087 10323BBF 820FB5D5`. The repository's list of
packages lives on the site; the packages themselves are the release's own
`.rpm` files. Both are signed, and dnf checks both (from 2.3.0).

openSUSE's zypper can't use this repository yet, so on openSUSE install the
`.rpm` file with `sudo zypper install ./nook-cafe-*.rpm`.

You can also download the `.rpm` from the release and install it with
`sudo dnf install ./nook-cafe-*.rpm`. Then it tells you when a new version
is out. To move to the repository, add it as above.

### Arch Linux

Nook Café has its own pacman repository, for Arch, Manjaro, EndeavourOS and
other Arch-based systems, on x86_64 and aarch64. Add it once, and
`pacman -Syu` keeps Nook Café up to date with the rest of your system.

First, trust its signing key. It's the same key as the Flatpak
repository's, with the fingerprint `958032F3 E74D3D92 CEE73087 10323BBF
820FB5D5`. pacman trusts a key you sign this way for packages from any
repository, so check that the fingerprint matches:

```sh
curl -fsSLO https://natethesage.github.io/nook-cafe/nook-cafe.gpg
sudo pacman-key --add nook-cafe.gpg
sudo pacman-key --lsign-key 958032F3E74D3D92CEE7308710323BBF820FB5D5
```

Then add these lines to the end of `/etc/pacman.conf`:

```ini
[nook-cafe]
Server = https://natethesage.github.io/nook-cafe/arch/$arch
```

And install it:

```sh
sudo pacman -Syu nook-cafe
```

You can also download the `.pacman` file from the release and install it
with `sudo pacman -U nook-cafe-*.pacman`; like the other files, it tells you
when a new version is out. To move from the file to the repository, remove
it first (`sudo pacman -R nook-cafe`; your settings are kept), then install
from the repository.

Nook Café isn't on the AUR yet; see the [roadmap](docs/ROADMAP.md).

## Tray on GNOME

Stock GNOME has no tray. Install the "AppIndicator and KStatusNotifierItem
Support" extension (preinstalled on Ubuntu) to get the tray icon. Without it,
closing the window minimizes it to the taskbar and the music keeps playing;
quit from Settings, or turn off "Keep playing when the window is closed".

## Screen readers

Every button, list and slider has a name, and the town tune's notes are read
in words. Move around with Tab, Shift+Tab and the arrow keys; Escape goes
back from the K.K. playlist and the tune editor.

**Known limitation on Windows:** Narrator's own cursor and NVDA's mouse
tracking find the whole window instead of the control you're on. This is a
bug in Electron, which Nook Café is built on
([electron/electron#42945](https://github.com/electron/electron/issues/42945)),
not yet fixed in a release. Moving with the keyboard reads each control as
usual. Closing the window sends Nook Café to the tray, so there's no window
left to read; minimize it instead to keep it within reach.

## Credits

- **mn6** – created Nook, from the original browser extension to Nook Desktop.
- **OpenSauce04** – Flatpak and Linux support, tray icon, chime tuning.
- **NoodleSushi** (open on startup), **Ardi C. (Zaski)** (French translation),
  **albanobattistella** (Italian translation), **Alban Zekthi** (Wild World /
  City Folk labels).
- The Perch's colors were inspired by
  [Animalese Typing Desktop](https://github.com/joshxviii/animalese-typing-desktop)
  by joshxviii. Its font is [Nunito](https://github.com/googlefonts/nunito)
  (SIL Open Font License, `app/main/font/Nunito-OFL.txt`).
- Music hosted by mn6 and by the
  [Animal Crossing Music extension](https://github.com/animal-crossing-music-extension/ac-music-extension)
  project, whose loop points (zlib license) Nook uses.

The same list appears in the app under "credits". Animal Crossing music and
K.K. Slider are © Nintendo. Nook Café is a fan project and is not affiliated
with Nintendo.

## License

Nook Café is shared under the [ISC license](LICENSE), the license mn6 chose
for Nook Desktop. It keeps the copyright notice of mn6, OpenSauce04 and the
other Nook Desktop contributors in every copy. It covers the app's code only,
not the music it plays or the games' names and artwork.

## Contributing

Building, testing and how the app fits together are in
[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md); upgrading Electron and releasing
are in [MAINTAINING.md](MAINTAINING.md).
What might come next is in [docs/ROADMAP.md](docs/ROADMAP.md).
See [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request, and
report security problems privately as described in [SECURITY.md](SECURITY.md).
