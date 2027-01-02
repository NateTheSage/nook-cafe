'use strict'

const test = require('node:test')
const assert = require('node:assert')
const preferences = require('../../src/main/preferences')

const kkSongs = ['K.K. Ballad', 'K.K. Cruisin\'', 'Bubblegum K.K.']
const context = { kkSongs }

// A settings store in memory, with the same get/set as src/main/settings.js.
const store = (files = {}) => ({
  files,
  get: (key) => files[key] ? structuredClone(files[key]) : {},
  set: async (key, value) => { files[key] = structuredClone(value) }
})

test('with nothing stored, every setting reads as its default', () => {
  const values = preferences.read(store(), context)
  assert.deepStrictEqual(Object.keys(values).sort(), [...preferences.NAMES].sort())
  assert.strictEqual(values.soundVol, 50)
  assert.strictEqual(values.game, 'new-leaf')
  assert.strictEqual(values.tuneEnabled, true)
  assert.strictEqual(values.closeToBackground, true)
  assert.strictEqual(values.paused, false)
  assert.strictEqual(values.muted, false)
  assert.strictEqual(values.look, 'system')
  assert.strictEqual(values.musicSource, 'nook')
  assert.deepStrictEqual(values.kkEnabled, kkSongs)
  assert.deepStrictEqual(values.tune, preferences.DEFAULT_TUNE)
})

test('reads settings in the shapes earlier versions stored', () => {
  const values = preferences.read(store({
    soundVol: { volume: 30 },
    game: { game: 'wild-world-snowy' },
    tuneEnabled: { tuneEnabled: false },
    kkEnabled: { songs: ['Bubblegum K.K.'] },
    musicSource: { source: 'acmusicext' },
    lang: { lang: 'de' }
  }), context)
  assert.strictEqual(values.soundVol, 30)
  assert.strictEqual(values.game, 'wild-world-snowy')
  assert.strictEqual(values.tuneEnabled, false)
  assert.deepStrictEqual(values.kkEnabled, ['Bubblegum K.K.'])
  assert.strictEqual(values.musicSource, 'acmusicext')
  assert.strictEqual(values.lang, 'de')
})

test('a stored value that isn\'t valid reads as the default', () => {
  const values = preferences.read(store({
    soundVol: { volume: 'loud' },
    game: { game: '../../etc' },
    look: { look: 'neon' },
    tune: { tune: ['G1'] },
    paused: { paused: 'yes' },
    muted: { muted: 1 }
  }), context)
  assert.strictEqual(values.soundVol, 50)
  assert.strictEqual(values.game, 'new-leaf')
  assert.strictEqual(values.look, 'system')
  assert.deepStrictEqual(values.tune, preferences.DEFAULT_TUNE)
  assert.strictEqual(values.paused, false)
  assert.strictEqual(values.muted, false)
})

test('changes are checked: wrong types, unknown values and unknown names are refused', () => {
  const check = (name, value) => preferences.check(name, value, context)
  assert.strictEqual(check('soundVol', 42.4), 42)
  assert.strictEqual(check('soundVol', 101), undefined)
  assert.strictEqual(check('soundVol', '50'), undefined)
  assert.strictEqual(check('grandFather', true), true)
  assert.strictEqual(check('grandFather', 1), undefined)
  assert.strictEqual(check('game', 'random'), 'random')
  assert.strictEqual(check('game', 'kk-slider-desktop'), 'kk-slider-desktop')
  assert.strictEqual(check('game', 'nope'), undefined)
  assert.strictEqual(check('lang', 'xx'), undefined)
  assert.strictEqual(check('musicSource', 'elsewhere'), undefined)
  assert.strictEqual(check('latestVersion', { version: '9' }), undefined)
  assert.strictEqual(check('__proto__', {}), undefined)
  assert.strictEqual(check('toString', 'x'), undefined)
})

test('the town tune must be 16 known notes', () => {
  const tune = [...preferences.DEFAULT_TUNE]
  assert.deepStrictEqual(preferences.check('tune', tune, context), tune)
  assert.strictEqual(preferences.check('tune', tune.slice(1), context), undefined)
  assert.strictEqual(preferences.check('tune', [...tune.slice(1), 'H9'], context), undefined)
})

test('the K.K. playlist keeps only known songs, and may be empty', () => {
  assert.deepStrictEqual(preferences.check('kkEnabled', ['Bubblegum K.K.', 'Made Up', 'K.K. Ballad'], context), ['K.K. Ballad', 'Bubblegum K.K.'])
  assert.deepStrictEqual(preferences.check('kkEnabled', [], context), [])
  assert.strictEqual(preferences.check('kkEnabled', 'K.K. Ballad', context), undefined)
  assert.strictEqual(preferences.check('kkEnabled', [3], context), undefined)
})

test('values are saved in their stored shape', async () => {
  const s = store()
  await preferences.write(s, 'soundVol', 70)
  await preferences.write(s, 'kkEnabled', ['K.K. Ballad'])
  await preferences.write(s, 'musicSource', 'acmusicext')
  assert.deepStrictEqual(s.files, {
    soundVol: { volume: 70 },
    kkEnabled: { songs: ['K.K. Ballad'] },
    musicSource: { source: 'acmusicext' }
  })
})

test('defaults are copies, so changing one read doesn\'t change the next', () => {
  const first = preferences.read(store(), context)
  first.tune[0] = 'E2'
  first.kkEnabled.length = 0
  const second = preferences.read(store(), context)
  assert.deepStrictEqual(second.tune, preferences.DEFAULT_TUNE)
  assert.deepStrictEqual(second.kkEnabled, kkSongs)
})

test('the looks: follow the system, The Perch, Night Owl and Classic', () => {
  for (const look of ['system', 'cafe', 'night', 'classic']) {
    assert.strictEqual(preferences.check('look', look, context), look)
  }
  assert.strictEqual(preferences.check('look', 'dark', context), undefined)
})

test('the fade length is one of the lengths offered', () => {
  assert.strictEqual(preferences.read(store(), context).fadeSeconds, 1.5)
  for (const n of [0.5, 1, 1.5, 2, 3, 5]) assert.strictEqual(preferences.check('fadeSeconds', n, context), n)
  for (const n of [0, 4, -1, '2', 60]) assert.strictEqual(preferences.check('fadeSeconds', n, context), undefined)
})

test('K.K. concerts: Saturday 8pm to midnight by default, on the days and hours chosen', () => {
  const values = preferences.read(store(), context)
  assert.strictEqual(values.kkSaturday, false)
  assert.deepStrictEqual(values.concert, { days: [6], start: 20, end: 0 })
  const check = (v) => preferences.check('concert', v, context)
  // Days are kept once each, in order.
  assert.deepStrictEqual(check({ days: [5, 0, 5], start: 21, end: 1 }), { days: [0, 5], start: 21, end: 1 })
  for (const bad of [
    { days: [], start: 20, end: 0 }, // at least one day
    { days: [7], start: 20, end: 0 },
    { days: ['6'], start: 20, end: 0 },
    { days: [6], start: 24, end: 0 },
    { days: [6], start: 20.5, end: 0 },
    { days: [6], start: 20 },
    null, 'saturday'
  ]) assert.strictEqual(check(bad), undefined, JSON.stringify(bad))
})

test('quiet hours: off, from 10pm to 8am by default', () => {
  const values = preferences.read(store(), context)
  assert.strictEqual(values.quietHours, false)
  assert.deepStrictEqual(values.quietRange, { start: 22, end: 8 })
  assert.deepStrictEqual(preferences.check('quietRange', { start: 23, end: 6, extra: 1 }, context), { start: 23, end: 6 })
  for (const bad of [{ start: -1, end: 6 }, { start: 23 }, [22, 8]]) {
    assert.strictEqual(preferences.check('quietRange', bad, context), undefined)
  }
})

test('the default concert is a copy, so changing one read doesn\'t change the next', () => {
  const first = preferences.read(store(), context)
  first.concert.days.push(0)
  assert.deepStrictEqual(preferences.read(store(), context).concert.days, [6])
})

test('seasons: off by default, by date or by the weather; the northern hemisphere by default', () => {
  const values = preferences.read(store(), context)
  assert.strictEqual(values.seasons, 'off')
  assert.strictEqual(values.hemisphere, 'north')
  assert.strictEqual(preferences.check('seasons', 'date', context), 'date')
  assert.strictEqual(preferences.check('hemisphere', 'south', context), 'south')
  assert.strictEqual(preferences.check('seasons', 'live', context), 'live')
  for (const bad of ['weather', 'on', true, null]) assert.strictEqual(preferences.check('seasons', bad, context), undefined)
  for (const bad of ['east', 'North', 1]) assert.strictEqual(preferences.check('hemisphere', bad, context), undefined)
})

test('the weather\'s place: a name and coordinates, rounded to about 10 km; or none', () => {
  assert.strictEqual(preferences.read(store(), context).place, null)
  assert.deepStrictEqual(preferences.check('place', { name: 'Portland, Oregon, United States', latitude: 45.52345, longitude: -122.67621 }, context),
    { name: 'Portland, Oregon, United States', latitude: 45.5, longitude: -122.7 })
  assert.strictEqual(preferences.check('place', null, context), null)
  // Only those three things are kept.
  assert.deepStrictEqual(Object.keys(preferences.check('place', { name: 'Oslo', latitude: 59.9, longitude: 10.7, ip: '1.2.3.4' }, context)), ['name', 'latitude', 'longitude'])
  for (const bad of [{ name: '', latitude: 1, longitude: 1 }, { name: 'X', latitude: 91, longitude: 0 }, { name: 'X', latitude: 0, longitude: -181 },
    { name: 'X', latitude: '1', longitude: 1 }, { name: 'X', latitude: NaN, longitude: 1 }, 'Oslo', [], 7]) {
    assert.strictEqual(preferences.check('place', bad, context), undefined, JSON.stringify(bad))
  }
})

test('a new install takes the first system language Nook Café speaks', () => {
  const { languageFor } = require('../../src/main/preferences')
  assert.strictEqual(languageFor(['de-DE', 'en-US']), 'de')
  assert.strictEqual(languageFor(['sv-SE', 'fr-CA']), 'fr', 'skips one it doesn\'t speak')
  assert.strictEqual(languageFor(['nl-BE']), 'nl')
  assert.strictEqual(languageFor(['pt-BR']), 'pt')
  assert.strictEqual(languageFor(['ko_KR.UTF-8']), 'ko')
  assert.strictEqual(languageFor(['zh-Hans-CN']), 'cn')
  assert.strictEqual(languageFor(['zh_TW.UTF-8']), 'cn')
  assert.strictEqual(languageFor(['es_419']), 'es')
  assert.strictEqual(languageFor(['ja-JP']), 'ja')
  assert.strictEqual(languageFor(['fi-FI']), 'en', 'else English')
  assert.strictEqual(languageFor([]), 'en')
  assert.strictEqual(languageFor(undefined), 'en')
})
