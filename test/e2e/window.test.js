'use strict'

/* global sound */ // the player page's own variable, read in evaluate()

// Minimize, close-to-tray / close-to-taskbar, the window manager's close,
// and quitting.

const test = require('node:test')
const assert = require('node:assert')
const { startMusicServer } = require('../helpers/music-server')
const { startFakeTray, findPython } = require('../helpers/tray')
const h = require('../helpers/app')

let server
test.before(async () => { server = await startMusicServer() })
test.after(() => server.close())

const restore = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find(w => w.getTitle() === 'Nook Café')
  w.show(); w.restore()
})

// Windows and macOS always have a tray (or menu bar).
test('without a tray: minimize minimizes, close keeps playing minimized', { skip: h.linuxOnly }, async (t) => {
  const run = await h.launch({ server })
  t.after(async () => { await run.app.close().catch(() => {}); h.removeHome(run.home) })
  await h.countMinimizeCalls(run.app)

  assert.strictEqual(await run.ui.getAttribute('#close', 'title'), 'Minimize')
  assert.strictEqual(await run.ui.getAttribute('#exit', 'title'), 'Close (the music keeps playing)')

  await run.ui.click('#close')
  assert.deepStrictEqual(await h.waitFor(async () => {
    const s = await h.windowState(run.app)
    return s.minimizeCalls === 1 ? s : null
  }, { message: 'minimize' }), { visible: true, minimized: false, minimizeCalls: 1 })

  await restore(run.app)
  await run.ui.click('#exit')
  await h.waitFor(async () => (await h.windowState(run.app)).minimizeCalls === 2, { message: 'close minimizes' })
  assert.strictEqual(await h.exitCode(run.app, 1500), 'still running')
  assert(await run.player.evaluate(() => !!sound), 'music still playing')
})

test('with a tray: close hides to the tray, and so does the window manager\'s close', async (t) => {
  if (!findPython()) return t.skip('needs Python with PyGObject (python3-gi)')
  const run = await h.launch({ server })
  t.after(async () => { await run.app.close().catch(() => {}); h.removeHome(run.home) })
  await h.countMinimizeCalls(run.app)
  const tray = await startFakeTray()
  t.after(() => tray.stop())

  // A tray that appears mid-session is picked up on the next close.
  await run.ui.click('#exit')
  await h.waitFor(async () => !(await h.windowState(run.app)).visible, { message: 'hidden to tray' })
  assert.strictEqual((await h.windowState(run.app)).minimizeCalls, 0)
  assert.strictEqual(await run.ui.getAttribute('#exit', 'title'), 'Minimize to tray')

  // Minimize is still a plain minimize.
  await restore(run.app)
  await run.ui.click('#close')
  await h.waitFor(async () => (await h.windowState(run.app)).minimizeCalls === 1, { message: 'minimize' })

  // Alt+F4 / the taskbar's "Close window".
  await restore(run.app)
  await run.app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().find(w => w.getTitle() === 'Nook Café').close())
  await h.waitFor(async () => !(await h.windowState(run.app)).visible, { message: 'WM close hides' })
  assert.strictEqual(await h.exitCode(run.app, 1000), 'still running')

  // Launching again shows it.
  await h.launchSecondInstance({ server, home: run.home })
  await h.waitFor(async () => (await h.windowState(run.app)).visible, { message: 'shown again' })
})

test('with "keep playing" off, close quits', async (t) => {
  const run = await h.launch({ server })
  t.after(async () => { await run.app.close().catch(() => {}); h.removeHome(run.home) })
  await h.openSettings(run.ui)
  assert.strictEqual(await run.ui.isChecked('#closeToBackground'), true)
  await run.ui.click('label:has(#closeToBackground)')
  await h.waitFor(() => (h.readSetting(run.data, 'closeToBackground') || {}).enabled === false, { message: 'setting saved' })
  assert.strictEqual(await run.ui.getAttribute('#exit', 'title'), 'Exit Nook Café')
  const exited = h.exitCode(run.app)
  // The app may quit before Playwright finishes the click.
  await run.ui.click('#exit', { noWaitAfter: true }).catch(() => {})
  assert.strictEqual(await exited, 0)
})

test('the Quit button in Settings quits even when close keeps playing', async (t) => {
  const run = await h.launch({ server })
  t.after(async () => { await run.app.close().catch(() => {}); h.removeHome(run.home) })
  await h.openSettings(run.ui)
  const exited = h.exitCode(run.app)
  await run.ui.click('#quitApp', { noWaitAfter: true }).catch(() => {})
  assert.strictEqual(await exited, 0)
})
