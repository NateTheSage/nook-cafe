#!/usr/bin/env node
'use strict'

// Copy a music server to a local folder with the same layout, so it can be
// kept as an archive or uploaded as-is to another host (an S3/R2 bucket, any
// static web server) and used as a mirror.
//
//   node scripts/mirror-audio.js <folder> [--source nook|acmusicext]
//
// Safe to stop and run again: files already in the folder are skipped, and
// each download goes to a temporary name until it is complete. Downloads run
// one at a time with a short pause, to be gentle on the server.

const fs = require('fs')
const fsp = fs.promises
const path = require('path')
const sources = require('../src/main/sources')
const kkSongs = require('../app/kk.json')

const PAUSE_MS = 250
const TIMEOUT_MS = 120000
const RETRY_DELAYS_MS = [2000, 8000, 30000]

const usage = () => {
  console.error('usage: node scripts/mirror-audio.js <folder> [--source nook|acmusicext]')
  process.exit(2)
}

const args = process.argv.slice(2)
let sourceId = 'nook'
const sourceFlag = args.indexOf('--source')
if (sourceFlag !== -1) {
  sourceId = args[sourceFlag + 1]
  args.splice(sourceFlag, 2)
}
if (args.length !== 1) usage()
const outDir = path.resolve(args[0])
const source = sources.sourceOrder(sourceId).find(s => s.id === sourceId)
if (!source) usage()

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms))
const isOgg = (buf) => buf.length > 4 && buf.toString('latin1', 0, 4) === 'OggS'

// Every track the app knows about, as URLs on this source.
const tracks = [
  ...sources.allRainTracks(),
  ...sources.allHourlyTracks(),
  ...kkSongs.map(song => ({ type: 'kk', song }))
]
const urls = [...new Set(tracks.map(t => source.url(t)).filter(Boolean))]

// Keep the server's path, decoded (K.K. songs have spaces in their names).
const localPath = (url) => {
  const rel = decodeURIComponent(new URL(url).pathname).replace(/^\/+/, '')
  const file = path.resolve(outDir, rel)
  if (!file.startsWith(outDir + path.sep)) throw new Error(`unsafe path: ${rel}`)
  return file
}

const download = async (url, file) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status}`)
    err.status = res.status
    throw err
  }
  const buf = Buffer.from(await res.arrayBuffer())
  if (!isOgg(buf)) throw new Error('not an Ogg file')
  await fsp.mkdir(path.dirname(file), { recursive: true })
  await fsp.writeFile(`${file}.part`, buf)
  await fsp.rename(`${file}.part`, file)
  return buf.length
}

;(async () => {
  console.log(`Mirroring ${urls.length} files from ${source.base} to ${outDir}`)
  let fetched = 0
  let skipped = 0
  let bytes = 0
  const missing = []
  const failed = []

  for (const [i, url] of urls.entries()) {
    const file = localPath(url)
    const label = `[${i + 1}/${urls.length}] ${path.relative(outDir, file)}`
    if (fs.existsSync(file)) { skipped++; continue }

    for (let attempt = 0; ; attempt++) {
      try {
        bytes += await download(url, file)
        fetched++
        console.log(label)
        break
      } catch (err) {
        if (err.status === 403 || err.status === 404) {
          missing.push(url)
          console.log(`${label}: not on the server`)
          break
        }
        if (attempt >= RETRY_DELAYS_MS.length) {
          failed.push(url)
          console.log(`${label}: failed (${err.message})`)
          break
        }
        await sleep(RETRY_DELAYS_MS[attempt])
      }
    }
    await sleep(PAUSE_MS)
  }

  console.log(`\nDone: ${fetched} downloaded (${(bytes / 1048576).toFixed(1)} MB), ${skipped} already present, ` +
    `${missing.length} not on the server, ${failed.length} failed.`)
  if (failed.length) {
    console.log('Run the command again to retry the failed files.')
    process.exitCode = 1
  }
})()
