'use strict'

// Music library: serves track audio to the player, keeps the offline cache,
// and downloads in the background.
//
// Cache layout (unchanged from earlier versions, so existing downloads keep
// working): <dataPath>/sound/<cacheKey>.ogg, with metadata stored in
// the settings store (src/main/settings.js) under "meta-<cacheKey>".

const fs = require('fs')
const fsp = fs.promises
const path = require('path')
const sources = require('./sources')
const seasons = require('../../app/hidden/seasons.js')
const holidays = require('../../app/hidden/holidays.js')
const { SourceHealth } = require('./health')

// Give up if a server doesn't answer, or a transfer stalls, for this long.
// (Not a limit on total time, so slow connections still finish.)
const STALL_TIMEOUT_MS = 30000
// The largest track is ~5 MB; refuse anything absurd rather than buffer it.
const MAX_FILE_BYTES = 64 * 1024 * 1024
const REVALIDATE_AFTER_MS = 30 * 24 * 60 * 60 * 1000 // check for changed files monthly
const SYNC_CONCURRENCY = 2
const SYNC_SPACING_MS = 250 // pause between downloads, per worker
const RETRY_DELAYS_MS = [2000, 8000]
const MAX_CONSECUTIVE_FAILURES = 5
const RECHECK_MS = 10 * 60 * 1000 // how often a server that's down is tried again

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms))

const isOgg = (buf) => buf.length > 4 && buf.toString('latin1', 0, 4) === 'OggS'

class Library {
  constructor ({ dataPath, settings, kkSongs, fetch, onCountsChanged, onLog, onHealthChanged, syncSpacingMs = SYNC_SPACING_MS, recheckMs = RECHECK_MS }) {
    this.dataPath = dataPath
    this.soundDir = path.join(dataPath, 'sound')
    this.settings = settings
    this.kkSongs = kkSongs
    this.fetch = fetch
    this.onCountsChanged = onCountsChanged || (() => {})
    this.log = onLog || (() => {})
    this.syncSpacingMs = syncSpacingMs
    this.inFlight = new Map() // cacheKey -> Promise<Buffer|null>
    this.revalidating = new Set()
    this.jobChain = Promise.resolve()
    this.activeJob = null
    this.autoSyncTimer = null
    this.generation = 0 // bumped by cancelAll() to stop running jobs
    // Which music servers are answering (health.js). One that's down is
    // skipped for new downloads, and tried again every recheckMs.
    this.onHealthChanged = onHealthChanged || (() => {})
    this.recheckMs = recheckMs
    this.recheckTimer = null
    this.health = new SourceHealth({
      ids: Object.keys(sources.SOURCES),
      onChange: (change) => this.healthChanged(change)
    })
  }

  // ---- Server health ----------------------------------------------------

  healthChanged (change) {
    const down = this.health.down()
    this.log(`source ${change.id} ${change.down ? 'is down' : 'is answering again'}`)
    if (down.length && !this.recheckTimer) {
      this.recheckTimer = setInterval(() => this.recheck(), this.recheckMs)
      if (this.recheckTimer.unref) this.recheckTimer.unref()
    } else if (!down.length) {
      this.stopRechecks()
    }
    this.onHealthChanged({ ...change, downSources: down })
  }

  stopRechecks () {
    clearInterval(this.recheckTimer)
    this.recheckTimer = null
  }

  // Ask each server that's down for one small file's headers.
  async recheck () {
    for (const id of this.health.down()) {
      const src = sources.SOURCES[id]
      const probe = [...sources.allRainTracks(), ...sources.allHourlyTracks()].find(t => src.url(t))
      if (!probe) continue
      try {
        await this.head(src.url(probe))
        this.health.answered(id)
      } catch (err) {
        this.health.failed(id)
      }
    }
  }

  // Sources in the order to try them: the ones answering first, in the
  // preferred order, then any that are down (their cached files still
  // play, and it may be wrong about them).
  orderFor (track) {
    const order = sources.sourceOrder(this.preferredSource()).filter(src => src.url(track))
    return [...order.filter(src => !this.health.isDown(src.id)), ...order.filter(src => this.health.isDown(src.id))]
  }

  preferredSource () {
    return this.settings.get('musicSource').source || sources.DEFAULT_SOURCE
  }

  filePath (key) {
    return path.join(this.soundDir, `${key}.ogg`)
  }

  // Files are written to a temp name and renamed into place, so a file that
  // exists is complete. (Files from older versions are checked when played.)
  isCachedKey (key) {
    return fs.existsSync(this.filePath(key))
  }

  cachedKeys () {
    try {
      return new Set(fs.readdirSync(this.soundDir)
        .filter(f => f.endsWith('.ogg'))
        .map(f => f.slice(0, -4)))
    } catch (err) {
      return new Set()
    }
  }

  // Cached by any source.
  isCached (track, keys = null) {
    track = sources.normalize(track)
    return Object.values(sources.SOURCES).some(src => {
      const key = src.cacheKey(track)
      return key && (keys ? keys.has(key) : this.isCachedKey(key))
    })
  }

  counts () {
    const keys = this.cachedKeys()
    const hourly = sources.allHourlyTracks()
    return {
      downloadedFiles: hourly.filter(t => this.isCached(t, keys)).length,
      totalFiles: hourly.length,
      downloadedKKFiles: this.kkSongs.filter(song => this.isCached({ type: 'kk', song }, keys)).length,
      totalKKFiles: this.kkSongs.length,
      downloadedRainFiles: sources.allRainTracks().filter(t => this.isCached(t, keys)).length,
      totalRainFiles: sources.allRainTracks().length
    }
  }

  // ---- Network ----------------------------------------------------------

  // Returns { res, controller, stall } where stall() restarts the stall timer.
  async request (url, method = 'GET') {
    const controller = new AbortController()
    let timer = null
    const stall = () => {
      clearTimeout(timer)
      timer = setTimeout(() => controller.abort(new Error(`Timed out: ${url}`)), STALL_TIMEOUT_MS)
    }
    const done = () => clearTimeout(timer)
    stall()
    try {
      const res = await this.fetch(url, { method, signal: controller.signal })
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status} for ${url}`)
        err.status = res.status
        throw err
      }
      return { res, controller, stall, done }
    } catch (err) {
      done()
      throw err
    }
  }

  async head (url) {
    const { res, done } = await this.request(url, 'HEAD')
    done()
    return res
  }

  async downloadBytes (url) {
    const { res, controller, stall, done } = await this.request(url)
    try {
      const declared = Number(res.headers.get('content-length'))
      if (declared > MAX_FILE_BYTES) throw new Error(`Too large (${declared} bytes): ${url}`)

      const chunks = []
      let size = 0
      const reader = res.body.getReader()
      for (;;) {
        stall()
        const { done: finished, value } = await reader.read()
        if (finished) break
        size += value.byteLength
        if (size > MAX_FILE_BYTES) {
          controller.abort()
          throw new Error(`Too large (over ${MAX_FILE_BYTES} bytes): ${url}`)
        }
        chunks.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength))
      }

      const buf = Buffer.concat(chunks, size)
      if (!isOgg(buf)) throw new Error(`Not an Ogg file: ${url}`)
      return { buf, lastModified: res.headers.get('last-modified') || new Date().toUTCString() }
    } finally {
      done()
    }
  }

  // Download into the cache. Concurrent requests for the same file share one
  // download. Resolves to the file's bytes.
  saveToCache (src, track) {
    const key = src.cacheKey(track)
    if (this.inFlight.has(key)) return this.inFlight.get(key)

    const job = (async () => {
      let got
      try {
        got = await this.downloadBytes(src.url(track))
      } catch (err) {
        this.health.failed(src.id)
        throw err
      }
      this.health.answered(src.id)
      const { buf, lastModified } = got
      await fsp.mkdir(this.soundDir, { recursive: true })
      // Write to a temp file and rename, so a crash never leaves half a file.
      const tmp = `${this.filePath(key)}.part`
      await fsp.writeFile(tmp, buf)
      await fsp.rename(tmp, this.filePath(key))
      await this.settings.set(`meta-${key}`, { lastModified, checkedAt: Date.now(), source: src.id })
      this.onCountsChanged()
      return buf
    })()

    this.inFlight.set(key, job)
    job.then(() => this.inFlight.delete(key), () => this.inFlight.delete(key))
    return job
  }

  async removeFromCache (key) {
    await fsp.rm(this.filePath(key), { force: true })
    await this.settings.remove(`meta-${key}`)
    this.onCountsChanged()
  }

  // Occasionally check whether a cached file changed upstream; runs in the
  // background and never delays playback.
  maybeRevalidate (src, track, key) {
    if (this.revalidating.has(key)) return
    const meta = this.settings.get(`meta-${key}`)
    if (meta.checkedAt && Date.now() - meta.checkedAt < REVALIDATE_AFTER_MS) return

    this.revalidating.add(key)
    ;(async () => {
      try {
        let res
        try {
          res = await this.head(src.url(track))
        } catch (err) {
          this.health.failed(src.id)
          throw err
        }
        this.health.answered(src.id)
        const remote = res.headers.get('last-modified')
        if (remote && +new Date(remote) !== +new Date(meta.lastModified)) {
          await this.saveToCache(src, track)
        } else {
          await this.settings.set(`meta-${key}`, { ...meta, checkedAt: Date.now() })
        }
      } catch (err) {
        this.log(`revalidate ${key}: ${err.message}`) // offline: try again next time
      } finally {
        this.revalidating.delete(key)
      }
    })()
  }

  // ---- Playback ---------------------------------------------------------

  // Returns { bytes, source, loop } or null when no source can provide it.
  async load (rawTrack) {
    if (!sources.isValidTrack(sources.normalize(rawTrack), this.kkSongs)) return null
    const track = sources.normalize(rawTrack)
    const all = sources.sourceOrder(this.preferredSource()).filter(src => src.url(track))
    if (!all.length) return null
    const [preferred, ...others] = all
    const up = (src) => !this.health.isDown(src.id)

    // The preferred source wins whenever it can be reached, so switching
    // sources takes effect. Otherwise (e.g. offline) any cached copy from
    // another source plays before trying other servers. A server that's
    // down is only asked last, in case it's back.
    const steps = [
      () => this.loadFromCache(preferred, track),
      ...(up(preferred) ? [() => this.loadFromNetwork(preferred, track)] : []),
      ...others.map(src => () => this.loadFromCache(src, track)),
      ...others.filter(up).map(src => () => this.loadFromNetwork(src, track)),
      ...all.filter(src => !up(src)).map(src => () => this.loadFromNetwork(src, track))
    ]
    for (const step of steps) {
      const result = await step()
      if (result) return result
    }
    return null
  }

  async loadFromCache (src, track) {
    const key = src.cacheKey(track)
    if (!this.isCachedKey(key)) return null
    try {
      const buf = await fsp.readFile(this.filePath(key))
      if (!isOgg(buf)) throw new Error('corrupt cache file')
      this.maybeRevalidate(src, track, key)
      return { bytes: buf, source: src.id, loop: src.loop(track) }
    } catch (err) {
      this.log(`cache ${key}: ${err.message}`)
      await this.removeFromCache(key)
      return null
    }
  }

  async loadFromNetwork (src, track) {
    try {
      const buf = await this.saveToCache(src, track)
      return { bytes: buf, source: src.id, loop: src.loop(track) }
    } catch (err) {
      this.log(`load ${src.id}: ${err.message}`)
      return null
    }
  }

  // ---- Background sync --------------------------------------------------

  // Download one track from the first source that has it, with retries.
  async fetchForSync (track) {
    // A server that's down is left out while another one can be tried.
    const all = this.orderFor(track)
    if (!all.length) return 'unavailable'
    const answering = all.filter(src => !this.health.isDown(src.id))
    const order = answering.length ? answering : all
    for (const src of order) {
      for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
        try {
          await this.saveToCache(src, track)
          return 'ok'
        } catch (err) {
          this.log(`sync ${src.id} ${JSON.stringify(track)}: ${err.message}`)
          if (err.status === 403 || err.status === 404) break // not on this source
          if (attempt < RETRY_DELAYS_MS.length) await sleep(RETRY_DELAYS_MS[attempt])
        }
      }
    }
    return 'failed'
  }

  // Jobs run one after another so Nook never hammers anyone's server.
  // onProgress(0..100) is called as files complete.
  runJob (name, tracks, { onProgress = () => {} } = {}) {
    const run = async () => {
      const generation = this.generation
      const keys = this.cachedKeys()
      const todo = tracks.map(sources.normalize).filter(t => !this.isCached(t, keys))
      this.activeJob = name
      let done = 0
      let failures = 0
      let aborted = false
      let canceled = false
      const total = todo.length
      onProgress(total ? 1 : 100)

      const worker = async () => {
        while (todo.length && !aborted && !canceled) {
          if (generation !== this.generation) { canceled = true; break }
          const track = todo.shift()
          const result = await this.fetchForSync(track)
          if (result === 'failed') {
            if (++failures >= MAX_CONSECUTIVE_FAILURES) aborted = true
          } else {
            failures = 0
          }
          done++
          onProgress(Math.max(1, Math.round((done / total) * 100)))
          await sleep(this.syncSpacingMs)
        }
      }

      await Promise.all(Array.from({ length: SYNC_CONCURRENCY }, worker))
      this.activeJob = null
      onProgress(100)
      if (aborted) return 'failed'
      return canceled ? 'canceled' : 'done'
    }

    const result = this.jobChain.then(run, run)
    this.jobChain = result.catch(() => {})
    return result
  }

  // What is needed right now: every rain sound plus the selected game's
  // hourly music, and with seasons on, the game's seasonal versions too
  // (and its rainy one, when following the weather), and with holiday mode on,
  // the holidays' K.K. songs, so they play offline. Small (tens of MB), and
  // nothing is fetched twice. "Random" and other K.K. songs are downloaded as
  // they play, or with the buttons.
  essentialTracks () {
    const game = this.settings.get('game').game || 'new-leaf'
    const tracks = [...sources.allRainTracks()]
    const mode = this.settings.get('seasons').mode
    const games = mode === 'date' || mode === 'live'
      ? sources.GAMES.filter(g => seasons.baseOf(g) === seasons.baseOf(game) && (mode === 'live' || !g.endsWith('-rainy')))
      : [game]
    for (const g of games.filter(g => sources.GAMES.includes(g))) {
      tracks.push(...sources.hoursForGame(g).map(hour => ({ type: 'hourly', game: g, hour })))
    }
    if (this.settings.get('holidays').enabled === true) {
      tracks.push(...holidays.SONGS.filter(song => this.kkSongs.includes(song)).map(song => ({ type: 'kk', song })))
    }
    return tracks
  }

  // Quietly download the essential tracks in the background.
  scheduleAutoSync (delayMs = 5000) {
    clearTimeout(this.autoSyncTimer)
    this.autoSyncTimer = setTimeout(() => {
      this.runJob('auto', this.essentialTracks()).catch(err => this.log(`auto sync: ${err.message}`))
    }, delayMs)
  }

  // Stop pending and running downloads, and resolve once they have stopped.
  async cancelAll () {
    clearTimeout(this.autoSyncTimer)
    this.generation++
    await this.jobChain
  }

  // Delete every downloaded file (call cancelAll() first).
  async clearFiles () {
    await fsp.rm(this.soundDir, { recursive: true, force: true })
    this.onCountsChanged()
  }

  // Download the essential tracks now, reporting progress.
  redownload (onProgress) {
    clearTimeout(this.autoSyncTimer)
    return this.runJob('redownload', this.essentialTracks(), { onProgress })
  }

  syncAllHourly (onProgress) {
    return this.runJob('hourly', [...sources.allRainTracks(), ...sources.allHourlyTracks()], { onProgress })
  }

  // Just the rain sounds (they also download on their own at startup).
  syncRain (onProgress) {
    return this.runJob('rain', sources.allRainTracks(), { onProgress })
  }

  syncAllKK (onProgress) {
    return this.runJob('kk', this.kkSongs.map(song => ({ type: 'kk', song })), { onProgress })
  }

  // Everything: rain, every game's hourly music and every K.K. song.
  syncAll (onProgress) {
    const tracks = [...sources.allRainTracks(), ...sources.allHourlyTracks(), ...this.kkSongs.map(song => ({ type: 'kk', song }))]
    return this.runJob('all', tracks, { onProgress })
  }
}

module.exports = { Library }
