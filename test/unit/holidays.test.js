'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const holidays = require('../../app/hidden/holidays.js')
const kk = require('../../app/kk.json')

const on = (y, m, d) => new Date(y, m - 1, d, 12)
const idOn = (date, opts) => (holidays.dayFor(date, opts) || {}).id || null

test('the fixed holidays, by the computer\'s date', () => {
  assert.equal(idOn(on(2027, 1, 1)), 'newYear')
  assert.equal(idOn(on(2027, 2, 14)), 'valentines')
  assert.equal(idOn(on(2027, 1, 2)), null)
  assert.equal(idOn(on(2027, 12, 31)), null)
  assert.equal(holidays.dayFor(on(2027, 1, 1)).song, 'K.K. Parade')
})

test('cherry blossom season starts by hemisphere', () => {
  assert.equal(idOn(on(2027, 4, 1)), 'blossoms')
  assert.equal(idOn(on(2027, 4, 1), { hemisphere: 'south' }), null)
  assert.equal(idOn(on(2027, 10, 1), { hemisphere: 'south' }), 'blossoms')
  assert.equal(idOn(on(2027, 10, 1)), null)
})

test('a birthday, and 29 February in other years', () => {
  assert.equal(idOn(on(2027, 6, 5), { birthday: { month: 6, day: 5 } }), 'birthday')
  assert.equal(idOn(on(2027, 6, 6), { birthday: { month: 6, day: 5 } }), null)
  // A birthday wins over a holiday on the same day.
  assert.equal(idOn(on(2027, 1, 1), { birthday: { month: 1, day: 1 } }), 'birthday')
  const leap = { birthday: { month: 2, day: 29 } }
  assert.equal(idOn(on(2028, 2, 29), leap), 'birthday')
  assert.equal(idOn(on(2028, 2, 28), leap), null)
  assert.equal(idOn(on(2027, 2, 28), leap), 'birthday')
  assert.equal(idOn(on(2027, 3, 1), leap), null)
})

test('birthdays are checked', () => {
  const check = holidays.checkBirthday
  assert.equal(check(null), null)
  assert.deepEqual(check({ month: 2, day: 29, extra: 1 }), { month: 2, day: 29 })
  for (const bad of [undefined, 'x', {}, { month: 0, day: 1 }, { month: 13, day: 1 },
    { month: 4, day: 31 }, { month: 2, day: 30 }, { month: 1.5, day: 1 }, { month: '1', day: 1 }]) {
    assert.equal(check(bad), undefined, JSON.stringify(bad))
  }
})

test('every holiday song is a K.K. song Nook Café knows', () => {
  const songs = Array.isArray(kk) ? kk : Object.keys(kk)
  for (const song of holidays.SONGS) assert.ok(songs.includes(song), song)
})

test('the next special day, after today', () => {
  const next = (date, opts) => { const d = holidays.nextDay(date, opts); return d && [d.id, d.date.getMonth() + 1, d.date.getDate(), d.date.getFullYear()] }
  assert.deepEqual(next(on(2027, 1, 1)), ['valentines', 2, 14, 2027], 'today itself is not next')
  assert.deepEqual(next(on(2027, 2, 14)), ['blossoms', 4, 1, 2027])
  assert.deepEqual(next(on(2027, 2, 14), { hemisphere: 'south' }), ['blossoms', 10, 1, 2027])
  assert.deepEqual(next(on(2027, 12, 31)), ['newYear', 1, 1, 2028], 'into the next year')
  assert.deepEqual(next(on(2027, 3, 1), { birthday: { month: 3, day: 9 } }), ['birthday', 3, 9, 2027])
})
