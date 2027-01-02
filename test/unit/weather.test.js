'use strict'

const test = require('node:test')
const assert = require('node:assert')
const { Weather, conditionOf, CHECK_EVERY_MS, STALE_MS } = require('../../src/main/weather')
const { versionFor } = require('../../app/hidden/seasons.js')

// A fake network: answers by URL, and remembers what was asked.
const network = (answer) => {
  const asked = []
  const fetch = async (url) => {
    asked.push(url)
    const res = answer(url)
    if (res instanceof Error) throw res
    const body = typeof res.body === 'string' ? res.body : JSON.stringify(res.body)
    // A real Response, without a size, as a streamed answer comes.
    return new Response(body, { status: res.status || 200 })
  }
  return { fetch, asked }
}

// A clock and timers the test moves by hand.
const clock = () => {
  let time = Date.UTC(2026, 11, 27, 12)
  let timers = []
  return {
    now: () => time,
    timers: {
      setTimeout: (fn, ms) => { const t = { fn, at: time + ms }; timers.push(t); return t },
      clearTimeout: (t) => { timers = timers.filter(x => x !== t) }
    },
    pending: () => timers.length,
    advance: async (ms) => {
      time += ms
      const due = timers.filter(t => t.at <= time)
      timers = timers.filter(t => t.at > time)
      for (const t of due) await t.fn()
      await new Promise(resolve => setImmediate(resolve))
    }
  }
}

const portland = { name: 'Portland, Oregon, United States', latitude: 45.5, longitude: -122.7 }
const base = { search: 'https://geo.test/v1/search', forecast: 'https://wx.test/v1/forecast' }
const current = (code) => ({ body: { latitude: 45.5, longitude: -122.7, current: { time: '2026-12-27T12:00', interval: 900, weather_code: code } } })

test('weather codes: drizzle, rain, freezing rain, showers and storms are rain; snowfall and snow showers are snow', () => {
  for (const code of [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 97, 99]) assert.strictEqual(conditionOf(code), 'rain', code)
  for (const code of [71, 73, 75, 77, 85, 86]) assert.strictEqual(conditionOf(code), 'snow', code)
  for (const code of [0, 1, 2, 3, 45, 48]) assert.strictEqual(conditionOf(code), 'dry', code)
})

test('rain and falling snow pick the game\'s version; a dry day follows the calendar', () => {
  const summer = new Date(2026, 6, 1)
  const winter = new Date(2026, 0, 15)
  assert.strictEqual(versionFor('new-leaf', summer, 'north', 'rain'), 'new-leaf-rainy')
  assert.strictEqual(versionFor('new-leaf', summer, 'north', 'snow'), 'new-leaf-snowy')
  assert.strictEqual(versionFor('new-leaf', summer, 'north', 'dry'), 'new-leaf')
  assert.strictEqual(versionFor('new-leaf', winter, 'north', 'dry'), 'new-leaf-snowy', 'snow on the ground all winter')
  assert.strictEqual(versionFor('new-leaf', winter, 'north', 'rain'), 'new-leaf-rainy', 'rain in winter')
  assert.strictEqual(versionFor('population-growing', summer, 'north', 'rain'), 'population-growing-rainy')
  assert.strictEqual(versionFor('pocket-camp', summer, 'north', 'rain'), 'pocket-camp', 'no versions')
  assert.strictEqual(versionFor('new-leaf', summer, 'north', null), 'new-leaf', 'unknown: the calendar')
})

test('only the rounded coordinates go out, once an hour, and only while watching', async () => {
  const c = clock()
  let code = 61
  const net = network(() => current(code))
  const changes = []
  const weather = new Weather({ fetch: net.fetch, base, now: c.now, timers: c.timers, onChange: (s) => changes.push(s.condition) })
  await weather.watch({ name: 'Portland', latitude: 45.52345, longitude: -122.67621 })
  assert.deepStrictEqual(net.asked, ['https://wx.test/v1/forecast?latitude=45.5&longitude=-122.7&current=weather_code'])
  assert.strictEqual(weather.state().condition, 'rain')
  assert.deepStrictEqual(changes, [null, 'rain'], 'the place, then its weather')

  await c.advance(CHECK_EVERY_MS - 1)
  assert.strictEqual(net.asked.length, 1, 'not before the hour')
  code = 73
  await c.advance(1)
  assert.strictEqual(net.asked.length, 2)
  assert.strictEqual(weather.state().condition, 'snow')
  assert.deepStrictEqual(changes, [null, 'rain', 'snow'])

  code = 75 // still snowing: only the time of the check is new (the window shows it)
  await c.advance(CHECK_EVERY_MS)
  assert.deepStrictEqual(changes, [null, 'rain', 'snow', 'snow'])
  assert.strictEqual(weather.state().checkedAt, c.now())

  await weather.watch(null)
  assert.strictEqual(weather.state().condition, null)
  assert.strictEqual(c.pending(), 0, 'no more checks')
  await c.advance(5 * CHECK_EVERY_MS)
  assert.strictEqual(net.asked.length, 3)
})

test('offline, an error or a strange answer: no weather, so the calendar plays; it tries again in an hour', async () => {
  for (const answer of [
    () => new Error('getaddrinfo ENOTFOUND'),
    () => ({ status: 429, body: { error: true, reason: 'Too many requests' } }),
    () => ({ body: 'not json' }),
    () => ({ body: { current: { weather_code: 42 } } }), // not a code Open-Meteo sends
    () => ({ body: { current: { weather_code: '61' } } }),
    () => ({ body: { current: null } }),
    () => ({ body: 'x'.repeat(70 * 1024) })
  ]) {
    const c = clock()
    const net = network(answer)
    const weather = new Weather({ fetch: net.fetch, base, now: c.now, timers: c.timers })
    await weather.watch(portland)
    assert.strictEqual(weather.state().condition, null, answer.toString())
    assert.strictEqual(c.pending(), 1, 'the next try is set')
    await c.advance(CHECK_EVERY_MS)
    assert.strictEqual(net.asked.length, 2)
  }
})

test('weather older than three hours isn\'t trusted; waking up checks again if an hour has passed', async () => {
  const c = clock()
  const net = network(() => current(61))
  const changes = []
  const weather = new Weather({ fetch: net.fetch, base, now: c.now, timers: c.timers, onChange: (s) => changes.push(s.condition) })
  await weather.watch(portland)
  assert.strictEqual(weather.state().condition, 'rain')
  // Asleep: the timers didn't run.
  weather.stop()
  c.advance(STALE_MS)
  assert.strictEqual(weather.state().condition, null)
  const told = changes.length
  weather.wake()
  assert.strictEqual(changes[told], null, 'the player and window hear it went stale')
  await new Promise(resolve => setImmediate(resolve))
  assert.strictEqual(net.asked.length, 2)
  assert.strictEqual(weather.state().condition, 'rain')
  assert.strictEqual(changes.at(-1), 'rain')
  weather.wake() // just checked
  assert.strictEqual(net.asked.length, 2)
})

test('a place changed while its weather was being asked for doesn\'t get the old answer', async () => {
  const c = clock()
  let release
  const slow = { fetch: (url) => new Promise(resolve => { release = () => resolve(new Response(JSON.stringify(current(61).body))) }) }
  const weather = new Weather({ fetch: slow.fetch, base, now: c.now, timers: c.timers })
  const first = weather.watch(portland)
  await new Promise(resolve => setImmediate(resolve))
  const answerPortland = release
  const second = weather.watch(null)
  answerPortland()
  await first
  await second
  assert.deepStrictEqual(weather.state(), { place: null, condition: null, checkedAt: null })
})

test('searching for a town: the name and language go out; up to five places come back, checked', async () => {
  const c = clock()
  const net = network((url) => ({
    body: {
      results: [
        { id: 1, name: 'Portland', latitude: 45.52345, longitude: -122.67621, country: 'United States', admin1: 'Oregon', population: 652503 },
        { id: 2, name: 'Portland', latitude: 43.66147, longitude: -70.25533, country: 'United States', admin1: 'Maine' },
        { id: 3, name: 'Monaco', latitude: 43.73, longitude: 7.42, country: 'Monaco', admin1: 'Monaco' }, // the same name twice
        { id: 4, name: 'Bell\u0007town\n', latitude: 1, longitude: 1, country: 'X'.repeat(500) },
        { id: 5, name: 'Nowhere', latitude: 200, longitude: 0 }, // not a place
        { id: 6, name: '', latitude: 1, longitude: 1 },
        { id: 7, name: 'Seventh', latitude: 1, longitude: 1 }
      ]
    }
  }))
  const weather = new Weather({ fetch: net.fetch, base, now: c.now, timers: c.timers })
  const places = await weather.search('  Portland ', 'de')
  assert.deepStrictEqual(net.asked, ['https://geo.test/v1/search?name=Portland&count=5&language=de&format=json'])
  assert.deepStrictEqual(places.slice(0, 3), [
    { name: 'Portland, Oregon, United States', latitude: 45.5, longitude: -122.7 },
    { name: 'Portland, Maine, United States', latitude: 43.7, longitude: -70.3 },
    { name: 'Monaco', latitude: 43.7, longitude: 7.4 }
  ])
  assert.strictEqual(places.length, 4, 'only the first five answers, and only real places among them')
  assert.match(places[3].name, /^Belltown, X+$/)
  assert.ok(places[3].name.length <= 80)

  assert.deepStrictEqual(await weather.search('P'), [], 'too short to search')
  assert.strictEqual(net.asked.length, 1)
  await weather.search('Zürich & Co?', 'cn')
  assert.strictEqual(net.asked[1], 'https://geo.test/v1/search?name=Z%C3%BCrich%20%26%20Co%3F&count=5&language=zh&format=json')
  await weather.search('Oslo', 'xx')
  assert.match(net.asked[2], /language=en/)
  // Every language the app speaks searches in it.
  const { LANGUAGES } = require('../../src/main/preferences')
  for (const code of LANGUAGES) {
    await weather.search('Oslo', code)
    assert.match(net.asked.at(-1), code === 'en' ? /language=en/ : /language=(?!en&)[a-z]{2}&/, code)
  }
})

test('a search with no matches is an empty list; one that fails throws', async () => {
  const none = new Weather({ fetch: network(() => ({ body: { generationtime_ms: 0.5 } })).fetch, base })
  assert.deepStrictEqual(await none.search('Qwxyz'), [])
  const down = new Weather({ fetch: network(() => ({ status: 500, body: { error: true, reason: 'down' } })).fetch, base })
  await assert.rejects(down.search('Oslo'), /HTTP 500/)
})

test('a failed check after the weather went stale tells the player: back to the calendar', async () => {
  const c = clock()
  let up = true
  const net = network(() => up ? current(61) : new Error('offline'))
  const changes = []
  const weather = new Weather({ fetch: net.fetch, base, now: c.now, timers: c.timers, onChange: (s) => changes.push(s.condition) })
  await weather.watch(portland)
  up = false
  await c.advance(CHECK_EVERY_MS) // 1 hour: still trusted
  await c.advance(CHECK_EVERY_MS) // 2 hours
  assert.deepStrictEqual(changes, [null, 'rain'])
  await c.advance(CHECK_EVERY_MS) // 3 hours: stale
  assert.deepStrictEqual(changes, [null, 'rain', null])
})
