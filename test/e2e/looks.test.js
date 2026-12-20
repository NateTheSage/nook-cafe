'use strict'

// Looks: the café look by default, and the classic Nook Desktop look as an
// option in settings that changes the page, the window icon and the tray
// icon, is kept across restarts and goes back to café on reset.

const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const { startMusicServer } = require('../helpers/music-server')
const { startFakeTray, findPython } = require('../helpers/tray')
const h = require('../helpers/app')

const ICONS = path.join(__dirname, '..', '..', 'icons')

let server
test.before(async () => { server = await startMusicServer() })
test.after(() => server.close())

const withApp = async (t, opts = {}) => {
  const run = await h.launch({ server, ...opts })
  t.after(async () => { await run.app.close().catch(() => {}); h.removeHome(run.home) })
  return run
}

const pageLook = (ui) => ui.evaluate(() => ({
  look: document.documentElement.dataset.look,
  select: document.querySelector('#lookSelect').value,
  sub: window.getComputedStyle(document.querySelector('.brand-sub')).display,
  bg: window.getComputedStyle(document.querySelector('.main')).backgroundColor
}))

// Record the icons given to the window from now on.
const watchWindowIcon = (app) => app.evaluate(({ BrowserWindow }) => {
  const win = BrowserWindow.getAllWindows().find(w => /main\/index\.html$/.test(w.webContents.getURL()))
  global.__icons = []
  const setIcon = win.setIcon.bind(win)
  win.setIcon = (icon) => { global.__icons.push(String(icon)); return setIcon(icon) }
})
const windowIcons = (app) => app.evaluate(() => global.__icons)

test('a fresh start uses the café look', async (t) => {
  const run = await withApp(t)
  await h.openSettings(run.ui)
  const look = await pageLook(run.ui)
  assert.strictEqual(look.look, 'cafe')
  assert.strictEqual(look.select, 'cafe')
  assert.notStrictEqual(look.sub, 'none', 'the wordmark says café')
  assert.strictEqual(look.bg, 'rgb(255, 248, 232)')
  assert.strictEqual(await run.ui.title(), 'Nook Café')
  const options = await run.ui.$$eval('#lookSelect option', os => os.map(o => o.textContent))
  assert.deepStrictEqual(options, ['Café', 'Classic Nook Desktop'])
  assert.deepStrictEqual(run.pageErrors, [])
})

test('choosing classic changes the page and the window icon, and is kept after a restart', async (t) => {
  const run = await h.launch({ server })
  t.after(() => h.removeHome(run.home))
  await h.openSettings(run.ui)
  await watchWindowIcon(run.app)
  await run.ui.selectOption('#lookSelect', 'classic')

  await h.waitFor(async () => (await pageLook(run.ui)).look === 'classic', { message: 'classic look' })
  const look = await pageLook(run.ui)
  assert.strictEqual(look.sub, 'none', 'the classic wordmark is plain "nook"')
  assert.notStrictEqual(look.bg, 'rgb(255, 248, 232)', 'not the café background')
  assert.deepStrictEqual(h.readSetting(run.data, 'look'), { look: 'classic' })
  if (process.platform !== 'darwin') {
    assert.deepStrictEqual(await windowIcons(run.app), [path.join(ICONS, 'classic', 'nook.png')])
  }
  await run.app.close()

  const again = await h.launch({ server, home: run.home })
  t.after(() => again.app.close().catch(() => {}))
  assert.strictEqual((await pageLook(again.ui)).look, 'classic')
  await h.openSettings(again.ui)
  assert.strictEqual(await again.ui.inputValue('#lookSelect'), 'classic')
})

test('an unknown look is ignored, from the page or in the settings file', async (t) => {
  const home = h.makeHome()
  const { data } = h.paths(home)
  fs.mkdirSync(data, { recursive: true })
  fs.writeFileSync(path.join(data, 'look.json'), JSON.stringify({ look: 'neon' }))
  const run = await withApp(t, { home })
  assert.strictEqual((await pageLook(run.ui)).look, 'cafe')

  const answer = await run.ui.evaluate(() => window.nook.setLook('../../evil'))
  assert.strictEqual(answer, 'cafe')
  assert.deepStrictEqual(h.readSetting(run.data, 'look'), { look: 'neon' }, 'not written')
})

test('the tray icon follows the look', async (t) => {
  if (!findPython()) return t.skip('needs Python with PyGObject (python3-gi)')
  const tray = await startFakeTray()
  t.after(() => tray.stop())
  const run = await withApp(t)
  const hash = () => { const [item] = tray.items(); return item && item.iconHash }
  const cafe = await h.waitFor(hash, { message: 'tray icon' })

  await h.openSettings(run.ui)
  await run.ui.selectOption('#lookSelect', 'classic')
  const classic = await h.waitFor(() => { const now = hash(); return now && now !== cafe && now }, { message: 'tray icon changed' })

  await run.ui.selectOption('#lookSelect', 'cafe')
  await h.waitFor(() => hash() === cafe, { message: 'tray icon back to café' })
  assert.notStrictEqual(classic, cafe)
})

test('reset goes back to the café look', async (t) => {
  const run = await withApp(t)
  await h.openSettings(run.ui)
  await run.ui.selectOption('#lookSelect', 'classic')
  await h.waitFor(() => h.readSetting(run.data, 'look'), { message: 'look saved' })

  run.ui.once('dialog', d => d.accept())
  await run.ui.click('#clearSettings')
  const ui = await h.waitFor(() => run.app.windows().find(p => /app\/main\/index\.html$/.test(p.url())))
  await ui.waitForSelector('.container.visible')
  await h.waitFor(async () => (await pageLook(ui).catch(() => ({}))).look === 'cafe', { message: 'café after reset' })
  assert.strictEqual(h.readSetting(run.data, 'look'), null)
})

// The two icon sets really are different pictures.
test('the café and classic icons differ', () => {
  const sum = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')
  for (const name of ['nook.png', 'nookTray.png', 'nookTray@2x.png']) {
    assert.notStrictEqual(sum(path.join(ICONS, name)), sum(path.join(ICONS, 'classic', name)), name)
  }
})
