'use strict'

// The translations in app/main/i18n: every language in languages.json has a
// file, no file has keys English doesn't, placeholders such as {{version}}
// match, and every string the window asks for exists in English. Strings a
// language hasn't translated yet show in English; they're listed here as
// diagnostics, not failures.

const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const path = require('path')

const DIR = path.join(__dirname, '..', '..', 'app', 'main', 'i18n')
const read = (name) => JSON.parse(fs.readFileSync(path.join(DIR, name), 'utf8'))
const languages = read('languages.json')
const english = read('Nook_English.json')
const placeholders = (text) => (text.match(/\{\{\w+\}\}/g) || []).sort()

test('languages.json lists each language once, with a file and a name', () => {
  assert(Array.isArray(languages) && languages.length > 0)
  const codes = languages.map(l => l.code)
  assert.deepStrictEqual(codes, [...new Set(codes)], 'codes are unique')
  assert.strictEqual(codes[0], 'en', 'English first: it is the fallback')
  for (const { code, file, name } of languages) {
    assert.match(code, /^[a-z]{2,3}(-[A-Z]{2})?$/, `code ${code}`)
    assert.strictEqual(path.basename(file), file, `${code}: a file name, not a path`)
    assert(fs.existsSync(path.join(DIR, file)), `${code}: ${file} exists`)
    assert(typeof name === 'string' && name.trim(), `${code}: has a name`)
  }
  // Machine-made translations are marked, for native speakers to replace.
  for (const l of languages) assert(l.machine === undefined || l.machine === true, `${l.code}: "machine" is true or left out`)
  assert(!languages[0].machine, 'English is not machine-made')
  const files = fs.readdirSync(DIR).filter(f => /^Nook_.*\.json$/.test(f)).sort()
  assert.deepStrictEqual(languages.map(l => l.file).sort(), files, 'every translation file is listed')
})

for (const { code, file } of languages) {
  test(`${code} (${file}) matches English`, () => {
    const strings = read(file)
    for (const [key, value] of Object.entries(strings)) {
      assert(Object.hasOwn(english, key), `${code}: "${key}" isn't an English key`)
      assert.strictEqual(typeof value, 'string', `${code}: "${key}" is text`)
      assert(value.trim(), `${code}: "${key}" isn't empty`)
      assert.doesNotMatch(value, /<[a-z/!]/i, `${code}: "${key}" has no markup`)
      assert.deepStrictEqual(placeholders(value), placeholders(english[key]), `${code}: "${key}" keeps the placeholders`)
    }
    // Each language has every string: a missing one would show in English.
    const missing = Object.keys(english).filter(k => !Object.hasOwn(strings, k))
    assert.deepStrictEqual(missing, [], `${code}: not translated (shown in English)`)
  })
}

test('every string the app asks for exists in English', () => {
  const root = path.join(__dirname, '..', '..')
  const page = fs.readFileSync(path.join(root, 'app', 'main', 'js', 'main.js'), 'utf8')
  const used = new Set()
  for (const m of page.matchAll(/data-i18n(?:-title|-alt|-title-alt|-label)?="([^"]+)"/g)) used.add(m[1])
  for (const m of page.matchAll(/i18n\('([^']+)'\)/g)) used.add(m[1])
  // closeTitle(): the close button's tooltips.
  for (const key of ['Exit Nook', 'Minimize to tray', 'closeKeepsPlaying']) {
    assert(page.includes(`'${key}'`), `closeTitle() still uses "${key}"`)
    used.add(key)
  }
  // Errors the main process and the player show: ['error', '<key>'].
  for (const file of ['index.js', 'app/hidden/player.js']) {
    const text = fs.readFileSync(path.join(root, file), 'utf8')
    for (const m of text.matchAll(/(?:toWindow\(|'toWindow', )\['error', '([^']+)'\]/g)) used.add(m[1])
  }
  // The credits page's section headings.
  for (const section of Object.keys(require('../../app/credits.json'))) if (section) used.add(section)
  // Count placeholders aren't keys.
  const keys = [...used].filter(k => !/^\{\{\w+\}\}$/.test(k))
  assert(keys.length > 60, `found the page's strings (${keys.length})`)
  const missing = keys.filter(k => !Object.hasOwn(english, k))
  assert.deepStrictEqual(missing, [], 'English has every string')
})
