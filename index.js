'use strict'

const {
  app,
  BrowserWindow,
  ipcMain,
  net,
  powerMonitor,
  session,
  shell
} = require('electron')
const fs = require('fs')
const path = require('path')
const { pathToFileURL } = require('url')

const pkg = require('./package.json')
const { settings, PLAYER_KEYS } = require('./src/main/settings')
const { Library } = require('./src/main/library')
const { TrayController } = require('./src/main/tray')
const autostart = require('./src/main/autostart')

const PROJECT_URL = pkg.homepage
const APP_NAME = pkg.productName // "Nook Desktop v2"

// ---- Paths ------------------------------------------------------------------

// Keep using the folder earlier versions wrote to. The Flatpak builds used
// "nook-desktop"; mn6's builds may have used the product name "Nook". New
// installs use "nook-desktop-v2".
const appData = app.getPath('appData')
const existingDataDir = ['nook-desktop-v2', 'nook-desktop', 'Nook']
  .map(name => path.join(appData, name))
  .find(dir => fs.existsSync(path.join(dir, 'userSettings')))
app.setPath('userData', existingDataDir || path.join(appData, 'nook-desktop-v2'))

const userSettingsPath = path.join(app.getPath('userData'), 'userSettings')
settings.init(userSettingsPath)

const iconDir = app.isPackaged
  ? path.join(process.resourcesPath, 'icons')
  : path.join(__dirname, 'icons')

const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(__dirname, rel), 'utf8'))
const kkSongs = readJson('app/kk.json')

// ---- State ------------------------------------------------------------------

let win = null
let playerWin = null
let tray = null
let library = null
let lastConfigs = null
let quitting = false
let playerPaused = false

const log = (...args) => { if (!app.isPackaged) console.log('[nook]', ...args) }

const toWindow = (args) => {
  if (win && !win.isDestroyed()) win.webContents.send('toWindow', args)
}
const toPlayer = (args) => {
  if (playerWin && !playerWin.isDestroyed()) playerWin.webContents.send('toPlayer', args)
}

// ---- Window visibility ------------------------------------------------------

const showWindow = () => {
  if (!win) return
  if (win.isMinimized()) win.restore()
  win.setSkipTaskbar(false)
  if (app.dock) app.dock.show()
  win.show()
  win.focus()
  if (tray) tray.update({ windowVisible: true })
}

const hideToTray = () => {
  win.hide()
  win.setSkipTaskbar(true)
  if (app.dock) app.dock.hide()
  tray.update({ windowVisible: false })
}

// The window's "minimize" button: tuck into the tray when one is visible,
// otherwise minimize normally so the window can always be found again.
const minimizeWindow = async () => {
  const hasTray = await tray.refresh()
  toWindow(['trayAvailable', hasTray]) // keep the button's tooltip accurate
  if (hasTray) hideToTray()
  else win.minimize()
}

const toggleWindow = () => {
  if (win.isVisible() && !win.isMinimized()) hideToTray()
  else showWindow()
}

const quit = () => {
  quitting = true
  if (tray) tray.destroy()
  app.quit()
}

// ---- Security -----------------------------------------------------------------

const appRoot = pathToFileURL(path.join(__dirname, 'app')).href + '/'

// Only accept IPC from our own two pages.
const fromWindow = (event, which) => {
  const wc = which === 'player' ? playerWin && playerWin.webContents : win && win.webContents
  if (!wc || event.sender !== wc) return false
  const url = event.senderFrame && event.senderFrame.url
  return typeof url === 'string' && url.startsWith(appRoot)
}

const lockDown = () => {
  // Nook never needs the microphone, camera, notifications, etc.
  session.defaultSession.setPermissionRequestHandler((wc, permission, respond) => respond(false))
  session.defaultSession.setPermissionCheckHandler(() => false)

  app.on('web-contents-created', (event, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', (e) => e.preventDefault())
    contents.on('will-attach-webview', (e) => e.preventDefault())
  })
}

const securePrefs = (preload) => ({
  preload: path.join(__dirname, 'src', 'preload', preload),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
  webSecurity: true,
  spellcheck: false,
  backgroundThrottling: false
})

// ---- Windows ----------------------------------------------------------------

const createWindows = (startHidden) => {
  win = new BrowserWindow({
    width: 400,
    height: 500,
    show: false,
    autoHideMenuBar: true,
    transparent: true,
    frame: false,
    resizable: false,
    maximizable: false,
    title: APP_NAME,
    icon: path.join(iconDir, 'nook.png'),
    webPreferences: securePrefs('ui.js')
  })
  win.loadFile(path.join(__dirname, 'app', 'main', 'index.html'))

  win.once('ready-to-show', async () => {
    if (startHidden && await tray.refresh()) {
      hideToTray()
    } else {
      win.show()
      if (startHidden) win.minimize()
    }
  })

  // Closing the window (button, Alt+F4, Cmd+Q) quits Nook.
  win.on('close', () => { if (!quitting) quit() })
  win.on('show', () => tray && tray.update({ windowVisible: true }))
  win.on('hide', () => tray && tray.update({ windowVisible: false }))

  playerWin = new BrowserWindow({
    width: 500,
    height: 500,
    show: false,
    skipTaskbar: true,
    focusable: false,
    webPreferences: securePrefs('player.js')
  })
  playerWin.setSkipTaskbar(true)
  playerWin.loadFile(path.join(__dirname, 'app', 'hidden', 'index.html'))
}

// ---- IPC: main window -------------------------------------------------------

const registerUiIpc = () => {
  ipcMain.handle('ui:init', async (event) => {
    if (!fromWindow(event, 'ui')) return null
    const translations = {
      en: readJson('app/main/i18n/Nook_English.json'),
      es: readJson('app/main/i18n/Nook_Spanish.json'),
      de: readJson('app/main/i18n/Nook_German.json'),
      it: readJson('app/main/i18n/Nook_Italian.json'),
      fr: readJson('app/main/i18n/Nook_French.json'),
      cn: readJson('app/main/i18n/Nook_Chinese.json')
    }
    return {
      translations,
      changelog: readJson('app/release-log.json'),
      credits: readJson('app/credits.json'),
      kkSongs,
      version: app.getVersion(),
      platform: process.platform,
      trayAvailable: await tray.refresh()
    }
  })

  // The page is ready for messages: resend the settings if the player
  // finished loading first.
  ipcMain.on('ui:ready', (event) => {
    if (fromWindow(event, 'ui') && lastConfigs) toWindow(lastConfigs)
  })

  ipcMain.on('min', (event) => { if (fromWindow(event, 'ui')) minimizeWindow() })
  ipcMain.on('close', (event) => { if (fromWindow(event, 'ui')) quit() })
  ipcMain.on('openProject', (event) => {
    if (fromWindow(event, 'ui') && /^https:\/\//.test(PROJECT_URL)) shell.openExternal(PROJECT_URL)
  })

  ipcMain.on('toPlayer', (event, args) => {
    if (fromWindow(event, 'ui') && Array.isArray(args)) toPlayer(args)
  })

  ipcMain.on('library:download', async (event, kind) => {
    if (!fromWindow(event, 'ui')) return
    const progress = (n) => toWindow(['bar', n])
    const result = kind === 'kk'
      ? await library.syncAllKK(progress)
      : await library.syncAllHourly(progress)
    if (result === 'failed') toWindow(['error', 'failedToDownload'])
    toWindow(['downloadDoneAll'])
  })

  ipcMain.on('clearSettings', async (event) => {
    if (!fromWindow(event, 'ui')) return
    toWindow(['bar', 1])
    await settings.clear()
    toWindow(['bar', 50])
    await fs.promises.rm(path.join(userSettingsPath, 'sound'), { recursive: true, force: true })
    toWindow(['bar', 100])
    app.relaunch()
    quit()
  })
}

// ---- IPC: player ------------------------------------------------------------

// Settings changes that affect what should be kept offline.
const SYNC_TRIGGERS = new Set(['game', 'musicSource', 'preferNoDownload'])

const registerPlayerIpc = () => {
  ipcMain.handle('player:init', (event) => {
    if (!fromWindow(event, 'player')) return null
    const stored = {}
    for (const key of PLAYER_KEYS) stored[key] = settings.get(key)
    return { settings: stored, kkSongs, version: app.getVersion(), counts: library.counts() }
  })

  ipcMain.handle('player:chime', (event) => {
    if (!fromWindow(event, 'player')) return null
    return fs.readFileSync(path.join(__dirname, 'app', 'hidden', 'chime.ogg'))
  })

  ipcMain.handle('settings:set', async (event, key, value) => {
    if (!fromWindow(event, 'player') || !PLAYER_KEYS.includes(key)) return false
    // Every setting is stored as a small plain object, e.g. { volume: 50 }.
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false
    await settings.set(key, value)
    if (SYNC_TRIGGERS.has(key)) library.scheduleAutoSync(2000)
    if (key === 'openOnStartup') {
      const res = await autostart.setOpenOnStartup(value && value.enabled)
      if (!res.ok) {
        log('autostart failed:', res.error)
        // Don't leave the checkbox claiming something that didn't happen.
        if (value && value.enabled) {
          await settings.set('openOnStartup', { enabled: false })
          toWindow(['setStartup', false])
        }
        toWindow(['error', 'failedToSetStartup'])
      }
    }
    return true
  })

  ipcMain.handle('library:load', async (event, track) => {
    if (!fromWindow(event, 'player')) return null
    return library.load(track)
  })

  ipcMain.on('toWindow', (event, args) => {
    if (!fromWindow(event, 'player') || !Array.isArray(args)) return
    if (args[0] === 'configs') lastConfigs = args
    toWindow(args)
  })

  ipcMain.on('playing', (event, args) => {
    if (!fromWindow(event, 'player')) return
    const [game, track] = Array.isArray(args) ? args : []
    const playing = game ? `${APP_NAME} – playing ${game} (${track})` : `${APP_NAME} – playing nothing`
    tray.update({ playing })
  })

  ipcMain.on('player:state', (event, state) => {
    if (!fromWindow(event, 'player') || !state) return
    playerPaused = !!state.paused
    tray.update({ paused: playerPaused })
    toWindow(['setPaused', playerPaused])
  })
}

// ---- Startup ----------------------------------------------------------------

app.disableHardwareAcceleration()

// Wayland matches windows to their .desktop entry by this name. Native
// packages use nook-desktop-v2.desktop (package.json "desktopName"); the Flatpak
// must use its app ID.
if (process.env.FLATPAK_ID) app.setDesktopName(`${process.env.FLATPAK_ID}.desktop`)

if (process.platform === 'win32') app.setAppUserModelId('camp.nook.nookdesktop')

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  // Launching the app again brings the existing window back.
  app.on('second-instance', () => showWindow())

  app.whenReady().then(async () => {
    lockDown()

    let countsTimer = null
    library = new Library({
      dataPath: userSettingsPath,
      settings,
      kkSongs,
      fetch: (url, opts) => net.fetch(url, opts),
      onLog: log,
      onCountsChanged: () => {
        clearTimeout(countsTimer)
        countsTimer = setTimeout(() => toWindow(['offlineCounts', library.counts()]), 300)
      }
    })

    tray = new TrayController({
      appName: APP_NAME,
      iconDir,
      onToggleWindow: toggleWindow,
      onTogglePause: () => toPlayer(['paused', !playerPaused]),
      onQuit: quit
    })
    await tray.refresh()

    registerUiIpc()
    registerPlayerIpc()
    createWindows(autostart.startedHidden())

    powerMonitor.on('suspend', () => toPlayer(['pauseIfPlaying']))

    library.scheduleAutoSync(10000)
  })

  app.on('before-quit', () => {
    quitting = true
    if (tray) tray.destroy()
  })
}
