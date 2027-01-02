'use strict'

/* global OscillatorNode, kkEnabled, tune, tuneEnabled, grandFather, kkSaturday, game, savedGame, concert, quietHours, quietRange, playingGame, seasons, hemisphere, holidays, holidayPlay, birthday, playingHoliday, kkNow, skipSong, trackLabel */ // the player page's own variables, read in evaluate()

// The window's controls that the other tests don't reach: the K.K. playlist
// editor, the town tune editor, the language list and the remaining
// checkboxes. Each change should be shown, saved and reach the player.

const test = require('node:test')
const assert = require('node:assert')
const { startMusicServer } = require('../helpers/music-server')
const h = require('../helpers/app')

const kkSongs = require('../../app/kk.json')
const radioSongs = kkSongs.filter(s => s.includes('Radio'))

let server
let run

test.before(async () => {
  server = await startMusicServer()
  run = await h.launch({ server })
})

test.after(async () => {
  if (run) await run.app.close().catch(() => {})
  await server.close()
  if (run) h.removeHome(run.home)
})

const savedAs = (key, value) => h.settingSaved(run.data, key, value)

const checkedSongs = () => run.ui.$$eval('.kk-customize input', inputs => inputs.filter(i => i.checked).map(i => i.dataset.title))

test('the K.K. playlist buttons pick songs, and saving keeps them', async () => {
  await h.openSettings(run.ui)
  await run.ui.click('#kkCustomize')
  await run.ui.waitForSelector('.kk-customize:not(.hidden)')
  assert.deepStrictEqual(await checkedSongs(), kkSongs, 'all songs to begin with')

  await run.ui.click('#uncheck_kk')
  assert.deepStrictEqual(await checkedSongs(), [])
  await run.ui.click('#radio_kk')
  assert.deepStrictEqual(await checkedSongs(), radioSongs)
  await run.ui.click('#live_kk')
  assert.deepStrictEqual(await checkedSongs(), kkSongs.filter(s => !s.includes('Radio')))
  await run.ui.click('#check_kk')
  assert.strictEqual((await checkedSongs()).length, kkSongs.length)

  await run.ui.click('#radio_kk')
  await run.ui.click('#save_kk')
  assert.strictEqual(await run.ui.textContent('#save_kk'), 'saved!')
  await h.waitFor(async () => JSON.stringify(await run.player.evaluate(() => kkEnabled)) === JSON.stringify(radioSongs), { message: 'player playlist' })
  await savedAs('kkEnabled', { songs: radioSongs })
  await h.waitFor(async () => (await run.ui.textContent('#save_kk')) === 'save', { message: 'button text back' })
})

test('the town tune editor plays notes, and saves the tune', async () => {
  await run.ui.click('#settings') // back to settings
  await run.ui.waitForSelector('.settings:not(.hidden)')
  await run.ui.click('#towntune_customize')
  await run.ui.waitForSelector('.tune-settings:not(.hidden)')

  // Record the beeps the player starts.
  await run.player.evaluate(() => {
    window.__notes = []
    const start = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function (...args) { window.__notes.push(this.frequency.value); return start.apply(this, args) }
  })
  const first = run.ui.locator('.tune-settings input[type="range"]').first()
  const before = Number(await first.inputValue())
  await first.hover()
  await run.ui.mouse.wheel(0, -100) // up a note
  await h.waitFor(async () => Number(await first.inputValue()) === before + 1, { message: 'wheel moved the note' })
  assert.strictEqual(await first.getAttribute('c'), String(before + 1))
  await h.waitFor(() => run.player.evaluate(() => window.__notes.length > 0), { message: 'note played' })

  await run.ui.click('#save_tune')
  const expected = await run.ui.$$eval('.tune-settings input[type="range"]', (inputs) => inputs.map(i => Number(i.value)))
  const TUNES = ['zZz', '-', 'G0', 'A1', 'B1', 'C1', 'D1', 'E1', 'F1', 'G1', 'A2', 'B2', 'C2', 'D2', 'E2', '?']
  const notes = expected.map(n => TUNES[n - 1])
  await h.waitFor(async () => JSON.stringify(await run.player.evaluate(() => tune)) === JSON.stringify(notes), { message: 'player tune' })
  await savedAs('tune', { tune: notes })

  await run.ui.click('#play_tune')
  assert.strictEqual(await run.ui.locator('.tune-settings label.blink').count(), 1, 'the first note blinks')
  await h.waitFor(async () => (await run.ui.locator('.tune-settings label.blink').count()) === 0, { timeout: 10000, message: 'blinking stops' })
})

test('a town tune can be shared as a code: copied, and pasted in', async () => {
  // Still in the tune editor, with the tune just saved.
  const { encode, decode } = require('../../app/main/js/tunecode.js')
  const saved = await run.player.evaluate(() => tune)
  assert.strictEqual(await run.ui.inputValue('#tuneCode'), encode(saved), 'the field shows the tune\'s code')

  await run.ui.click('#copy_tune')
  await h.waitFor(async () => (await run.app.evaluate(({ clipboard }) => clipboard.readText())) === encode(saved), { message: 'copied' })

  // Something that isn't a code: an error, and the notes stay.
  await run.ui.fill('#tuneCode', 'hello')
  await run.ui.click('#use_tune')
  await h.waitFor(async () => /^Not a tune code/.test(await run.ui.textContent('#tuneCodeError')), { message: 'error shown' })

  // A code, pasted with spaces and in capitals, and Enter.
  await run.ui.fill('#tuneCode', ' 0123 4567 89AB CDEF ')
  await run.ui.press('#tuneCode', 'Enter')
  const TUNES = decode('0123-4567-89ab-cdef')
  await h.waitFor(async () => JSON.stringify(await run.ui.$$eval('.tune-settings input[type="range"]', inputs => inputs.map(i => Number(i.value)))) === JSON.stringify([...Array(16).keys()].map(i => i + 1)), { message: 'the notes follow the code' })
  assert.strictEqual(await run.ui.inputValue('#tuneCode'), '0123-4567-89ab-cdef', 'shown tidied up')
  assert.strictEqual(await run.ui.textContent('#tuneCodeError'), '')
  assert.strictEqual(await run.ui.getAttribute('.tune-settings input[type="range"] >> nth=2', 'aria-valuetext'), 'low G', 'and read out in words')

  // Saved as usual.
  await run.ui.click('#save_tune')
  await h.waitFor(async () => JSON.stringify(await run.player.evaluate(() => tune)) === JSON.stringify(TUNES), { message: 'player tune' })
  await savedAs('tune', { tune: TUNES })
  // The clipboard only takes tune codes from the window.
  await run.ui.evaluate(() => window.nook.send('ui:copyTuneCode', 'something else'))
  await new Promise(resolve => setTimeout(resolve, 300))
  assert.strictEqual(await run.app.evaluate(({ clipboard }) => clipboard.readText()), encode(saved))
})

test('the remaining checkboxes are saved and reach the player', async () => {
  await run.ui.click('#settings')
  await run.ui.waitForSelector('.settings:not(.hidden)')
  for (const [id, key, field, variable] of [
    ['grandFather', 'grandFather', 'enabled', () => grandFather],
    ['townTune', 'tuneEnabled', 'tuneEnabled', () => tuneEnabled],
    ['kkSaturday', 'kkSaturday', 'enabled', () => kkSaturday]
  ]) {
    const was = await run.ui.isChecked(`#${id}`)
    await run.ui.waitForSelector(`#${id}:not([disabled])`)
    await run.ui.click(`label:has(#${id})`)
    await h.waitFor(async () => (await run.player.evaluate(variable)) === !was, { message: `${id} in the player` })
    await savedAs(key, { [field]: !was })
  }
})

// The settings page, from wherever the window is.
const openSettings = async () => {
  if (await run.ui.isVisible('.settings')) return
  await h.goHome(run.ui)
  await run.ui.click('#settings')
  await run.ui.waitForSelector('.settings:not(.hidden)')
}

test('K.K. concerts play on the days and hours chosen', async () => {
  await openSettings()
  // Concerts on, with today and this hour, so one is on now.
  if (!(await run.ui.isChecked('#kkSaturday'))) {
    await run.ui.click('label:has(#kkSaturday)')
    await h.waitFor(() => run.player.evaluate(() => kkSaturday === true), { message: 'concerts on' })
  }
  const now = await run.ui.evaluate(() => ({ day: new Date().getDay(), hour: new Date().getHours() }))
  const today = `.concert-day[value="${now.day}"]`
  assert.ok(await run.ui.getAttribute(today, 'aria-label'), 'each day has its name')
  if (!(await run.ui.isChecked(today))) await run.ui.click(`label.day:has(${today})`)
  await run.ui.selectOption('#concertStart', String(now.hour))
  await run.ui.selectOption('#concertEnd', String((now.hour + 1) % 24))
  await h.waitFor(() => run.player.evaluate(() => game === 'kk-slider-desktop'), { message: 'K.K. plays during the concert' })
  const days = await run.player.evaluate(() => concert.days)
  assert.ok(days.includes(now.day))
  await savedAs('concert', { concert: { days, start: now.hour, end: (now.hour + 1) % 24 } })

  // The last day can't be unticked: a concert needs at least one.
  const ticked = await run.ui.$$eval('.concert-day:checked', days => days.map(d => d.value))
  for (const value of ticked) await run.ui.click(`label.day:has(.concert-day[value="${value}"])`)
  assert.strictEqual(await run.ui.locator('.concert-day:checked').count(), 1, 'one day stays ticked')

  // Turning concerts off brings the chosen game back.
  await run.ui.click('label:has(#kkSaturday)')
  await h.waitFor(() => run.player.evaluate(() => game === savedGame), { message: 'the chosen game again' })
  assert.strictEqual(await run.ui.isDisabled('#concertStart'), true, 'the hours are off with the concerts')
  assert.deepStrictEqual(run.pageErrors, [])
})

test('holiday mode: the day\'s K.K. song, once each hour or all day', async () => {
  const { dayFor } = require('../../app/hidden/holidays.js')
  await openSettings()
  assert.strictEqual(await run.ui.isDisabled('#holidayPlay'), true, 'its options are off with it')
  assert.strictEqual(await run.ui.isDisabled('#birthdayMonth'), true)
  await run.ui.waitForSelector('#holidays:not([disabled])') // not during the settings' cooldown
  await run.ui.click('label:has(#holidays)')
  await h.waitFor(() => run.player.evaluate(() => holidays === true), { message: 'holiday mode on' })
  await savedAs('holidays', { enabled: true })
  // It says which day is today's, or the next one and when.
  const status = await run.ui.textContent('#holidayStatus')
  const today = dayFor(new Date(), { hemisphere: await run.player.evaluate(() => hemisphere) })
  assert.match(status, today ? /^Today is / : /^Next: .+, [A-Z][a-z]+ \d+$/, status)
  assert.match(await run.ui.textContent('#holidayPlay option[value="evening"]'), /^once in the evening \(8\sPM\)$/)
  assert.strictEqual(await run.ui.isDisabled('#hemisphereSelect'), false, 'the hemisphere matters for cherry blossoms')
  assert.strictEqual(await run.ui.isDisabled('#birthdayDay'), true, 'no day without a month')

  // A month shows only its days, in the window's language.
  await run.ui.selectOption('#birthdayMonth', '2')
  assert.strictEqual(await run.ui.locator('#birthdayMonth option[value="2"]').textContent(), 'February')
  assert.deepStrictEqual(await run.ui.$$eval('#birthdayDay option:not([hidden])', o => o.length), 29)
  await savedAs('birthday', { birthday: { month: 2, day: 1 } })

  // A birthday today: K.K. Birthday plays once, as the hour has started.
  const now = await run.ui.evaluate(() => ({ month: new Date().getMonth() + 1, day: new Date().getDate() }))
  await run.ui.selectOption('#birthdayMonth', String(now.month))
  await run.ui.selectOption('#birthdayDay', String(now.day))
  await savedAs('birthday', { birthday: now })
  await h.waitFor(() => run.ui.textContent('#holidayStatus').then(t => t === 'Today is your birthday'), { message: 'today is your birthday' })
  await h.waitFor(() => run.player.evaluate(() => playingHoliday && kkNow === 'K.K. Birthday'), { message: 'K.K. Birthday plays' })
  assert.deepStrictEqual(await run.player.evaluate(() => trackLabel({ type: 'kk', song: 'K.K. Birthday', holiday: 'your birthday' })),
    ['K.K. Slider, your birthday', 'K.K. Birthday'], 'the tray and media controls name the day')

  // Next goes on to the usual music, and it isn't played again this hour.
  await run.player.evaluate(() => skipSong('next'))
  await h.waitFor(() => run.player.evaluate(() => !playingHoliday && playingGame !== null), { message: 'the usual music' })

  // All day: the song again, in place of the hourly music.
  await run.ui.selectOption('#holidayPlay', 'allday')
  await savedAs('holidayPlay', { when: 'allday' })
  await h.waitFor(() => run.player.evaluate(() => holidayPlay === 'allday' && playingHoliday && kkNow === 'K.K. Birthday'), { message: 'K.K. Birthday all day' })

  // No birthday: the usual music, unless today is a holiday as well.
  await run.ui.selectOption('#birthdayMonth', '')
  await savedAs('birthday', { birthday: null })
  assert.strictEqual(await run.ui.isDisabled('#birthdayDay'), true)
  const hemisphereNow = await run.player.evaluate(() => hemisphere)
  const holiday = dayFor(new Date(), { hemisphere: hemisphereNow })
  if (holiday) {
    await h.waitFor(() => run.player.evaluate((song) => playingHoliday && kkNow === song, holiday.song), { message: `${holiday.song} for today` })
  } else {
    await h.waitFor(() => run.player.evaluate(() => birthday === null && !playingHoliday), { message: 'the usual music again' })
  }

  // Off: the usual music, and its options are off.
  await run.ui.waitForSelector('#holidays:not([disabled])') // not during the settings' cooldown
  await run.ui.click('label:has(#holidays)')
  await h.waitFor(() => run.player.evaluate(() => holidays === false && !playingHoliday && playingGame !== null), { message: 'holiday mode off' })
  assert.strictEqual(await run.ui.isDisabled('#holidayPlay'), true)
  assert.deepStrictEqual(run.pageErrors, [])
})

test('the sleep timer, from the window: it says when the music stops', async () => {
  await openSettings()
  assert.strictEqual(await run.ui.inputValue('#sleepTimer'), '0', 'off at launch')
  assert.deepStrictEqual(await run.ui.$$eval('#sleepTimer option', options => options.map(o => o.textContent)),
    ['off', '15 minutes', '30 minutes', '45 minutes', '1 hour', '1.5 hours', '2 hours'])
  await run.ui.selectOption('#sleepTimer', '45')
  await h.waitFor(async () => /^stops at \S/.test(await run.ui.textContent('.sleep-status')), { message: 'when it stops' })
  const endsAt = await run.app.evaluate(() => global.__sleepTimer.state().endsAt)
  const minutes = (endsAt - Date.now()) / 60000
  assert.ok(minutes > 44 && minutes <= 45, `ends in 45 minutes (${minutes})`)
  await run.ui.selectOption('#sleepTimer', '0')
  await h.waitFor(async () => (await run.ui.textContent('.sleep-status')) === '', { message: 'off again' })
  assert.strictEqual(await run.app.evaluate(() => global.__sleepTimer.state().endsAt), null)
})

test('quiet hours are saved and reach the player', async () => {
  await openSettings()
  // Quiet hours are for the town tune, so they're off while it is.
  if (!(await run.ui.isChecked('#townTune'))) {
    assert.strictEqual(await run.ui.isDisabled('#quietHours'), true, 'off without the town tune')
    await run.ui.click('label:has(#townTune)')
  }
  await run.ui.waitForSelector('#quietHours:not([disabled])')
  assert.strictEqual(await run.ui.isDisabled('#quietStart'), true, 'off until quiet hours are on')
  await run.ui.click('label:has(#quietHours)')
  await h.waitFor(() => run.player.evaluate(() => quietHours === true), { message: 'quiet hours on' })
  await run.ui.selectOption('#quietStart', '23')
  await run.ui.selectOption('#quietEnd', '6')
  await h.waitFor(async () => JSON.stringify(await run.player.evaluate(() => quietRange)) === '{"start":23,"end":6}', { message: 'quiet hours in the player' })
  await savedAs('quietHours', { enabled: true })
  await savedAs('quietRange', { hours: { start: 23, end: 6 } })
})

test('seasons: the game list shows just the games, and the version follows the calendar', async () => {
  const { versionFor } = require('../../app/hidden/seasons.js')
  await openSettings()
  // A version chosen before turning seasons on becomes its game.
  await run.ui.evaluate(() => window.nook.setSetting('game', 'new-leaf-snowy'))
  await h.waitFor(() => run.player.evaluate(() => playingGame === 'new-leaf-snowy'), { message: 'New Leaf [Snowy] playing' })
  assert.strictEqual(await run.ui.isDisabled('#hemisphereSelect'), true, 'no hemisphere while seasons are off')

  await run.ui.selectOption('#seasonsSelect', 'date')
  await savedAs('seasons', { mode: 'date' })
  await savedAs('game', { game: 'new-leaf' })
  assert.strictEqual(await run.ui.inputValue('#gameSelect'), 'new-leaf')
  const shown = await run.ui.$$eval('#gameSelect option', options => options.filter(o => !o.hidden).map(o => o.value))
  assert.deepStrictEqual(shown, ['population-growing', 'wild-world', 'new-leaf', 'new-horizons', 'pocket-camp', 'kk-slider-desktop', 'random'])
  const north = versionFor('new-leaf', new Date(), 'north')
  await h.waitFor(() => run.player.evaluate((v) => playingGame === v, north), { message: `${north} for today, in the north` })

  // The other hemisphere, right away.
  await run.ui.waitForSelector('#hemisphereSelect:not([disabled])')
  await run.ui.selectOption('#hemisphereSelect', 'south')
  await savedAs('hemisphere', { hemisphere: 'south' })
  const south = versionFor('new-leaf', new Date(), 'south')
  await h.waitFor(() => run.player.evaluate((v) => playingGame === v && hemisphere === 'south', south), { message: `${south} for today, in the south` })

  // Off again: the full list, and the game as it is.
  await run.ui.waitForSelector('#seasonsSelect:not([disabled])')
  await run.ui.selectOption('#seasonsSelect', 'off')
  await h.waitFor(() => run.player.evaluate(() => seasons === 'off' && playingGame === 'new-leaf'), { message: 'New Leaf, seasons off' })
  assert.strictEqual(await run.ui.locator('#gameSelect option[hidden]').count(), 0, 'every version listed again')
  assert.deepStrictEqual(run.pageErrors, [])
})

test('live weather: find a town, choose it, and the music follows its rain', async () => {
  const { versionFor } = require('../../app/hidden/seasons.js')
  await openSettings()
  await run.ui.evaluate(() => window.nook.setSetting('game', 'new-leaf'))
  const before = server.weatherAsks().length
  await run.ui.waitForSelector('#seasonsSelect:not([disabled])')
  await run.ui.selectOption('#seasonsSelect', 'live')
  await savedAs('seasons', { mode: 'live' })
  await run.ui.waitForSelector('.weather-place:not(.hidden)')
  assert.match(await run.ui.textContent('#weatherStatus'), /^Search for your town/)
  assert.strictEqual(server.weatherAsks().length, before, 'nothing asked before a town is chosen')

  // Search, by Enter.
  await run.ui.fill('#weatherTown', 'Portland')
  await run.ui.press('#weatherTown', 'Enter')
  await run.ui.waitForSelector('.weather-results:not(.hidden)')
  assert.deepStrictEqual(server.weatherAsks().slice(before), ['/weather/search?name=Portland&count=5&language=en&format=json'])
  assert.deepStrictEqual(await run.ui.$$eval('#weatherPlace option', os => os.map(o => o.textContent)),
    ['…', 'Portland, Oregon, United States', 'Portland, Maine, United States'])
  assert.strictEqual(await run.ui.textContent('#weatherStatus'), 'Pick your town from the list.')

  // Choose one: only its name and rounded coordinates are kept.
  await run.ui.selectOption('#weatherPlace', '0')
  await savedAs('place', { place: { name: 'Portland, Oregon, United States', latitude: 45.5, longitude: -122.7 } })
  await savedAs('hemisphere', { hemisphere: 'north' })
  await h.waitFor(async () => /^Portland, Oregon, United States: not raining \(checked /.test(await run.ui.textContent('#weatherStatus')), { message: 'the weather shown' })
  assert.ok(server.weatherAsks().includes('/weather/forecast?latitude=45.5&longitude=-122.7&current=weather_code'))
  assert.strictEqual(await run.ui.isHidden('.weather-results'), true)
  const dry = versionFor('new-leaf', new Date(), 'north', 'dry')
  await h.waitFor(() => run.player.evaluate((v) => playingGame === v, dry), { message: `${dry} on a dry day` })

  // It starts raining: the rainy version, right away.
  server.state.weatherCode = 61
  await run.app.evaluate(() => global.__weather.check())
  await h.waitFor(() => run.player.evaluate(() => playingGame === 'new-leaf-rainy'), { message: 'New Leaf, rainy' })
  assert.match(await run.ui.textContent('#weatherStatus'), /: raining \(checked /)

  // The weather service is down: the calendar, until it's back.
  server.state.weatherCode = null
  await run.app.evaluate(() => { global.__weather.checkedAt -= 4 * 60 * 60 * 1000; return global.__weather.check() })
  await h.waitFor(async () => /weather unavailable/.test(await run.ui.textContent('#weatherStatus')), { message: 'no weather shown' })
  const calendar = versionFor('new-leaf', new Date(), 'north')
  await h.waitFor(() => run.player.evaluate((v) => playingGame === v, calendar), { message: `${calendar} by the calendar` })
  server.state.weatherCode = 0

  // A place south of the equator is in the southern hemisphere.
  await run.ui.evaluate(() => window.nook.setSetting('place', { name: 'Hobart, Tasmania, Australia', latitude: -42.88, longitude: 147.33 }))
  await savedAs('hemisphere', { hemisphere: 'south' })

  // Nothing found, and the search failing.
  server.state.places = []
  await run.ui.fill('#weatherTown', 'Qwxyz')
  await run.ui.click('#findTown')
  await h.waitFor(async () => /^No places found/.test(await run.ui.textContent('#weatherStatus')), { message: 'nothing found' })
  server.state.places = null
  await run.ui.click('#findTown')
  await h.waitFor(async () => /^Couldn't reach/.test(await run.ui.textContent('#weatherStatus')), { message: 'the search failing' })

  // Seasons off: no more weather asked for.
  await run.ui.selectOption('#seasonsSelect', 'off')
  await savedAs('seasons', { mode: 'off' })
  assert.strictEqual(await run.ui.isHidden('.weather-place'), true)
  const asked = server.weatherAsks().length
  await run.app.evaluate(() => global.__weather.wake())
  await new Promise(resolve => setTimeout(resolve, 300))
  assert.strictEqual(server.weatherAsks().length, asked)
  assert.deepStrictEqual(run.pageErrors, [])
})

test('choosing a language translates the window and is saved', async () => {
  // Machine-made translations say so.
  const listed = require('../../app/main/i18n/languages.json').map(({ code, name, machine }) => [code, machine ? `${name} · machine translation` : name])
  assert.deepStrictEqual(await run.ui.$$eval('#langSelect option', options => options.map(o => [o.value, o.textContent])), listed, 'the list comes from languages.json')
  await run.ui.waitForSelector('#langSelect:not([disabled])')
  await run.ui.selectOption('#langSelect', 'de')
  await h.waitFor(async () => (await run.ui.textContent('.settings [data-i18n="player settings"]')) === 'Audioeinstellungen', { message: 'German' })
  await savedAs('lang', { lang: 'de' })
  assert.match(await run.ui.textContent('.libraryCount'), /\d+\/293/, 'counts still filled in')
  await run.ui.selectOption('#langSelect', 'en')
  await h.waitFor(async () => (await run.ui.textContent('.settings [data-i18n="player settings"]')) === 'player settings', { message: 'English again' })
  assert.deepStrictEqual(run.pageErrors, [])
})

test('the header buttons show their icons, and pause switches to play', async () => {
  await run.ui.evaluate(() => window.nook.setSetting('lang', 'en'))
  await h.waitFor(async () => (await run.ui.getAttribute('#pause', 'title')) === 'Pause', { message: 'English' })
  await h.goHome(run.ui)
  const icons = await run.ui.$$eval('.header button', buttons => Object.fromEntries(buttons.map(b => [b.id, b.textContent])))
  assert.deepStrictEqual(icons, { settings: '\uf013', home: '\uf015', pause: '\uf04c', mute: '\uf028', close: '\uf068', exit: '\uf00d' })

  await run.ui.click('#pause')
  await h.waitFor(() => run.player.evaluate('paused === true'), { message: 'paused' })
  assert.strictEqual(await run.ui.textContent('#pause'), '\uf04b', 'play icon while paused')
  assert.strictEqual(await run.ui.getAttribute('#pause', 'title'), 'Play')
  await run.ui.click('#pause')
  await h.waitFor(() => run.player.evaluate('paused === false'), { message: 'playing' })
  assert.strictEqual(await run.ui.textContent('#pause'), '\uf04c', 'pause icon while playing')
})

test('mute silences everything without pausing, and is saved', async () => {
  await h.goHome(run.ui)
  assert.strictEqual(await run.ui.getAttribute('#mute', 'title'), 'Mute')
  await run.ui.click('#mute')
  await h.waitFor(() => run.player.evaluate('muted === true && master.gain.value === 0'), { message: 'muted in the player' })
  assert.strictEqual(await run.player.evaluate('paused'), false, 'still playing')
  assert.strictEqual(await run.ui.textContent('#mute'), '\uf6a9', 'muted icon')
  assert.strictEqual(await run.ui.getAttribute('#mute', 'title'), 'Unmute')
  assert.strictEqual(await run.ui.getAttribute('#mute', 'aria-pressed'), 'true')
  await savedAs('muted', { muted: true })
  await run.ui.click('#mute')
  await h.waitFor(() => run.player.evaluate('muted === false && master.gain.value === 1'), { message: 'sound back' })
  await savedAs('muted', { muted: false })
})

// Its own app, so the music is surely playing (earlier tests here stop it).
test('mute and pause can fade the sound out and in, when chosen in settings', async (t) => {
  const run = await h.launch({ server })
  t.after(async () => { await run.app.close().catch(() => {}); h.removeHome(run.home) })
  const savedAs = (key, value) => h.settingSaved(run.data, key, value)
  const level = () => run.player.evaluate('master.gain.value')
  const midway = (v) => v > 0.05 && v < 0.95
  await h.waitFor(() => run.player.evaluate('sound !== null'), { message: 'music playing' })
  await h.openSettings(run.ui)
  assert.strictEqual(await run.ui.isChecked('#fadeMute'), false, 'off by default')
  assert.strictEqual(await run.ui.isChecked('#fadePause'), false, 'off by default')
  assert.strictEqual(await run.ui.isDisabled('#fadeSeconds'), true, 'no length to choose while both are off')
  assert.strictEqual(await run.ui.inputValue('#fadeSeconds'), '1.5')
  await run.ui.check('#fadeMute')
  await run.ui.check('#fadePause')
  await savedAs('fadeMute', { enabled: true })
  await savedAs('fadePause', { enabled: true })
  await h.waitFor(() => run.player.evaluate('fadeMute && fadePause'), { message: 'player told' })
  assert.strictEqual(await run.ui.isDisabled('#fadeSeconds'), false)
  const options = await run.ui.$$eval('#fadeSeconds option', os => os.map(o => o.textContent))
  assert.deepStrictEqual(options, ['0.5 seconds', '1 second', '1.5 seconds', '2 seconds', '3 seconds', '5 seconds'])

  // A longer fade: still on its way down when 1.5 seconds would be done.
  await run.ui.selectOption('#fadeSeconds', '3')
  await savedAs('fadeSeconds', { seconds: 3 })
  await h.waitFor(() => run.player.evaluate('fadeSeconds === 3'), { message: 'player has the length' })
  await h.goHome(run.ui)
  await run.ui.click('#mute')
  await h.sleep(1800)
  assert.ok(midway(await level()), 'still fading after 1.8 seconds')
  await h.waitFor(async () => (await level()) === 0, { message: 'muted after 3 seconds' })
  await run.ui.click('#mute')
  await h.waitFor(async () => (await level()) === 1, { message: 'unmuted' })
  await h.openSettings(run.ui)
  await run.ui.selectOption('#fadeSeconds', '1.5')
  await savedAs('fadeSeconds', { seconds: 1.5 })
  await h.goHome(run.ui)

  // Mute: down over a moment, still playing, then back up.
  await run.ui.click('#mute')
  await h.waitFor(async () => midway(await level()), { message: 'fading out', interval: 50 })
  await h.waitFor(async () => (await level()) === 0, { message: 'muted' })
  await run.ui.click('#mute')
  await h.waitFor(async () => midway(await level()), { message: 'fading in', interval: 50 })
  await h.waitFor(async () => (await level()) === 1, { message: 'unmuted' })

  // Pause: the music keeps going while it fades, then stops; playing again
  // starts silent and fades in.
  await run.ui.click('#pause')
  await h.waitFor(async () => midway(await level()), { message: 'fading out to pause', interval: 50 })
  assert.strictEqual(await run.player.evaluate('sound !== null'), true, 'still playing while it fades')
  await h.waitFor(() => run.player.evaluate('paused && sound === null && master.gain.value === 1'), { message: 'stopped, level ready for next time' })
  await run.ui.click('#pause')
  await h.waitFor(async () => run.player.evaluate('sound !== null'), { message: 'playing again' })
  await h.waitFor(async () => midway(await level()), { message: 'fading in after play', interval: 50 })
  await h.waitFor(async () => (await level()) === 1, { message: 'full volume' })

  // Played again during the fade-out: it fades back in, without restarting.
  await run.ui.click('#pause')
  await h.waitFor(async () => midway(await level()), { message: 'fading out', interval: 50 })
  const before = await run.player.evaluate('sound')
  await run.ui.click('#pause')
  await h.waitFor(async () => (await level()) === 1, { message: 'back up' })
  await h.sleep(1800) // the first fade's time is up
  assert.strictEqual(await run.player.evaluate('paused === false && sound !== null'), true, 'still playing')
  assert.ok(before, 'was playing')
})

test('the K.K. playlist and tune editor go back to settings by button or Escape, to the button that opened them', async () => {
  const focused = () => run.ui.evaluate(() => document.activeElement.id)
  for (const [opener, page] of [['#kkCustomize', '.kk-customize'], ['#towntune_customize', '.tune-settings']]) {
    await h.openSettings(run.ui)
    await run.ui.click(opener)
    await run.ui.waitForSelector(`${page}:not(.hidden)`)
    assert.strictEqual(await run.ui.textContent(`${page} .back-btn [data-i18n="back"]`), 'back')
    await run.ui.click(`${page} .back-btn`)
    await run.ui.waitForSelector('.settings.page:not(.hidden)')
    assert.strictEqual(await focused(), opener.slice(1), 'focus on the button that opened it')

    await run.ui.click(opener)
    await run.ui.waitForSelector(`${page}:not(.hidden)`)
    await run.ui.keyboard.press('Escape')
    await run.ui.waitForSelector('.settings.page:not(.hidden)')
    assert.strictEqual(await focused(), opener.slice(1), 'Escape too')
  }
  // Escape does nothing elsewhere.
  await run.ui.keyboard.press('Escape')
  assert.strictEqual(await run.ui.isVisible('.settings.page'), true)
})
