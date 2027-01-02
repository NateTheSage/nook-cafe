'use strict'

// Whether each music server is answering, from how the downloads go. The
// library (library.js) reports every attempt here, skips a server that's
// down for new downloads (what's downloaded from it still plays), and checks
// it again now and then.
//
// A server is down after FAILURES_TO_DOWN failures in a row, but only once
// another server has answered since the first of them: when none answer,
// the computer is most likely offline, and nothing is blamed on a server.
// One answer brings a server back.

const FAILURES_TO_DOWN = 2

class SourceHealth {
  constructor ({ ids, now = Date.now, onChange = () => {} }) {
    this.now = now
    this.onChange = onChange
    this.state = new Map(ids.map(id => [id, { failures: 0, failingSince: null, answeredAt: null, down: false }]))
  }

  isDown (id) {
    const s = this.state.get(id)
    return !!(s && s.down)
  }

  // The servers that are down, as ids.
  down () {
    return [...this.state].filter(([, s]) => s.down).map(([id]) => id)
  }

  answered (id) {
    const s = this.state.get(id)
    if (!s) return
    s.answeredAt = this.now()
    s.failures = 0
    s.failingSince = null
    const wasDown = s.down
    s.down = false
    if (wasDown) this.onChange({ id, down: false })
    // Its answer shows the network works: any other server that kept
    // failing is down.
    for (const [other] of this.state) if (other !== id) this.judge(other)
  }

  failed (id) {
    const s = this.state.get(id)
    if (!s) return
    s.failures++
    if (s.failingSince === null) s.failingSince = this.now()
    this.judge(id)
  }

  judge (id) {
    const s = this.state.get(id)
    if (s.down || s.failures < FAILURES_TO_DOWN) return
    const othersAnswered = [...this.state].some(([other, o]) => other !== id && o.answeredAt !== null && o.answeredAt >= s.failingSince)
    if (!othersAnswered) return
    s.down = true
    this.onChange({ id, down: true })
  }
}

module.exports = { SourceHealth, FAILURES_TO_DOWN }
