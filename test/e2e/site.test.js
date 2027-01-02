'use strict'

// The download page shows one system at a time (site/downloads.js): it starts
// on the visitor's own, a switch picks another, and each option's steps open
// in place. Without scripts, everything shows, as before. The page is built
// with site/build.sh and opened in a bare Electron window.

const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { pathToFileURL } = require('url')
const { execFileSync } = require('child_process')
const { _electron: electron } = require('playwright-core')

const ROOT = path.join(__dirname, '..', '..')
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36'
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36'
const LINUX = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36'
const skip = process.platform === 'win32' && 'needs sh'

let page
test.before(() => {
  if (skip) return
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'nook-site-'))
  execFileSync('sh', [path.join(ROOT, 'site', 'build.sh'), out, 'https://example.test/nook-cafe/', '2.3.0', '--flatpak'],
    { stdio: 'pipe', env: { ...process.env, NOOK_SITE_NO_DNF: '' } })
  page = pathToFileURL(path.join(out, 'index.html')).href
})

const open = async (t, { agent, hash = '', javascript = true }) => {
  const args = [path.join(ROOT, 'test', 'helpers', 'site-window.js'), `--site-page=${page}${hash}`]
  if (agent) args.push(`--site-agent=${agent}`)
  if (!javascript) args.push('--site-javascript=off')
  if ((process.getuid && process.getuid() === 0) || process.env.NOOK_TEST_NO_SANDBOX) args.unshift('--no-sandbox')
  const app = await electron.launch({ args, executablePath: require('electron') })
  t.after(() => app.close())
  const win = await app.firstWindow()
  // The window shows a blank page first, while it takes on the visitor's system.
  await win.waitForURL(/^file:/)
  return win
}

// The systems shown, by heading.
const shown = (win) => win.$$eval('.system', ps => ps.filter(p => p.offsetParent).map(p => p.querySelector('h3').textContent))
const visible = (win, selector) => win.$eval(selector, e => !!e.offsetParent).catch(() => false)

test('the page starts on the visitor\'s own system', { skip }, async (t) => {
  for (const [agent, system] of [[WINDOWS, 'windows'], [MAC, 'mac'], [LINUX, 'linux']]) {
    const win = await open(t, { agent })
    assert.deepStrictEqual(await shown(win), [system], system)
    assert.strictEqual(await win.getAttribute(`#tab-${system}`, 'aria-selected'), 'true')
  }
})

test('the switch picks a system, by mouse or arrow keys, and the address follows', { skip }, async (t) => {
  const win = await open(t, { agent: LINUX })
  await win.click('#tab-mac')
  assert.deepStrictEqual(await shown(win), ['mac'])
  assert.match(win.url(), /#mac$/)
  await win.keyboard.press('ArrowRight')
  assert.deepStrictEqual(await shown(win), ['linux'])
  assert.strictEqual(await win.evaluate(() => document.activeElement.id), 'tab-linux')
  await win.keyboard.press('Home')
  assert.deepStrictEqual(await shown(win), ['windows'])
  // Only the chosen tab is in the tab order, as tabs are.
  assert.deepStrictEqual(await win.$$eval('[role="tab"]', bs => bs.map(b => b.tabIndex)), [0, -1, -1])
})

test('an option\'s steps open in place, one at a time, and close again', { skip }, async (t) => {
  const win = await open(t, { agent: LINUX })
  for (const id of ['flatpak', 'apt', 'dnf', 'arch']) assert.strictEqual(await visible(win, `#${id}`), false, id)
  await win.click('a[href="#apt"]')
  assert.strictEqual(await visible(win, '#system-linux .steps #apt'), true)
  assert.strictEqual(await win.getAttribute('a[href="#apt"]', 'aria-expanded'), 'true')
  assert.match(win.url(), /#apt$/)
  // Space opens one too, as on a button, and closes the one before.
  await win.focus('a[href="#dnf"]')
  await win.keyboard.press('Space')
  assert.strictEqual(await visible(win, '#dnf'), true)
  assert.strictEqual(await visible(win, '#apt'), false)
  await win.click('a[href="#dnf"]')
  assert.strictEqual(await visible(win, '#dnf'), false)
  assert.match(win.url(), /#linux$/)
  // The direct downloads stay plain links.
  assert.strictEqual(await win.getAttribute('#system-linux a[href$=".AppImage"]', 'aria-expanded'), null)
})

test('windows and mac each open the first-launch steps in their own card', { skip }, async (t) => {
  const win = await open(t, { agent: MAC })
  await win.click('#system-mac a[href="#first-launch"]')
  assert.strictEqual(await visible(win, '#system-mac .steps #first-launch'), true)
  await win.click('#tab-windows')
  await win.click('#system-windows a[href="#first-launch"]')
  assert.strictEqual(await visible(win, '#system-windows .steps #first-launch'), true)
})

test('an address with an option opens that system and option', { skip }, async (t) => {
  const win = await open(t, { agent: WINDOWS, hash: '#arch' })
  assert.deepStrictEqual(await shown(win), ['linux'])
  assert.strictEqual(await visible(win, '#arch'), true)
  // Both windows and mac have #first-launch: the visitor's own wins.
  const mac = await open(t, { agent: MAC, hash: '#first-launch' })
  assert.deepStrictEqual(await shown(mac), ['mac'])
})

test('without scripts, every system and every option\'s steps show', { skip }, async (t) => {
  const win = await open(t, { agent: LINUX, javascript: false })
  assert.deepStrictEqual(await shown(win), ['windows', 'mac', 'linux'])
  for (const id of ['first-launch', 'flatpak', 'apt', 'dnf', 'arch']) assert.strictEqual(await visible(win, `#${id}`), true, id)
  assert.strictEqual(await win.$('.system-switch'), null)
})
