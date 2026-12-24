'use strict'

const test = require('node:test')
const assert = require('node:assert')
const { NOTES, encode, decode } = require('../../app/main/js/tunecode.js')
const { TUNE_NOTES, DEFAULT_TUNE } = require('../../src/main/preferences')

test('the codes use the same notes, in the same order, as the settings', () => {
  assert.deepStrictEqual(NOTES, TUNE_NOTES)
})

test('the default tune\'s code, and back', () => {
  assert.strictEqual(encode(DEFAULT_TUNE), '9e19-8d1b-c0f0-5100')
  assert.deepStrictEqual(decode('9e19-8d1b-c0f0-5100'), DEFAULT_TUNE)
})

test('every note survives the round trip', () => {
  const tune = [...NOTES]
  assert.deepStrictEqual(decode(encode(tune)), tune)
  assert.strictEqual(encode(tune), '0123-4567-89ab-cdef')
})

test('reading a code ignores case, spaces and dashes', () => {
  for (const text of ['9E19-8D1B-C0F0-5100', ' 9e19 8d1b c0f0 5100 ', '9e198d1bc0f05100']) {
    assert.deepStrictEqual(decode(text), DEFAULT_TUNE, text)
  }
})

test('anything else isn\'t a code', () => {
  for (const text of ['', '9e19-8d1b-c0f0-510', '9e19-8d1b-c0f0-51000', 'g e19-8d1b-c0f0-5100', 'not a tune', null, 42, 'a'.repeat(200)]) {
    assert.strictEqual(decode(text), null, String(text))
  }
  assert.strictEqual(encode(['G1']), null)
  assert.strictEqual(encode(Array(16).fill('H9')), null)
})
