'use strict'

const {
  app,
  BrowserWindow,
  ipcMain,
  net,
  powerMonitor,
  protocol,
  session,
  shell
} = require('electron')
const fs = require('fs')
const path = require('path')

const pkg = require('./package.json')
const { settings, PLAYER_KEYS } = require('./src/main/settings')
const { Library } = require('./src/main/library')
const { TrayController, shareTrayIconDir } = require('./src/main/tray')
const autostart = require('./src/main/autostart')
const appProtocol = require('./src/main/app-protocol')
const sources = require('./src/main/sources')
const { UpdateChecker, updatedByStore } = require('./src/main/updates')

// The automated tests (test/) serve the music from a local fake server.
// Never honoured in a packaged build.
const TESTING = !app.isPackaged && !!process.env.NOOK_TEST_MUSIC_SERVER
if (TESTING) sources.useTestServer(process.env.NOOK_TEST_MUSIC_SERVER)

const PROJECT_URL = pkg.homepage

// The tests answer the update check from a local server too, given as
// http://127.0.0.1:<port>/...; without one, tests never check.
const testUpdateApi = () => {
  const url = process.env.NOOK_TEST_UPDATE_API || ''
  return /^http:\/\/127\.0\.0\.1:\d+\//.test(url) ? url : null
}
const APP_NAME = pkg.productName // "Nook Café"

// ---- Paths ------------------------------------------------------------------

// Keep using the folder earlier versions wrote to: "nook-desktop-v2" before
// the Nook Café rename, "nook-desktop" in the 1.x Flatpak builds, and maybe
// "Nook" in mn6's builds. New installs use "nook-cafe".
const appData = app.getPath('appData')
const existingDataDir = ['nook-cafe', 'nook-desktop-v2', 'nook-desktop', 'Nook']
  .map(name => path.join(appData, name))
  .find(dir => fs.existsSync(path.join(dir, 'userSettings')))
app.setPath('userData', existingDataDir || path.join(appData, 'nook-cafe'))

const userSettingsPath = path.join(app.getPath('userData'), 'userSettings')
settings.init(userSettingsPath)

const iconDir = app.isPackaged
  ? path.join(process.resourcesPath, 'icons')
  : path.join(__dirname, 'icons')

// ---- Looks --------------------------------------------------------------------

// "cafe" is Nook Café's own look; "classic" is the purple Nook Desktop look.
// The page styles itself from the setting; the main process swaps the window
// and tray icons to match.
// "cafe" is the look shown as The Perch; "classic" is the original Nook Desktop look.
const LOOKS = ['cafe', 'classic']
const DEFAULT_LOOK = 'cafe'
const currentLook = () => {
  const look = settings.get('look').look
  return LOOKS.includes(look) ? look : DEFAULT_LOOK
}
const lookIconDir = (look) => look === 'classic' ? path.join(iconDir, 'classic') : iconDir

const applyLook = (look) => {
  if (win && !win.isDestroyed() && process.platform !== 'darwin') {
    win.setIcon(path.join(lookIconDir(look), 'nook.png'))
  }
  if (tray) tray.setIconDir(lookIconDir(look))
}

const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(__dirname, rel), 'utf8'))
const kkSongs = readJson('app/kk.json')

// ---- State ------------------------------------------------------------------

let win = null
let playerWin = null
let tray = null
let library = null
let updates = null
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

const minimizeWindow = () => {
  if (win.isMinimized()) return
  win.minimize()
}

// Unless the user turned it off, closing the window keeps the music playing:
// in the tray when one is visible, otherwise minimized to the taskbar, so the
// window can always be found again. Quit from the tray menu or Settings.
const keepsPlayingOnClose = () => settings.get('closeToBackground').enabled !== false

const closeWindow = async () => {
  if (!keepsPlayingOnClose()) return quit()
  const hasTray = await tray.refresh()
  toWindow(['trayAvailable', hasTray]) // keep the button's tooltip accurate
  if (hasTray) hideToTray()
  else minimizeWindow()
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

// ---- Updates ------------------------------------------------------------------

// Tell the page and the tray whether a newer version is out.
const showUpdateState = (state) => {
  toWindow(['updates', state])
  if (tray) tray.update({ update: state.available })
}

const openUpdatePage = () => {
  const url = updates && updates.releaseUrl()
  if (url && url.startsWith(PROJECT_URL + '/releases/tag/v')) shell.openExternal(url)
}

// ---- Security -----------------------------------------------------------------

// The pages are served from nook://app/ (src/main/app-protocol.js), not file://.
const appRoot = appProtocol.ORIGIN + '/'
appProtocol.registerScheme(protocol)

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

const FIRST_SHOW_FALLBACK_MS = 500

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
    icon: path.join(lookIconDir(currentLook()), 'nook.png'),
    webPreferences: securePrefs('ui.js')
  })
  win.loadURL(appProtocol.pageUrl('main/index.html'))

  // Show the window once its first frame is painted. On Wayland, Chromium
  // doesn't paint a window that has never been mapped, so 'ready-to-show' may
  // never come: fall back to showing it shortly after the page has loaded.
  let shown = false
  const firstShow = async () => {
    if (shown) return
    shown = true
    if (startHidden && await tray.refresh()) {
      hideToTray()
    } else {
      win.show()
      if (startHidden) win.minimize()
    }
  }
  win.once('ready-to-show', firstShow)
  win.webContents.once('did-finish-load', () => setTimeout(firstShow, FIRST_SHOW_FALLBACK_MS))

  // The window manager's close (Alt+F4, the taskbar's "Close window") acts
  // like the close button. Quitting (tray menu, Cmd+Q, logout) still closes.
  win.on('close', (event) => {
    if (quitting) return
    event.preventDefault()
    closeWindow()
  })
  // Keep the tray's Show/Hide item in step with what's on screen. A minimized
  // window counts as hidden: clicking the item brings it back.
  const syncTray = () => tray && tray.update({ windowVisible: win.isVisible() && !win.isMinimized() })
  for (const event of ['show', 'hide', 'minimize', 'restore']) win.on(event, syncTray)

  playerWin = new BrowserWindow({
    width: 500,
    height: 500,
    show: false,
    skipTaskbar: true,
    focusable: false,
    webPreferences: securePrefs('player.js')
  })
  playerWin.setSkipTaskbar(true)
  playerWin.loadURL(appProtocol.pageUrl('hidden/index.html'))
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
      look: currentLook(),
      musicOfferAnswered: !!settings.get('musicOffer').answer,
      updates: updates.state(),
      trayAvailable: await tray.refresh()
    }
  })

  ipcMain.handle('ui:setUpdateCheck', async (event, enabled) => {
    if (!fromWindow(event, 'ui') || typeof enabled !== 'boolean') return updates.state()
    await updates.setEnabled(enabled)
    return updates.state()
  })

  // Open the release page of the newer version found, in the browser.
  ipcMain.on('ui:openUpdate', (event) => {
    if (fromWindow(event, 'ui')) openUpdatePage()
  })

  ipcMain.handle('ui:setLook', async (event, look) => {
    if (!fromWindow(event, 'ui') || !LOOKS.includes(look)) return currentLook()
    await settings.set('look', { look })
    applyLook(look)
    return look
  })

  // The page is ready for messages: resend the settings if the player
  // finished loading first.
  ipcMain.on('ui:ready', (event) => {
    if (fromWindow(event, 'ui') && lastConfigs) toWindow(lastConfigs)
  })

  ipcMain.on('min', (event) => { if (fromWindow(event, 'ui')) minimizeWindow() })
  ipcMain.on('close', (event) => { if (fromWindow(event, 'ui')) closeWindow() })
  ipcMain.on('quit', (event) => { if (fromWindow(event, 'ui')) quit() })
  ipcMain.on('openProject', (event) => {
    if (fromWindow(event, 'ui') && /^https:\/\//.test(PROJECT_URL)) shell.openExternal(PROJECT_URL)
  })

  ipcMain.on('toPlayer', (event, args) => {
    if (fromWindow(event, 'ui') && Array.isArray(args)) toPlayer(args)
  })

  const downloadLibrary = async (kind) => {
    const progress = (n) => toWindow(['bar', n])
    const result = kind === 'all'
      ? await library.syncAll(progress)
      : kind === 'kk'
        ? await library.syncAllKK(progress)
        : kind === 'rain'
          ? await library.syncRain(progress)
          : await library.syncAllHourly(progress)
    if (result === 'failed') toWindow(['error', 'failedToDownload'])
    toWindow(['downloadDoneAll'])
  }

  ipcMain.on('library:download', (event, kind) => {
    if (fromWindow(event, 'ui') && ['hourly', 'kk', 'rain'].includes(kind)) downloadLibrary(kind)
  })

  // The first-run offer to download all the music: "all" starts it now,
  // "later" leaves it to the buttons in settings. Asked once either way.
  ipcMain.handle('ui:musicOffer', async (event, answer) => {
    if (!fromWindow(event, 'ui') || !['all', 'later'].includes(answer)) return false
    await settings.set('musicOffer', { answer })
    if (answer === 'all') downloadLibrary('all')
    return true
  })

  // Reset everything, then download the default game's music and the rain
  // again straight away. Done in place: relaunching does not work reliably
  // from an AppImage or the Flatpak.
  let resetting = false
  ipcMain.on('clearSettings', async (event) => {
    if (!fromWindow(event, 'ui') || resetting) return
    resetting = true
    try {
      await library.cancelAll()
      const musicOffer = settings.get('musicOffer')
      await settings.clear()
      // Not a new install: don't show the changelog, or ask about
      // downloading all the music, again.
      await settings.set('latestVersion', { version: app.getVersion() })
      if (musicOffer.answer) await settings.set('musicOffer', musicOffer)
      // The setting is now "off"; make the login entry match.
      await autostart.setOpenOnStartup(false)
      await library.clearFiles()
      lastConfigs = null
      applyLook(DEFAULT_LOOK)
      showUpdateState(updates.state()) // checks are back on by default
      // Restart both pages from the default settings.
      win.webContents.reload()
      playerWin.webContents.reload()
      const result = await library.redownload((n) => toWindow(['bar', n]))
      if (result === 'failed') toWindow(['error', 'failedToDownload'])
    } finally {
      resetting = false
    }
  })
}

// ---- IPC: player ------------------------------------------------------------

// Settings changes that affect what should be kept offline.
const SYNC_TRIGGERS = new Set(['game', 'musicSource'])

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
// packages use nook-cafe.desktop (package.json "desktopName"); the Flatpak
// must use its app ID.
if (process.env.FLATPAK_ID) app.setDesktopName(`${process.env.FLATPAK_ID}.desktop`)

if (process.platform === 'win32') app.setAppUserModelId('io.github.NateTheSage.nook-cafe')

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  // Launching the app again brings the existing window back.
  app.on('second-instance', () => showWindow())

  app.whenReady().then(async () => {
    appProtocol.handleScheme(protocol, path.join(__dirname, 'app'))
    lockDown()

    let countsTimer = null
    library = new Library({
      dataPath: userSettingsPath,
      settings,
      kkSongs,
      fetch: (url, opts) => net.fetch(url, opts),
      onLog: log,
      // The local test server needs no pause between downloads.
      syncSpacingMs: TESTING ? 0 : undefined,
      onCountsChanged: () => {
        clearTimeout(countsTimer)
        countsTimer = setTimeout(() => toWindow(['libraryCounts', library.counts()]), 300)
      }
    })

    shareTrayIconDir()
    tray = new TrayController({
      appName: APP_NAME,
      iconDir,
      trayIconDir: lookIconDir(currentLook()),
      onToggleWindow: toggleWindow,
      onTogglePause: () => toPlayer(['paused', !playerPaused]),
      onOpenUpdate: () => openUpdatePage(),
      onQuit: quit
    })
    await tray.refresh()

    updates = new UpdateChecker({
      fetch: (url, opts) => net.fetch(url, opts),
      settings,
      currentVersion: app.getVersion(),
      projectUrl: PROJECT_URL,
      apiUrl: TESTING ? testUpdateApi() : undefined,
      supported: !updatedByStore() && (!TESTING || !!testUpdateApi()),
      // The tests don't wait 15 s for the first check.
      firstCheckDelayMs: TESTING ? 500 : undefined,
      onLog: log,
      onChange: showUpdateState
    })
    showUpdateState(updates.state())
    updates.start()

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

  // Let settings saves that are still in flight finish (briefly) before exit,
  // so a change made just before quitting isn't lost. Electron ignores a
  // second app.quit() once 'will-quit' is cancelled; every quit step has run
  // by now, so exit directly.
  app.on('will-quit', (event) => {
    if (!settings.hasPendingWrites()) return
    event.preventDefault()
    const timeout = new Promise(resolve => setTimeout(resolve, 2000))
    Promise.race([settings.flush(), timeout]).then(() => app.exit(0))
  })

  // Never hold up a logout or shutdown by hiding the window instead.
  app.on('session-end', () => { quitting = true }) // Windows
  app.whenReady().then(() => powerMonitor.on('shutdown', () => { quitting = true })) // Linux, macOS

  // macOS: clicking the Dock icon brings the window back.
  app.on('activate', () => showWindow())
}
