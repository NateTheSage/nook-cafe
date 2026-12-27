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

;(() => {
  // [month (1-12), day] to [month, day], both days included. A range whose
  // end comes before its start runs over the new year.
  const SEASONS = {
    north: { snowy: [[12, 11], [2, 24]], cherry: [[4, 1], [4, 10]] },
    south: { snowy: [[6, 11], [8, 24]], cherry: [[10, 1], [10, 10]] }
  }

  // The versions each game has, by season (the rainy ones come with live
  // weather, not the calendar).
  const VERSIONS = {
    'population-growing': { snowy: 'population-growing-snowy', cherry: 'population-growing-cherry' },
    'wild-world': { snowy: 'wild-world-snowy' },
    'new-leaf': { snowy: 'new-leaf-snowy' },
    'new-horizons': { snowy: 'new-horizons-snowy' },
    'pocket-camp': {}
  }
  const BASE_GAMES = Object.keys(VERSIONS)

  // The game a version belongs to: "new-leaf-snowy" is New Leaf. Anything
  // else (K.K., Random) is itself.
  const baseOf = (game) => BASE_GAMES.find(base => game === base || game.startsWith(`${base}-`)) || game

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

  // The version of a game to play on a date: its own season's version if it
  // has one, else the game itself.
  const versionFor = (game, date, hemisphere) => {
    const base = baseOf(game)
    const versions = VERSIONS[base]
    if (!versions) return game
    const season = seasonOn(date, hemisphere)
    return (season && versions[season]) || base
  }

  const api = { SEASONS, BASE_GAMES, baseOf, seasonOn, versionFor }
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else window.NookSeasons = api
})()
