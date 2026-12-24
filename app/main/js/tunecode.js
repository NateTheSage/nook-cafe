'use strict'

// Town tune codes, to share a tune: its 16 notes as 16 hexadecimal digits,
// one per note, in groups of four ("9e19-8d1b-c0f0-5100"). Reading one
// ignores case, spaces and dashes. Used by the main window, and by the unit
// tests through module.exports.

;(() => {
  // The notes in order, as src/main/preferences.js lists them (TUNE_NOTES).
  const NOTES = ['zZz', '-', 'G0', 'A1', 'B1', 'C1', 'D1', 'E1', 'F1', 'G1', 'A2', 'B2', 'C2', 'D2', 'E2', '?']

  // The code for a tune, or null if it isn't 16 known notes.
  const encode = (tune) => {
    if (!Array.isArray(tune) || tune.length !== 16 || !tune.every(n => NOTES.includes(n))) return null
    const digits = tune.map(n => NOTES.indexOf(n).toString(16)).join('')
    return digits.match(/.{4}/g).join('-')
  }

  // The tune in a code, or null if it isn't one.
  const decode = (text) => {
    if (typeof text !== 'string' || text.length > 64) return null
    const digits = text.replace(/[\s-]/g, '').toLowerCase()
    if (!/^[0-9a-f]{16}$/.test(digits)) return null
    return [...digits].map(d => NOTES[parseInt(d, 16)])
  }

  const api = { NOTES, encode, decode }
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else window.NookTuneCode = api
})()
