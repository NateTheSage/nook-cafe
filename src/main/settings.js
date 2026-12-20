'use strict'

// Settings and download metadata, one small JSON file per key in the user
// settings folder. Same file names and contents as electron-json-storage,
// which earlier versions used, so existing settings carry over.
//
// Only the main process touches these files (the app is single-instance), so
// values are cached in memory after the first read. Writes go to a temporary
// file that then replaces the real one, so a crash or power cut mid-save
// leaves either the old value or the new one, never half a file.

const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

let dir = null
const cache = new Map() // key -> parsed value (never handed out directly)
const writes = new Map() // file -> Promise of its latest write
const pending = new Set()

// electron-json-storage's naming: "<key>.json", URI-escaped so any key is a
// safe file name on every OS, with "*" and spaces as it wrote them.
const fileFor = (key) => {
  if (typeof key !== 'string' || key.trim() === '') throw new Error('Invalid settings key')
  if (!dir) throw new Error('settings.init() has not been called')
  const name = encodeURIComponent(path.basename(key, '.json') + '.json')
    .replace(/\*/g, '-').replace(/%20/g, ' ')
  return path.join(dir, name)
}

const copy = (value) => value === undefined ? undefined : structuredClone(value)

const read = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (err) {
    return undefined // missing or unreadable: treated as not set
  }
}

const writeAtomic = async (file, data) => {
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`
  try {
    const handle = await fs.promises.open(tmp, 'w', 0o600)
    try {
      await handle.writeFile(data, 'utf8')
      await handle.sync()
    } finally {
      await handle.close()
    }
    await fs.promises.rename(tmp, file)
  } catch (err) {
    await fs.promises.rm(tmp, { force: true }).catch(() => {})
    throw err
  }
}

// Run fn after any earlier write to the same file, so writes land in order.
const queue = (file, fn) => {
  const previous = writes.get(file) || Promise.resolve()
  const next = previous.catch(() => {}).then(fn)
  writes.set(file, next)
  pending.add(next)
  next.catch(() => {}).finally(() => {
    pending.delete(next)
    if (writes.get(file) === next) writes.delete(file)
  })
  return next
}

// Leftovers from an interrupted save, or electron-json-storage's lock files.
const removeLeftovers = () => {
  let names = []
  try {
    names = fs.readdirSync(dir)
  } catch (err) {
    return
  }
  for (const name of names) {
    if (/\.json\.lock$/.test(name) || /\.json\.\d+\.[0-9a-f]{8}\.tmp$/.test(name)) {
      try { fs.rmSync(path.join(dir, name), { recursive: true, force: true }) } catch (err) {}
    }
  }
}

const settings = {
  init (dataPath) {
    if (!path.isAbsolute(dataPath)) throw new Error('The settings folder must be an absolute path')
    dir = path.normalize(dataPath)
    cache.clear()
    fs.mkdirSync(dir, { recursive: true })
    removeLeftovers()
  },

  // The stored value, or {} when it isn't set (or its file is damaged).
  get (key) {
    const file = fileFor(key)
    if (!cache.has(key)) cache.set(key, read(file))
    const value = cache.get(key)
    return (value === undefined || value === null) ? {} : copy(value)
  },

  set (key, value) {
    let file, data
    try {
      file = fileFor(key)
      data = JSON.stringify(value)
      if (data === undefined) throw new Error('Invalid JSON data')
    } catch (err) {
      return Promise.reject(err)
    }
    cache.set(key, JSON.parse(data))
    return queue(file, () => writeAtomic(file, data))
  },

  remove (key) {
    let file
    try {
      file = fileFor(key)
    } catch (err) {
      return Promise.reject(err)
    }
    cache.set(key, undefined)
    return queue(file, () => fs.promises.rm(file, { force: true }))
  },

  // Delete every stored key (the .json files at the top of the folder; the
  // music in sound/ is left to the library). Resolves once done, even if some
  // files couldn't be removed, with the first error if any.
  async clear () {
    await Promise.allSettled([...pending])
    cache.clear()
    let firstError
    let names = []
    try {
      names = await fs.promises.readdir(dir)
    } catch (err) {
      return err.code === 'ENOENT' ? undefined : err
    }
    for (const name of names) {
      if (path.extname(name) !== '.json') continue
      try {
        await fs.promises.rm(path.join(dir, name), { force: true })
      } catch (err) {
        firstError = firstError || err
      }
    }
    return firstError
  },

  hasPendingWrites () {
    return pending.size > 0
  },

  // Resolves when every write started so far has finished.
  flush () {
    return Promise.allSettled([...pending]).then(() => {})
  }
}

// Settings the player window may read and write, with their stored shape.
// Anything else (download metadata, internal state) stays in the main process.
const PLAYER_KEYS = [
  'soundVol', 'rainVol', 'grandFather', 'game', 'lang', 'tuneEnabled', 'closeToBackground',
  'tune', 'paused', 'gameRain', 'peacefulRain', 'kkEnabled', 'kkSaturday', 'openOnStartup',
  'latestVersion', 'musicSource'
]

module.exports = { settings, PLAYER_KEYS }
