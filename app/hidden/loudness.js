'use strict'

// How loud a track sounds, in LUFS (ITU-R BS.1770 / EBU R128 integrated
// loudness: K-weighting, 400 ms blocks, absolute and relative gates). The
// player uses it to even out the music, since the games' music is mastered
// at very different levels (New Horizons is ten LU quieter than New Leaf and
// K.K.), and to play the hourly chime about as loud as the music around it.

;(() => {
  // A biquad filter over one channel; returns the filtered copy.
  const biquad = (input, [b0, b1, b2, a0, a1, a2]) => {
    const out = new Float32Array(input.length)
    const n0 = b0 / a0; const n1 = b1 / a0; const n2 = b2 / a0
    const d1 = a1 / a0; const d2 = a2 / a0
    let x1 = 0; let x2 = 0; let y1 = 0; let y2 = 0
    for (let i = 0; i < input.length; i++) {
      const x = input[i]
      const y = n0 * x + n1 * x1 + n2 * x2 - d1 * y1 - d2 * y2
      out[i] = y
      x2 = x1; x1 = x; y2 = y1; y1 = y
    }
    return out
  }

  // The K-weighting filters, designed for any sample rate.
  const highShelf = (rate) => {
    const A = Math.pow(10, 4 / 40) // +4 dB
    const w0 = 2 * Math.PI * 1500 / rate
    const alpha = Math.sin(w0) / (2 * Math.SQRT1_2)
    const cos = Math.cos(w0)
    const s = 2 * Math.sqrt(A) * alpha
    return [
      A * ((A + 1) + (A - 1) * cos + s),
      -2 * A * ((A - 1) + (A + 1) * cos),
      A * ((A + 1) + (A - 1) * cos - s),
      (A + 1) - (A - 1) * cos + s,
      2 * ((A - 1) - (A + 1) * cos),
      (A + 1) - (A - 1) * cos - s
    ]
  }
  const highPass = (rate) => {
    const w0 = 2 * Math.PI * 38 / rate
    const alpha = Math.sin(w0) / (2 * 0.5)
    const cos = Math.cos(w0)
    return [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2, 1 + alpha, -2 * cos, 1 - alpha]
  }

  // channels: an array of Float32Arrays (one per channel), all the same
  // length. Returns the integrated loudness in LUFS, or null for silence or
  // audio shorter than one block.
  const integratedLoudness = (channels, rate) => {
    const weighted = channels.map(c => biquad(biquad(c, highShelf(rate)), highPass(rate)))
    const block = Math.round(0.4 * rate)
    const step = Math.round(0.1 * rate) // 75% overlap
    const length = weighted[0].length
    if (length < block) return null

    // Running sums of squares make every block O(1).
    const sums = weighted.map(c => {
      const sum = new Float64Array(c.length + 1)
      for (let i = 0; i < c.length; i++) sum[i + 1] = sum[i] + c[i] * c[i]
      return sum
    })
    const powers = []
    for (let start = 0; start + block <= length; start += step) {
      let power = 0
      for (const sum of sums) power += (sum[start + block] - sum[start]) / block
      powers.push(power)
    }

    const lufs = (power) => -0.691 + 10 * Math.log10(power)
    const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length
    const loud = powers.filter(p => p > 0 && lufs(p) > -70) // absolute gate
    if (!loud.length) return null
    const relative = lufs(mean(loud)) - 10
    const gated = loud.filter(p => lufs(p) > relative)
    return lufs(mean(gated))
  }

  // An AudioBuffer's loudness as played, from up to its first two minutes
  // (plenty to judge a loop, and quick). Mono plays on both speakers, so it
  // counts as two channels.
  const ofBuffer = (buffer) => {
    const length = Math.min(buffer.length, buffer.sampleRate * 120)
    const channels = []
    for (let c = 0; c < Math.min(buffer.numberOfChannels, 2); c++) {
      channels.push(buffer.getChannelData(c).subarray(0, length))
    }
    if (channels.length === 1) channels.push(channels[0])
    return integratedLoudness(channels, buffer.sampleRate)
  }

  // The loudest sample in a buffer, over its whole length and every channel,
  // in dB below full scale (0 is full scale). -Infinity for silence.
  const peakOf = (buffer) => {
    let peak = 0
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const data = buffer.getChannelData(c)
      for (let i = 0; i < data.length; i++) {
        const v = Math.abs(data[i])
        if (v > peak) peak = v
      }
    }
    return 20 * Math.log10(peak)
  }

  // Evening out the music: every hourly track and K.K. song is turned up or
  // down to about the same loudness, TARGET_LUFS, before the volume slider.
  // Turning up stops 1 dB short of the track's loudest sample, so it never
  // clips. Returns the change in dB, 0 without a measurement.
  const TARGET_LUFS = -20
  const HEADROOM_DB = 1
  const evenOut = (lufs, peakDb) => {
    if (lufs === null || !Number.isFinite(lufs) || !Number.isFinite(peakDb)) return 0
    return Math.min(TARGET_LUFS - lufs, -HEADROOM_DB - peakDb)
  }

  const api = { integratedLoudness, ofBuffer, peakOf, evenOut, TARGET_LUFS }
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else window.NookLoudness = api
})()
