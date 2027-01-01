'use strict'

// The user's settings: what each one is called, how it's stored, its default
// and which values it accepts. The main process owns them (index.js): the
// pages ask it for them and send it changes, and it checks every change here
// before saving it and telling both pages.
//
// Each is stored as its own small file, { <field>: <value> }, with the names
// earlier versions used, so existing settings carry over. A stored value that
// isn't valid (an older format, a damaged file) reads as the default and is
// left on disk until the setting is changed.

const sources = require('./sources')
const seasons = require('../../app/hidden/seasons.js')
const holidays = require('../../app/hidden/holidays.js')
const { checkPlace } = require('./weather')

const GAMES = [...sources.GAMES, 'kk-slider-desktop', 'random']
// app/main/i18n/languages.json lists the languages; English is the fallback.
const LANGUAGES = require('../../app/main/i18n/languages.json').map(l => l.code)
// "system" follows the desktop: The Perch ("cafe") in light mode, Night Owl
// ("night") in dark mode. "classic" is the purple Nook Desktop look.
const LOOKS = ['system', 'cafe', 'night', 'classic']
const TUNE_NOTES = ['zZz', '-', 'G0', 'A1', 'B1', 'C1', 'D1', 'E1', 'F1', 'G1', 'A2', 'B2', 'C2', 'D2', 'E2', '?']
const TUNE_LENGTH = 16
const FADE_SECONDS = [0.5, 1, 1.5, 2, 3, 5]
const SEASON_MODES = ['off', 'date', 'live']
const DEFAULT_TUNE = ['G1', 'E2', '-', 'G1', 'F1', 'D2', '-', 'B2', 'C2', 'zZz', '?', 'zZz', 'C1', '-', 'zZz', 'zZz']

// Each check returns the value to store, or undefined to refuse it.
const bool = (v) => typeof v === 'boolean' ? v : undefined
const oneOf = (list) => (v) => list.includes(v) ? v : undefined
const volume = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100 ? Math.round(v) : undefined
const tune = (v) => Array.isArray(v) && v.length === TUNE_LENGTH && v.every(n => TUNE_NOTES.includes(n)) ? [...v] : undefined
const hourOf = (v) => Number.isInteger(v) && v >= 0 && v <= 23
// Hours from one to another by the clock; see app/hidden/schedule.js.
const hours = (v) => v && typeof v === 'object' && hourOf(v.start) && hourOf(v.end)
  ? { start: v.start, end: v.end }
  : undefined
// K.K.'s concerts: the days they start on (0 Sunday to 6 Saturday, at least
// one) and their hours.
const concert = (v) => {
  const range = hours(v)
  if (!range || !Array.isArray(v.days) || !v.days.length) return undefined
  if (!v.days.every(d => Number.isInteger(d) && d >= 0 && d <= 6)) return undefined
  return { days: [...new Set(v.days)].sort(), ...range }
}
// Only songs Nook Café knows, each once. An empty list plays them all.
const songs = (v, { kkSongs }) => Array.isArray(v) && v.every(s => typeof s === 'string')
  ? kkSongs.filter(s => v.includes(s))
  : undefined

const PREFERENCES = {
  soundVol: { field: 'volume', fallback: 50, check: volume },
  rainVol: { field: 'volume', fallback: 50, check: volume },
  game: { field: 'game', fallback: 'new-leaf', check: oneOf(GAMES) },
  grandFather: { field: 'enabled', fallback: false, check: bool },
  gameRain: { field: 'enabled', fallback: false, check: bool },
  peacefulRain: { field: 'enabled', fallback: false, check: bool },
  tuneEnabled: { field: 'tuneEnabled', fallback: true, check: bool },
  tune: { field: 'tune', fallback: DEFAULT_TUNE, check: tune },
  kkEnabled: { field: 'songs', fallback: ({ kkSongs }) => kkSongs, check: songs },
  // K.K.'s concerts: on or off (still stored under its first name), and when
  // they are, by default Saturday from 8pm to midnight.
  kkSaturday: { field: 'enabled', fallback: false, check: bool },
  concert: { field: 'concert', fallback: { days: [6], start: 20, end: 0 }, check: concert },
  // No town tune between these hours.
  quietHours: { field: 'enabled', fallback: false, check: bool },
  quietRange: { field: 'hours', fallback: { start: 22, end: 8 }, check: hours },
  openOnStartup: { field: 'enabled', fallback: false, check: bool },
  closeToBackground: { field: 'enabled', fallback: true, check: bool },
  paused: { field: 'paused', fallback: false, check: bool },
  muted: { field: 'muted', fallback: false, check: bool },
  // Fade the sound out and in over a moment, rather than at once.
  fadePause: { field: 'enabled', fallback: false, check: bool },
  fadeMute: { field: 'enabled', fallback: false, check: bool },
  fadeSeconds: { field: 'seconds', fallback: 1.5, check: oneOf(FADE_SECONDS) },
  lang: { field: 'lang', fallback: 'en', check: oneOf(LANGUAGES) },
  look: { field: 'look', fallback: 'system', check: oneOf(LOOKS) },
  musicSource: { field: 'source', fallback: sources.DEFAULT_SOURCE, check: oneOf(Object.keys(sources.SOURCES)) },
  // Seasons (app/hidden/seasons.js): "off" plays the version chosen; "date"
  // picks each game's snowy or cherry blossom version by the calendar;
  // "live" also plays the rainy or snowy one when the weather where you are
  // says so (src/main/weather.js).
  seasons: { field: 'mode', fallback: 'off', check: oneOf(SEASON_MODES) },
  hemisphere: { field: 'hemisphere', fallback: 'north', check: oneOf(Object.keys(seasons.SEASONS)) },
  // Holiday mode (app/hidden/holidays.js): on special days a fitting K.K.
  // song plays, once each hour, once in the evening or all day. The
  // birthday is { month, day }, or null.
  holidays: { field: 'enabled', fallback: false, check: bool },
  holidayPlay: { field: 'when', fallback: 'hourly', check: oneOf(holidays.PLAY_MODES) },
  birthday: { field: 'birthday', fallback: null, check: holidays.checkBirthday },
  // Where the weather is from: { name, latitude, longitude }, rounded to
  // 0.1°, or null.
  place: { field: 'place', fallback: null, check: (v) => v === null ? null : (checkPlace(v) || undefined) }
}

const NAMES = Object.keys(PREFERENCES)

const fallbackOf = (pref, context) => {
  const value = typeof pref.fallback === 'function' ? pref.fallback(context) : pref.fallback
  return structuredClone(value) // a copy, so a default is never changed in place
}

// The value to store for a change, or undefined if it isn't one we accept.
// context: { kkSongs }.
const check = (name, value, context) => {
  const pref = Object.hasOwn(PREFERENCES, name) && PREFERENCES[name]
  return pref ? pref.check(value, context) : undefined
}

// Every setting, as stored or else its default.
const read = (settings, context) => {
  const values = {}
  for (const name of NAMES) {
    const pref = PREFERENCES[name]
    const stored = check(name, settings.get(name)[pref.field], context)
    values[name] = stored === undefined ? fallbackOf(pref, context) : stored
  }
  return values
}

// Save one (already checked) value in its stored shape.
const write = (settings, name, value) => settings.set(name, { [PREFERENCES[name].field]: value })

// A new install's language: the first of the system's preferred languages
// ("de-DE", "zh-Hans-CN"...) that Nook Café speaks, else English. Chinese
// is "cn" here.
const languageFor = (locales) => {
  for (const locale of Array.isArray(locales) ? locales : []) {
    const base = String(locale).toLowerCase().split(/[-_.@]/)[0]
    const code = base === 'zh' ? 'cn' : base
    if (LANGUAGES.includes(code)) return code
  }
  return 'en'
}

module.exports = { NAMES, GAMES, LANGUAGES, LOOKS, TUNE_NOTES, DEFAULT_TUNE, check, read, write, languageFor }
