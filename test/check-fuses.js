'use strict'

// Read the fuses from a packaged binary and check them against the
// electronFuses settings in package.json. Usage:
//   node test/check-fuses.js dist/linux-unpacked/nook-desktop-v2

const { getCurrentFuseWire, FuseV1Options } = require('@electron/fuses')
const pkg = require('../package.json')

const bin = process.argv[2]
if (!bin) {
  console.error('usage: node test/check-fuses.js <path to packaged executable>')
  process.exit(2)
}

const expected = pkg.build.electronFuses
// package.json's camelCase names -> FuseV1Options members.
const option = (name) => FuseV1Options[name[0].toUpperCase() + name.slice(1)]

getCurrentFuseWire(bin).then(wire => {
  const wrong = []
  for (const [name, want] of Object.entries(expected)) {
    if (name === 'resetAdHocDarwinSignature') continue // a build step, not a fuse
    const id = option(name)
    if (id === undefined) { wrong.push(`${name}: unknown fuse`); continue }
    // '1' = enabled, '0' = disabled (see @electron/fuses' FuseState)
    const state = String.fromCharCode(wire[id])
    const on = state === '1'
    if (state !== '0' && state !== '1') wrong.push(`${name}: not set in this binary (${wire[id]})`)
    else if (on !== want) wrong.push(`${name}: ${on ? 'on' : 'off'}, expected ${want ? 'on' : 'off'}`)
  }
  if (wrong.length) {
    console.error(`fuses: FAIL\n  ${wrong.join('\n  ')}`)
    process.exit(1)
  }
  console.log(`fuses: all ${Object.keys(expected).length - 1} match package.json`)
}).catch(err => {
  console.error(`fuses: could not read ${bin}: ${err.message}`)
  process.exit(1)
})
