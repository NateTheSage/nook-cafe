'use strict'

// Seasons: which version of a game's music the calendar calls for. Used by
// the player page, by the main process (src/main/preferences.js) and by the
// unit tests, through module.exports.
//
// By the computer's date and the hemisphere chosen:
//   snowy           11 December to 24 February (north), 11 June to 24 August (south)
//   cherry blossom  1 to 10 April (north), 1 to 10 October (south)
// Each game plays the versions it has; the rest of the year, and for a
// season a game has no version of, its normal music.
//
// With live weather (src/main/weather.js), rain plays a game's rainy
// version and falling snow its snowy one; a dry day follows the calendar,
// so the snowy music stays all winter, as the snow does in the games.

;(() => {
  // [month (1-12), day] to [month, day], both days included. A range whose
  // end comes before its start runs over the new year.
  const SEASONS = {
    north: { snowy: [[12, 11], [2, 24]], cherry: [[4, 1], [4, 10]] },
    south: { snowy: [[6, 11], [8, 24]], cherry: [[10, 1], [10, 10]] }
  }

  // The versions each game has (the rainy ones come only with live
  // weather: the calendar can't say when it rains).
  const VERSIONS = {
    'population-growing': { snowy: 'population-growing-snowy', cherry: 'population-growing-cherry', rainy: 'population-growing-rainy' },
    'wild-world': { snowy: 'wild-world-snowy', rainy: 'wild-world-rainy' },
    'new-leaf': { snowy: 'new-leaf-snowy', rainy: 'new-leaf-rainy' },
    'new-horizons': { snowy: 'new-horizons-snowy', rainy: 'new-horizons-rainy' },
    'pocket-camp': {}
  }
  // What the weather calls for: weather.js' "rain" and "snow".
  const WEATHER_VERSIONS = { rain: 'rainy', snow: 'snowy' }
  const BASE_GAMES = Object.keys(VERSIONS)

  // What the tray and the media controls call each game and version, as
  // in the game list ("wild-world" is City Folk's music there too).
  const NAMES = {
    'population-growing': 'Population Growing',
    'wild-world': 'City Folk',
    'new-leaf': 'New Leaf',
    'new-horizons': 'New Horizons',
    'pocket-camp': 'Pocket Camp'
  }
  const VERSION_NAMES = { snowy: 'snowy', cherry: 'cherry blossom', rainy: 'rainy' }

  // The game a version belongs to: "new-leaf-snowy" is New Leaf. Anything
  // else (K.K., Random) is itself.
  const baseOf = (game) => BASE_GAMES.find(base => game === base || game.startsWith(`${base}-`)) || game

  // "new-leaf-snowy" is "New Leaf, snowy"; "new-leaf" is "New Leaf".
  const nameOf = (game) => {
    const base = baseOf(game)
    const name = NAMES[base]
    if (!name) return game
    const version = VERSION_NAMES[game.slice(base.length + 1)]
    return version ? `${name}, ${version}` : name
  }

  const inSpan = ([[m1, d1], [m2, d2]], month, day) => {
    const at = month * 100 + day
    const from = m1 * 100 + d1
    const to = m2 * 100 + d2
    return from <= to ? at >= from && at <= to : at >= from || at <= to
  }

  // "snowy", "cherry", or null for none.
  const seasonOn = (date, hemisphere) => {
    const seasons = SEASONS[hemisphere] || SEASONS.north
    const month = date.getMonth() + 1
    const day = date.getDate()
    return Object.keys(seasons).find(name => inSpan(seasons[name], month, day)) || null
  }

  // The version of a game to play on a date: the weather's version if it's
  // raining or snowing and the game has one, else its season's version if
  // it has one, else the game itself. condition is weather.js' "rain",
  // "snow" or "dry", or null without live weather.
  const versionFor = (game, date, hemisphere, condition = null) => {
    const base = baseOf(game)
    const versions = VERSIONS[base]
    if (!versions) return game
    const weather = versions[WEATHER_VERSIONS[condition]]
    if (weather) return weather
    const season = seasonOn(date, hemisphere)
    return (season && versions[season]) || base
  }

  const api = { SEASONS, BASE_GAMES, baseOf, nameOf, seasonOn, versionFor }
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else window.NookSeasons = api
})()
