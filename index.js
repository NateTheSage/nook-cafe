'use strict'

const {
  app,
  BrowserWindow,
  clipboard,
  ipcMain,
  nativeTheme,
  net,
  powerMonitor,
  protocol,
  session,
  shell
} = require('electron')
const fs = require('fs')
const path = require('path')

const pkg = require('./package.json')
const { settings } = require('./src/main/settings')
const preferences = require('./src/main/preferences')
const { Library } = require('./src/main/library')
const { TrayController, shareTrayIconDir } = require('./src/main/tray')
const { SleepTimer, SLEEP_FADE_SECONDS } = require('./src/main/sleep')
const seasons = require('./app/hidden/seasons.js')
const { Weather } = require('./src/main/weather')
const autostart = require('./src/main/autostart')
const appProtocol = require('./src/main/app-protocol')
const sources = require('./src/main/sources')
const { UpdateChecker, updatedByStore } = require('./src/main/updates')
const diagnostics = require('./src/main/diagnostics')

// The automated tests (test/) serve the music from a local fake server.
// Only when run from the source folder: never in a build, including the BSD
// and unix-app ones, which run app.asar on a system Electron, where
// app.isPackaged is false.
const TESTING = !app.isPackaged && !app.getAppPath().endsWith('.asar') && !!process.env.NOOK_TEST_MUSIC_SERVER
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
// On Windows and macOS the tests can't move the app's folders by changing
// HOME, so they name a folder for them (test/helpers/app.js).
if (TESTING && process.env.NOOK_TEST_APPDATA) app.setPath('appData', process.env.NOOK_TEST_APPDATA)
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

// "cafe" is Nook Café's own look, shown as The Perch; "night" is Night Owl,
// its dark version; "classic" is the purple Nook Desktop look. "system"
// shows The Perch or Night Owl as the desktop is in light or dark mode
// (nativeTheme). The page styles itself from the setting and the mode, which
// it's told here; the main process swaps the window and tray icons.
const currentLook = () => prefs.look !== 'system'
  ? prefs.look
  : nativeTheme.shouldUseDarkColors ? 'night' : 'cafe'
const lookIconDir = (look) => look === 'cafe' ? iconDir : path.join(iconDir, look)

const applyLook = (look = currentLook()) => {
  if (win && !win.isDestroyed() && process.platform !== 'darwin') {
    win.setIcon(path.join(lookIconDir(look), 'nook.png'))
  }
  if (tray) tray.setIconDir(lookIconDir(look))
}

const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(__dirname, rel), 'utf8'))
const kkSongs = readJson('app/kk.json')
const languages = readJson('app/main/i18n/languages.json')

// The user's settings (src/main/preferences.js), kept here and handed to
// both pages, which send changes back through settings:set.
let prefs = preferences.read(settings, { kkSongs })
// Before 2.2 there was no "follow the system" look, and The Perch was the
// default: someone updating who never chose a look keeps it. New installs
// follow the system.
if (settings.get('latestVersion').version && settings.get('look').look === undefined) {
  prefs.look = 'cafe'
  settings.set('look', { look: 'cafe' }).catch(err => log('saving the look failed:', err))
}
// No settings from any version, back to mn6's: a new install. It opens on
// a welcome rather than on what's new, in the system's language.
const newInstall = !existingDataDir
// Show the changelog on the first start of a new version.
let showChangelog = false

// ---- State ------------------------------------------------------------------

let win = null
let playerWin = null
let tray = null
let library = null
let updates = null
let quitting = false

// Kept for "copy diagnostics" (src/main/diagnostics.js), in every build, and
// printed too when running from source.
const recentLog = new diagnostics.RecentLog()
const log = (...args) => {
  recentLog.add(...args)
  if (!app.isPackaged) console.log('[nook]', ...args)
}

const toWindow = (args) => {
  if (win && !win.isDestroyed()) win.webContents.send('toWindow', args)
}
const toPlayer = (args) => {
  if (playerWin && !playerWin.isDestroyed()) playerWin.webContents.send('toPlayer', args)
}

// ---- Settings ---------------------------------------------------------------

const toPages = (changes) => {
  for (const w of [win, playerWin]) {
    if (w && !w.isDestroyed()) w.webContents.send('settings:changed', changes)
  }
}

const saveAll = async (changes) => {
  const results = await Promise.allSettled(Object.entries(changes).map(([name, value]) => preferences.write(settings, name, value)))
  for (const r of results) if (r.status === 'rejected') log('saving a setting failed:', r.reason)
}

const applyOpenOnStartup = async (enabled) => {
  const res = await autostart.setOpenOnStartup(enabled)
  if (res.ok) return
  log('autostart failed:', res.error)
  // Don't leave the checkbox claiming something that didn't happen.
  if (enabled) {
    prefs.openOnStartup = false
    toPages({ openOnStartup: false })
    await saveAll({ openOnStartup: false })
  }
  toWindow(['error', 'failedToSetStartup'])
}

// Apply checked changes: keep them, tell both pages, act on them, save them.
const applyPreferences = async (changes) => {
  for (const [name, value] of Object.entries(changes)) {
    if (JSON.stringify(prefs[name]) === JSON.stringify(value)) delete changes[name]
  }
  if (!Object.keys(changes).length) return
  Object.assign(prefs, changes)
  toPages(changes)
  if ('look' in changes) applyLook()
  if (['paused', 'muted', 'soundVol', 'rainVol'].some(n => n in changes) && tray) tray.update(traySettings())
  // These change what should be kept offline.
  if (['game', 'musicSource', 'seasons', 'hemisphere', 'holidays'].some(n => n in changes) && library) library.scheduleAutoSync(2000)
  if ('seasons' in changes || 'place' in changes) watchWeather()
  await saveAll(changes)
  if ('openOnStartup' in changes) await applyOpenOnStartup(changes.openOnStartup)
}

// A change from the main window. Returns the setting's value afterwards: the
// new one, or the old one if the change was refused.
const changePreference = async (name, value) => {
  const checked = preferences.check(name, value, { kkSongs })
  if (checked === undefined) return preferences.NAMES.includes(name) ? prefs[name] : null
  const changes = { [name]: checked }
  // With seasons on, a game is chosen without its version (the calendar
  // picks that): "New Leaf [Snowy]" becomes New Leaf.
  const seasonsOn = name === 'seasons' ? checked !== 'off' : prefs.seasons !== 'off'
  if (seasonsOn && name === 'game') changes.game = seasons.baseOf(checked)
  if (name === 'seasons' && seasonsOn) changes.game = seasons.baseOf(prefs.game)
  // A place says which hemisphere it's in.
  if (name === 'place' && checked) changes.hemisphere = checked.latitude < 0 ? 'south' : 'north'
  // Only one alternative rain sound at a time.
  if (name === 'gameRain' && checked) changes.peacefulRain = false
  if (name === 'peacefulRain' && checked) changes.gameRain = false
  await applyPreferences(changes)
  return prefs[name]
}

const togglePause = () => applyPreferences({ paused: !prefs.paused })

// The sleep timer (src/main/sleep.js). When it ends, the music fades out
// slowly and pauses. The window and tray show when it will.
const sleepTimer = new SleepTimer({
  onEnd: () => {
    if (prefs.paused) return
    toPlayer(['sleepFade', SLEEP_FADE_SECONDS])
    applyPreferences({ paused: true })
  },
  onChange: (state) => {
    toWindow(['sleepTimer', state])
    if (tray) tray.update({ sleep: state })
  }
})
// Tests (unpackaged only) end it early rather than wait.
if (TESTING) global.__sleepTimer = sleepTimer

// Live weather (src/main/weather.js), only while Seasons follows it and a
// place is chosen. The player hears "rain", "snow" or "dry" (null while
// unknown, when the calendar takes over); the window shows it.
const weather = new Weather({
  // Chromium's network stack, as for the music and the update check: it
  // follows the system's proxy settings and certificates.
  fetch: (url, opts) => net.fetch(url, opts),
  base: TESTING ? { search: `${process.env.NOOK_TEST_MUSIC_SERVER}/weather/search`, forecast: `${process.env.NOOK_TEST_MUSIC_SERVER}/weather/forecast` } : undefined,
  log: (line) => log(line),
  onChange: (state) => {
    toPlayer(['weather', state.condition])
    toWindow(['weather', state])
  }
})
const watchWeather = () => weather.watch(prefs.seasons === 'live' ? prefs.place : null)
// Tests (unpackaged only) check again rather than wait an hour.
if (TESTING) global.__weather = weather

const toggleMute = () => applyPreferences({ muted: !prefs.muted })

// What the tray shows of the settings.
const traySettings = () => ({ paused: prefs.paused, muted: prefs.muted, soundVol: prefs.soundVol, rainVol: prefs.rainVol })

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
const keepsPlayingOnClose = () => prefs.closeToBackground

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
  weather.stop()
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
  // No menu bar: the window has no frame to show one in, but Electron's
  // default menu would still be listed for screen readers, and brings
  // shortcuts (reload, full screen, developer tools) that don't fit this
  // window. macOS keeps its app menu in the system menu bar.
  if (process.platform !== 'darwin') win.removeMenu()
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
  if (process.platform !== 'darwin') playerWin.removeMenu()
  playerWin.loadURL(appProtocol.pageUrl('hidden/index.html'))
}

// ---- IPC: main window -------------------------------------------------------

const registerUiIpc = () => {
  ipcMain.handle('ui:init', async (event) => {
    if (!fromWindow(event, 'ui')) return null
    // Every language in app/main/i18n/languages.json, by its code.
    const translations = {}
    for (const { code, file } of languages) translations[code] = readJson(`app/main/i18n/${path.basename(file)}`)
    return {
      languages: languages.map(({ code, name, machine }) => ({ code, name, machine: machine === true })),
      translations,
      changelog: readJson('app/release-log.json'),
      credits: readJson('app/credits.json'),
      kkSongs,
      version: app.getVersion(),
      platform: process.platform,
      settings: prefs,
      counts: library.counts(),
      showChangelog,
      firstRun: newInstall,
      musicOfferAnswered: !!settings.get('musicOffer').answer,
      updates: updates.state(),
      trayAvailable: await tray.refresh(),
      darkMode: nativeTheme.shouldUseDarkColors,
      sleep: sleepTimer.state(),
      weather: weather.state(),
      sourcesDown: library.health.down()
    }
  })

  ipcMain.handle('ui:setUpdateCheck', async (event, enabled) => {
    if (!fromWindow(event, 'ui') || typeof enabled !== 'boolean') return updates.state()
    await updates.setEnabled(enabled)
    return updates.state()
  })

  // Open the release page of the newer version found, in the browser.
  // Copying a town tune's code. Only a tune code: the page can't put anything
  // else on the clipboard.
  ipcMain.on('ui:copyTuneCode', (event, code) => {
    if (!fromWindow(event, 'ui')) return
    if (typeof code === 'string' && /^[0-9a-f]{4}(-[0-9a-f]{4}){3}$/.test(code)) clipboard.writeText(code)
  })
  // Everything a bug report needs, on the clipboard; nothing is sent.
  ipcMain.handle('ui:copyDiagnostics', async (event) => {
    if (!fromWindow(event, 'ui')) return false
    const os = require('os')
    const health = {}
    for (const [id, s] of library.health.state) {
      health[id] = s.down ? `not answering (${s.failures} failures)` : s.failures ? `${s.failures} failure${s.failures === 1 ? '' : 's'}, still counted as up` : 'fine'
    }
    const updateChecks = () => {
      if (!app.isPackaged) return 'not checked, from source'
      if (!updates.state().supported) return 'by the package manager or store'
      return updates.state().enabled ? 'checks GitHub' : 'checks turned off'
    }
    const text = diagnostics.report({
      app: {
        version: app.getVersion(),
        package: diagnostics.packageKind({ packaged: app.isPackaged }),
        updates: updateChecks(),
        electron: process.versions.electron,
        chromium: process.versions.chrome
      },
      system: {
        os: `${os.type()} ${os.release()} (${process.platform}, ${process.arch})`,
        ...(process.platform === 'linux' && {
          desktop: process.env.XDG_CURRENT_DESKTOP || 'unknown',
          session: process.env.XDG_SESSION_TYPE || 'unknown'
        }),
        locale: app.getLocale(),
        'dark mode': nativeTheme.shouldUseDarkColors ? 'on' : 'off',
        tray: (await tray.refresh()) ? 'available' : 'none'
      },
      settings: prefs,
      defaultTune: preferences.DEFAULT_TUNE,
      library: library.counts(),
      health,
      log: recentLog.lines
    })
    clipboard.writeText(text)
    return true
  })
  ipcMain.on('ui:openUpdate', (event) => {
    if (fromWindow(event, 'ui')) openUpdatePage()
  })

  // Places matching a town's name, from Open-Meteo, for Seasons' "follow
  // the weather". Only ever a short piece of text goes out.
  ipcMain.handle('weather:search', async (event, name) => {
    if (!fromWindow(event, 'ui') || typeof name !== 'string') return { error: 'invalid' }
    try {
      return { places: await weather.search(name, prefs.lang) }
    } catch (err) {
      log(`weather search: ${err.message}`)
      return { error: 'unavailable' }
    }
  })
  // The weather credit, Open-Meteo's site (always this address).
  ipcMain.on('ui:openWeatherCredit', (event) => {
    if (fromWindow(event, 'ui')) shell.openExternal('https://open-meteo.com/')
  })

  ipcMain.handle('sleep:set', (event, minutes) => {
    if (!fromWindow(event, 'ui')) return null
    return sleepTimer.set(minutes)
  })
  ipcMain.handle('settings:set', (event, name, value) => {
    if (!fromWindow(event, 'ui')) return null
    return changePreference(name, value)
  })

  ipcMain.on('min', (event) => { if (fromWindow(event, 'ui')) minimizeWindow() })
  ipcMain.on('close', (event) => { if (fromWindow(event, 'ui')) closeWindow() })
  ipcMain.on('quit', (event) => { if (fromWindow(event, 'ui')) quit() })
  ipcMain.on('openProject', (event) => {
    if (fromWindow(event, 'ui') && /^https:\/\//.test(PROJECT_URL)) shell.openExternal(PROJECT_URL)
  })

  // Notes played while composing the town tune.
  ipcMain.on('player:preview', (event, args) => {
    if (fromWindow(event, 'ui') && Array.isArray(args) && ['playNote', 'playTune'].includes(args[0])) toPlayer(args)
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
      prefs = preferences.read(settings, { kkSongs })
      watchWeather()
      showChangelog = false
      applyLook()
      tray.update(traySettings())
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

// What the player may show in the main window.
const PLAYER_MESSAGES = new Set(['error', 'updateGame'])

const registerPlayerIpc = () => {
  ipcMain.handle('player:init', (event) => {
    if (!fromWindow(event, 'player')) return null
    return { settings: prefs, kkSongs, weather: weather.state().condition }
  })

  ipcMain.handle('player:chime', (event) => {
    if (!fromWindow(event, 'player')) return null
    return fs.readFileSync(path.join(__dirname, 'app', 'hidden', 'chime.ogg'))
  })

  ipcMain.handle('library:load', async (event, track) => {
    if (!fromWindow(event, 'player')) return null
    return library.load(track)
  })

  ipcMain.on('toWindow', (event, args) => {
    if (fromWindow(event, 'player') && Array.isArray(args) && PLAYER_MESSAGES.has(args[0])) toWindow(args)
  })

  // Play or pause from the desktop's media controls or a media key.
  ipcMain.on('media', (event, command) => {
    if (!fromWindow(event, 'player')) return
    if (command === 'play' || command === 'pause') applyPreferences({ paused: command === 'pause' })
  })

  // Whether a K.K. song is playing, so the tray offers next and previous.
  ipcMain.on('skipState', (event, canSkip) => {
    if (!fromWindow(event, 'player')) return
    tray.update({ canSkip: canSkip === true })
  })

  ipcMain.on('playing', (event, args) => {
    if (!fromWindow(event, 'player')) return
    const [game, track] = Array.isArray(args) ? args : []
    const playing = game ? `${APP_NAME} – playing ${game} (${track})` : `${APP_NAME} – playing nothing` // "New Leaf, snowy (3pm)"
    tray.update({ playing })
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
    // A new install speaks the system's language, if Nook Café does.
    if (newInstall && settings.get('lang').lang === undefined) {
      const lang = preferences.languageFor(app.getPreferredSystemLanguages())
      prefs.lang = lang
      settings.set('lang', { lang }).catch(err => log('saving the language failed:', err))
    }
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
      // The tests check a server that's down again within seconds.
      recheckMs: TESTING && Number(process.env.NOOK_TEST_RECHECK_MS) > 0 ? Number(process.env.NOOK_TEST_RECHECK_MS) : undefined,
      onHealthChanged: (change) => toWindow(['sources', change]),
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
      onTogglePause: togglePause,
      onToggleMute: toggleMute,
      onSetVolume: (name, value) => applyPreferences({ [name]: value }),
      onSkip: (direction) => toPlayer(['skip', direction === 'previous' ? 'previous' : 'next']),
      onSleep: (minutes) => sleepTimer.set(minutes),
      onOpenUpdate: () => openUpdatePage(),
      onQuit: quit
    })
    await tray.refresh()
    tray.update(traySettings())
    // Following the system: when the desktop changes mode, tell the page
    // and swap the icons.
    nativeTheme.on('updated', () => {
      toWindow(['darkMode', nativeTheme.shouldUseDarkColors])
      if (prefs.look === 'system') applyLook()
    })

    // First start of this version: show what's new.
    if (settings.get('latestVersion').version !== app.getVersion()) {
      showChangelog = true
      settings.set('latestVersion', { version: app.getVersion() }).catch(err => log('saving the version failed:', err))
    }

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

    powerMonitor.on('suspend', () => { if (!prefs.paused) applyPreferences({ paused: true }) })
    powerMonitor.on('resume', () => weather.wake())
    watchWeather()

    library.scheduleAutoSync(10000)
  })

  app.on('before-quit', () => {
    quitting = true
    if (tray) tray.destroy()
  })

  // Let settings saves that are still in flight finish (briefly) before exit,
  // so a change made just before quitting isn't lost. Electron ignores a
  // second app.quit() once 'will-quit' is canceled; every quit step has run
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
