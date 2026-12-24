'use strict'

const test = require('node:test')
const assert = require('node:assert')
const { inRange, inConcert } = require('../../app/hidden/schedule.js')

// December 2026: the 19th is a Saturday, the 20th a Sunday.
const at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute)

test('a range within a day', () => {
  const r = { start: 9, end: 17 }
  assert.strictEqual(inRange(r, 8), false)
  assert.strictEqual(inRange(r, 9), true)
  assert.strictEqual(inRange(r, 16), true)
  assert.strictEqual(inRange(r, 17), false)
})

test('a range past midnight, like quiet hours from 10pm to 8am', () => {
  const r = { start: 22, end: 8 }
  assert.strictEqual(inRange(r, 21), false)
  assert.strictEqual(inRange(r, 22), true)
  assert.strictEqual(inRange(r, 0), true)
  assert.strictEqual(inRange(r, 7), true)
  assert.strictEqual(inRange(r, 8), false)
})

test('the same start and end means the whole day', () => {
  for (const h of [0, 12, 23]) assert.strictEqual(inRange({ start: 5, end: 5 }, h), true)
})

test('the default concert: Saturday from 8pm to midnight', () => {
  const c = { days: [6], start: 20, end: 0 }
  assert.strictEqual(inConcert(c, at(19, 19, 59)), false)
  assert.strictEqual(inConcert(c, at(19, 20)), true)
  assert.strictEqual(inConcert(c, at(19, 23, 59)), true)
  assert.strictEqual(inConcert(c, at(20, 0)), false) // Sunday midnight: over
  assert.strictEqual(inConcert(c, at(18, 21)), false) // Friday
})

test('a concert past midnight carries on into the next morning', () => {
  const c = { days: [6], start: 21, end: 2 }
  assert.strictEqual(inConcert(c, at(19, 22)), true)
  assert.strictEqual(inConcert(c, at(20, 1)), true) // Sunday 1am, from Saturday
  assert.strictEqual(inConcert(c, at(20, 2)), false)
  assert.strictEqual(inConcert(c, at(19, 1)), false) // Saturday 1am: Friday had none
})

test('concerts on several days, during the day', () => {
  const c = { days: [0, 3], start: 12, end: 14 }
  assert.strictEqual(inConcert(c, at(20, 13)), true) // Sunday
  assert.strictEqual(inConcert(c, at(23, 12)), true) // Wednesday
  assert.strictEqual(inConcert(c, at(22, 13)), false) // Tuesday
  assert.strictEqual(inConcert(c, at(23, 14)), false)
})

test('the same start and end is the whole of each concert day', () => {
  const c = { days: [6], start: 0, end: 0 }
  assert.strictEqual(inConcert(c, at(19, 0)), true)
  assert.strictEqual(inConcert(c, at(19, 23)), true)
  assert.strictEqual(inConcert(c, at(20, 0)), false)
})
