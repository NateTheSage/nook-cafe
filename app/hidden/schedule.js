'use strict'

// When K.K.'s concerts are on, and when the town tune keeps quiet: hour
// ranges by the computer's clock. Used by the player page, and by the unit
// tests through module.exports.
//
// A range is { start, end } in whole hours, 0 to 23. It runs from the start
// of `start` to the start of `end`; an end at or before the start runs past
// midnight into the next day (22 to 8 is 10pm to 8am). Equal start and end
// would be no time at all, so they mean the whole day.

;(() => {
  const inRange = ({ start, end }, hour) => {
    if (start === end) return true
    return start < end ? hour >= start && hour < end : hour >= start || hour < end
  }

  // A concert starts on one of `days` (0 Sunday to 6 Saturday) at `start`.
  // One that runs past midnight carries on into the next morning, so
  // Saturday 8pm to 1am is still on at 12:30am on Sunday.
  const inConcert = ({ days, start, end }, date) => {
    const hour = date.getHours()
    const day = date.getDay()
    if (start === end) return days.includes(day)
    if (start < end) return days.includes(day) && hour >= start && hour < end
    if (hour >= start) return days.includes(day)
    if (hour < end) return days.includes((day + 6) % 7)
    return false
  }

  const api = { inRange, inConcert }
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else window.NookSchedule = api
})()
