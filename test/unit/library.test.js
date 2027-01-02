'use strict'

// The download library against the fake music server: caching, source
// preference and fallback, offline behavior, background jobs and reset.

const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { startMusicServer } = require('../helpers/music-server')
const sources = require('../../src/main/sources')
const { settings } = require('../../src/main/settings')
const { Library } = require('../../src/main/library')
const kkSongs = require('../../app/kk.json')

let server

test.before(async () => {
  server = await startMusicServer()
  sources.useTestServer(server.url)
})
test.after(() => server.close())

// A fresh data folder and library for each test.
const setup = (t, { fetchImpl = fetch } = {}) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nook-lib-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  settings.init(dir)
  server.state.requests.length = 0
  server.state.offline = false
  server.state.missing.clear()
  let countEvents = 0
  const lib = new Library({
    dataPath: dir,
    settings,
    kkSongs,
    fetch: fetchImpl,
    onCountsChanged: () => countEvents++,
    onLog: () => {}
  })
  return { dir, lib, sound: path.join(dir, 'sound'), countEvents: () => countEvents }
}

const hourly = (game, hour) => ({ type: 'hourly', game, hour })
const offlineFetch = async () => { throw new Error('offline') }
const isOgg = (buf) => buf.toString('latin1', 0, 4) === 'OggS'

test('downloads from mn6 server and caches under the legacy names', async (t) => {
  const { lib, sound } = setup(t)
  const r = await lib.load(hourly('new-leaf', '3pm'))
  assert.strictEqual(r.source, 'nook')
  assert.strictEqual(r.loop, null)
  assert(isOgg(r.bytes))
  assert(fs.existsSync(path.join(sound, 'new-leaf-3pm.ogg')))
  assert(settings.get('meta-new-leaf-3pm').lastModified)
  assert.deepStrictEqual(server.fetched(), ['/nook/new-leaf/3pm.ogg'])

  await lib.load({ type: 'kk', song: 'Agent K.K.' })
  await lib.load({ type: 'rain', variant: 'no-thunder-rain' })
  await lib.load(hourly('pocket-camp', '9pm'))
  assert(fs.existsSync(path.join(sound, 'kk-slider-desktop-Agent K.K..ogg')))
  assert(fs.existsSync(path.join(sound, 'rain-no-thunder-rain.ogg')))
  assert(fs.existsSync(path.join(sound, 'pocket-camp-night.ogg')))
  assert(server.fetched().includes('/nook/kk-slider-desktop/Agent K.K..ogg'))
})

test('rejects unknown or unsafe tracks without any request', async (t) => {
  const { lib } = setup(t)
  assert.strictEqual(await lib.load(hourly('../../etc', '3pm')), null)
  assert.strictEqual(await lib.load({ type: 'kk', song: '../../../passwd' }), null)
  assert.strictEqual(await lib.load({ type: 'nope' }), null)
  assert.deepStrictEqual(server.state.requests, [])
})

test('plays from the cache and never downloads a file twice', async (t) => {
  const { lib } = setup(t)
  await Promise.all([lib.load(hourly('wild-world', '1pm')), lib.load(hourly('wild-world', '1pm'))])
  await lib.load(hourly('wild-world', '1pm'))
  assert.deepStrictEqual(server.fetched(), ['/nook/wild-world/1pm.ogg'])
})

test('the preferred source wins, with loop points; others fill the gaps', async (t) => {
  const { lib, sound } = setup(t)
  await lib.load(hourly('new-leaf', '3pm')) // cached from mn6's server
  await settings.set('musicSource', { source: 'acmusicext' })

  let r = await lib.load(hourly('new-horizons', '3pm'))
  assert.strictEqual(r.source, 'acmusicext')
  assert.deepStrictEqual(r.loop, { start: 9.271, end: 66.113 })
  assert(fs.existsSync(path.join(sound, 'acm-new-horizons-3pm.ogg')))

  // Switching source takes effect even for a track cached from the other one.
  r = await lib.load(hourly('new-leaf', '3pm'))
  assert.strictEqual(r.source, 'acmusicext')

  // Only mn6's server has these.
  assert.strictEqual((await lib.load(hourly('population-growing-cherry', '1am'))).source, 'nook')
  assert.strictEqual((await lib.load({ type: 'rain', variant: 'rain' })).source, 'nook')

  // A file missing from the preferred server comes from the other.
  server.state.missing.add('/acmusicext/static/wild-world/sunny/4am.ogg')
  assert.strictEqual((await lib.load(hourly('wild-world', '4am'))).source, 'nook')
})

test('a corrupt cache file is replaced', async (t) => {
  const { lib, sound } = setup(t)
  await lib.load({ type: 'rain', variant: 'rain' })
  fs.writeFileSync(path.join(sound, 'rain-rain.ogg'), 'garbage')
  const r = await lib.load({ type: 'rain', variant: 'rain' })
  assert(isOgg(r.bytes))
  assert(isOgg(fs.readFileSync(path.join(sound, 'rain-rain.ogg'))))
})

test('a server answering with something other than Ogg is not cached', async (t) => {
  const { lib, sound } = setup(t)
  server.state.body = Buffer.from('<html>not music</html>')
  t.after(() => { server.state.body = require('../helpers/music-server').FIXTURE })
  assert.strictEqual(await lib.load(hourly('new-leaf', '5pm')), null)
  assert(!fs.existsSync(path.join(sound, 'new-leaf-5pm.ogg')))
})

test('offline: cached music plays, from any source; the rest returns null', async (t) => {
  const { dir, lib } = setup(t)
  await lib.load(hourly('pocket-camp', '9pm')) // mn6's server only
  await settings.set('musicSource', { source: 'acmusicext' })
  await lib.load(hourly('new-leaf', '3pm'))
  await lib.load({ type: 'kk', song: kkSongs[0] })

  const offline = new Library({ dataPath: dir, settings, kkSongs, fetch: offlineFetch, onLog: () => {} })
  assert.strictEqual((await offline.load(hourly('pocket-camp', '9pm'))).source, 'nook')
  assert.strictEqual((await offline.load(hourly('new-leaf', '3pm'))).source, 'acmusicext')
  assert((await offline.load({ type: 'kk', song: kkSongs[0] })).bytes.length > 1000)
  assert.strictEqual(await offline.load({ type: 'kk', song: kkSongs[5] }), null)
  assert.strictEqual(await offline.load(hourly('new-leaf', '1am')), null)
})

test('background jobs download what is missing and report progress', async (t) => {
  const { lib } = setup(t)
  await lib.load({ type: 'rain', variant: 'rain' })
  server.state.requests.length = 0
  const progress = []
  const tracks = [...sources.allRainTracks(), hourly('population-growing-rainy', '12am')]
  assert.strictEqual(await lib.runJob('test', tracks, { onProgress: p => progress.push(p) }), 'done')
  assert.strictEqual(server.fetched().length, 3) // rain-rain was already there
  assert.strictEqual(progress.at(-1), 100)
  const c = lib.counts()
  assert.strictEqual(c.totalFiles, 293)
  assert.strictEqual(c.totalKKFiles, 193)
  assert.strictEqual(c.downloadedFiles, 1)
  assert.strictEqual(c.totalRainFiles, 3)
  assert.strictEqual(c.downloadedRainFiles, 3)
})

test('a job gives up after repeated failures', async (t) => {
  const { lib } = setup(t)
  const tracks = sources.hoursForGame('wild-world').map(h => hourly('wild-world', h))
  for (const t of tracks) {
    server.state.missing.add(`/nook/wild-world/${t.hour}.ogg`)
    server.state.missing.add(`/acmusicext/static/wild-world/sunny/${t.hour}.ogg`)
  }
  assert.strictEqual(await lib.runJob('test', tracks), 'failed')
  // It stopped early instead of trying all 24 files on both servers.
  assert(server.fetched().length < 24)
})

test('cancel, clear and redownload (the reset button)', async (t) => {
  const { lib, sound } = setup(t)
  const big = lib.runJob('big', sources.allHourlyTracks())
  await new Promise(resolve => setTimeout(resolve, 300))
  await lib.cancelAll()
  assert.strictEqual(await big, 'canceled')
  assert(lib.counts().downloadedFiles < 293)

  await lib.clearFiles()
  assert.strictEqual(lib.counts().downloadedFiles, 0)
  assert(!fs.existsSync(sound))

  await settings.set('game', { game: 'pocket-camp' })
  assert.strictEqual(await lib.redownload(() => {}), 'done')
  assert.strictEqual(lib.counts().downloadedFiles, 4) // Pocket Camp's 4 periods
  for (const v of ['rain', 'game-rain', 'no-thunder-rain']) {
    assert(fs.existsSync(path.join(sound, `rain-${v}.ogg`)))
  }
})

test('cached files are re-checked upstream about once a month', async (t) => {
  const { lib } = setup(t)
  await lib.load(hourly('new-leaf', '3pm'))
  // An older version stored no check date: the next play checks with HEAD.
  await settings.set('meta-new-leaf-3pm', { lastModified: settings.get('meta-new-leaf-3pm').lastModified })
  server.state.requests.length = 0
  await lib.load(hourly('new-leaf', '3pm'))
  await new Promise(resolve => setTimeout(resolve, 500))
  assert.deepStrictEqual(server.state.requests.map(r => r.method), ['HEAD'])
  assert(settings.get('meta-new-leaf-3pm').checkedAt)

  // The file changed upstream: it is downloaded again.
  await settings.set('meta-new-leaf-3pm', { lastModified: 'Mon, 01 Jan 2024 00:00:00 GMT' })
  server.state.requests.length = 0
  await lib.load(hourly('new-leaf', '3pm'))
  await new Promise(resolve => setTimeout(resolve, 500))
  assert.deepStrictEqual(server.state.requests.map(r => r.method), ['HEAD', 'GET'])

  // Checked recently: no request at all.
  server.state.requests.length = 0
  await lib.load(hourly('new-leaf', '3pm'))
  await new Promise(resolve => setTimeout(resolve, 300))
  assert.deepStrictEqual(server.state.requests, [])
})

test('kept offline: the selected game, and with seasons on, its snowy and cherry blossom versions too', async (t) => {
  const { lib } = setup(t)
  const games = () => [...new Set(lib.essentialTracks().filter(x => x.type === 'hourly').map(x => x.game))].sort()
  await settings.set('game', { game: 'population-growing' })
  assert.deepStrictEqual(games(), ['population-growing'])
  await settings.set('seasons', { mode: 'date' })
  assert.deepStrictEqual(games(), ['population-growing', 'population-growing-cherry', 'population-growing-snowy'])
  await settings.set('game', { game: 'new-leaf' })
  assert.deepStrictEqual(games(), ['new-leaf', 'new-leaf-snowy'])
  await settings.set('seasons', { mode: 'live' })
  assert.deepStrictEqual(games(), ['new-leaf', 'new-leaf-rainy', 'new-leaf-snowy'], 'and the rainy one, following the weather')
  assert.strictEqual(lib.essentialTracks().filter(x => x.type === 'rain').length, 3, 'and the rain')
})

test('kept offline: with holiday mode on, the holidays\' K.K. songs', async (t) => {
  const { lib } = setup(t)
  const songs = () => lib.essentialTracks().filter(x => x.type === 'kk').map(x => x.song).sort()
  assert.deepStrictEqual(songs(), [], 'none while it is off')
  await settings.set('holidays', { enabled: true })
  assert.deepStrictEqual(songs(), ['K.K. Birthday', 'K.K. Love Song', 'K.K. Parade', 'Spring Blossoms'])
})

// mn6's server refusing every request, the other one answering.
const nookDownFetch = async (url, opts) => {
  if (url.includes('/nook/')) throw new Error('connection refused')
  return fetch(url, opts)
}

test('a server that keeps failing while another answers is down: skipped, then checked again', async (t) => {
  let fetchImpl = nookDownFetch
  const { lib } = setup(t, { fetchImpl: (url, opts) => fetchImpl(url, opts) })
  const changes = []
  lib.onHealthChanged = (change) => changes.push(change)
  lib.recheckMs = 60 * 60 * 1000
  t.after(() => lib.stopRechecks())

  // Two tracks mn6's server should have: each plays from the other one.
  assert.strictEqual((await lib.load(hourly('new-leaf', '3pm'))).source, 'acmusicext')
  assert.strictEqual(lib.health.isDown('nook'), false, 'one failure is not enough')
  assert.strictEqual((await lib.load(hourly('new-leaf', '4pm'))).source, 'acmusicext')
  assert.deepStrictEqual(lib.health.down(), ['nook'])
  assert.deepStrictEqual(changes, [{ id: 'nook', down: true, downSources: ['nook'] }])
  assert.ok(lib.recheckTimer, 'checks again later')

  // Down: the other server is asked first, with no wait on the first.
  const asked = []
  fetchImpl = (url, opts) => { asked.push(new URL(url).pathname.split('/')[1]); return nookDownFetch(url, opts) }
  assert.strictEqual((await lib.load(hourly('new-leaf', '5pm'))).source, 'acmusicext')
  assert.deepStrictEqual(asked, ['acmusicext'])
  // What only it has is still asked for, last.
  assert.strictEqual(await lib.load({ type: 'kk', song: 'Agent K.K.' }), null)
  assert.deepStrictEqual(asked, ['acmusicext', 'nook'])

  // Back: the check finds it answering.
  fetchImpl = fetch
  await lib.recheck()
  assert.deepStrictEqual(lib.health.down(), [])
  assert.deepStrictEqual(changes.at(-1), { id: 'nook', down: false, downSources: [] })
  assert.strictEqual(lib.recheckTimer, null, 'no more checks')
  assert.strictEqual((await lib.load(hourly('new-leaf', '6pm'))).source, 'nook')
})

test('offline, no server is blamed', async (t) => {
  const { lib } = setup(t, { fetchImpl: offlineFetch })
  for (const hour of ['1pm', '2pm', '3pm']) assert.strictEqual(await lib.load(hourly('new-leaf', hour)), null)
  assert.deepStrictEqual(lib.health.down(), [])
})

test('downloads for offline leave out a server that is down', async (t) => {
  const { lib } = setup(t, { fetchImpl: nookDownFetch })
  t.after(() => lib.stopRechecks())
  lib.health.failed('nook')
  lib.health.failed('nook')
  lib.health.answered('acmusicext')
  assert.strictEqual(lib.health.isDown('nook'), true)
  assert.strictEqual(await lib.fetchForSync(hourly('wild-world', '1am')), 'ok')
  assert.strictEqual(await lib.fetchForSync({ type: 'rain', variant: 'rain' }), 'failed', 'only it has the rain: tried, and it fails')
})
