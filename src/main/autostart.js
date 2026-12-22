'use strict'

// "Open on startup" for every platform. Electron's setLoginItemSettings only
// covers macOS and Windows, so Linux and the BSDs use an XDG autostart entry,
// and the Flatpak uses the Background portal (it cannot write the host's
// autostart folder).

const { app } = require('electron')
const fs = require('fs')
const os = require('os')
const path = require('path')
const dbus = require('./dbus')

const HIDDEN_FLAG = '--hidden'

const isFlatpak = () => !!process.env.FLATPAK_ID || fs.existsSync('/.flatpak-info')

const AUTOSTART_COMMENT = 'Comment=Cozy hourly game music'
// What the entries written by Nook Desktop and earlier versions say.
const LEGACY_COMMENT = 'Comment=Animal Crossing hourly music'

const autostartDir = () => {
  const configHome = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config')
  return path.join(configHome, 'autostart')
}
const autostartFile = () => path.join(autostartDir(), 'nook-cafe.desktop')

// Earlier builds wrote nook-desktop.desktop (1.x) and nook-desktop-v2.desktop
// (before the Nook Café rename). Remove them, but only if they are ones we
// wrote, so two copies never start at login.
const LEGACY_ENTRIES = ['nook-desktop.desktop', 'nook-desktop-v2.desktop']
const removeLegacyEntry = async () => {
  for (const name of LEGACY_ENTRIES) {
    const legacy = path.join(autostartDir(), name)
    try {
      const text = await fs.promises.readFile(legacy, 'utf8')
      if (text.includes(LEGACY_COMMENT) || text.includes(AUTOSTART_COMMENT)) await fs.promises.rm(legacy, { force: true })
    } catch (err) {}
  }
}

const quote = (s) => `"${s.replace(/(["`$\\])/g, '\\$1').replace(/%/g, '%%')}"`

const usesXdgAutostart = () => process.platform !== 'darwin' && process.platform !== 'win32'

const linuxExecLine = () => {
  // An AppImage must be relaunched through the AppImage file, not the
  // temporary mount it runs from.
  if (process.env.APPIMAGE) return `${quote(process.env.APPIMAGE)} ${HIDDEN_FLAG}`
  // Set by packaging/unix/nook-cafe when running on a system Electron.
  if (process.env.NOOK_LAUNCHER) return `${quote(process.env.NOOK_LAUNCHER)} ${HIDDEN_FLAG}`
  if (!app.isPackaged) return `${quote(process.execPath)} ${quote(app.getAppPath())} ${HIDDEN_FLAG}`
  return `${quote(process.execPath)} ${HIDDEN_FLAG}`
}

const setLinux = async (enabled) => {
  const file = autostartFile()
  await removeLegacyEntry()
  if (!enabled) {
    await fs.promises.rm(file, { force: true })
    return { ok: true }
  }
  const entry = [
    '[Desktop Entry]',
    'Type=Application',
    'Name=Nook Café',
    AUTOSTART_COMMENT,
    `Exec=${linuxExecLine()}`,
    'Icon=nook-cafe',
    'Terminal=false',
    'X-GNOME-Autostart-enabled=true',
    ''
  ].join('\n')
  await fs.promises.mkdir(path.dirname(file), { recursive: true })
  await fs.promises.writeFile(file, entry)
  return { ok: true }
}

const setFlatpak = async (enabled) => {
  const res = await dbus.requestBackground({
    autostart: enabled,
    commandline: ['run.sh', HIDDEN_FLAG],
    reason: 'Start Nook Café when you log in'
  })
  return res.ok ? { ok: true } : { ok: false, error: res.error && res.error.message }
}

const setOpenOnStartup = async (enabled) => {
  enabled = !!enabled
  try {
    if (usesXdgAutostart()) {
      return isFlatpak() ? await setFlatpak(enabled) : await setLinux(enabled)
    }
    app.setLoginItemSettings({ openAtLogin: enabled, args: enabled ? [HIDDEN_FLAG] : [] })
    return { ok: true }
  } catch (err) {
    return { ok: false, error: err.message }
  }
}

// Was this launch started at login (so the window should stay in the tray)?
const startedHidden = () => {
  if (process.argv.includes(HIDDEN_FLAG)) return true
  if (process.platform === 'darwin') {
    try { return app.getLoginItemSettings().wasOpenedAtLogin } catch (err) { return false }
  }
  return false
}

module.exports = { setOpenOnStartup, startedHidden, isFlatpak }
