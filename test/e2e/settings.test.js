'use strict'

// Settings: open on startup (and its failure path), reset and redownload,
// and the changelog / credits pages.

const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const path = require('path')
const { startMusicServer } = require('../helpers/music-server')
const h = require('../helpers/app')

let server
test.before(async () => { server = await startMusicServer() })
test.after(() => server.close())

const withApp = async (t, opts = {}) => {
  const run = await h.launch({ server, ...opts })
  t.after(async () => { await run.app.close().catch(() => {}); h.removeHome(run.home) })
  return run
}

test('open on startup writes an XDG autostart entry that starts hidden', async (t) => {
  const run = await withApp(t)
  await h.openSettings(run.ui)
  await run.ui.click('label:has(#openOnStartup)')
  const entry = await h.waitFor(() => fs.existsSync(run.autostart) && fs.readFileSync(run.autostart, 'utf8'), { message: 'autostart file' })
  assert.match(entry, /^Name=Nook Desktop v2$/m)
  assert.match(entry, /^Exec=.* --hidden$/m)
  assert.match(entry, /^Icon=nook-desktop-v2$/m)

  await run.ui.click('label:has(#openOnStartup)')
  await h.waitFor(() => !fs.existsSync(run.autostart), { message: 'autostart file removed' })
})

test('if open on startup fails, the box unticks and says so', async (t) => {
  const home = h.makeHome()
  // A file where the autostart folder should be makes writing the entry fail.
  fs.mkdirSync(path.join(home, '.config'), { recursive: true })
  fs.writeFileSync(path.join(home, '.config', 'autostart'), '')
  const run = await withApp(t, { home })
  await h.openSettings(run.ui)
  await run.ui.click('label:has(#openOnStartup)')
  await h.waitFor(async () => !(await run.ui.isChecked('#openOnStartup')), { message: 'checkbox reverted' })
  const error = await h.waitFor(() => run.ui.$eval('.error div', e => e.textContent), { message: 'error text' })
  assert.match(error, /startup/i)
  assert.deepStrictEqual(h.readSetting(run.data, 'openOnStartup'), { enabled: false })
})

test('the settings page has no download opt-out or offline wording', async (t) => {
  const run = await withApp(t)
  await h.openSettings(run.ui)
  const page = await run.ui.$eval('.settings', e => e.textContent)
  assert.doesNotMatch(page, /offline/i)
  assert.strictEqual(await run.ui.$('#preferNoDownload'), null)
  assert.match(page, /music library/)
  assert.match(page, /reset settings and redownload music/)
})

test('reset clears settings, music and the login entry, then downloads again', async (t) => {
  const run = await withApp(t)
  await h.goHome(run.ui)
  await run.ui.selectOption('#gameSelect', 'wild-world')
  await h.openSettings(run.ui)
  await run.ui.click('label:has(#openOnStartup)')
  await h.waitFor(() => fs.existsSync(run.autostart), { message: 'autostart on' })
  await h.waitFor(() => h.soundFiles(run.sound).some(f => f.startsWith('wild-world-')), { message: 'wild world music' })

  run.ui.once('dialog', d => d.accept())
  await run.ui.click('#clearSettings')

  // Rain and the default game (New Leaf) come back straight away.
  const files = await h.waitFor(() => {
    const f = h.soundFiles(run.sound)
    return f.filter(x => x.startsWith('new-leaf-')).length === 24 && f.filter(x => x.startsWith('rain-')).length === 3 ? f : null
  }, { timeout: 30000, interval: 300, message: 'redownload' })
  assert(!files.some(f => f.startsWith('wild-world-')))
  assert.strictEqual(h.readSetting(run.data, 'game'), null)
  assert(!fs.existsSync(run.autostart))

  // Both pages restarted from the defaults, without the first-run changelog.
  const ui = await h.waitFor(() => run.app.windows().find(p => /app\/main\/index\.html$/.test(p.url())))
  await ui.waitForSelector('.container.visible')
  assert.strictEqual(await ui.inputValue('#gameSelect'), 'new-leaf')
  assert.strictEqual(await ui.isVisible('#home'), false, 'changelog not shown again')
  assert.strictEqual(await h.exitCode(run.app, 500), 'still running')
})

test('the changelog and credits pages render', async (t) => {
  const run = await withApp(t)
  // First run opens on the changelog for this version.
  const version = require('../../package.json').version
  assert.match(await run.ui.$eval('.changelog', e => e.textContent), new RegExp(version.replace(/\./g, '\\.')))
  await h.goHome(run.ui)
  await run.ui.click('#credits')
  const credits = await h.waitFor(() => run.ui.$eval('.credits', e => e.offsetParent && e.textContent), { message: 'credits page' })
  assert.match(credits, /mn6/)
  assert.match(credits, /OpenSauce04/)
  assert.deepStrictEqual(run.pageErrors, [])
})

test('a setting changed just before quitting is saved, and kept on the next start', async (t) => {
  const run = await h.launch({ server })
  t.after(() => h.removeHome(run.home))
  await h.openSettings(run.ui)
  const exited = h.exitCode(run.app)
  await run.ui.click('label:has(#closeToBackground)')
  await run.ui.click('#quitApp', { noWaitAfter: true }).catch(() => {})
  assert.strictEqual(await exited, 0)
  assert.deepStrictEqual(h.readSetting(run.data, 'closeToBackground'), { enabled: false })

  const again = await h.launch({ server, home: run.home })
  t.after(() => again.app.close().catch(() => {}))
  await h.openSettings(again.ui)
  assert.strictEqual(await again.ui.isChecked('#closeToBackground'), false)
})
