'use strict'

// The update notice (src/main/updates.js) in the real app, with the fake
// server standing in for GitHub; and the "download rain sounds" button.

const test = require('node:test')
const assert = require('node:assert')
const { startMusicServer } = require('../helpers/music-server')
const { startFakeTray, findPython } = require('../helpers/tray')
const h = require('../helpers/app')

let server
test.before(async () => { server = await startMusicServer() })
test.after(() => server.close())
test.beforeEach(() => {
  server.state.release = null
  server.state.requests.length = 0
})

const updateEnv = () => ({ NOOK_TEST_UPDATE_API: `${server.url}/github/releases/latest` })

const withApp = async (t, opts = {}) => {
  const run = await h.launch({ server, ...opts, env: { ...updateEnv(), ...opts.env } })
  t.after(async () => { await run.app.close().catch(() => {}) })
  return run
}

const linkShown = (ui) => ui.isVisible('#getUpdate')

// Record the links the app opens instead of starting a browser.
const catchOpenedLinks = (app) => app.evaluate(({ shell }) => {
  global.__opened = []
  shell.openExternal = async (url) => { global.__opened.push(url) }
})
const openedLinks = (app) => app.evaluate(() => global.__opened)

test('a newer release shows "update available", which opens its release page', async (t) => {
  server.state.release = { tag_name: 'v9.1.0', html_url: 'https://example.com/elsewhere' }
  const run = await withApp(t)
  t.after(async () => { await run.app.close().catch(() => {}); h.removeHome(run.home) })
  await h.goHome(run.ui)
  await h.waitFor(() => linkShown(run.ui), { message: 'update link' })
  assert.strictEqual(await run.ui.textContent('#getUpdate'), 'update available')
  assert.match(await run.ui.getAttribute('#getUpdate', 'title'), /Nook Café 9\.1\.0 is out/)

  await catchOpenedLinks(run.app)
  await run.ui.click('#getUpdate')
  await h.waitFor(async () => (await openedLinks(run.app)).length, { message: 'link opened' })
  assert.deepStrictEqual(await openedLinks(run.app), ['https://github.com/NateTheSage/nook-cafe/releases/tag/v9.1.0'])

  // The checkbox in settings is on.
  await h.openSettings(run.ui)
  assert.strictEqual(await run.ui.isVisible('#updateCheck'), true)
  assert.strictEqual(await run.ui.isChecked('#updateCheck'), true)
  assert.strictEqual(server.updateChecks(), 1)
})

test('the same version shows nothing, and the next start does not ask again that day', async (t) => {
  server.state.release = { tag_name: `v${require('../../package.json').version}` }
  const run = await withApp(t)
  await h.waitFor(() => server.updateChecks() === 1, { message: 'update check' })
  await h.sleep(500)
  await h.goHome(run.ui)
  assert.strictEqual(await linkShown(run.ui), false)
  await run.app.close()

  const again = await withApp(t, { home: run.home })
  t.after(async () => { await run.app.close().catch(() => {}); h.removeHome(run.home) })
  await h.sleep(1500)
  assert.strictEqual(server.updateChecks(), 1)
  await h.goHome(again.ui)
  assert.strictEqual(await linkShown(again.ui), false)
})

test('turning "check for updates" off hides the notice and stops the checks', async (t) => {
  server.state.release = { tag_name: 'v9.1.0' }
  const run = await withApp(t)
  await h.goHome(run.ui)
  await h.waitFor(() => linkShown(run.ui), { message: 'update link' })
  await h.openSettings(run.ui)
  await run.ui.uncheck('#updateCheck')
  await h.waitFor(() => h.readSetting(run.data, 'updateCheck'), { message: 'setting saved' })
  assert.deepStrictEqual(h.readSetting(run.data, 'updateCheck'), { enabled: false })
  await run.ui.click('#home')
  assert.strictEqual(await linkShown(run.ui), false)
  await run.app.close()

  // Next start: no request, no notice, checkbox off.
  server.state.requests.length = 0
  const again = await withApp(t, { home: run.home })
  t.after(async () => { await run.app.close().catch(() => {}); h.removeHome(run.home) })
  await h.sleep(1500)
  assert.strictEqual(server.updateChecks(), 0)
  await h.openSettings(again.ui)
  assert.strictEqual(await again.ui.isChecked('#updateCheck'), false)
})

test('the tray menu offers the new version too', async (t) => {
  if (!findPython()) return t.skip('needs Python with PyGObject (python3-gi)')
  const tray = await startFakeTray()
  t.after(() => tray.stop())
  server.state.release = { tag_name: 'v9.1.0' }
  const run = await withApp(t)
  t.after(async () => { await run.app.close().catch(() => {}); h.removeHome(run.home) })
  const label = () => {
    const items = tray.items()
    const item = items[0] && items[0].menu.find(i => /^Get Nook Café/.test(i.label))
    return item && item.label
  }
  assert.strictEqual(await h.waitFor(label, { message: 'tray item' }), 'Get Nook Café 9.1.0…')
})

test('Flatpak and Snap Store builds never check, and have no setting for it', async (t) => {
  server.state.release = { tag_name: 'v9.1.0' }
  const run = await withApp(t, { env: { SNAP: '/snap/nook-cafe/12', SNAP_REVISION: '12' } })
  t.after(async () => { await run.app.close().catch(() => {}); h.removeHome(run.home) })
  await h.sleep(1500)
  assert.strictEqual(server.updateChecks(), 0)
  await h.openSettings(run.ui)
  assert.strictEqual(await run.ui.isVisible('#updateCheck'), false)
})

test('"download rain sounds" downloads just the rain', async (t) => {
  const run = await withApp(t)
  t.after(async () => { await run.app.close().catch(() => {}); h.removeHome(run.home) })
  await h.openSettings(run.ui) // before the background download starts (10 s)
  await run.ui.click('#downloadRain')
  await h.waitFor(() => h.soundFiles(run.sound).filter(f => f.startsWith('rain-')).length === 3, { message: 'rain files' })
  await h.waitFor(async () => await run.ui.isEnabled('#downloadRain') && await run.ui.textContent('#downloadRain') === 'download rain sounds', { message: 'button back' })
  await h.waitFor(async () => (await run.ui.$$eval('.libraryCount', els => els.map(e => e.textContent)))[2] === '3/3 rain sound files downloaded',
    { message: 'rain count' })
  // Nothing else, apart from the hour's tune the player is playing.
  const others = h.soundFiles(run.sound).filter(f => !f.startsWith('rain-'))
  assert.ok(others.length <= 1, others.join(', '))
})
