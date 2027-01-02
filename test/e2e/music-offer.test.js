'use strict'

// The first-run offer to download all the music: on a new install, in its
// welcome (no changelog: it's all new); on the first run of a new version,
// above the changelog. Until answered, opt-in only, and the "download all"
// buttons in settings stay for later.

const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const path = require('path')
const { startMusicServer } = require('../helpers/music-server')
const h = require('../helpers/app')

const ALL_FILES = 3 + 293 + 193 // rain, hourly, K.K.

let server
test.before(async () => { server = await startMusicServer() })
test.after(() => server.close())
test.afterEach(() => { server.state.delayMs = 0 })

const withApp = async (t, opts = {}) => {
  const run = await h.launch({ server, ...opts })
  t.after(async () => { await run.app.close().catch(() => {}); h.removeHome(run.home) })
  return run
}

const offerShown = (ui) => ui.isVisible('.music-offer')
const kkFiles = (run) => h.soundFiles(run.sound).filter(f => f.startsWith('kk-')).length

test('a new install welcomes you and offers to download all the music', async (t) => {
  const run = await withApp(t)
  assert.strictEqual(await run.ui.isVisible('.changelog.page'), true)
  assert.strictEqual(await run.ui.textContent('.welcome'), 'welcome to Nook Café')
  assert.strictEqual(await run.ui.isVisible('.whats-new'), false, 'no changelog for a new install')
  assert.strictEqual(await offerShown(run.ui), true)
  const text = await run.ui.$eval('.music-offer', e => e.textContent)
  assert.match(text, /about 650 MB/)
  assert.match(text, /later in settings, under music library/)
  assert.deepStrictEqual(await run.ui.$$eval('.music-offer button', bs => bs.map(b => b.textContent)), ['download all music', 'not now'])
  assert.strictEqual(h.readSetting(run.data, 'musicOffer'), null, 'nothing is decided until a button is pressed')
})

test('"not now" keeps to the usual downloads and is not asked again', async (t) => {
  const run = await h.launch({ server })
  const later = {}
  // Close both apps before removing their home, or the restarted one may
  // still be writing to it.
  t.after(async () => {
    await run.app.close().catch(() => {})
    if (later.again) await later.again.app.close().catch(() => {})
    h.removeHome(run.home)
  })
  await run.ui.click('#offerNotNow')
  await h.waitFor(async () => !(await offerShown(run.ui)), { message: 'offer hidden' })
  assert.deepStrictEqual(h.readSetting(run.data, 'musicOffer'), { answer: 'later' })
  // The welcome said all it had to: on to the home page.
  await run.ui.waitForSelector('#settings', { state: 'visible' })

  // Only rain and the selected game come down on their own.
  await h.waitFor(() => h.soundFiles(run.sound).length === 27, { timeout: 60000, interval: 500, message: 'auto-sync' })
  await h.sleep(1500)
  assert.strictEqual(h.soundFiles(run.sound).length, 27)
  assert.strictEqual(kkFiles(run), 0)

  // The buttons in settings are still there for later.
  await h.openSettings(run.ui)
  assert.strictEqual(await run.ui.isEnabled('#downloadHourly'), true)
  assert.strictEqual(await run.ui.isEnabled('#downloadKK'), true)
  await run.app.close()

  const again = later.again = await h.launch({ server, home: run.home })
  assert.strictEqual(await offerShown(again.ui), false)
})

test('"download all music" downloads every track, with the settings buttons busy until done', async (t) => {
  const run = await withApp(t)
  server.state.delayMs = 5
  await run.ui.click('#offerDownloadAll')
  await h.waitFor(async () => !(await offerShown(run.ui)), { message: 'offer hidden' })
  assert.deepStrictEqual(h.readSetting(run.data, 'musicOffer'), { answer: 'all' })

  await h.openSettings(run.ui)
  // Still busy after the settings page's own short cooldown has passed.
  await h.sleep(600)
  assert.strictEqual(await run.ui.isDisabled('#downloadHourly'), true)
  assert.strictEqual(await run.ui.isDisabled('#downloadKK'), true)
  assert.strictEqual(await run.ui.textContent('#downloadKK'), 'downloading...')

  await h.waitFor(() => h.soundFiles(run.sound).length === ALL_FILES, { timeout: 120000, interval: 500, message: 'every track' })
  assert.strictEqual(kkFiles(run), 193)
  await h.waitFor(() => run.ui.isEnabled('#downloadHourly'), { message: 'buttons back' })
  assert.strictEqual(await run.ui.textContent('#downloadKK'), 'download all k.k. music')
  assert.deepStrictEqual(run.pageErrors, [])
})

test('a settings "download all" button stays busy past the cooldown', async (t) => {
  const run = await withApp(t)
  await run.ui.click('#offerNotNow')
  // Answering goes home once it's saved: wait, or it can leave settings.
  await h.waitFor(async () => !(await offerShown(run.ui)), { message: 'offer hidden' })
  server.state.delayMs = 40
  await h.openSettings(run.ui)
  await run.ui.click('#downloadKK')
  await h.sleep(600)
  assert.strictEqual(await run.ui.isDisabled('#downloadKK'), true)
  assert.strictEqual(await run.ui.isDisabled('#downloadHourly'), true)
  assert.strictEqual(await run.ui.isEnabled('#openOnStartup'), true, 'other settings come back')
})

test('upgrading from an earlier version asks too; reset does not ask again', async (t) => {
  const home = h.makeHome()
  const { data } = h.paths(home)
  fs.mkdirSync(data, { recursive: true })
  fs.writeFileSync(path.join(data, 'latestVersion.json'), JSON.stringify({ version: '1.0.10' }))
  const run = await withApp(t, { home })
  assert.strictEqual(await offerShown(run.ui), true)
  // Above what's new, and without the welcome.
  assert.strictEqual(await run.ui.isVisible('.whats-new'), true)
  assert.strictEqual(await run.ui.isVisible('.welcome'), false)
  await run.ui.click('#offerNotNow')
  assert.strictEqual(await run.ui.isVisible('.whats-new'), true, 'what\'s new stays')
  await h.waitFor(() => h.readSetting(run.data, 'musicOffer'), { message: 'answer saved' })

  await h.goHome(run.ui)
  await h.openSettings(run.ui)
  run.ui.once('dialog', d => d.accept())
  await run.ui.click('#clearSettings')
  const ui = await h.waitFor(() => run.app.windows().find(p => /app\/main\/index\.html$/.test(p.url())))
  await ui.waitForSelector('.container.visible')
  await h.sleep(500)
  assert.strictEqual(await offerShown(ui), false)
  assert.deepStrictEqual(h.readSetting(run.data, 'musicOffer'), { answer: 'later' })
})

test('the offer only takes "all" or "later"', async (t) => {
  const run = await withApp(t)
  assert.strictEqual(await run.ui.evaluate(() => window.nook.answerMusicOffer('everything')), false)
  assert.strictEqual(h.readSetting(run.data, 'musicOffer'), null)
})

test('"download all music" while offline says so and gives the buttons back', async (t) => {
  const run = await withApp(t)
  server.state.offline = true
  t.after(() => { server.state.offline = false })
  await run.ui.click('#offerDownloadAll')
  // (The hour's music can't load either; wait for the download's own error.)
  await h.waitFor(async () => {
    const shown = await run.ui.$$eval('.error div', es => es.map(e => e.textContent))
    return shown.some(text => /download/i.test(text))
  }, { timeout: 60000, message: 'download error shown' })
  await h.openSettings(run.ui)
  await h.waitFor(() => run.ui.isEnabled('#downloadHourly'), { timeout: 30000, message: 'buttons back' })
  assert.strictEqual(await run.ui.textContent('#downloadHourly'), 'download all hourly music')
})

test('a new install speaks the system\'s language; an existing one keeps its own', async (t) => {
  // LANG sets the language on Linux; Windows and macOS take it from the
  // system's settings, which a test shouldn't change.
  if (h.LINUX) {
    const run = await withApp(t, { env: { LANG: 'de_DE.UTF-8' } })
    await h.waitFor(() => h.readSetting(run.data, 'lang'), { message: 'language saved' })
    assert.deepStrictEqual(h.readSetting(run.data, 'lang'), { lang: 'de' })
    assert.strictEqual(await run.ui.textContent('.welcome'), 'Willkommen bei Nook Café')
    assert.strictEqual(await run.ui.evaluate(() => document.documentElement.lang), 'de', 'screen readers read it in German')
  }

  // Someone updating, who never chose a language, stays in English.
  const home = h.makeHome()
  const { data } = h.paths(home)
  fs.mkdirSync(data, { recursive: true })
  fs.writeFileSync(path.join(data, 'latestVersion.json'), JSON.stringify({ version: '2.1.0' }))
  const updated = await withApp(t, { home, env: { LANG: 'de_DE.UTF-8' } })
  assert.strictEqual(h.readSetting(updated.data, 'lang'), null)
  assert.strictEqual(await updated.ui.evaluate(() => document.documentElement.lang), 'en')
})
