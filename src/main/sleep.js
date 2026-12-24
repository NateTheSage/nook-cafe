'use strict'

// The sleep timer: pause the music after a while. It runs in the main
// process, so it keeps time with the window closed. Not a setting: it isn't
// saved, and starts off at every launch.

// The lengths offered, in minutes.
const SLEEP_MINUTES = [15, 30, 45, 60, 90, 120]

// How long the music fades out for when the timer ends, in seconds.
const SLEEP_FADE_SECONDS = 10

class SleepTimer {
  // onEnd: the time is up. onChange({ minutes, endsAt }): started, stopped or
  // ended; both are null while it's off. now and timers are for tests.
  constructor ({ onEnd, onChange = () => {}, now = () => Date.now(), timers = { setTimeout, clearTimeout } }) {
    this.onEnd = onEnd
    this.onChange = onChange
    this.now = now
    this.timers = timers
    this.timer = null
    this.minutes = null
    this.endsAt = null
  }

  // Start for one of SLEEP_MINUTES, from now (starting again restarts it).
  // Anything else stops it. Returns the state afterwards.
  set (minutes) {
    this.clear()
    if (SLEEP_MINUTES.includes(minutes)) {
      this.minutes = minutes
      this.endsAt = this.now() + minutes * 60 * 1000
      this.timer = this.timers.setTimeout(() => this.end(), minutes * 60 * 1000)
    }
    this.onChange(this.state())
    return this.state()
  }

  end () {
    this.clear()
    this.onChange(this.state())
    this.onEnd()
  }

  clear () {
    if (this.timer) this.timers.clearTimeout(this.timer)
    this.timer = null
    this.minutes = null
    this.endsAt = null
  }

  state () {
    return { minutes: this.minutes, endsAt: this.endsAt }
  }
}

module.exports = { SleepTimer, SLEEP_MINUTES, SLEEP_FADE_SECONDS }
