'use strict'

// app/hidden/media.js with stand-ins for the browser's Media Session.

const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const path = require('path')
const vm = require('vm')

const load = () => {
  const window = {}
  window.Image = class { get src () { return '' } set src (v) { setTimeout(() => this.onerror()) } } // no cover art here
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../../app/hidden/media.js'), 'utf8'), { window, document: {} })
  return window.NookMedia
}

const fakes = () => {
  const handlers = {}
  const clip = { loop: false, paused: true, play: async () => { clip.paused = false }, pause: () => { clip.paused = true } }
  return {
    handlers,
    audio: clip,
    mediaSession: { metadata: null, playbackState: 'none', setActionHandler: (action, fn) => { handlers[action] = fn } },
    Audio: function (src) { clip.src = src; return clip },
    MediaMetadata: function (init) { return { ...init } }
  }
}

test('playing keeps a silent clip looping; pausing stops it', async () => {
  const f = fakes()
  const media = load().createMediaControls({ ...f, onCommand: () => {} })
  assert.strictEqual(f.audio.src, 'silence.ogg')
  assert.strictEqual(f.audio.loop, true)
  await media.setPlaying(true)
  assert.strictEqual(f.audio.paused, false)
  assert.strictEqual(f.mediaSession.playbackState, 'playing')
  await media.setPlaying(false)
  assert.strictEqual(f.audio.paused, true)
  assert.strictEqual(f.mediaSession.playbackState, 'paused')
})

test('what\'s playing shows as the title and artist, and clears', () => {
  const f = fakes()
  const media = load().createMediaControls({ ...f, onCommand: () => {} })
  media.nowPlaying(['New Leaf', '3pm'])
  assert.deepStrictEqual({ ...f.mediaSession.metadata, artwork: undefined }, { title: '3pm', artist: 'New Leaf', album: 'Nook Café', artwork: undefined })
  media.nowPlaying(['K.K. Slider', 'Bubblegum K.K.'])
  assert.strictEqual(f.mediaSession.metadata.title, 'Bubblegum K.K.')
  media.nowPlaying([])
  assert.strictEqual(f.mediaSession.metadata, null)
})

test('the desktop\'s play, pause and stop become play and pause', () => {
  const f = fakes()
  const commands = []
  load().createMediaControls({ ...f, onCommand: (c) => commands.push(c) })
  f.handlers.play()
  f.handlers.pause()
  f.handlers.stop()
  assert.deepStrictEqual(commands, ['play', 'pause', 'pause'])
})

test('without a Media Session, nothing happens and nothing breaks', async () => {
  const media = load().createMediaControls({ onCommand: () => {} })
  media.nowPlaying(['New Leaf', '3pm'])
  await media.setPlaying(true)
})

test('a pause that arrives while the clip is starting wins', async () => {
  const f = fakes()
  let release
  f.audio.play = () => new Promise(resolve => { release = () => { f.audio.paused = false; resolve() } })
  const media = load().createMediaControls({ ...f, onCommand: () => {} })
  const starting = media.setPlaying(true)
  media.setPlaying(false)
  release()
  await starting
  assert.strictEqual(f.audio.paused, true)
})
