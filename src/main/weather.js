'use strict'

// Live weather, for Seasons' "follow the weather": is it raining or snowing
// where you are? From Open-Meteo (https://open-meteo.com/), free for
// non-commercial use with no account or key; its data is CC BY 4.0, and
// the place search uses GeoNames (CC BY 4.0).
//
// What leaves the computer, and only while it's on:
//   - the town typed, when you search for one (and the window's language,
//     for the names in the answer);
//   - the chosen place's coordinates, rounded to 0.1° (about 10 km), once
//     an hour.
// Nothing else: no IP lookup, no account. Only the place's name and rounded
// coordinates are saved (in settings); the weather itself isn't.
//
// Answers are checked strictly: anything unexpected counts as no weather,
// and Seasons falls back to the calendar.

const BASE = {
  search: 'https://geocoding-api.open-meteo.com/v1/search',
  forecast: 'https://api.open-meteo.com/v1/forecast'
}
const CHECK_EVERY_MS = 60 * 60 * 1000
// Weather older than this is no longer trusted (the computer was asleep,
// or offline): the calendar takes over until the next check.
const STALE_MS = 3 * 60 * 60 * 1000
const TIMEOUT_MS = 10 * 1000
const MAX_RESPONSE_BYTES = 64 * 1024
const MAX_RESULTS = 5
const MAX_NAME = 80

// WMO weather codes, as Open-Meteo documents them: drizzle, rain, freezing
// rain, showers and thunderstorms are rain; snowfall, snow grains and snow
// showers are snow. Anything else (clear, cloud, fog) is dry.
const RAIN_CODES = new Set([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 97, 99])
const SNOW_CODES = new Set([71, 73, 75, 77, 85, 86])
const KNOWN_CODES = new Set([0, 1, 2, 3, 45, 48, ...RAIN_CODES, ...SNOW_CODES])
const conditionOf = (code) => RAIN_CODES.has(code) ? 'rain' : SNOW_CODES.has(code) ? 'snow' : 'dry'

const round = (n) => Math.round(n * 10) / 10
// A name from outside, without control characters, and not too long.
const text = (value) => typeof value === 'string'
  ? [...value].filter(c => c.charCodeAt(0) > 31 && c.charCodeAt(0) !== 127).join('').trim().slice(0, MAX_NAME)
  : ''

// A place as saved: { name, latitude, longitude }, the coordinates rounded.
// Anything else is null.
const checkPlace = (place) => {
  if (!place || typeof place !== 'object' || Array.isArray(place)) return null
  const name = text(place.name)
  const { latitude, longitude } = place
  if (!name || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null
  return { name, latitude: round(latitude), longitude: round(longitude) }
}

const LANGUAGES = { en: 'en', fr: 'fr', de: 'de', it: 'it', es: 'es', cn: 'zh', ja: 'ja', ko: 'ko', pt: 'pt', nl: 'nl' }

class Weather {
  // onChange(state): the weather, or whether it's known, changed. fetch,
  // now, timers and base are for tests.
  constructor ({ fetch = globalThis.fetch, onChange = () => {}, log = () => {}, now = () => Date.now(), timers = { setTimeout, clearTimeout }, base = BASE } = {}) {
    this.fetch = fetch
    this.onChange = onChange
    this.log = log
    this.now = now
    this.timers = timers
    this.base = base
    this.place = null
    this.condition = null // "rain", "snow" or "dry"; null while unknown
    this.checkedAt = null
    this.timer = null
    this.generation = 0
    this.reported = JSON.stringify(this.state()) // what onChange last said
  }

  // Tell onChange if the state isn't what it last heard: a new answer, or
  // the last one going stale.
  report () {
    const now = JSON.stringify(this.state())
    if (now === this.reported) return
    this.reported = now
    this.onChange(this.state())
  }

  // { place, condition, checkedAt }: condition is null while it isn't known
  // (off, not checked yet, offline, or too old).
  state () {
    const fresh = this.checkedAt !== null && this.now() - this.checkedAt < STALE_MS
    return { place: this.place, condition: fresh ? this.condition : null, checkedAt: fresh ? this.checkedAt : null }
  }

  // Check a place's weather now and then every hour; null stops. Returns
  // once the first check is done.
  async watch (place) {
    const next = checkPlace(place)
    const same = next && this.place && next.latitude === this.place.latitude && next.longitude === this.place.longitude
    if (same) {
      this.place = next // the name may differ
      return
    }
    this.timers.clearTimeout(this.timer)
    this.timer = null
    this.generation++
    this.place = next
    this.condition = null
    this.checkedAt = null
    this.report()
    if (next) await this.check()
  }

  // After the computer wakes: check now if the last check is an hour old.
  wake () {
    this.report() // it may have gone stale while asleep
    if (this.place && (this.checkedAt === null || this.now() - this.checkedAt >= CHECK_EVERY_MS)) this.check()
  }

  async check () {
    const generation = this.generation
    const place = this.place
    this.timers.clearTimeout(this.timer)
    this.timer = this.timers.setTimeout(() => this.check(), CHECK_EVERY_MS)
    try {
      const url = `${this.base.forecast}?latitude=${place.latitude}&longitude=${place.longitude}&current=weather_code`
      const answer = await this.get(url)
      const code = answer && answer.current && answer.current.weather_code
      if (!KNOWN_CODES.has(code)) throw new Error(`unexpected weather code ${JSON.stringify(code)}`)
      if (generation !== this.generation) return // the place changed meanwhile
      this.condition = conditionOf(code)
      this.checkedAt = this.now()
    } catch (err) {
      if (generation !== this.generation) return
      this.log(`weather: ${err.message}`)
    }
    this.report()
  }

  // Places matching a town's name, for choosing one: up to five of
  // { name, latitude, longitude }, the name with its region and country.
  // Throws when the search couldn't be made.
  async search (query, language = 'en') {
    const name = text(query)
    if (name.length < 2) return []
    const lang = LANGUAGES[language] || 'en'
    const url = `${this.base.search}?name=${encodeURIComponent(name)}&count=${MAX_RESULTS}&language=${lang}&format=json`
    const answer = await this.get(url)
    const results = answer && Array.isArray(answer.results) ? answer.results : []
    const places = []
    for (const r of results.slice(0, MAX_RESULTS)) {
      if (!r || typeof r !== 'object') continue
      const label = [text(r.name), text(r.admin1), text(r.country)].filter((part, i, all) => part && all.indexOf(part) === i).join(', ')
      const place = checkPlace({ name: label, latitude: r.latitude, longitude: r.longitude })
      if (place && text(r.name)) places.push(place)
    }
    return places
  }

  async get (url) {
    const res = await this.fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const size = Number(res.headers.get('content-length'))
    if (size > MAX_RESPONSE_BYTES) throw new Error('response too large')
    // Read it a piece at a time, and stop past the limit: an answer that
    // doesn't give its size can't fill the memory.
    const reader = res.body.getReader()
    const pieces = []
    let bytes = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > MAX_RESPONSE_BYTES) {
        reader.cancel().catch(() => {})
        throw new Error('response too large')
      }
      pieces.push(value)
    }
    return JSON.parse(Buffer.concat(pieces).toString('utf8'))
  }

  stop () {
    this.timers.clearTimeout(this.timer)
    this.timer = null
  }
}

module.exports = { Weather, checkPlace, conditionOf, BASE, CHECK_EVERY_MS, STALE_MS }
