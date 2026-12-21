'use strict'

// System tray / menu bar icon.
//
// On Linux and other Unix desktops Electron publishes the icon over D-Bus as a
// StatusNotifierItem (the AppIndicator / KStatusNotifierItem protocol), which
// KDE, Cinnamon, XFCE, MATE, Budgie, Ubuntu's GNOME, waybar, etc. display on
// both X11 and Wayland. Stock GNOME shows nothing unless the "AppIndicator and
// KStatusNotifierItem Support" extension is installed, so we only rely on the
// tray when a StatusNotifierWatcher is actually present on the session bus.

const { Tray, Menu, nativeImage } = require('electron')
const path = require('path')
const dbus = require('./dbus')

const WATCHER = 'org.kde.StatusNotifierWatcher'

// On GNOME, Chromium hands the tray icon to the shell as a PNG in a fresh
// temporary folder (IconThemePath). Inside a Flatpak or Snap, /tmp is private
// to the sandbox, so the shell can't read the file and shows "…" instead.
// Point the temporary folder at one the host can see. Returns the folder used,
// or null when nothing needed changing. Call before the first Tray is created.
const shareTrayIconDir = (env = process.env, fs = require('fs')) => {
  const runtime = env.XDG_RUNTIME_DIR
  if (!runtime || !path.isAbsolute(runtime)) return null
  let dir = null
  if (env.FLATPAK_ID && /^[\w.-]+$/.test(env.FLATPAK_ID)) {
    dir = path.join(runtime, 'app', env.FLATPAK_ID) // shared with the host
  } else if (env.SNAP_NAME) {
    dir = runtime // snapd sets this to /run/user/<uid>/snap.<name>
  }
  if (!dir) return null
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  } catch (e) {
    return null
  }
  env.TMPDIR = dir
  return dir
}

const isWayland = () =>
  process.env.XDG_SESSION_TYPE === 'wayland' || !!process.env.WAYLAND_DISPLAY

class TrayController {
  // iconDir holds the macOS template icon; trayIconDir the current look's
  // tray icon (see setIconDir).
  constructor ({ appName = 'Nook Café', iconDir, trayIconDir = iconDir, onToggleWindow, onTogglePause, onOpenUpdate = () => {}, onQuit }) {
    this.appName = appName
    this.iconDir = iconDir
    this.trayIconDir = trayIconDir
    this.onToggleWindow = onToggleWindow
    this.onTogglePause = onTogglePause
    this.onOpenUpdate = onOpenUpdate
    this.onQuit = onQuit
    this.tray = null
    this.state = { playing: `${appName} – playing nothing`, paused: false, windowVisible: false, update: null } // the window starts hidden until it's shown
  }

  // Can a tray icon actually be seen right now?
  async isSupported () {
    if (process.env.NOOK_TRAY === '1') return true
    if (process.env.NOOK_TRAY === '0') return false
    if (process.platform === 'darwin' || process.platform === 'win32') return true
    const hasWatcher = await dbus.nameHasOwner(WATCHER)
    if (hasWatcher !== null) return hasWatcher
    // Could not ask D-Bus. Under X11 Electron can still fall back to an
    // XEmbed tray icon; Wayland has no fallback.
    return !isWayland()
  }

  icon () {
    if (process.platform === 'darwin') {
      // "Template" images adapt to the light/dark menu bar automatically.
      return nativeImage.createFromPath(path.join(this.iconDir, 'nookTemplate.png'))
    }
    return nativeImage.createFromPath(path.join(this.trayIconDir, 'nookTray.png'))
  }

  // Switch to another look's tray icon (macOS keeps its template icon).
  setIconDir (dir) {
    this.trayIconDir = dir
    if (this.tray && !this.tray.isDestroyed()) this.tray.setImage(this.icon())
  }

  // Create (or remove) the icon to match current tray support.
  async refresh () {
    const supported = await this.isSupported()
    if (supported && !this.tray) {
      this.tray = new Tray(this.icon())
      this.tray.on('click', () => this.onToggleWindow())
      this.render()
    } else if (!supported && this.tray) {
      this.destroy()
    }
    return supported
  }

  update (partial) {
    Object.assign(this.state, partial)
    this.render()
  }

  render () {
    if (!this.tray || this.tray.isDestroyed()) return
    const { playing, paused, windowVisible, update } = this.state
    this.tray.setToolTip(playing)
    // On Linux the menu must be set again whenever it changes.
    this.tray.setContextMenu(Menu.buildFromTemplate([
      { label: playing, enabled: false },
      { type: 'separator' },
      { label: windowVisible ? 'Hide window' : 'Show window', click: () => this.onToggleWindow() },
      { label: paused ? 'Play' : 'Pause', click: () => this.onTogglePause() },
      // A newer version is out: open its release page.
      ...(update ? [{ type: 'separator' }, { label: `Get ${this.appName} ${update}…`, click: () => this.onOpenUpdate() }] : []),
      { type: 'separator' },
      { label: `Quit ${this.appName}`, click: () => this.onQuit() }
    ]))
  }

  get active () {
    return !!this.tray && !this.tray.isDestroyed()
  }

  destroy () {
    if (this.tray && !this.tray.isDestroyed()) this.tray.destroy()
    this.tray = null
  }
}

module.exports = { TrayController, shareTrayIconDir }
