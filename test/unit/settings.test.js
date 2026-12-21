'use strict'

const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { settings } = require('../../src/main/settings')

// Written by electron-json-storage 4.6.0, which earlier versions used.
const LEGACY = path.join(__dirname, '..', 'fixtures', 'legacy-settings')

const freshDir = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nook-settings-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  settings.init(dir)
  return dir
}

test('reads settings saved by earlier versions, including awkward key names', (t) => {
  const dir = freshDir(t)
  fs.cpSync(LEGACY, dir, { recursive: true })
  settings.init(dir)
  assert.deepStrictEqual(settings.get('soundVol'), { soundVol: 0.42 })
  assert.deepStrictEqual(settings.get('game'), { game: 'wild-world' })
  assert.deepStrictEqual(settings.get('meta-kk-slider-desktop-K.K. Ballad'), { lastModified: 'x' })
  assert.deepStrictEqual(settings.get('meta-kk-slider-desktop-Bubblegum K.K.'), { a: 1 })
  assert.deepStrictEqual(settings.get("meta-kk-slider-desktop-K.K. Rock & Roll*'s"), { b: 2 })
  assert.deepStrictEqual(settings.get('meta-acm-new-leaf-3pm'), { c: 3 })
})

test('writes the same file names and contents as earlier versions', async (t) => {
  const dir = freshDir(t)
  for (const name of fs.readdirSync(LEGACY)) {
    const key = path.basename(decodeURIComponent(name), '.json')
    // "*" was written as "-", so that one key can't be recovered from its name
    if (name.includes("Roll-'s")) continue
    await settings.set(key, JSON.parse(fs.readFileSync(path.join(LEGACY, name), 'utf8')))
  }
  await settings.set("meta-kk-slider-desktop-K.K. Rock & Roll*'s", { b: 2 })
  for (const name of fs.readdirSync(LEGACY)) {
    assert.strictEqual(fs.readFileSync(path.join(dir, name), 'utf8'), fs.readFileSync(path.join(LEGACY, name), 'utf8'), name)
  }
  assert.deepStrictEqual(fs.readdirSync(dir).sort(), fs.readdirSync(LEGACY).sort())
})

test('missing, empty or damaged files read as {}', (t) => {
  const dir = freshDir(t)
  fs.writeFileSync(path.join(dir, 'broken.json'), '{"half": ')
  fs.writeFileSync(path.join(dir, 'empty.json'), '')
  fs.writeFileSync(path.join(dir, 'null.json'), 'null')
  for (const key of ['nothing', 'broken', 'empty', 'null']) assert.deepStrictEqual(settings.get(key), {}, key)
})

test('a value is readable as soon as it is set, and callers get their own copy', async (t) => {
  freshDir(t)
  const saved = settings.set('game', { game: 'new-leaf', nested: { a: 1 } })
  assert.deepStrictEqual(settings.get('game'), { game: 'new-leaf', nested: { a: 1 } })
  settings.get('game').nested.a = 2
  assert.strictEqual(settings.get('game').nested.a, 1)
  await saved
})

test('the last of many quick writes wins, on disk too', async (t) => {
  const dir = freshDir(t)
  await Promise.all(Array.from({ length: 50 }, (_, i) => settings.set('soundVol', { soundVol: i })))
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'soundVol.json'), 'utf8')), { soundVol: 49 })
  settings.init(dir) // a fresh start reads from disk
  assert.deepStrictEqual(settings.get('soundVol'), { soundVol: 49 })
  assert.deepStrictEqual(fs.readdirSync(dir), ['soundVol.json'], 'no temporary files left behind')
})

test('a failed save keeps the previous file intact', async (t) => {
  const dir = freshDir(t)
  await settings.set('game', { game: 'new-leaf' })
  const file = path.join(dir, 'game.json')
  // Make the folder read-only so the temporary file can't be created.
  if (process.platform === 'win32' || process.getuid() === 0) return t.skip('needs a non-root POSIX user')
  fs.chmodSync(dir, 0o500)
  // Restored here rather than in t.after: those hooks run in the order they
  // were added, so the folder's removal (from freshDir) would come first.
  try {
    await assert.rejects(settings.set('game', { game: 'wild-world' }))
    assert.strictEqual(fs.readFileSync(file, 'utf8'), '{"game":"new-leaf"}')
  } finally {
    fs.chmodSync(dir, 0o700)
  }
})

test('values that are not JSON are refused', async (t) => {
  freshDir(t)
  await assert.rejects(settings.set('game', undefined))
  await assert.rejects(settings.set('game', () => {}))
  await assert.rejects(settings.set('', { a: 1 }))
  assert.deepStrictEqual(settings.get('game'), {})
})

test('remove deletes one key; clear deletes every key but leaves the music folder', async (t) => {
  const dir = freshDir(t)
  fs.mkdirSync(path.join(dir, 'sound'))
  fs.writeFileSync(path.join(dir, 'sound', 'new-leaf-3pm.ogg'), 'ogg')
  await settings.set('a', { v: 1 })
  await settings.set('b', { v: 2 })
  await settings.remove('a')
  assert.deepStrictEqual(settings.get('a'), {})
  assert(!fs.existsSync(path.join(dir, 'a.json')))

  settings.set('c', { v: 3 }) // still being written when clear() starts
  assert.strictEqual(await settings.clear(), undefined)
  assert.deepStrictEqual(settings.get('b'), {})
  assert.deepStrictEqual(settings.get('c'), {})
  assert.deepStrictEqual(fs.readdirSync(dir), ['sound'])
  assert(fs.existsSync(path.join(dir, 'sound', 'new-leaf-3pm.ogg')))
})

test('leftover lock and temporary files from an interrupted save are cleaned up', (t) => {
  const dir = freshDir(t)
  fs.writeFileSync(path.join(dir, 'game.json'), '{"game":"wild-world"}')
  fs.mkdirSync(path.join(dir, 'game.json.lock')) // electron-json-storage's lock
  fs.writeFileSync(path.join(dir, 'game.json.1234.0123abcd.tmp'), '{"ga')
  settings.init(dir)
  assert.deepStrictEqual(fs.readdirSync(dir), ['game.json'])
  assert.deepStrictEqual(settings.get('game'), { game: 'wild-world' })
})

test('init needs an absolute path', () => {
  assert.throws(() => settings.init('relative/path'))
})
