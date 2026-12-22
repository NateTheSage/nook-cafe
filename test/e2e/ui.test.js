'use strict'

/* global AudioBufferSourceNode, OscillatorNode, chime, playChime, playBeeps, onMessage, soundVol */ // page globals, used in evaluate()

// The hourly chime tune, the tune editor's beeps and the download progress
// line (which used to come from Wad.js and Nanobar), the content security
// policy, and keyboard focus rings. Audio is checked by recording what reaches
// Web Audio, since nothing can listen in CI.

const test = require('node:test')
const assert = require('node:assert')
const { startMusicServer } = require('../helpers/music-server')
const h = require('../helpers/app')

let server
let run
const cspViolations = []

test.before(async () => {
  server = await startMusicServer()
  run = await h.launch({ server })
  for (const page of [run.ui, run.player]) {
    page.on('console', msg => { if (/Content Security Policy/i.test(msg.text())) cspViolations.push(msg.text()) })
  }
  // Record every note started on the player's audio graph.
  await run.player.evaluate(() => {
    window.__started = []
    const bufferStart = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (when, offset, duration) {
      window.__started.push({ kind: 'buffer', offset, duration, seconds: this.buffer && this.buffer.duration })
      return bufferStart.apply(this, arguments)
    }
    const oscStart = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function () {
      window.__started.push({ kind: 'osc', type: this.type, hz: Math.round(this.frequency.value * 100) / 100 })
      return oscStart.apply(this, arguments)
    }
  })
})
test.after(async () => {
  if (run) await run.app.close().catch(() => {})
  await server.close()
  if (run) h.removeHome(run.home)
})

const started = () => run.player.evaluate(() => window.__started.splice(0))

test('the hourly tune plays each note as its own 4-second slice of the chime', async () => {
  await started()
  // G0, a rest, then C2 and E2. `tune` is the player's own variable.
  await run.player.evaluate("tune = ['G0', '-', 'C2', 'E2']")
  const t0 = Date.now()
  await run.player.evaluate(() => playChime(true))
  const elapsed = Date.now() - t0
  // The fake server serves chime.ogg for music and rain too; those start
  // without an offset, so keep only sliced notes.
  const notes = (await started()).filter(n => n.kind === 'buffer' && n.seconds === 52 && typeof n.duration === 'number')
  assert.deepStrictEqual(notes.map(n => [n.offset, n.duration]), [[0, 4], [40, 4], [48, 4]])
  assert(elapsed >= 3000, `one note every 0.9 s (${elapsed} ms)`)

  // Volume and stop act on the chime without errors.
  await run.player.evaluate(() => { chime.setVolume(soundVol); chime.stop() })
})

test('the chime is turned down to the loudness of the music before it', async () => {
  // The fake server's music is chime.ogg itself; the player measures each
  // track it loads. `musicLoudness`, `chimeLevel`... are the player's own.
  await h.waitFor(() => run.player.evaluate('musicLoudness !== null'), { message: 'the music was measured' })
  const music = await run.player.evaluate('musicLoudness')
  await run.player.evaluate("tune = ['C1', 'E1', 'G1', 'C2', 'E2', 'G1', 'C1', 'E1']")
  const tuneLufs = await run.player.evaluate('tuneLoudness()')
  // Overlapping notes make the tune louder than the file on its own.
  assert(tuneLufs > music, `tune ${tuneLufs} LUFS, music ${music} LUFS`)
  const level = await run.player.evaluate('balanceChime(), chimeLevel')
  assert(Math.abs(level - 10 ** ((music - tuneLufs) / 20)) < 1e-9, `level ${level}`)
  assert(level > 0.05 && level < 1)

  // Much quieter music: as quiet as it goes. Louder music: never above the
  // music volume. Unmeasured: the music volume.
  assert.strictEqual(await run.player.evaluate('musicLoudness = -60, balanceChime(), chimeLevel'), 0.05)
  assert.strictEqual(await run.player.evaluate('musicLoudness = 0, balanceChime(), chimeLevel'), 1)
  assert.strictEqual(await run.player.evaluate('musicLoudness = null, balanceChime(), chimeLevel'), 1)
  await run.player.evaluate(`musicLoudness = ${music}`)
})

test('the tune editor\'s beeps are triangle waves at the right pitches', async () => {
  await started()
  // '3' is G4, '10' is G5, '1' stops the previous beep, '2' holds it.
  await run.player.evaluate(() => playBeeps(['3', '2', '10', '1']))
  const beeps = (await started()).filter(n => n.kind === 'osc')
  assert.deepStrictEqual(beeps, [
    { kind: 'osc', type: 'triangle', hz: 392 },
    { kind: 'osc', type: 'triangle', hz: 783.99 }
  ])
})

test('the download progress line grows, then clears at 100%', async () => {
  await run.ui.evaluate(() => onMessage(['bar', 40]))
  const bar = run.ui.locator('.header .progress .progress-bar')
  assert.strictEqual(await bar.count(), 1)
  await h.waitFor(async () => (await bar.evaluate(el => el.style.width)) === '40%', { message: 'bar at 40%' })
  await run.ui.evaluate(() => onMessage(['bar', 100]))
  await h.waitFor(async () => (await bar.evaluate(el => el.style.width)) === '0%', { message: 'bar reset' })
  assert.strictEqual(await bar.evaluate(el => el.classList.contains('done')), false)
  await run.ui.evaluate(() => onMessage(['bar', 10]))
  await h.waitFor(async () => (await bar.evaluate(el => el.style.width)) === '10%', { message: 'bar restarts' })
})

test('no content security policy violations on either page', async () => {
  await h.openSettings(run.ui)
  await h.goHome(run.ui)
  assert.deepStrictEqual(cspViolations, [])
})

test('focus rings show while navigating by keyboard, not on launch or after a click', async () => {
  const ringOn = (page) => page.evaluate(() => {
    const el = document.activeElement
    return { id: el.id, outline: window.getComputedStyle(el).outlineStyle }
  })
  const ring = () => ringOn(run.ui)

  // A fresh launch opens on the changelog, with focus on the home button.
  const fresh = await h.launch({ server })
  try {
    await h.waitFor(async () => (await ringOn(fresh.ui)).id === 'home', { message: 'focus on home' })
    assert.deepStrictEqual(await ringOn(fresh.ui), { id: 'home', outline: 'none' })
  } finally {
    await fresh.app.close().catch(() => {})
    h.removeHome(fresh.home)
  }

  await h.goHome(run.ui)
  // On launch (and after the click above) focus moves to the visible
  // home/settings button, without a ring.
  await run.ui.click('#settings')
  assert.deepStrictEqual(await ring(), { id: 'home', outline: 'none' })

  await run.ui.keyboard.press('Tab')
  const tabbed = await ring()
  assert.strictEqual(tabbed.outline, 'dashed', `ring on ${tabbed.id} after Tab`)

  // Enter on the home button: focus moves to the settings button, still shown.
  await run.ui.focus('#home')
  await run.ui.keyboard.press('Enter')
  assert.deepStrictEqual(await ring(), { id: 'settings', outline: 'dashed' })

  await run.ui.mouse.click(5, 300)
  await run.ui.click('#settings')
  assert.deepStrictEqual(await ring(), { id: 'home', outline: 'none' })
  await h.goHome(run.ui)
})

test('the pages are served from nook://app/, with their fonts and images', async () => {
  // As the pages see it (Node's URL doesn't know this scheme's origins).
  assert.strictEqual(await run.ui.evaluate(() => window.location.origin), 'nook://app')
  assert.strictEqual(await run.player.evaluate(() => window.location.origin), 'nook://app')
  const loaded = await run.ui.evaluate(async () => {
    const fonts = await Promise.all(['Nunito', 'OpenSans', 'FaSolid'].map(async family => {
      const faces = await document.fonts.load(`12px ${family}`)
      return faces.length >= 1 && faces.every(f => f.status === 'loaded')
    }))
    const image = (src) => new Promise(resolve => {
      const img = new window.Image()
      img.onload = () => resolve(img.naturalWidth > 0)
      img.onerror = () => resolve(false)
      img.src = src
    })
    return {
      fonts,
      // The URLs exactly as the stylesheet resolves them.
      images: await Promise.all(['.creator', 'select'].map(sel => {
        const bg = window.getComputedStyle(document.querySelector(sel)).backgroundImage
        return image(/url\("([^"]+)"\)/.exec(bg)[1])
      })),
      localFile: await image('file:///usr/share/pixmaps/debian-logo.png')
    }
  })
  assert.deepStrictEqual(loaded, { fonts: [true, true, true], images: [true, true], localFile: false })
})

test('nook://app/ serves nothing outside the app folder', async () => {
  const statuses = await run.app.evaluate(async ({ net }) => {
    const status = async (url) => { try { return (await net.fetch(url)).status } catch (err) { return 'error' } }
    return {
      page: await status('nook://app/main/index.html'),
      up: await status('nook://app/../package.json'),
      encoded: await status('nook://app/main/%2e%2e%2f%2e%2e%2fpackage.json'),
      otherHost: await status('nook://elsewhere/main/index.html'),
      missing: await status('nook://app/main/nope.html')
    }
  })
  assert.deepStrictEqual(statuses, { page: 200, up: 404, encoded: 404, otherHost: 404, missing: 404 })
})
