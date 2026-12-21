'use strict'

const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { shareTrayIconDir } = require('../../src/main/tray')

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nook-tray-'))

test('Flatpak: tray icons go under $XDG_RUNTIME_DIR/app/<id>, which the host can read', (t) => {
  const runtime = tmp()
  t.after(() => fs.rmSync(runtime, { recursive: true, force: true }))
  const env = { XDG_RUNTIME_DIR: runtime, FLATPAK_ID: 'io.github.NateTheSage.nook-cafe', TMPDIR: '/tmp' }
  const dir = path.join(runtime, 'app', 'io.github.NateTheSage.nook-cafe')
  assert.strictEqual(shareTrayIconDir(env), dir)
  assert.strictEqual(env.TMPDIR, dir)
  assert(fs.statSync(dir).isDirectory())
})

test('Snap: tray icons go under the snap\'s own $XDG_RUNTIME_DIR', (t) => {
  const runtime = tmp()
  t.after(() => fs.rmSync(runtime, { recursive: true, force: true }))
  const env = { XDG_RUNTIME_DIR: runtime, SNAP_NAME: 'nook-cafe' }
  assert.strictEqual(shareTrayIconDir(env), runtime)
  assert.strictEqual(env.TMPDIR, runtime)
})

test('outside a sandbox, or with an unusable runtime folder, nothing changes', () => {
  const cases = [
    { XDG_RUNTIME_DIR: '/run/user/1000', TMPDIR: '/tmp' },
    { FLATPAK_ID: 'io.github.NateTheSage.nook-cafe', TMPDIR: '/tmp' },
    { XDG_RUNTIME_DIR: 'relative', FLATPAK_ID: 'io.github.NateTheSage.nook-cafe', TMPDIR: '/tmp' },
    { XDG_RUNTIME_DIR: '/run/user/1000', FLATPAK_ID: '../escape', TMPDIR: '/tmp' }
  ]
  for (const env of cases) {
    assert.strictEqual(shareTrayIconDir(env, { mkdirSync: () => { throw new Error('should not be called') } }), null)
    assert.strictEqual(env.TMPDIR, '/tmp')
  }
})

test('if the folder can\'t be created, TMPDIR is left alone', () => {
  const env = { XDG_RUNTIME_DIR: '/run/user/1000', FLATPAK_ID: 'io.github.NateTheSage.nook-cafe', TMPDIR: '/tmp' }
  assert.strictEqual(shareTrayIconDir(env, { mkdirSync: () => { throw new Error('EACCES') } }), null)
  assert.strictEqual(env.TMPDIR, '/tmp')
})
