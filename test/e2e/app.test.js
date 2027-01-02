'use strict'

/* global audioContext, sound, rain, paused, musicLoudness */ // the player page's own variables, read in evaluate()

// The app as a whole: locked-down windows, music and rain playing, background
// downloads, switching source, pause, and a second launch.

const test = require('node:test')
const assert = require('node:assert')
const { startMusicServer } = require('../helpers/music-server')
const h = require('../helpers/app')

let server
let run

test.before(async () => {
  server = await startMusicServer()
  run = await h.launch({ server })
})
test.after(async () => {
  if (run) await run.app.close().catch(() => {})
  await server.close()
  if (run) h.removeHome(run.home)
})

test('both windows are sandboxed, without Node.js', async () => {
  const env = (page) => page.evaluate(() => ({
    require: typeof require,
    process: typeof process,
    bridge: Object.keys(window.nook || {}).sort()
  }))
  assert.deepStrictEqual(await env(run.ui), { require: 'undefined', process: 'undefined', bridge: ['answerMusicOffer', 'copyDiagnostics', 'findPlaces', 'init', 'onMessage', 'onSettings', 'send', 'setLook', 'setSetting', 'setSleepTimer', 'setUpdateCheck'] })
  assert.deepStrictEqual(await env(run.player), {
    require: 'undefined',
    process: 'undefined',
    bridge: ['init', 'loadChime', 'loadTrack', 'onCommand', 'onSettings', 'send']
  })
  const prefs = await run.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map(w => {
    const p = w.webContents.getLastWebPreferences()
    return [p.contextIsolation, p.nodeIntegration, p.sandbox]
  }))
  assert.deepStrictEqual(prefs, [[true, false, true], [true, false, true]])
})

test('the content security policy blocks injected scripts', async () => {
  const ran = await run.ui.evaluate(async () => {
    window.__injected = false
    const s = document.createElement('script')
    s.textContent = 'window.__injected = true'
    document.body.appendChild(s)
    await new Promise(resolve => setTimeout(resolve, 100))
    return window.__injected
  })
  assert.strictEqual(ran, false)
})

test('music and rain play', async () => {
  const state = await h.waitFor(async () => {
    const s = await run.player.evaluate(() => ({ ctx: audioContext && audioContext.state, sound: !!sound, rain: !!rain }))
    return s.sound && s.rain ? s : null
  }, { message: 'music and rain' })
  assert.deepStrictEqual(state, { ctx: 'running', sound: true, rain: true })
})

test('the music is evened out to the same loudness', async () => {
  // The fake server's track is -22.6 LUFS with peaks at -6.2 dB, so the
  // player turns it up 2.6 dB, to -20 (loudness.js's TARGET_LUFS).
  const lufs = await h.waitFor(() => run.player.evaluate(() => musicLoudness), { message: 'music measured' })
  assert.ok(Math.abs(lufs - (-20)) < 0.2, `evened out to ${lufs} LUFS`)
})

test('rain and the selected game download in the background', async () => {
  // Auto-sync starts 10 s after launch: rain (3) + New Leaf (24).
  const files = await h.waitFor(() => {
    const f = h.soundFiles(run.sound)
    return f.filter(x => x.startsWith('new-leaf-')).length === 24 && f.filter(x => x.startsWith('rain-')).length === 3 ? f : null
  }, { timeout: 60000, interval: 500, message: 'auto-sync' })
  assert.strictEqual(files.length, 27)
  // Every request went to the fake server's mn6 paths, and none twice.
  const fetched = server.fetched()
  assert(fetched.every(p => p.startsWith('/nook/')), fetched.join(', '))
  assert.strictEqual(new Set(fetched).size, fetched.length)

  await h.openSettings(run.ui)
  const counts = await h.waitFor(async () => {
    const c = await run.ui.$$eval('.libraryCount', els => els.map(e => e.textContent))
    return c[0] && c[0].startsWith('24/293') ? c : null
  }, { message: 'library counters' })
  assert.deepStrictEqual(counts, ['24/293 hourly music files downloaded', '0/193 k.k. music files downloaded', '3/3 rain sound files downloaded'])
})

test('switching to AC Music Extension plays from it', async () => {
  await h.openSettings(run.ui)
  await run.ui.selectOption('#sourceSelect', 'acmusicext')
  await h.waitFor(() => server.fetched().some(p => p.startsWith('/acmusicext/static/new-leaf/sunny/')),
    { timeout: 20000, message: 'a request to the AC Music Extension paths' })
  await h.waitFor(() => h.soundFiles(run.sound).some(f => f.startsWith('acm-new-leaf-')), { message: 'acm cache file' })
  await h.settingSaved(run.data, 'musicSource', { source: 'acmusicext' })
})

test('pause stops the music and the rain', async () => {
  await h.goHome(run.ui)
  await run.ui.click('#pause')
  const state = await h.waitFor(async () => {
    const s = await run.player.evaluate(() => ({ paused, sound: !!sound, rain: !!rain }))
    return s.paused && !s.sound && !s.rain ? s : null
  }, { message: 'paused' })
  assert.deepStrictEqual(state, { paused: true, sound: false, rain: false })
  await h.settingSaved(run.data, 'paused', { paused: true })
  await run.ui.click('#pause')
  await h.waitFor(() => run.player.evaluate(() => !paused && !!sound), { message: 'playing again' })
})

test('launching again brings the window back instead of starting a second copy', async () => {
  await h.countMinimizeCalls(run.app)
  await run.ui.click('#close') // minimize
  const code = await h.launchSecondInstance({ server, home: run.home })
  assert.strictEqual(code, 0)
  const state = await h.waitFor(async () => {
    const s = await h.windowState(run.app)
    return s.visible && !s.minimized ? s : null
  }, { message: 'window restored' })
  assert.strictEqual(state.visible, true)
})

test('no errors on either page', () => {
  assert.deepStrictEqual(run.pageErrors, [])
})
