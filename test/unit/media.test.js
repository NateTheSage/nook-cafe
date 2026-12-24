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
  const clips = []
  return {
    handlers,
    clips,
    mediaSession: { metadata: null, playbackState: 'none', setActionHandler: (action, fn) => { if (fn) handlers[action] = fn; else delete handlers[action] } },
    Audio: function (src) {
      const clip = { src, loop: false, paused: true, play: async () => { clip.paused = false }, pause: () => { clip.paused = true } }
      clips.push(clip)
      return clip
    },
    MediaMetadata: function (init) { return { ...init } }
  }
}

// Two, so Chromium shows no timeline (one clip's would go round and round).
test('playing keeps two silent clips looping; pausing stops them', async () => {
  const f = fakes()
  const media = load().createMediaControls({ ...f, onCommand: () => {} })
  assert.strictEqual(f.clips.length, 2)
  assert.ok(f.clips.every(c => c.src === 'silence.ogg' && c.loop))
  await media.setPlaying(true)
  assert.ok(f.clips.every(c => !c.paused))
  assert.strictEqual(f.mediaSession.playbackState, 'playing')
  await media.setPlaying(false)
  assert.ok(f.clips.every(c => c.paused))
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
  const media = load().createMediaControls({ ...f, onCommand: () => {} })
  const started = new Promise(resolve => { release = () => { for (const c of f.clips) c.paused = false; resolve() } })
  for (const clip of f.clips) clip.play = () => started
  const starting = media.setPlaying(true)
  media.setPlaying(false)
  release()
  await starting
  assert.ok(f.clips.every(c => c.paused))
})

test('next and previous track are offered only while skipping is on', () => {
  const f = fakes()
  const commands = []
  const media = load().createMediaControls({ ...f, onCommand: (c) => commands.push(c) })
  assert.strictEqual(f.handlers.nexttrack, undefined, 'off at first: the buttons are greyed out')
  media.setSkip(true)
  f.handlers.nexttrack()
  f.handlers.previoustrack()
  assert.deepStrictEqual(commands, ['next', 'previous'])
  media.setSkip(false)
  assert.strictEqual(f.handlers.nexttrack, undefined)
  assert.strictEqual(f.handlers.previoustrack, undefined)
})
