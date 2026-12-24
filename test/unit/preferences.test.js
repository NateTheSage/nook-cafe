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
