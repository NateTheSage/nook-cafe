'use strict'

// A stand-in for the music servers, on 127.0.0.1. Every track URL the app
// can ask for (under /nook/ or /acmusicext/static/) is answered with the
// app's own chime, a real Ogg file the player can decode. Tests never touch
// mn6's or anyone else's server.

const fs = require('fs')
const http = require('http')
const path = require('path')

const FIXTURE = fs.readFileSync(path.join(__dirname, '..', '..', 'app', 'hidden', 'chime.ogg'))
const LAST_MODIFIED = 'Wed, 01 Jan 2025 00:00:00 GMT'
const TRACK_PATH = /^\/(nook|acmusicext\/static)\/[^?#]+\.ogg$/

const startMusicServer = async () => {
  const state = {
    requests: [], // { method, path }
    offline: false, // drop every connection
    missing: new Set(), // decoded paths answered with 404
    delayMs: 0, // wait this long before answering each track
    body: FIXTURE
  }

  const server = http.createServer((req, res) => {
    if (state.delayMs) setTimeout(() => answer(req, res), state.delayMs)
    else answer(req, res)
  })

  const answer = (req, res) => {
    const urlPath = decodeURIComponent(req.url)
    state.requests.push({ method: req.method, path: urlPath })
    if (state.offline) return req.socket.destroy()
    if (!TRACK_PATH.test(urlPath) || state.missing.has(urlPath)) {
      res.writeHead(404).end()
      return
    }
    res.writeHead(200, {
      'Content-Type': 'audio/ogg',
      'Content-Length': state.body.length,
      'Last-Modified': LAST_MODIFIED
    })
    res.end(req.method === 'HEAD' ? undefined : state.body)
  }

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const url = `http://127.0.0.1:${server.address().port}`

  return {
    url,
    state,
    // Paths requested with GET, e.g. "/nook/new-leaf/3pm.ogg".
    fetched: () => state.requests.filter(r => r.method === 'GET').map(r => r.path),
    close: () => new Promise(resolve => {
      server.closeAllConnections()
      server.close(resolve)
    })
  }
}

module.exports = { startMusicServer, FIXTURE }
