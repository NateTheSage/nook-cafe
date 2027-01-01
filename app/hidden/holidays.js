'use strict'

// Holiday mode: the special days, and the K.K. song each one plays. Worked
// out from the computer's date alone; nothing comes from the network. Used
// by the player page, and by the main process and unit tests through
// module.exports.
//
// Neither music source has the games' own holiday music, so each day plays a
// fitting K.K. song instead. A day can add its own music later with a track
// of its own.

;(() => {
  // id: how settings and tests name it; name: how the tray and the media
  // controls show it (in English, like the games' names there).
  const DAYS = {
    birthday: { name: 'your birthday', song: 'K.K. Birthday' },
    newYear: { name: "New Year's Day", song: 'K.K. Parade' },
    valentines: { name: "Valentine's Day", song: 'K.K. Love Song' },
    blossoms: { name: 'cherry blossom season', song: 'Spring Blossoms' }
  }

  // The fixed days, by month (1 to 12) and day. Cherry blossom season starts
  // when it does in Seasons (app/hidden/seasons.js): April in the north,
  // October in the south.
  const FIXED = [
    { id: 'newYear', month: 1, day: 1 },
    { id: 'valentines', month: 2, day: 14 },
    { id: 'blossoms', month: 4, day: 1, hemisphere: 'north' },
    { id: 'blossoms', month: 10, day: 1, hemisphere: 'south' }
  ]

  const SONGS = [...new Set(Object.values(DAYS).map(d => d.song))]

  const isLeapYear = (year) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
  const daysIn = (month) => [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]

  // A birthday is { month, day }, or null when it isn't set. 29 February is
  // allowed, and falls on the 28th in other years.
  const checkBirthday = (v) => {
    if (v === null) return null
    if (!v || typeof v !== 'object') return undefined
    const { month, day } = v
    if (!Number.isInteger(month) || month < 1 || month > 12) return undefined
    if (!Number.isInteger(day) || day < 1 || day > daysIn(month)) return undefined
    return { month, day }
  }

  const isBirthday = (birthday, date) => {
    if (!birthday) return false
    const month = date.getMonth() + 1
    const day = date.getDate()
    if (birthday.month === 2 && birthday.day === 29 && !isLeapYear(date.getFullYear())) {
      return month === 2 && day === 28
    }
    return birthday.month === month && birthday.day === day
  }

  // The special day on this date by the computer's clock, as { id, name,
  // song }, or null. A birthday wins over a holiday on the same day.
  const dayFor = (date, { hemisphere = 'north', birthday = null } = {}) => {
    if (isBirthday(birthday, date)) return { id: 'birthday', ...DAYS.birthday }
    const month = date.getMonth() + 1
    const day = date.getDate()
    const found = FIXED.find(f => f.month === month && f.day === day &&
      (!f.hemisphere || f.hemisphere === hemisphere))
    return found ? { id: found.id, ...DAYS[found.id] } : null
  }

  // The next special day after this date, as dayFor gives it with its
  // date, or null (none in a year: not possible while the fixed days are
  // there, but a table could change).
  const nextDay = (date, opts) => {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12)
    for (let i = 0; i < 366; i++) {
      d.setDate(d.getDate() + 1)
      const found = dayFor(d, opts)
      if (found) return { ...found, date: new Date(d) }
    }
    return null
  }

  // When the day's song plays: "hourly" once as each hour starts, "evening"
  // once from 8pm, "allday" in place of the hourly music.
  const PLAY_MODES = ['hourly', 'evening', 'allday']
  const EVENING = 20

  const api = { DAYS, SONGS, PLAY_MODES, EVENING, checkBirthday, dayFor, nextDay }
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else window.NookHolidays = api
})()
