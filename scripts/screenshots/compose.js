'use strict'

// Lay the captured windows out like mn6's original Nook Desktop promo: four
// overlapping windows on a transparent background, 1000 x 1000. Runs in
// Electron, like build/installer/make-images.js. Run by make.sh.
//
//   electron scripts/screenshots/compose.js <in dir> <look> <out file>

const fs = require('fs')
const path = require('path')
const { app, BrowserWindow } = require('electron')

const [dir, look, outFile] = process.argv.slice(-3)
const url = (file) => 'file://' + path.resolve(dir, file).replace(/\\/g, '/')

// Window positions at 2x, from the original promo.
const LAYOUT = [['kk', 770, 200], ['settings', 276, 504], ['tune', 734, 1016], ['home', 1006, 726]]

const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
  html, body { margin: 0; background: transparent; overflow: hidden; }
  img { position: absolute; width: 800px; filter: drop-shadow(0 16px 40px rgba(60, 38, 18, 0.38)); }
</style></head><body>
${LAYOUT.map(([page, x, y]) => `<img src="${url(`${look}-${page}.png`)}" style="left:${x}px;top:${y}px">`).join('\n')}
</body></html>`

app.disableHardwareAcceleration()
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 2000, height: 2000, show: false, transparent: true, frame: false, useContentSize: true, enableLargerThanScreen: true, webPreferences: { offscreen: true } })
  const page = path.join(path.resolve(dir), `compose-${look}.html`)
  fs.writeFileSync(page, html)
  await win.loadFile(page)
  await win.webContents.executeJavaScript('Promise.all([...document.images].map(i => i.decode()))')
  await new Promise(resolve => setTimeout(resolve, 300))
  const image = await win.webContents.capturePage({ x: 0, y: 0, width: 2000, height: 2000 })
  const { width, height } = image.getSize()
  if (width !== 2000 || height !== 2000) throw new Error(`captured ${width} x ${height}, not 2000 x 2000`)
  fs.writeFileSync(outFile, image.resize({ width: 1000, height: 1000, quality: 'best' }).toPNG())
  console.log(`screenshots: wrote ${outFile}`)
  app.quit()
}).catch(err => { console.error(err); app.exit(1) })
