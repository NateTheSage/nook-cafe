'use strict'

const test = require('node:test')
const assert = require('node:assert')
const { SleepTimer, SLEEP_MINUTES } = require('../../src/main/sleep')

// A clock and timers the test moves by hand.
const fakeTime = () => {
  let now = 1000000
  let pending = []
  return {
    now: () => now,
    timers: {
      setTimeout: (fn, ms) => { const t = { fn, at: now + ms }; pending.push(t); return t },
      clearTimeout: (t) => { pending = pending.filter(p => p !== t) }
    },
    advance: (ms) => {
      now += ms
      for (const t of pending.filter(p => p.at <= now)) { pending = pending.filter(p => p !== t); t.fn() }
    },
    count: () => pending.length
  }
}

test('the lengths offered run from 15 minutes to 2 hours', () => {
  assert.deepStrictEqual(SLEEP_MINUTES, [15, 30, 45, 60, 90, 120])
})

test('it ends after the length chosen, once, and says so', () => {
  const time = fakeTime()
  const ended = []
  const changes = []
  const timer = new SleepTimer({ onEnd: () => ended.push(time.now()), onChange: (s) => changes.push(s), ...time })
  assert.deepStrictEqual(timer.set(30), { minutes: 30, endsAt: 1000000 + 30 * 60000 })
  time.advance(29 * 60000)
  assert.deepStrictEqual(ended, [])
  time.advance(60000)
  assert.deepStrictEqual(ended, [1000000 + 30 * 60000])
  assert.deepStrictEqual(timer.state(), { minutes: null, endsAt: null })
  assert.deepStrictEqual(changes, [{ minutes: 30, endsAt: 1000000 + 30 * 60000 }, { minutes: null, endsAt: null }])
  time.advance(60 * 60000)
  assert.strictEqual(ended.length, 1)
})

test('choosing again restarts it, and off stops it', () => {
  const time = fakeTime()
  const ended = []
  const timer = new SleepTimer({ onEnd: () => ended.push(true), ...time })
  timer.set(15)
  time.advance(10 * 60000)
  timer.set(15) // from now
  time.advance(10 * 60000)
  assert.deepStrictEqual(ended, [])
  assert.strictEqual(time.count(), 1, 'only one timer running')
  timer.set(0)
  time.advance(60 * 60000)
  assert.deepStrictEqual(ended, [])
  assert.strictEqual(time.count(), 0)
})

test('lengths that aren\'t offered turn it off', () => {
  const time = fakeTime()
  const timer = new SleepTimer({ onEnd: () => {}, ...time })
  for (const bad of [7, '30', -15, null, undefined, 1e9]) {
    timer.set(30)
    assert.deepStrictEqual(timer.set(bad), { minutes: null, endsAt: null }, String(bad))
  }
})
