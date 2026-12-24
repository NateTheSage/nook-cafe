'use strict'

// What the tray shows: its icon (as a desktop's tray host reads it over
// D-Bus) and a Show/Hide item that matches the window. Also that the window
// appears at startup on Wayland.

const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawn, spawnSync } = require('child_process')
const { startMusicServer } = require('../helpers/music-server')
const { startFakeTray, findPython } = require('../helpers/tray')
const h = require('../helpers/app')

let server
test.before(async () => { server = await startMusicServer() })
test.after(() => server.close())

const toggleLabel = (items) => {
  const item = items[0] && items[0].menu.find(i => /^(Show|Hide) window$/.test(i.label))
  return item && item.label
}

const withTray = async (t, opts = {}) => {
  // The tray host is up before the app starts, as it is on a desktop.
  const tray = await startFakeTray()
  t.after(() => tray.stop())
  const run = await h.launch({ server, ...opts })
  t.after(async () => { await run.app.close().catch(() => {}); h.removeHome(run.home) })
  await h.waitFor(() => tray.items().length === 1, { message: 'tray icon registered' })
  return { tray, run }
}

test('the tray menu says "Hide window" while the window is shown, "Show window" once hidden', async (t) => {
  if (!findPython()) return t.skip('needs Python with PyGObject (python3-gi)')
  const { tray, run } = await withTray(t)

  await h.waitFor(async () => (await h.windowState(run.app)).visible, { message: 'window shown' })
  assert.strictEqual(await h.waitFor(() => toggleLabel(tray.items()) === 'Hide window' && 'ok', { message: 'Hide window' }), 'ok')
  const [item] = tray.items()
  assert(item.iconPixmapSizes.length > 0 || item.iconName, 'the item has an icon')
  const top = item.menu.filter(i => !i.parent).map(i => i.label)
  assert.deepStrictEqual(top.slice(-6), ['Pause', 'Mute', 'Music volume', 'Rain volume', 'Sleep timer', 'Quit Nook Café'])

  await run.ui.click('#exit')
  await h.waitFor(async () => !(await h.windowState(run.app)).visible, { message: 'hidden to tray' })
  await h.waitFor(() => toggleLabel(tray.items()) === 'Show window', { message: 'Show window' })
})

test('started hidden (login autostart) with a tray: the menu says "Show window"', async (t) => {
  if (!findPython()) return t.skip('needs Python with PyGObject (python3-gi)')
  const { tray, run } = await withTray(t, { args: ['--hidden'] })

  await new Promise(resolve => setTimeout(resolve, 1500)) // past the first-show fallback
  assert.strictEqual((await h.windowState(run.app)).visible, false)
  assert.strictEqual(toggleLabel(tray.items()), 'Show window')

  // Launching from the app menu brings it up.
  await h.launchSecondInstance({ server, home: run.home })
  await h.waitFor(async () => (await h.windowState(run.app)).visible, { message: 'shown' })
  await h.waitFor(() => toggleLabel(tray.items()) === 'Hide window', { message: 'Hide window' })
})

test('Flatpak on GNOME: the tray icon file is somewhere the desktop can read', async (t) => {
  if (!findPython()) return t.skip('needs Python with PyGObject (python3-gi)')
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'nook-test-runtime-'))
  t.after(() => fs.rmSync(runtime, { recursive: true, force: true }))
  // GNOME makes Chromium publish the icon as a file instead of pixels.
  const { tray } = await withTray(t, {
    env: { XDG_CURRENT_DESKTOP: 'GNOME', FLATPAK_ID: 'io.github.NateTheSage.nook-cafe', XDG_RUNTIME_DIR: runtime }
  })

  const [item] = tray.items()
  const shared = path.join(runtime, 'app', 'io.github.NateTheSage.nook-cafe')
  assert(item.iconThemePath.startsWith(shared + path.sep), `${item.iconThemePath} is under ${shared}`)
  assert(fs.readdirSync(item.iconThemePath).some(f => f.startsWith(item.iconName)), 'the icon file exists')
})

// ---- Wayland ------------------------------------------------------------------

const hasWeston = () => spawnSync('weston', ['--version'], { stdio: 'ignore' }).status === 0

const startWeston = async (t) => {
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'nook-test-wayland-'))
  fs.chmodSync(runtime, 0o700)
  const socket = 'nook-test-wayland'
  const child = spawn('weston', ['--backend=headless', `--socket=${socket}`, '--idle-time=0'], {
    env: { ...process.env, XDG_RUNTIME_DIR: runtime },
    stdio: 'ignore'
  })
  t.after(() => { child.kill(); fs.rmSync(runtime, { recursive: true, force: true }) })
  await h.waitFor(() => fs.existsSync(path.join(runtime, socket)), { message: 'weston socket' })
  return { XDG_RUNTIME_DIR: runtime, WAYLAND_DISPLAY: socket, XDG_SESSION_TYPE: 'wayland' }
}

test('on Wayland the window still appears at startup', async (t) => {
  if (!hasWeston()) return t.skip('needs weston')
  const env = await startWeston(t)
  const run = await h.launch({ server, env, args: ['--ozone-platform=wayland'] })
  t.after(async () => { await run.app.close().catch(() => {}); h.removeHome(run.home) })
  await h.waitFor(async () => (await h.windowState(run.app)).visible, { message: 'window shown on Wayland' })
})

test('the tray mutes and sets the volume, and the window follows', async (t) => {
  if (!findPython()) return t.skip('needs Python with PyGObject (python3-gi)')
  const { tray, run } = await withTray(t)
  await run.ui.waitForSelector('#mute')
  const item = (label, parent = null) => tray.items()[0].menu.find(i => i.label === label && i.parent === parent)

  await h.waitFor(() => tray.click('Mute'), { message: 'clicked Mute' })
  await h.waitFor(async () => (await run.ui.getAttribute('#mute', 'aria-pressed')) === 'true', { message: 'window shows muted' })
  await h.waitFor(() => item('Mute').checked, { message: 'Mute ticked in the tray' })
  assert.strictEqual(await run.player.evaluate('muted && master.gain.value === 0'), true)

  await h.waitFor(() => tray.click('80%', 'Music volume'), { message: 'clicked 80%' })
  await h.waitFor(async () => (await run.ui.inputValue('#music')) === '80', { message: 'window slider at 80' })
  await h.waitFor(() => item('80%', 'Music volume').checked, { message: '80% ticked' })
  assert.strictEqual(await run.player.evaluate('soundVol'), 0.8)

  await h.waitFor(() => tray.click('Mute'), { message: 'clicked Mute again' })
  await h.waitFor(async () => (await run.ui.getAttribute('#mute', 'aria-pressed')) === 'false', { message: 'unmuted' })
})

test('while K.K. plays, the tray offers the next and previous song', async (t) => {
  if (!findPython()) return t.skip('needs Python with PyGObject (python3-gi)')
  const { tray, run } = await withTray(t)
  const labels = () => tray.items()[0].menu.filter(i => i.parent === null).map(i => i.label)
  await h.waitFor(() => labels().includes('Pause'), { message: 'menu' })
  assert.ok(!labels().includes('Next song'), 'not in the hourly music')

  await run.ui.evaluate(() => window.nook.setSetting('game', 'kk-slider-desktop'))
  await h.waitFor(() => labels().includes('Next song') && labels().includes('Previous song'), { message: 'next and previous in the tray' })
  const first = await h.waitFor(() => run.player.evaluate('kkNow'), { message: 'a K.K. song' })
  await h.waitFor(() => tray.click('Next song'), { message: 'clicked Next song' })
  await h.waitFor(async () => { const s = await run.player.evaluate('kkNow'); return s && s !== first }, { message: 'another song' })
  await h.waitFor(() => tray.click('Previous song'), { message: 'clicked Previous song' })
  await h.waitFor(async () => (await run.player.evaluate('kkNow')) === first, { message: 'back again' })
})

test('the sleep timer, from the tray: the window shows when it stops, and the music fades out and pauses', async (t) => {
  if (!findPython()) return t.skip('needs Python with PyGObject (python3-gi)')
  const { tray, run } = await withTray(t)
  const top = () => tray.items()[0].menu.filter(i => i.parent === null).map(i => i.label)
  await h.waitFor(() => top().includes('Sleep timer'), { message: 'Sleep timer in the menu' })
  await h.waitFor(() => run.player.evaluate('!!sound'), { message: 'music playing' })

  await h.waitFor(() => tray.click('30 minutes', 'Sleep timer'), { message: 'clicked 30 minutes' })
  const label = await h.waitFor(() => top().find(l => /^Sleep timer \(stops at .+\)$/.test(l)), { message: 'the tray says when it stops' })
  await h.waitFor(async () => (await run.ui.inputValue('#sleepTimer')) === '30', { message: 'the window shows 30 minutes' })
  const status = await run.ui.textContent('.sleep-status')
  assert.match(status, /^stops at \S/, 'the window says when it stops')
  assert.ok(label.includes(status.replace('stops at ', '')), `same time in the tray (${label}) and window (${status})`)

  // Ending it (rather than waiting half an hour): a slow fade, then paused.
  await run.app.evaluate(() => global.__sleepTimer.end())
  await h.waitFor(() => run.player.evaluate('paused && pauseFading'), { message: 'fading out' })
  await new Promise(resolve => setTimeout(resolve, 2000))
  const level = await run.player.evaluate('master.gain.value')
  assert.ok(level > 0.3 && level < 0.95, `still fading after 2 seconds of 10 (${level})`)
  await h.waitFor(async () => (await run.ui.getAttribute('#pause', 'title')) === 'Play', { message: 'the window shows paused' })
  await h.waitFor(() => top().includes('Sleep timer') && top().includes('Play'), { message: 'the tray: timer off, Play' })
  assert.strictEqual(await run.ui.inputValue('#sleepTimer'), '0')
  assert.strictEqual(await run.ui.textContent('.sleep-status'), '')
})
