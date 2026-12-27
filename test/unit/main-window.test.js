'use strict'

// Which kind of main window each system gets (src/main/main-window.js). The
// module needs Electron's main process, so it's read here without loading
// Electron: only kindFor is checked.

const test = require('node:test')
const assert = require('node:assert')
const Module = require('module')

const load = () => {
  const real = Module._load
  Module._load = function (request, ...rest) {
    if (request === 'electron') return {}
    return real.call(this, request, ...rest)
  }
  try {
    delete require.cache[require.resolve('../../src/main/main-window')]
    return require('../../src/main/main-window')
  } finally {
    Module._load = real
  }
}

test('Windows gets the BaseWindow, other systems the BrowserWindow', () => {
  const { kindFor } = load()
  assert.strictEqual(kindFor('win32', false, {}), 'base')
  assert.strictEqual(kindFor('darwin', false, {}), 'browser')
  assert.strictEqual(kindFor('linux', false, {}), 'browser')
})

test('only the tests can choose the kind', () => {
  const { kindFor } = load()
  assert.strictEqual(kindFor('linux', true, { NOOK_TEST_WINDOW: 'base' }), 'base')
  assert.strictEqual(kindFor('win32', true, { NOOK_TEST_WINDOW: 'browser' }), 'browser')
  assert.strictEqual(kindFor('linux', false, { NOOK_TEST_WINDOW: 'base' }), 'browser', 'ignored outside the tests')
  assert.strictEqual(kindFor('linux', true, { NOOK_TEST_WINDOW: 'other' }), 'browser')
})
