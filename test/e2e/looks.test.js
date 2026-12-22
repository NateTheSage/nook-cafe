'use strict'

// Looks: the café look (shown as The Perch) by default, and the classic Nook Desktop look as an
// option in settings that changes the page, the window icon and the tray
// icon, is kept across restarts and goes back to café on reset.

const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const { startMusicServer } = require('../helpers/music-server')
const { startFakeTray, findPython } = require('../helpers/tray')
const h = require('../helpers/app')

const ICONS = path.join(__dirname, '..', '..', 'icons')

let server
test.before(async () => { server = await startMusicServer() })
test.after(() => server.close())

const withApp = async (t, opts = {}) => {
  const run = await h.launch({ server, ...opts })
  t.after(async () => { await run.app.close().catch(() => {}); h.removeHome(run.home) })
  return run
}

const pageLook = (ui) => ui.evaluate(() => ({
  look: document.documentElement.dataset.look,
  select: document.querySelector('#lookSelect').value,
  sub: window.getComputedStyle(document.querySelector('.brand-sub')).display,
  bg: window.getComputedStyle(document.querySelector('.main')).backgroundColor
}))

// Record the icons given to the window from now on.
const watchWindowIcon = (app) => app.evaluate(({ BrowserWindow }) => {
  const win = BrowserWindow.getAllWindows().find(w => /main\/index\.html$/.test(w.webContents.getURL()))
  global.__icons = []
  const setIcon = win.setIcon.bind(win)
  win.setIcon = (icon) => { global.__icons.push(String(icon)); return setIcon(icon) }
})
const windowIcons = (app) => app.evaluate(() => global.__icons)

test('a fresh start uses the café look', async (t) => {
  const run = await withApp(t)
  await h.openSettings(run.ui)
  const look = await pageLook(run.ui)
  assert.strictEqual(look.look, 'cafe')
  assert.strictEqual(look.select, 'cafe')
  assert.notStrictEqual(look.sub, 'none', 'the wordmark says café')
  assert.strictEqual(look.bg, 'rgb(255, 248, 232)')
  assert.strictEqual(await run.ui.title(), 'Nook Café')
  const options = await run.ui.$$eval('#lookSelect option', os => os.map(o => o.textContent))
  assert.deepStrictEqual(options, ['The Perch', 'Classic Nook Desktop'])
  assert.deepStrictEqual(run.pageErrors, [])
})

test('choosing classic changes the page and the window icon, and is kept after a restart', async (t) => {
  const run = await h.launch({ server })
  t.after(async () => { await run.app.close().catch(() => {}); h.removeHome(run.home) })
  await h.openSettings(run.ui)
  await watchWindowIcon(run.app)
  await run.ui.selectOption('#lookSelect', 'classic')

  await h.waitFor(async () => (await pageLook(run.ui)).look === 'classic', { message: 'classic look' })
  const look = await pageLook(run.ui)
  assert.strictEqual(look.sub, 'none', 'the classic wordmark is plain "nook"')
  assert.notStrictEqual(look.bg, 'rgb(255, 248, 232)', 'not the café background')
  await h.settingSaved(run.data, 'look', { look: 'classic' })
  if (process.platform !== 'darwin') {
    assert.deepStrictEqual(await windowIcons(run.app), [path.join(ICONS, 'classic', 'nook.png')])
  }
  await run.app.close()

  const again = await h.launch({ server, home: run.home })
  t.after(() => again.app.close().catch(() => {}))
  assert.strictEqual((await pageLook(again.ui)).look, 'classic')
  await h.openSettings(again.ui)
  assert.strictEqual(await again.ui.inputValue('#lookSelect'), 'classic')
})

test('an unknown look is ignored, from the page or in the settings file', async (t) => {
  const home = h.makeHome()
  const { data } = h.paths(home)
  fs.mkdirSync(data, { recursive: true })
  fs.writeFileSync(path.join(data, 'look.json'), JSON.stringify({ look: 'neon' }))
  const run = await withApp(t, { home })
  assert.strictEqual((await pageLook(run.ui)).look, 'cafe')

  const answer = await run.ui.evaluate(() => window.nook.setLook('../../evil'))
  assert.strictEqual(answer, 'cafe')
  assert.deepStrictEqual(h.readSetting(run.data, 'look'), { look: 'neon' }, 'not written')
})

test('the tray icon follows the look', async (t) => {
  if (!findPython()) return t.skip('needs Python with PyGObject (python3-gi)')
  const tray = await startFakeTray()
  t.after(() => tray.stop())
  const run = await withApp(t)
  const hash = () => { const [item] = tray.items(); return item && item.iconHash }
  const cafe = await h.waitFor(hash, { message: 'tray icon' })

  await h.openSettings(run.ui)
  await run.ui.selectOption('#lookSelect', 'classic')
  const classic = await h.waitFor(() => { const now = hash(); return now && now !== cafe && now }, { message: 'tray icon changed' })

  await run.ui.selectOption('#lookSelect', 'cafe')
  await h.waitFor(() => hash() === cafe, { message: 'tray icon back to café' })
  assert.notStrictEqual(classic, cafe)
})

test('reset goes back to the café look', async (t) => {
  const run = await withApp(t)
  await h.openSettings(run.ui)
  await run.ui.selectOption('#lookSelect', 'classic')
  await h.waitFor(() => h.readSetting(run.data, 'look'), { message: 'look saved' })

  run.ui.once('dialog', d => d.accept())
  await run.ui.click('#clearSettings')
  const ui = await h.waitFor(() => run.app.windows().find(p => /app\/main\/index\.html$/.test(p.url())))
  await ui.waitForSelector('.container.visible')
  await h.waitFor(async () => (await pageLook(ui).catch(() => ({}))).look === 'cafe', { message: 'café after reset' })
  assert.strictEqual(h.readSetting(run.data, 'look'), null)
})

// The two icon sets really are different pictures.
test('the café and classic icons differ', () => {
  const sum = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')
  for (const name of ['nook.png', 'nookTray.png', 'nookTray@2x.png']) {
    assert.notStrictEqual(sum(path.join(ICONS, name)), sum(path.join(ICONS, 'classic', name)), name)
  }
})

// WCAG AA: every visible piece of text against what is behind it, 4.5:1 (3:1
// for large text), and the café controls and button edges at 3:1. Decorative
// text hidden from screen readers is left out.
const contrastAudit = () => {
  const parse = (c) => { const [r, g, b, a = 1] = c.match(/[\d.]+/g).map(Number); return { r, g, b, a } }
  const blend = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 })
  const lum = ({ r, g, b }) => [r, g, b].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0)
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
  const behind = (el) => {
    const layers = []
    for (let e = el; e; e = e.parentElement) {
      const c = parse(window.getComputedStyle(e).backgroundColor)
      if (c.a > 0) { layers.unshift(c); if (c.a >= 1) break }
    }
    return layers.reduceRight((under, top) => blend(top, under), { r: 255, g: 255, b: 255, a: 1 })
  }
  const low = []
  for (const el of document.querySelectorAll('body *')) {
    const text = [...el.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim()).map(n => n.textContent.trim()).join(' ')
    if (!text || el.offsetParent === null || el.closest('[aria-hidden="true"]')) continue
    const cs = window.getComputedStyle(el)
    const bg = behind(el)
    const size = parseFloat(cs.fontSize)
    const need = size >= 24 || (Number(cs.fontWeight) >= 700 && size >= 18.66) ? 3 : 4.5
    const r = ratio(blend(parse(cs.color), bg), bg)
    if (r < need) low.push(`${text.slice(0, 30)}: ${r.toFixed(2)}`)
  }
  const root = window.getComputedStyle(document.documentElement)
  if (document.documentElement.dataset.look === 'cafe') {
    const page = parse(window.getComputedStyle(document.querySelector('.main')).backgroundColor)
    for (const name of ['--control-accent', '--button-edge']) {
      const probe = document.createElement('i')
      probe.style.color = root.getPropertyValue(name)
      document.body.append(probe)
      const r = ratio(parse(window.getComputedStyle(probe).color), page)
      probe.remove()
      if (r < 3) low.push(`${name}: ${r.toFixed(2)}`)
    }
  }
  return low
}

for (const look of ['cafe', 'classic']) {
  test(`text and controls have enough contrast in the ${look} look`, async (t) => {
    const home = h.makeHome()
    const { data } = h.paths(home)
    fs.mkdirSync(data, { recursive: true })
    fs.writeFileSync(path.join(data, 'look.json'), JSON.stringify({ look }))
    const run = await withApp(t, { home })
    const low = {}
    const check = async (name) => { await h.sleep(400); const found = await run.ui.evaluate(contrastAudit); if (found.length) low[name] = found }
    await check('changelog')
    await h.goHome(run.ui); await check('home')
    await run.ui.click('#credits'); await check('credits')
    await h.goHome(run.ui); await h.openSettings(run.ui); await check('settings')
    await run.ui.click('#towntune_customize'); await check('tune')
    assert.deepStrictEqual(low, {})
  })
}

// The header buttons sit snugly after the wordmark's "|", the same in both
// looks (the café wordmark is wider, so its buttons move along with it).
test('the header buttons sit snugly after the wordmark, the same in both looks', async (t) => {
  const gaps = {}
  for (const look of ['cafe', 'classic']) {
    const home = h.makeHome()
    const { data } = h.paths(home)
    fs.mkdirSync(data, { recursive: true })
    fs.writeFileSync(path.join(data, 'look.json'), JSON.stringify({ look }))
    const run = await withApp(t, { home })
    await h.goHome(run.ui)
    gaps[look] = await run.ui.evaluate(() => {
      const bar = [...document.querySelector('.title').childNodes].find(n => n.nodeType === 3 && n.textContent.includes('|'))
      const range = document.createRange()
      const i = bar.textContent.indexOf('|')
      range.setStart(bar, i)
      range.setEnd(bar, i + 1)
      return document.querySelector('#settings').getBoundingClientRect().left - range.getBoundingClientRect().right
    })
    await run.app.close()
  }
  // Measured from the gear button's edge; its glyph starts a few pixels in.
  const where = `café ${gaps.cafe.toFixed(1)}px, classic ${gaps.classic.toFixed(1)}px`
  assert(gaps.cafe >= 1 && gaps.cafe <= 7, where)
  assert(Math.abs(gaps.cafe - gaps.classic) <= 2, where)
})
