'use strict'

const test = require('node:test')
const assert = require('node:assert')
const { seasonOn, versionFor, baseOf, BASE_GAMES } = require('../../app/hidden/seasons.js')
const sources = require('../../src/main/sources')

const on = (month, day) => new Date(2026, month - 1, day, 12)

test('the northern seasons: snowy from 11 December to 24 February, cherry blossom 1 to 10 April', () => {
  assert.strictEqual(seasonOn(on(12, 10), 'north'), null)
  assert.strictEqual(seasonOn(on(12, 11), 'north'), 'snowy')
  assert.strictEqual(seasonOn(on(1, 15), 'north'), 'snowy') // over the new year
  assert.strictEqual(seasonOn(on(2, 24), 'north'), 'snowy')
  assert.strictEqual(seasonOn(on(2, 25), 'north'), null)
  assert.strictEqual(seasonOn(on(3, 31), 'north'), null)
  assert.strictEqual(seasonOn(on(4, 1), 'north'), 'cherry')
  assert.strictEqual(seasonOn(on(4, 10), 'north'), 'cherry')
  assert.strictEqual(seasonOn(on(4, 11), 'north'), null)
  assert.strictEqual(seasonOn(on(7, 1), 'north'), null)
})

test('the southern seasons are six months on', () => {
  assert.strictEqual(seasonOn(on(6, 10), 'south'), null)
  assert.strictEqual(seasonOn(on(6, 11), 'south'), 'snowy')
  assert.strictEqual(seasonOn(on(8, 24), 'south'), 'snowy')
  assert.strictEqual(seasonOn(on(8, 25), 'south'), null)
  assert.strictEqual(seasonOn(on(10, 5), 'south'), 'cherry')
  assert.strictEqual(seasonOn(on(12, 25), 'south'), null)
  assert.strictEqual(seasonOn(on(4, 5), 'south'), null)
})

test('each game plays the versions it has, else its normal music', () => {
  const winter = on(1, 1)
  const blossom = on(4, 5)
  const summer = on(7, 1)
  assert.strictEqual(versionFor('new-leaf', winter, 'north'), 'new-leaf-snowy')
  assert.strictEqual(versionFor('new-leaf', blossom, 'north'), 'new-leaf') // no cherry version
  assert.strictEqual(versionFor('population-growing', blossom, 'north'), 'population-growing-cherry')
  assert.strictEqual(versionFor('population-growing', winter, 'north'), 'population-growing-snowy')
  assert.strictEqual(versionFor('wild-world', summer, 'north'), 'wild-world')
  assert.strictEqual(versionFor('wild-world', summer, 'south'), 'wild-world-snowy')
  assert.strictEqual(versionFor('pocket-camp', winter, 'north'), 'pocket-camp')
  // A version stands for its game.
  assert.strictEqual(versionFor('new-horizons-rainy', summer, 'north'), 'new-horizons')
  // K.K. and anything else are left alone.
  assert.strictEqual(versionFor('kk-slider-desktop', winter, 'north'), 'kk-slider-desktop')
})

test('every version a season picks is a real game folder', () => {
  for (const game of BASE_GAMES) {
    for (const date of [on(1, 1), on(4, 5), on(7, 1)]) {
      for (const hemisphere of ['north', 'south']) {
        assert.ok(sources.GAMES.includes(versionFor(game, date, hemisphere)), `${game} on ${date}`)
      }
    }
  }
})

test('the game a version belongs to', () => {
  assert.strictEqual(baseOf('new-leaf-snowy'), 'new-leaf')
  assert.strictEqual(baseOf('population-growing-cherry'), 'population-growing')
  assert.strictEqual(baseOf('population-growing-rainy'), 'population-growing')
  assert.strictEqual(baseOf('new-horizons'), 'new-horizons')
  assert.strictEqual(baseOf('random'), 'random')
  // Every game folder belongs to one of the base games.
  for (const g of sources.GAMES) assert.ok(BASE_GAMES.includes(baseOf(g)), g)
})

test('what the tray and media controls call each version', () => {
  const { nameOf } = require('../../app/hidden/seasons.js')
  assert.strictEqual(nameOf('new-leaf'), 'New Leaf')
  assert.strictEqual(nameOf('new-leaf-snowy'), 'New Leaf, snowy')
  assert.strictEqual(nameOf('wild-world-rainy'), 'City Folk, rainy')
  assert.strictEqual(nameOf('population-growing-cherry'), 'Population Growing, cherry blossom')
  assert.strictEqual(nameOf('pocket-camp'), 'Pocket Camp')
  for (const g of sources.GAMES) assert.doesNotMatch(nameOf(g), /-/, g)
})
