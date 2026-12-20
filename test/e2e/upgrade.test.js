'use strict'

// Upgrading from an earlier Nook: settings and downloads carry over, and the
// old login entry is replaced.

const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const path = require('path')
const { startMusicServer, FIXTURE } = require('../helpers/music-server')
const h = require('../helpers/app')

let server
test.before(async () => { server = await startMusicServer() })
test.after(() => server.close())

test('an existing "nook-desktop" data folder keeps being used', async (t) => {
  const home = h.makeHome()
  const old = path.join(home, '.config', 'nook-desktop', 'userSettings')
  fs.mkdirSync(path.join(old, 'sound'), { recursive: true })
  fs.writeFileSync(path.join(old, 'game.json'), JSON.stringify({ game: 'wild-world' }))
  fs.writeFileSync(path.join(old, 'sound', 'wild-world-3pm.ogg'), FIXTURE)

  const run = await h.launch({ server, home })
  t.after(async () => { await run.app.close().catch(() => {}); h.removeHome(home) })

  const userData = await run.app.evaluate(({ app }) => app.getPath('userData'))
  assert.strictEqual(userData, path.join(home, '.config', 'nook-desktop'))
  assert(!fs.existsSync(path.join(home, '.config', 'nook-desktop-v2')))
  await h.goHome(run.ui)
  assert.strictEqual(await run.ui.inputValue('#gameSelect'), 'wild-world')
})

test('the old autostart entry is replaced, other apps\' entries are left alone', async (t) => {
  const home = h.makeHome()
  const dir = path.join(home, '.config', 'autostart')
  fs.mkdirSync(dir, { recursive: true })
  const legacy = path.join(dir, 'nook-desktop.desktop')
  const foreign = path.join(dir, 'other.desktop')
  fs.writeFileSync(legacy, '[Desktop Entry]\nName=Nook\nComment=Animal Crossing hourly music\nExec=old --hidden\n')
  fs.writeFileSync(foreign, '[Desktop Entry]\nName=Other\n')

  const run = await h.launch({ server, home })
  t.after(async () => { await run.app.close().catch(() => {}); h.removeHome(home) })
  await h.openSettings(run.ui)
  await run.ui.click('label:has(#openOnStartup)')
  await h.waitFor(() => fs.existsSync(path.join(dir, 'nook-desktop-v2.desktop')), { message: 'new entry' })
  assert(!fs.existsSync(legacy), 'legacy entry removed')
  assert(fs.existsSync(foreign), 'foreign entry kept')
})
