'use strict'

// Capture the promo's four windows (home, settings, K.K. playlist, tune
// editor) from the real app, at 2x, in each look: <out>/<look>-<page>.png.
// Run by scripts/screenshots/make.sh.
//
//   node scripts/screenshots/capture.js <out dir> <look>...

const path = require('path')
const h = require('../../test/helpers/app')
const { startMusicServer } = require('../../test/helpers/music-server')

const [out, ...looks] = process.argv.slice(2)
if (!out || !looks.length) {
  console.error('usage: capture.js <out dir> <look>...')
  process.exit(2)
}

const capture = async (look) => {
  const server = await startMusicServer()
  const run = await h.launch({ server, args: ['--force-device-scale-factor=2'] })
  const ui = run.ui
  const shot = async (page) => {
    await ui.mouse.move(0, 0) // no hover highlights
    await h.sleep(500)
    await ui.screenshot({ path: path.join(out, `${look}-${page}.png`), omitBackground: true })
  }
  try {
    if (await ui.isVisible('#offerNotNow')) await ui.click('#offerNotNow')
    await h.openSettings(ui)
    await ui.selectOption('#lookSelect', look)
    await h.sleep(500)
    // Like mn6's original promo: game rain, town tune and K.K. Saturdays on.
    for (const id of ['#gameRain', '#townTune', '#kkSaturday']) {
      if (!(await ui.isChecked(id))) { await ui.check(id); await h.sleep(400) }
    }
    await h.goHome(ui)
    await ui.selectOption('#gameSelect', 'new-horizons-snowy')
    await shot('home')

    await h.openSettings(ui)
    await shot('settings')

    await ui.click('#kkCustomize')
    await ui.waitForSelector('.kk-customize:not(.hidden)')
    await shot('kk')

    await h.openSettings(ui)
    await ui.click('#towntune_customize')
    await ui.waitForSelector('.tune-settings:not(.hidden)')
    await shot('tune')
  } finally {
    await run.app.close().catch(() => {})
    h.removeHome(run.home)
    await server.close()
  }
}

;(async () => {
  for (const look of looks) {
    await capture(look)
    console.log(`screenshots: captured ${look}`)
  }
})().catch(err => { console.error(err); process.exit(1) })
