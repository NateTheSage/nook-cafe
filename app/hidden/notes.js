'use strict'

// The hourly chime tune and the tune editor's preview beep, on the player's
// AudioContext. These replace Wad.js, of which only this much was used, and
// keep its behavior:
//
// - Chime: each note plays its own slice of chime.ogg (4 s per note) and rings
//   out, overlapping the next. Volume changes and stop() apply to the most
//   recent note only, as they did with Wad.
// - Beep: a triangle wave at 5% volume (Wad's 0.5 volume x 0.1 sustain) that
//   holds until stopped, then fades out over 0.2 s.

window.NookNotes = (() => {
  const SILENT = 0.0001 // exponential-free ramps can't start from exactly 0

  // Equal temperament, A4 = 440 Hz. "G4", "C5", "A#3"...
  const frequency = (note) => {
    const m = /^([A-G])(#|b)?(-?\d)$/.exec(note)
    if (!m) throw new Error(`Unknown note ${note}`)
    const semitone = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0)
    const midi = (Number(m[3]) + 1) * 12 + semitone
    return 440 * Math.pow(2, (midi - 69) / 12)
  }

  // sprites: { name: [startSeconds, endSeconds] }. Returns an object with a
  // play() for each sprite, plus setVolume(v) and stop().
  // output: where the notes go (the player's master volume, for mute).
  const chimeKit = (context, buffer, sprites, volume, output = context.destination) => {
    let latest = null // { source, gain }
    const kit = {
      setVolume (v) {
        volume = v
        if (latest) latest.gain.gain.setValueAtTime(v, context.currentTime)
      },
      stop () {
        if (!latest) return
        const { source, gain } = latest
        const now = context.currentTime
        gain.gain.cancelScheduledValues(now)
        gain.gain.setValueAtTime(SILENT, now)
        try { source.stop(now) } catch (err) {}
      }
    }
    for (const [name, [start, end]] of Object.entries(sprites)) {
      kit[name] = {
        play () {
          if (!buffer) return
          const source = context.createBufferSource()
          const gain = context.createGain()
          source.buffer = buffer
          gain.gain.value = volume
          source.connect(gain).connect(output)
          source.start(context.currentTime, start, end - start)
          latest = { source, gain }
          source.onended = () => {
            source.disconnect()
            gain.disconnect()
            if (latest && latest.source === source) latest = null
          }
        }
      }
    }
    return kit
  }

  const beepVoice = (context, { volume = 0.05, release = 0.2, output = context.destination } = {}) => {
    let latest = null
    return {
      play ({ pitch }) {
        const osc = context.createOscillator()
        const gain = context.createGain()
        osc.type = 'triangle'
        osc.frequency.value = frequency(pitch)
        gain.gain.value = volume
        osc.connect(gain).connect(output)
        osc.start()
        latest = { osc, gain }
        osc.onended = () => { osc.disconnect(); gain.disconnect() }
      },
      stop () {
        if (!latest) return
        const { osc, gain } = latest
        latest = null
        const now = context.currentTime
        gain.gain.cancelScheduledValues(now)
        gain.gain.setValueAtTime(gain.gain.value, now)
        gain.gain.linearRampToValueAtTime(SILENT, now + release)
        osc.stop(now + release)
      }
    }
  }

  return { chimeKit, beepVoice, frequency }
})()
