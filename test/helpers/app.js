'use strict'

// Launch the app from source with Playwright, in a throwaway home folder and
// against the fake music server. Needs a display and a D-Bus session bus:
// `npm run test:e2e` provides both (Xvfb + dbus-run-session) when missing.

const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawn } = require('child_process')
const { _electron: electron } = require('playwright-core')

const ROOT = path.join(__dirname, '..', '..')
const ELECTRON = require('electron') // path to the binary

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms))

// Chromium's sandbox needs unprivileged user namespaces and refuses to run as
// root. CI enables namespaces; containers that run as root can't use it.
const sandboxArgs = () =>
  (process.getuid && process.getuid() === 0) || process.env.NOOK_TEST_NO_SANDBOX ? ['--no-sandbox'] : []

const makeHome = () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nook-test-home-'))
  return home
}

// On Linux the app keeps its folders under HOME (~/.config), as on a desktop.
// Windows and macOS find theirs without HOME, so the tests name a folder.
const LINUX = process.platform === 'linux'
const linuxOnly = LINUX ? false : 'Linux only'

const paths = (home) => {
  const config = LINUX ? path.join(home, '.config') : path.join(home, 'AppData')
  const data = path.join(config, 'nook-cafe', 'userSettings')
  return {
    home,
    config,
    data,
    sound: path.join(data, 'sound'),
    autostart: path.join(config, 'autostart', 'nook-cafe.desktop')
  }
}

const childEnv = (home, server, extra = {}) => {
  // Drop anything from the test runner's own session that changes how the app
  // behaves; a test can still set them through `extra`.
  const env = { ...process.env }
  // English, whatever the computer running the tests speaks: a new install
  // takes the system's language. A test can set LANG through `extra`.
  for (const name of ['LANGUAGE', 'LC_ALL', 'LC_MESSAGES']) delete env[name]
  env.LANG = 'en_US.UTF-8'
  for (const name of ['XDG_CONFIG_HOME', 'APPIMAGE', 'FLATPAK_ID', 'SNAP', 'SNAP_NAME', 'SNAP_REVISION', 'NOOK_LAUNCHER', 'NOOK_TEST_UPDATE_API', 'NOOK_FLATPAK_BUNDLE']) delete env[name]
  if (!LINUX) env.NOOK_TEST_APPDATA = paths(home).config
  return { ...env, HOME: home, NOOK_TEST_MUSIC_SERVER: server.url, NO_PROXY: '127.0.0.1,localhost', ...extra }
}

const waitFor = async (fn, { timeout = 15000, interval = 200, message = 'condition' } = {}) => {
  const end = Date.now() + timeout
  for (;;) {
    const value = await fn()
    if (value) return value
    if (Date.now() > end) throw new Error(`timed out waiting for ${message}`)
    await sleep(interval)
  }
}

const findPage = (app, re) => waitFor(() => app.windows().find(p => re.test(p.url())), { message: `page ${re}` })

// Start the app. Returns handles for the app, its two pages and its folders.
const launch = async ({ server, home = makeHome(), env = {}, args = [] } = {}) => {
  const app = await electron.launch({
    executablePath: ELECTRON,
    args: [ROOT, ...sandboxArgs(), ...args],
    env: childEnv(home, server, env)
  })
  const logs = []
  app.process().stdout.on('data', d => logs.push(String(d)))
  app.process().stderr.on('data', d => logs.push(String(d)))

  const ui = await findPage(app, /app\/main\/index\.html$/)
  const player = await findPage(app, /app\/hidden\/index\.html$/)
  const pageErrors = []
  ui.on('pageerror', e => pageErrors.push(e.message))
  player.on('pageerror', e => pageErrors.push(e.message))
  await ui.waitForSelector('.container.visible')

  return { app, ui, player, logs, pageErrors, ...paths(home) }
}

// Launch a second copy of the app with the same home (it should hand over to
// the first and exit).
const launchSecondInstance = ({ server, home }) => new Promise((resolve) => {
  const child = spawn(ELECTRON, [ROOT, ...sandboxArgs()], { env: childEnv(home, server), stdio: 'ignore' })
  child.on('exit', code => resolve(code))
})

// The first run shows a welcome or the changelog; go to the home page.
// Checked and clicked in one step, in the page: answering the welcome's
// offer goes home on its own, and the button may go in between.
const goHome = async (ui) => {
  await ui.evaluate(() => {
    const home = document.querySelector('#home')
    if (home && home.offsetParent) home.click()
  })
  await ui.waitForSelector('#settings', { state: 'visible' })
}

const openSettings = async (ui) => {
  await goHome(ui)
  await ui.click('#settings')
  await ui.waitForSelector('.settings:not(.hidden)')
}

// Main window state, for checking minimize / hide behavior.
const windowState = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find(w => w.getTitle() === 'Nook Café')
  return { visible: w.isVisible(), minimized: w.isMinimized(), minimizeCalls: global.__minimizeCalls || 0 }
})

// Count calls to minimize(): Xvfb has no window manager, so a minimized
// window never reports isMinimized().
const countMinimizeCalls = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find(w => w.getTitle() === 'Nook Café')
  const orig = w.minimize.bind(w)
  w.minimize = () => { global.__minimizeCalls = (global.__minimizeCalls || 0) + 1; orig() }
})

const exitCode = (app, timeout = 8000) => Promise.race([
  new Promise(resolve => app.process().once('exit', code => resolve(code))),
  sleep(timeout).then(() => 'still running')
])

const soundFiles = (dir) => fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.ogg')).sort() : []

const readSetting = (data, key) => {
  try { return JSON.parse(fs.readFileSync(path.join(data, `${key}.json`), 'utf8')) } catch (err) { return null }
}

// The pages hear about a change before the main process has written it, so
// wait for the file rather than reading it straight away.
const settingSaved = (data, key, value) => waitFor(() =>
  JSON.stringify(readSetting(data, key)) === JSON.stringify(value), { message: `${key} saved as ${JSON.stringify(value)}` })

const removeHome = (home) => fs.rmSync(home, { recursive: true, force: true })

module.exports = {
  ROOT,
  LINUX,
  linuxOnly,
  sleep,
  waitFor,
  makeHome,
  paths,
  launch,
  launchSecondInstance,
  goHome,
  openSettings,
  windowState,
  countMinimizeCalls,
  exitCode,
  soundFiles,
  readSetting,
  settingSaved,
  removeHome
}
