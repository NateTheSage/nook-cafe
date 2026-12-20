'use strict'

const test = require('node:test')
const assert = require('node:assert')
const sources = require('../../src/main/sources')
const kkSongs = require('../../app/kk.json')

test('catalogue sizes', () => {
  assert.strictEqual(sources.GAMES.length, 14)
  // 12 games x 24 hours, Pocket Camp's 4 periods, Population Growing's rainy day.
  assert.strictEqual(sources.allHourlyTracks().length, 12 * 24 + 4 + 1)
  assert.strictEqual(sources.allRainTracks().length, 3)
  assert.strictEqual(kkSongs.length, 193)
})

test('hours are mapped onto the files that exist', () => {
  const n = (game, hour) => sources.normalize({ type: 'hourly', game, hour }).hour
  assert.strictEqual(n('pocket-camp', '6am'), 'morning')
  assert.strictEqual(n('pocket-camp', '3pm'), 'day')
  assert.strictEqual(n('pocket-camp', '6pm'), 'evening')
  assert.strictEqual(n('pocket-camp', '2am'), 'night')
  assert.strictEqual(n('population-growing-rainy', '3pm'), '12am')
  assert.strictEqual(n('new-leaf', '3pm'), '3pm')
})

test('only known tracks are valid', () => {
  const ok = (t) => sources.isValidTrack(t, kkSongs)
  assert(ok({ type: 'hourly', game: 'new-leaf', hour: '3pm' }))
  assert(ok({ type: 'kk', song: kkSongs[0] }))
  assert(ok({ type: 'rain', variant: 'no-thunder-rain' }))
  assert(!ok({ type: 'hourly', game: '../../etc', hour: '3pm' }))
  assert(!ok({ type: 'hourly', game: 'new-leaf', hour: '25pm' }))
  assert(!ok({ type: 'kk', song: 'not a song' }))
  assert(!ok({ type: 'rain', variant: 'acid' }))
  assert(!ok(null))
  assert(!ok('new-leaf'))
})

test('mn6 server URLs and cache names', () => {
  const nook = sources.SOURCES.nook
  assert.strictEqual(nook.url({ type: 'hourly', game: 'new-leaf', hour: '3pm' }), `${nook.base}/new-leaf/3pm.ogg`)
  assert.strictEqual(nook.url({ type: 'kk', song: 'Agent K.K.' }), `${nook.base}/kk-slider-desktop/Agent%20K.K..ogg`)
  assert.strictEqual(nook.url({ type: 'rain', variant: 'rain' }), `${nook.base}/rain/rain.ogg`)
  // Cache names match earlier versions, so old downloads keep working.
  assert.strictEqual(nook.cacheKey({ type: 'hourly', game: 'new-leaf', hour: '3pm' }), 'new-leaf-3pm')
  assert.strictEqual(nook.cacheKey({ type: 'kk', song: 'Agent K.K.' }), 'kk-slider-desktop-Agent K.K.')
  assert.strictEqual(nook.cacheKey({ type: 'rain', variant: 'rain' }), 'rain-rain')
})

test('AC Music Extension covers the four main games, with loop points', () => {
  const acm = sources.SOURCES.acmusicext
  assert.strictEqual(acm.url({ type: 'hourly', game: 'new-horizons', hour: '3pm' }), `${acm.base}/new-horizons/sunny/3pm.ogg`)
  assert.strictEqual(acm.url({ type: 'hourly', game: 'population-growing-snowy', hour: '1am' }), `${acm.base}/animal-crossing/snowing/1am.ogg`)
  assert.strictEqual(acm.url({ type: 'hourly', game: 'pocket-camp', hour: 'day' }), null)
  assert.strictEqual(acm.url({ type: 'rain', variant: 'rain' }), null)
  assert.strictEqual(acm.url({ type: 'kk', song: kkSongs[0] }), null)
  assert.deepStrictEqual(acm.loop({ type: 'hourly', game: 'new-horizons', hour: '3pm' }), { start: 9.271, end: 66.113 })
})

test('source order puts the preferred source first', () => {
  assert.deepStrictEqual(sources.sourceOrder('acmusicext').map(s => s.id), ['acmusicext', 'nook'])
  assert.deepStrictEqual(sources.sourceOrder('nook').map(s => s.id), ['nook', 'acmusicext'])
  assert.deepStrictEqual(sources.sourceOrder('bogus').map(s => s.id), ['nook', 'acmusicext'])
})

test('the test-server override only accepts a loopback http address', () => {
  for (const bad of ['https://example.com', 'http://localhost:80', 'http://127.0.0.1', 'http://127.0.0.1:80/x', 'file:///tmp']) {
    assert.throws(() => sources.useTestServer(bad), /127\.0\.0\.1/, bad)
  }
})
