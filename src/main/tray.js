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

const isWayland = () =>
  process.env.XDG_SESSION_TYPE === 'wayland' || !!process.env.WAYLAND_DISPLAY

class TrayController {
  constructor ({ appName = 'Nook Desktop v2', iconDir, onToggleWindow, onTogglePause, onQuit }) {
    this.appName = appName
    this.iconDir = iconDir
    this.onToggleWindow = onToggleWindow
    this.onTogglePause = onTogglePause
    this.onQuit = onQuit
    this.tray = null
    this.state = { playing: `${appName} – playing nothing`, paused: false, windowVisible: true }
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
    return nativeImage.createFromPath(path.join(this.iconDir, 'nookTray.png'))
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
    const { playing, paused, windowVisible } = this.state
    this.tray.setToolTip(playing)
    // On Linux the menu must be set again whenever it changes.
    this.tray.setContextMenu(Menu.buildFromTemplate([
      { label: playing, enabled: false },
      { type: 'separator' },
      { label: windowVisible ? 'Hide window' : 'Show window', click: () => this.onToggleWindow() },
      { label: paused ? 'Play' : 'Pause', click: () => this.onTogglePause() },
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

module.exports = { TrayController }
