'use strict'

// Settings: open on startup (and its failure path), reset and redownload,
// the changelog / credits pages, and how changes travel through the main
// process (src/main/preferences.js) to the player.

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

// Windows and macOS keep login items in the system, not a file: not on a test runner.
test('open on startup writes an XDG autostart entry that starts hidden', { skip: h.linuxOnly }, async (t) => {
  const run = await withApp(t)
  await h.openSettings(run.ui)
  await run.ui.click('label:has(#openOnStartup)')
  const entry = await h.waitFor(() => fs.existsSync(run.autostart) && fs.readFileSync(run.autostart, 'utf8'), { message: 'autostart file' })
  assert.match(entry, /^Name=Nook Café$/m)
  assert.match(entry, /^Exec=.* --hidden$/m)
  assert.match(entry, /^Icon=nook-cafe$/m)

  await run.ui.click('label:has(#openOnStartup)')
  await h.waitFor(() => !fs.existsSync(run.autostart), { message: 'autostart file removed' })
})

test('if open on startup fails, the box unticks and says so', { skip: h.linuxOnly }, async (t) => {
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
  await h.waitFor(() => (h.readSetting(run.data, 'openOnStartup') || {}).enabled === false, { message: 'saved as off' })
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
  if (h.LINUX) {
    await run.ui.click('label:has(#openOnStartup)')
    await h.waitFor(() => fs.existsSync(run.autostart), { message: 'autostart on' })
  }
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
  // Updating from an earlier version opens on the changelog for this one.
  const home = h.makeHome()
  const { data } = h.paths(home)
  fs.mkdirSync(data, { recursive: true })
  fs.writeFileSync(path.join(data, 'latestVersion.json'), JSON.stringify({ version: '2.1.0' }))
  const run = await withApp(t, { home })
  const version = require('../../package.json').version
  const changelog = await run.ui.$eval('.changelog', e => e.textContent)
  assert.ok(changelog.includes(version), `the changelog shows ${version}`)
  await h.goHome(run.ui)
  await run.ui.click('#credits')
  const credits = await h.waitFor(() => run.ui.$eval('.credits', e => e.offsetParent && e.textContent), { message: 'credits page' })
  assert.match(credits, /mn6/)
  assert.match(credits, /OpenSauce04/)
  assert.deepStrictEqual(run.pageErrors, [])
})

test('a setting changed just before quitting is saved, and kept on the next start', async (t) => {
  const run = await h.launch({ server })
  const later = {}
  // Close both apps before removing their home, or the restarted one may
  // still be writing to it.
  t.after(async () => {
    await run.app.close().catch(() => {})
    if (later.again) await later.again.app.close().catch(() => {})
    h.removeHome(run.home)
  })
  await h.openSettings(run.ui)
  const exited = h.exitCode(run.app)
  await run.ui.click('label:has(#closeToBackground)')
  await run.ui.click('#quitApp', { noWaitAfter: true }).catch(() => {})
  assert.strictEqual(await exited, 0)
  assert.deepStrictEqual(h.readSetting(run.data, 'closeToBackground'), { enabled: false })

  const again = later.again = await h.launch({ server, home: run.home })
  await h.openSettings(again.ui)
  assert.strictEqual(await again.ui.isChecked('#closeToBackground'), false)
})

test('settings changed in the window reach the player, and are saved', async (t) => {
  const run = await withApp(t)
  await h.goHome(run.ui)
  await run.ui.fill('#music', '20')
  await run.ui.dispatchEvent('#music', 'change')
  await h.waitFor(() => run.player.evaluate('soundVol === 0.2'), { message: 'player volume' })
  await h.waitFor(() => (h.readSetting(run.data, 'soundVol') || {}).volume === 20, { message: 'volume saved' })

  await h.openSettings(run.ui)
  await run.ui.click('label:has(#gameRain)')
  await h.waitFor(() => run.player.evaluate('gameRain === true && peacefulRain === false'), { message: 'player rain' })
  await run.ui.click('label:has(#peacefulRain)')
  await h.waitFor(() => run.player.evaluate('gameRain === false && peacefulRain === true'), { message: 'player rain swapped' })
  assert.strictEqual(await run.ui.isChecked('#gameRain'), false)
  // The pages hear about a change before it's written to disk.
  await h.waitFor(() => (h.readSetting(run.data, 'gameRain') || {}).enabled === false &&
    (h.readSetting(run.data, 'peacefulRain') || {}).enabled === true, { message: 'rain choice saved' })
})

test('the main process refuses settings it doesn\'t know or values that aren\'t valid', async (t) => {
  const run = await withApp(t)
  const answers = await run.ui.evaluate(async () => [
    await window.nook.setSetting('soundVol', 500),
    await window.nook.setSetting('game', '../../evil'),
    await window.nook.setSetting('latestVersion', { version: '0' }),
    await window.nook.setSetting('meta-new-leaf-1am', {}),
    await window.nook.setSetting('tune', ['G1'])
  ])
  assert.deepStrictEqual(answers.slice(0, 4), [50, 'new-leaf', null, null])
  assert(Array.isArray(answers[4]) && answers[4].length === 16, 'the tune is unchanged')
  for (const key of ['soundVol', 'game', 'tune']) assert.strictEqual(h.readSetting(run.data, key), null, `${key} not written`)
  assert.strictEqual(await run.player.evaluate('soundVol'), 0.5)
})

test('"copy diagnostics" puts a report on the clipboard, without the town, birthday or home folder', async (t) => {
  const home = h.makeHome()
  const { data } = h.paths(home)
  fs.mkdirSync(data, { recursive: true })
  fs.writeFileSync(path.join(data, 'place.json'), JSON.stringify({ place: { name: 'Zwolle', latitude: 52.51, longitude: 6.09 } }))
  fs.writeFileSync(path.join(data, 'birthday.json'), JSON.stringify({ birthday: { month: 7, day: 23 } }))
  // Something in the log with the home folder in it.
  server.state.down = new Set(['nook'])
  t.after(() => { server.state.down = new Set() })
  const run = await withApp(t, { home })
  await h.openSettings(run.ui)
  await run.app.evaluate(({ clipboard }) => clipboard.writeText('before'))
  await run.ui.click('#copyDiagnostics')
  await h.waitFor(async () => (await run.ui.textContent('#copyDiagnostics')) === 'copied!', { message: 'button says copied' })
  const text = await run.app.evaluate(({ clipboard }) => clipboard.readText())
  assert.match(text, /^```\nNook Café diagnostics\n/)
  assert.match(text, new RegExp(`\\nversion: ${require('../../package.json').version.replace(/\./g, '\\.')}\\n`))
  assert.match(text, /\npackage: from source\n/)
  assert.match(text, /\nplace: set\n/)
  assert.match(text, /\nbirthday: set\n/)
  assert.match(text, /\n\[recent log, \d+ lines?\]\n/)
  assert.doesNotMatch(text, /Zwolle|52\.51|6\.09/)
  assert(!text.includes(home), 'no home folder')
  assert(!text.includes('127.0.0.1'), 'no servers')
  assert.match(text, / load nook: HTTP 503 for <server>\/nook\//, 'which file failed')
  assert.match(text, /\ntune: default\n/)
  assert.match(text, /\nupdates: not checked, from source\n/)
  await h.waitFor(async () => (await run.ui.textContent('#copyDiagnostics')) === 'copy diagnostics', { message: 'button back' })
})
