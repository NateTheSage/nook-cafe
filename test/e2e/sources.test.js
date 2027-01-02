'use strict'

/* global playingGame */ // the player page's own variable, read in evaluate()

// A music server that stops answering: the window says so and the other one
// fills in, and it says so again when the server is back.

const test = require('node:test')
const assert = require('node:assert')
const { startMusicServer } = require('../helpers/music-server')
const h = require('../helpers/app')

test('a music server that is down: the other fills in, and the window says so', async (t) => {
  const server = await startMusicServer()
  // mn6's server refuses everything from the start; it's checked again
  // every second and a half rather than every ten minutes.
  server.state.down.add('nook')
  const run = await h.launch({ server, env: { NOOK_TEST_RECHECK_MS: '1500' } })
  t.after(async () => { await run.app.close().catch(() => {}); await server.close(); h.removeHome(run.home) })

  // The hour plays from the other server.
  await h.waitFor(() => run.player.evaluate(() => playingGame === 'new-leaf'), { message: 'New Leaf plays' })
  await h.waitFor(() => server.state.requests.some(r => r.path.startsWith('/acmusicext/static/new-leaf/')), { message: 'from the AC Music Extension\'s server' })

  await h.openSettings(run.ui)
  await h.waitFor(() => run.ui.textContent('#sourceStatus').then(text =>
    text === "Nook's music server isn't answering, so the AC Music Extension's server is filling in."), { message: 'the settings say mn6\'s server is down' })

  // Back: the check finds it, the line goes, and a notice says so.
  server.state.down.delete('nook')
  await h.waitFor(() => run.ui.textContent('#sourceStatus').then(text => text === ''), { message: 'the line goes when it is back' })
  assert.strictEqual(await run.ui.textContent('.error div'), "Nook's music server is answering again.")
  assert.deepStrictEqual(run.pageErrors, [])
})
