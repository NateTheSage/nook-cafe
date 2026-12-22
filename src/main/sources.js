'use strict'

// Where Nook's music comes from.
//
// A "track" is a plain object describing what to play, independent of where
// it is downloaded from:
//   { type: 'hourly', game: 'new-leaf', hour: '3pm' }
//   { type: 'kk', song: 'Agent K.K.' }
//   { type: 'rain', variant: 'rain' | 'game-rain' | 'no-thunder-rain' }
//
// Each source knows which tracks it has, the URL for each, and the name the
// track is cached under. Sources are tried in the user's preferred order and
// the first one that has the track wins.

const acmLoops = require('./acmusicext-loops.json')

const HOURS = [
  '12am', '1am', '2am', '3am', '4am', '5am', '6am', '7am', '8am', '9am', '10am', '11am',
  '12pm', '1pm', '2pm', '3pm', '4pm', '5pm', '6pm', '7pm', '8pm', '9pm', '10pm', '11pm'
]

const GAMES = [
  'population-growing', 'population-growing-snowy', 'population-growing-cherry',
  'population-growing-rainy', 'wild-world', 'wild-world-rainy', 'wild-world-snowy',
  'new-leaf', 'new-leaf-rainy', 'new-leaf-snowy', 'new-horizons', 'new-horizons-rainy',
  'new-horizons-snowy', 'pocket-camp'
]

const RAIN_VARIANTS = ['rain', 'game-rain', 'no-thunder-rain']

const POCKET_CAMP_PERIODS = {
  morning: ['5am', '6am', '7am', '8am'],
  day: ['9am', '10am', '11am', '12pm', '1pm', '2pm', '3pm', '4pm'],
  evening: ['5pm', '6pm'],
  night: ['7pm', '8pm', '9pm', '10pm', '11pm', '12am', '1am', '2am', '3am', '4am']
}

const hourToPocketCamp = (hour) =>
  Object.keys(POCKET_CAMP_PERIODS).find(p => POCKET_CAMP_PERIODS[p].includes(hour)) || 'day'

// The hour labels a game actually has files for.
const hoursForGame = (game) => {
  if (game === 'pocket-camp') return Object.keys(POCKET_CAMP_PERIODS)
  // Population Growing's rainy day is a single tune, only published as 12am.
  if (game === 'population-growing-rainy') return ['12am']
  return HOURS
}

// Collapse a requested hour onto the file that actually exists for that game.
const normalize = (track) => {
  if (track.type !== 'hourly') return track
  if (track.game === 'pocket-camp' && HOURS.includes(track.hour)) {
    return { ...track, hour: hourToPocketCamp(track.hour) }
  }
  if (track.game === 'population-growing-rainy') return { ...track, hour: '12am' }
  return track
}

const isValidTrack = (track, kkSongs) => {
  if (!track || typeof track !== 'object') return false
  if (track.type === 'hourly') {
    return GAMES.includes(track.game) && hoursForGame(track.game).includes(track.hour)
  }
  if (track.type === 'kk') return kkSongs.includes(track.song)
  if (track.type === 'rain') return RAIN_VARIANTS.includes(track.variant)
  return false
}

const hourIndex = (hour) => HOURS.indexOf(hour)

// mn6's CDN, used by every Nook release. Cache keys match what earlier
// versions wrote, so existing offline downloads keep working.
const nook = {
  id: 'nook',
  base: 'https://d17orwheorv96d.cloudfront.net',
  url (track) {
    if (track.type === 'hourly') return `${this.base}/${track.game}/${track.hour}.ogg`
    if (track.type === 'kk') return `${this.base}/kk-slider-desktop/${encodeURIComponent(track.song)}.ogg`
    if (track.type === 'rain') return `${this.base}/rain/${track.variant}.ogg`
    return null
  },
  cacheKey (track) {
    if (track.type === 'hourly') return `${track.game}-${track.hour}`
    if (track.type === 'kk') return `kk-slider-desktop-${track.song}`
    if (track.type === 'rain') return `rain-${track.variant}`
    return null
  },
  loop () { return null }
}

// The Animal Crossing Music browser extension's server (acmusicext.com).
// It has the four main games' hourly music, but no Pocket Camp, rain loops,
// or the Population Growing cherry blossom / rainy day tunes. Its K.K. songs
// use different names and versions, so they are not mapped here.
// Loop points come from the extension's LoopTimes.js (zlib license).
const ACM_GAMES = {
  'population-growing': ['animal-crossing', 'sunny'],
  'population-growing-snowy': ['animal-crossing', 'snowing'],
  'wild-world': ['wild-world', 'sunny'],
  'wild-world-rainy': ['wild-world', 'raining'],
  'wild-world-snowy': ['wild-world', 'snowing'],
  'new-leaf': ['new-leaf', 'sunny'],
  'new-leaf-rainy': ['new-leaf', 'raining'],
  'new-leaf-snowy': ['new-leaf', 'snowing'],
  'new-horizons': ['new-horizons', 'sunny'],
  'new-horizons-rainy': ['new-horizons', 'raining'],
  'new-horizons-snowy': ['new-horizons', 'snowing']
}

const acmusicext = {
  id: 'acmusicext',
  base: 'https://acmusicext.com/static',
  url (track) {
    if (track.type !== 'hourly' || !ACM_GAMES[track.game]) return null
    const [game, weather] = ACM_GAMES[track.game]
    return `${this.base}/${game}/${weather}/${track.hour}.ogg`
  },
  cacheKey (track) {
    if (!this.url(track)) return null
    return `acm-${track.game}-${track.hour}`
  },
  loop (track) {
    if (!this.url(track)) return null
    const [game, weather] = ACM_GAMES[track.game]
    const entry = ((acmLoops[game] || {})[weather] || {})[String(hourIndex(track.hour))]
    if (!entry) return null
    return { start: entry[0], end: entry[1] }
  }
}

const SOURCES = { nook, acmusicext }
const DEFAULT_SOURCE = 'nook'

const sourceOrder = (preferred) => {
  const first = SOURCES[preferred] ? preferred : DEFAULT_SOURCE
  return [SOURCES[first], ...Object.values(SOURCES).filter(s => s.id !== first)]
}

const allHourlyTracks = () =>
  GAMES.flatMap(game => hoursForGame(game).map(hour => ({ type: 'hourly', game, hour })))

const allRainTracks = () => RAIN_VARIANTS.map(variant => ({ type: 'rain', variant }))

// Tests only: serve both sources from a local fake server. index.js allows
// this in an unpackaged app alone, and only a loopback http address.
const useTestServer = (base) => {
  if (!/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(base)) {
    throw new Error('test server must be http://127.0.0.1:<port>')
  }
  nook.base = `${base}/nook`
  acmusicext.base = `${base}/acmusicext/static`
}

module.exports = {
  HOURS,
  GAMES,
  RAIN_VARIANTS,
  SOURCES,
  DEFAULT_SOURCE,
  hoursForGame,
  normalize,
  isValidTrack,
  sourceOrder,
  allHourlyTracks,
  allRainTracks,
  useTestServer
}
