'use strict'

// The Mac app's build settings. Electron finds its helper apps from the
// app's name (CFBundleName), and electron-builder writes the helpers' file
// names with the é decomposed (e + U+0301) but CFBundleName composed. The
// two don't match, and the app stops itself at launch (SIGTRAP). So the
// Mac build sets CFBundleName and CFBundleDisplayName itself, decomposed.

const test = require('node:test')
const assert = require('node:assert')
const pkg = require('../../package.json')

const mac = pkg.build.mac

test('the Mac app name is decomposed, like its file names', () => {
  const nfd = pkg.productName.normalize('NFD')
  assert.ok(mac.extendInfo, 'build.mac.extendInfo is missing')
  assert.strictEqual(mac.extendInfo.CFBundleName, nfd)
  assert.strictEqual(mac.extendInfo.CFBundleDisplayName, nfd)
})

test('the Mac app is ad-hoc signed, so Apple silicon runs it', () => {
  assert.strictEqual(mac.identity, '-')
})

test('under the hardened runtime, Electron gets the entitlements it needs', () => {
  if (!mac.hardenedRuntime) return
  const plist = require('fs').readFileSync(require('path').join(__dirname, '../../', mac.entitlements), 'utf8')
  for (const key of [
    'com.apple.security.cs.allow-jit', // V8 compiles code as it runs
    'com.apple.security.cs.disable-library-validation' // ad-hoc signed frameworks
  ]) {
    // The value is the tag after the key, so look there, as plain text
    const at = plist.indexOf(`<key>${key}</key>`)
    assert.ok(at !== -1, `${key} is missing`)
    const value = plist.slice(at + `<key>${key}</key>`.length).trimStart()
    assert.ok(value.startsWith('<true/>'), `${key} isn't set to true`)
  }
})
