'use strict'

const test = require('node:test')
const assert = require('node:assert')
const { integratedLoudness, peakOf, evenOut, TARGET_LUFS } = require('../../app/hidden/loudness.js')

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

// A stand-in for an AudioBuffer, enough for peakOf.
const buffer = (...channels) => ({
  numberOfChannels: channels.length,
  getChannelData: (c) => channels[c]
})

test('the peak is the loudest sample on any channel, in dB', () => {
  near(peakOf(buffer(sine(1, 0.25), sine(1, 0.5))), -6.02)
  assert.strictEqual(peakOf(buffer(new Float32Array(10))), -Infinity)
})

// Measured on mn6's server: New Horizons is about -28 LUFS with peaks at
// -12 dB; New Leaf, Wild World and K.K. are about -17 to -20, near full scale.
test('evening out turns quiet music up and loud music down to the target', () => {
  assert.strictEqual(TARGET_LUFS, -20)
  near(evenOut(-28, -12), 8) // New Horizons: up 8 dB, peaks end at -4
  near(evenOut(-17.3, -0.3), -2.7) // Agent K.K.: down
  near(evenOut(-14.6, 0), -5.4) // a K.K. radio version: down further
})

test('turning up stops 1 dB short of the loudest sample', () => {
  near(evenOut(-30, -5), 4) // would be +10, but the peak allows only +4
})

test('without a measurement the music plays as it is', () => {
  assert.strictEqual(evenOut(null, -3), 0)
  assert.strictEqual(evenOut(-20, -Infinity), 0)
})
