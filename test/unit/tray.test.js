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

const { menuTemplate, nearestStep, sleepLength, VOLUME_STEPS } = require('../../src/main/tray')

const state = { playing: 'New Leaf, 3pm', paused: false, muted: false, soundVol: 50, rainVol: 50, windowVisible: true, update: null }
const recorder = () => {
  const calls = []
  const actions = new Proxy({}, { get: (_, name) => (...args) => calls.push([name, ...args]) })
  return { calls, actions }
}
const find = (items, label) => items.find(i => i.label === label)

test('the tray menu has play/pause, mute, both volumes and the sleep timer, then quit', () => {
  const items = menuTemplate('Nook Café', state, recorder().actions)
  assert.deepStrictEqual(items.filter(i => i.label).map(i => i.label),
    ['New Leaf, 3pm', 'Hide window', 'Pause', 'Mute', 'Music volume', 'Rain volume', 'Sleep timer', 'Quit Nook Café'])
  assert.strictEqual(find(items, 'Mute').type, 'checkbox')
  assert.strictEqual(find(items, 'Mute').checked, false)
  assert.strictEqual(find(menuTemplate('Nook Café', { ...state, muted: true }, {}), 'Mute').checked, true)
})

test('choosing Mute, or a volume step, calls the matching action', () => {
  const { calls, actions } = recorder()
  const items = menuTemplate('Nook Café', state, actions)
  find(items, 'Mute').click()
  find(find(items, 'Music volume').submenu, '80%').click()
  find(find(items, 'Rain volume').submenu, '0%').click()
  assert.deepStrictEqual(calls, [['toggleMute'], ['setVolume', 'soundVol', 80], ['setVolume', 'rainVol', 0]])
})

test('each volume submenu ticks the step nearest the volume set in the window', () => {
  const items = menuTemplate('Nook Café', { ...state, soundVol: 47, rainVol: 100 }, {})
  const ticked = (label) => find(items, label).submenu.filter(i => i.checked).map(i => i.label)
  assert.deepStrictEqual(ticked('Music volume'), ['50%'])
  assert.deepStrictEqual(ticked('Rain volume'), ['100%'])
  assert.deepStrictEqual(find(items, 'Music volume').submenu.map(i => i.label), VOLUME_STEPS.map(s => `${s}%`))
  assert.strictEqual(nearestStep(0), 0)
  assert.strictEqual(nearestStep(4), 0)
  assert.strictEqual(nearestStep(96), 100)
})

test('a new version adds its item before quit', () => {
  const labels = menuTemplate('Nook Café', { ...state, update: '2.3.0' }, {}).filter(i => i.label).map(i => i.label)
  assert.deepStrictEqual(labels.slice(-2), ['Get Nook Café 2.3.0…', 'Quit Nook Café'])
})

test('while a K.K. song plays, next and previous song follow play/pause', () => {
  const { calls, actions } = recorder()
  const items = menuTemplate('Nook Café', { ...state, canSkip: true }, actions)
  assert.deepStrictEqual(items.filter(i => i.label).map(i => i.label).slice(1, 5), ['Hide window', 'Pause', 'Next song', 'Previous song'])
  find(items, 'Next song').click()
  find(items, 'Previous song').click()
  assert.deepStrictEqual(calls, [['skip', 'next'], ['skip', 'previous']])
})

test('the sleep timer submenu: off, or a length; while on, it says when it stops', () => {
  const { calls, actions } = recorder()
  const off = find(menuTemplate('Nook Café', state, actions), 'Sleep timer')
  assert.deepStrictEqual(off.submenu.map(i => i.label), ['Off', '15 minutes', '30 minutes', '45 minutes', '1 hour', '1.5 hours', '2 hours'])
  assert.deepStrictEqual(off.submenu.filter(i => i.checked).map(i => i.label), ['Off'])
  find(off.submenu, '30 minutes').click()
  find(off.submenu, 'Off').click()
  assert.deepStrictEqual(calls, [['sleep', 30], ['sleep', null]])

  const endsAt = new Date(2026, 11, 24, 23, 45).getTime()
  const items = menuTemplate('Nook Café', { ...state, sleep: { minutes: 30, endsAt } }, actions)
  const on = items.find(i => i.label && i.label.startsWith('Sleep timer'))
  assert.match(on.label, /^Sleep timer \(stops at 11:45/)
  assert.deepStrictEqual(on.submenu.filter(i => i.checked).map(i => i.label), ['30 minutes'])
  assert.strictEqual(sleepLength(90), '1.5 hours')
})
