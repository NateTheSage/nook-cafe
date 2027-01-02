'use strict'

// A stand-in for the music servers, on 127.0.0.1. Every track URL the app
// can ask for (under /nook/ or /acmusicext/static/) is answered with the
// app's own chime, a real Ogg file the player can decode. Tests never touch
// mn6's or anyone else's server.
//
// It also stands in for GitHub's latest-release API at /github/releases/latest,
// answering with state.release (404 when null), and for Open-Meteo's place
// search and current weather at /weather/search and /weather/forecast,
// answering with state.places and state.weatherCode (500 when null).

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
    down: new Set(), // music servers ("nook", "acmusicext") answering every track with 503
    delayMs: 0, // wait this long before answering each track
    release: null, // e.g. { tag_name: 'v2.1.0' } for the update check
    places: [{ name: 'Portland', latitude: 45.52345, longitude: -122.67621, admin1: 'Oregon', country: 'United States' },
      { name: 'Portland', latitude: 43.66147, longitude: -70.25533, admin1: 'Maine', country: 'United States' }],
    weatherCode: 0, // Open-Meteo's WMO code: 0 clear, 61 rain, 71 snow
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
    if (urlPath.startsWith('/weather/search?')) {
      if (!state.places) return res.writeHead(500).end(JSON.stringify({ error: true, reason: 'test' }))
      return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(state.places.length ? { results: state.places } : {}))
    }
    if (urlPath.startsWith('/weather/forecast?')) {
      if (state.weatherCode === null) return res.writeHead(500).end(JSON.stringify({ error: true, reason: 'test' }))
      return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ current: { time: '2026-12-27T12:00', interval: 900, weather_code: state.weatherCode } }))
    }
    if (urlPath === '/github/releases/latest') {
      if (!state.release) return res.writeHead(404).end()
      return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(state.release))
    }
    if (state.down.has(urlPath.split('/')[1])) return res.writeHead(503).end()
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
    weatherAsks: () => state.requests.filter(r => r.path.startsWith('/weather/')).map(r => r.path),
    updateChecks: () => state.requests.filter(r => r.path === '/github/releases/latest').length,
    // Paths requested with GET, e.g. "/nook/new-leaf/3pm.ogg".
    fetched: () => state.requests.filter(r => r.method === 'GET').map(r => r.path),
    close: () => new Promise(resolve => {
      server.closeAllConnections()
      server.close(resolve)
    })
  }
}

module.exports = { startMusicServer, FIXTURE }
