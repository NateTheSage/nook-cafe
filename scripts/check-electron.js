#!/usr/bin/env node
'use strict'

// Is our Electron still getting security fixes?
//
// Electron supports the latest three stable major versions; a new major ships
// about every 8 weeks. This compares the version in package.json with the
// latest release on npm and exits with:
//   0  supported (prints a warning when on the oldest supported major)
//   1  no longer supported: upgrade now (see MAINTAINING.md)
//   2  could not check (network error)
//
//   npm run check:electron

const pkg = require('../package.json')

const SUPPORTED_MAJORS = 3

const major = (v) => parseInt(String(v).replace(/^[^\d]*/, ''), 10)

;(async () => {
  const range = pkg.devDependencies.electron
  const ours = major(range)
  let latest
  try {
    const res = await fetch('https://registry.npmjs.org/electron/latest', { signal: AbortSignal.timeout(20000) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    latest = (await res.json()).version
  } catch (err) {
    console.error(`Could not reach the npm registry: ${err.message}`)
    process.exit(2)
  }

  const newest = major(latest)
  const oldestSupported = newest - SUPPORTED_MAJORS + 1
  console.log(`Electron in package.json: ${range} (major ${ours})`)
  console.log(`Latest Electron: ${latest}. Supported majors: ${oldestSupported}–${newest}.`)

  if (ours < oldestSupported) {
    console.log(`\n::error::Electron ${ours} no longer gets security fixes. Upgrade to ${newest} (see MAINTAINING.md).`)
    process.exit(1)
  }
  if (ours === oldestSupported) {
    console.log(`\n::warning::Electron ${ours} is the oldest supported major and loses support when ${newest + 1} ships (about 8 weeks). Plan the upgrade to ${newest}.`)
  } else if (ours < newest) {
    console.log(`\nSupported. ${newest - ours} major version(s) behind; upgrading at a quiet moment keeps the next jump small.`)
  } else {
    console.log('\nUp to date.')
  }
})()
