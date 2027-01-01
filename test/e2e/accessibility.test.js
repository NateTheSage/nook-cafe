'use strict'

// What a screen reader gets, read the way Orca reads it on Linux: over
// AT-SPI, from the accessibility tree Chromium builds once a screen reader
// is listening. Every control needs a name; the tune editor's sliders say
// which note they are and the note in words; nothing hidden is listed.

const test = require('node:test')
const assert = require('node:assert')
const path = require('path')
const { spawnSync } = require('child_process')
const { startMusicServer } = require('../helpers/music-server')
const { findPython } = require('../helpers/tray')
const h = require('../helpers/app')

const SCRIPT = path.join(__dirname, '..', 'helpers', 'atspi.py')

const hasAtspi = (python) => python &&
  spawnSync(python, ['-c', "import gi; gi.require_version('Atspi', '2.0')"], { stdio: 'ignore' }).status === 0

let server
test.before(async () => { server = await startMusicServer() })
test.after(() => server.close())

test('a screen reader hears a name for every control, and the tune in words', async (t) => {
  const python = findPython()
  if (!hasAtspi(python)) return t.skip('needs AT-SPI for Python (gir1.2-atspi-2.0, at-spi2-core)')
  // ACCESSIBILITY_ENABLED: connect to the accessibility bus at startup.
  const run = await h.launch({ server, env: { ACCESSIBILITY_ENABLED: '1' } })
  t.after(async () => { await run.app.close().catch(() => {}); h.removeHome(run.home) })
  await run.ui.waitForSelector('#mute')
  // As when a screen reader starts.
  await run.app.evaluate(({ app }) => app.setAccessibilitySupportEnabled(true))

  const read = () => {
    const r = spawnSync(python, [SCRIPT], { encoding: 'utf8' })
    if (r.status !== 0) throw new Error(`atspi.py failed: ${r.stderr}`)
    return JSON.parse(r.stdout)
  }
  let last = []
  const page = async (name, open, expect) => {
    await open()
    try {
      return await h.waitFor(() => { last = read(); return expect(last) && last }, { message: `the ${name} page in the accessibility tree` })
    } catch (err) {
      err.message += `; it lists: ${last.map(c => `${c.role} "${c.name}"`).join(', ')}`
      throw err
    }
  }
  const unnamed = (controls) => controls.filter(c => c.focusable && !c.name.trim())

  const home = await page('home', () => h.goHome(run.ui), cs => cs.some(c => c.name === 'Music Volume'))
  assert.deepStrictEqual(unnamed(home), [], 'every control on the home page has a name')
  for (const name of ['Project page', 'Settings', 'Pause', 'Mute', 'Minimize', 'Music Volume', 'Rain Volume', 'game']) {
    assert.ok(home.some(c => c.name === name), `"${name}" is there`)
  }
  assert.ok(!home.some(c => ['File', 'Edit', 'View', 'Window'].includes(c.name)), 'no hidden menu bar')

  await run.ui.click('#mute')
  await h.waitFor(() => read().some(c => c.name === 'Unmute' && c.pressed), { message: 'mute reads as pressed, "Unmute"' })
  await run.ui.click('#mute')

  // Settings is longer than the window: read it in views, one per group
  // that might fall between the others on a given screen.
  const settings = await page('settings', () => run.ui.click('#settings'), cs => cs.some(c => c.name === 'Sleep timer'))
  const quiet = await page('town tune settings', () => run.ui.evaluate(() => document.querySelector('#quietStart').scrollIntoView({ block: 'center' })), cs => cs.some(c => c.name === 'Quiet hours, with no town tune from'))
  const middle = await page('middle of settings', () => run.ui.evaluate(() => document.querySelector('#concertStart').scrollIntoView({ block: 'center' })), cs => cs.some(c => c.name === 'K.K. concerts from'))
  const holidays = await page('holiday settings', () => run.ui.evaluate(() => document.querySelector('#birthdayMonth').scrollIntoView({ block: 'center' })), cs => cs.some(c => c.name === 'month'))
  const lower = await page('lower settings', () => run.ui.evaluate(() => document.querySelector('#lookSelect').scrollIntoView()), cs => cs.some(c => c.name === 'Look'))
  const all = [...settings, ...quiet, ...middle, ...holidays, ...lower]
  assert.deepStrictEqual(unnamed(all), [], 'every control in settings has a name')
  // The hours say whose they are, and the days their full names.
  for (const name of ['Sleep timer', 'Seasons', 'Hemisphere', 'Quiet hours, with no town tune from', 'Quiet hours, with no town tune until', 'K.K. concerts from', 'K.K. concerts until', 'Saturday', 'Holiday mode', "The day's song", 'month', 'day']) {
    assert.ok(all.some(c => c.name === name), `"${name}" is there`)
  }

  // Following the weather: the town search, the places found and the
  // credit (a link to Open-Meteo, as a button).
  const weather = await page('weather', async () => {
    await run.ui.evaluate(() => document.querySelector('#seasonsSelect').scrollIntoView())
    await run.ui.selectOption('#seasonsSelect', 'live')
    await run.ui.fill('#weatherTown', 'Portland')
    await run.ui.click('#findTown')
    await run.ui.waitForSelector('.weather-results:not(.hidden)')
  }, cs => cs.some(c => c.name === 'Choose a place'))
  assert.deepStrictEqual(unnamed(weather), [], 'every weather control has a name')
  for (const name of ['Town', 'find', 'Choose a place', 'Weather data by Open-Meteo.com']) {
    assert.ok(weather.some(c => c.name === name), `"${name}" is there`)
  }
  await run.ui.selectOption('#seasonsSelect', 'off')

  const tune = await page('tune', () => run.ui.click('#towntune_customize'), cs => cs.some(c => c.name === 'note 1'))
  assert.deepStrictEqual(unnamed(tune), [], 'every control in the tune editor has a name')
  for (const name of ['tune code', 'use code']) assert.ok(tune.some(c => c.name === name), `"${name}" is there`)
  const notes = tune.filter(c => c.role === 'slider')
  assert.deepStrictEqual(notes.map(c => c.name), Array.from({ length: 16 }, (_, i) => `note ${i + 1}`))
  const words = /^(rest|hold|random|(low |high )?[A-G])$/
  for (const n of notes) assert.match(n.valueText, words, `${n.name} says its note, not "${n.value}"`)
  // The default tune starts G, high E, hold.
  assert.deepStrictEqual(notes.slice(0, 3).map(c => c.valueText), ['G', 'high E', 'hold'])

  await h.goHome(run.ui)
  const kk = await page('K.K.', async () => { await run.ui.click('#settings'); await run.ui.click('#kkCustomize') }, cs => cs.some(c => c.name === 'check all'))
  assert.deepStrictEqual(unnamed(kk), [], 'every control in the K.K. playlist has a name')
})
