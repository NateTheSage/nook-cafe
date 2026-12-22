'use strict'

const test = require('node:test')
const assert = require('node:assert')
const { integratedLoudness } = require('../../app/hidden/loudness.js')

const RATE = 48000
const sine = (seconds, amplitude, hz = 1000) => {
  const out = new Float32Array(seconds * RATE)
  for (let i = 0; i < out.length; i++) out[i] = amplitude * Math.sin(2 * Math.PI * hz * i / RATE)
  return out
}
const near = (actual, expected, tolerance = 0.1) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`)

// EBU Tech 3341: a full-scale 1 kHz sine reads -3.01 LUFS in one channel.
test('a full-scale 1 kHz sine in one channel is -3.01 LUFS', () => {
  near(integratedLoudness([sine(5, 1)], RATE), -3.01)
})

test('the same sine in both channels is 3 LU louder', () => {
  const s = sine(5, 1)
  near(integratedLoudness([s, s], RATE), 0)
})

test('loudness follows the level: -20 dB is 20 LU quieter', () => {
  near(integratedLoudness([sine(5, 0.1)], RATE), -23.01)
})

test('quiet passages are gated out', () => {
  const mixed = new Float32Array(10 * RATE)
  mixed.set(sine(5, 0.1))
  mixed.set(sine(5, 0.0001), 5 * RATE) // -80 dB, below the absolute gate
  // Without the gate it would average down to about -26. Blocks that span
  // the switch still count, as the standard says, so it reads a touch lower.
  near(integratedLoudness([mixed], RATE), -23.01, 0.3)
})

test('silence and audio shorter than one block have no loudness', () => {
  assert.strictEqual(integratedLoudness([new Float32Array(RATE)], RATE), null)
  assert.strictEqual(integratedLoudness([sine(0.1, 1)], RATE), null)
})

test('works at 44.1 kHz too', () => {
  const rate = 44100
  const s = new Float32Array(5 * rate)
  for (let i = 0; i < s.length; i++) s[i] = Math.sin(2 * Math.PI * 1000 * i / rate)
  near(integratedLoudness([s], rate), -3.01)
})
