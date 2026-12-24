'use strict'

// The desktop's media controls, as Linux sees them: an MPRIS player on the
// session bus, which media widgets and media keys use. Windows and macOS get
// the same Media Session from Chromium.

const test = require('node:test')
const assert = require('node:assert')
const path = require('path')
const { spawnSync } = require('child_process')
const { startMusicServer } = require('../helpers/music-server')
const { findPython } = require('../helpers/tray')
const h = require('../helpers/app')

const SCRIPT = path.join(__dirname, '..', 'helpers', 'mpris.py')

let server
test.before(async () => { server = await startMusicServer() })
test.after(() => server.close())

const mpris = (python, ...args) => {
  const r = spawnSync(python, [SCRIPT, ...args], { encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`mpris.py failed: ${r.stderr}`)
  return args.length ? null : JSON.parse(r.stdout)
}

test('media widgets show the game and hour, and play and pause the music', async (t) => {
  const python = findPython()
  if (!python) return t.skip('needs Python with PyGObject (python3-gi)')
  const run = await h.launch({ server })
  t.after(async () => { await run.app.close().catch(() => {}); h.removeHome(run.home) })

  const player = () => mpris(python).find(p => p.name.startsWith('org.mpris.MediaPlayer2.chromium.'))
  const playing = await h.waitFor(() => { const p = player(); return p && p.status === 'Playing' && /^\d{1,2}(am|pm)$/.test(p.title) && p }, { message: 'an MPRIS player playing the hour' })
  assert.match(playing.title, /^\d{1,2}(am|pm)$/, 'the hour')
  assert.deepStrictEqual(playing.artist, ['New Leaf'], 'the game')
  assert.strictEqual(playing.album, 'Nook Café')
  await h.waitFor(() => player().artUrl, { message: 'cover art' })

  mpris(python, 'PlayPause')
  await h.waitFor(() => run.player.evaluate('paused === true'), { message: 'paused in the player' })
  await h.waitFor(async () => (await run.ui.getAttribute('#pause', 'title')) === 'Play', { message: 'the window shows paused' })
  await h.waitFor(() => player().status === 'Paused', { message: 'MPRIS says paused' })
  assert.strictEqual(player().title, playing.title, 'paused, it still shows what will play on')
  await h.settingSaved(run.data, 'paused', { paused: true })

  mpris(python, 'Play')
  await h.waitFor(() => run.player.evaluate('paused === false'), { message: 'playing again' })
  await h.waitFor(() => player().status === 'Playing', { message: 'MPRIS says playing' })
})
