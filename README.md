# Nook Desktop

<p align="center">
  <img alt="nook desktop promotional" src="https://i.imgur.com/NnNdJ0d.png" />
</p>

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
npm start          # run from source
npm run lint
npm run dist       # build installers for the current platform (see "build" in package.json)
```

Linux builds produce an AppImage and a .deb; Windows an NSIS installer; macOS a
universal DMG (unsigned). The Flatpak is built from the Flathub packaging repo
([flathub/camp.nook.nookdesktop](https://github.com/flathub/camp.nook.nookdesktop));
after changing dependencies, regenerate its offline sources with
`./update-lock.sh <path-to-that-repo>`.

### How it fits together

- `index.js` – main process: windows, tray, IPC, startup.
- `src/main/library.js` – downloads, offline cache and background sync.
- `src/main/sources.js` – music sources and what each one provides.
- `src/main/tray.js` – tray icon (StatusNotifierItem/AppIndicator on Linux).
- `src/main/autostart.js` – open on startup (login items, XDG autostart, Flatpak portal).
- `src/preload/` – the only bridge between the windows and the rest of the app.
  Both windows run sandboxed with context isolation and no Node.js access.
- `app/main` – the window you see; `app/hidden` – the audio player.

### Music sources

Nook does not ship any music. It streams and caches it from:

- **Nook** (mn6's server) – every game, the rain sounds and all K.K. songs.
- **AC Music Extension** (acmusicext.com) – the four main games, with loop
  points from the [Animal Crossing Music extension](https://github.com/animal-crossing-music-extension/ac-music-extension)
  (zlib licence) for seamless looping.

The preferred source is chosen in settings; anything it lacks comes from the
other. Rain and the selected game are cached automatically for offline use;
"download all" fetches the rest. Both servers are run by volunteers, so the
downloader is deliberately gentle (two files at a time, never the same file twice).

### Tray on GNOME

Stock GNOME has no tray. Install the "AppIndicator and KStatusNotifierItem
Support" extension (preinstalled on Ubuntu) to get Nook's tray icon. Without it,
the minimize button simply minimizes the window.
