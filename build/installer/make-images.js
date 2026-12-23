'use strict'

// Draws the installers' images in The Perch's colors:
//
//   build/installerSidebar.bmp  164x314, the Windows installer's welcome
//                               and finish pages (24-bit BMP, as NSIS wants)
//   build/installerHeader.bmp   150x57, the top right of its other pages
//   build/background.png        540x380, the Mac disk image's window, with
//   build/background@2x.png     its Retina version (electron-builder joins
//                               the two on the Mac build machine)
//
// Run it with Electron (already a dev dependency) after changing the icon
// or the design, then commit the images:
//
//   npx electron build/installer/make-images.js
//
// build/installer.nsh sets the Windows installer's own colors to match, and
// package.json's build.dmg puts the Mac icons where the background expects.

const fs = require('fs')
const path = require('path')
const { app, BrowserWindow } = require('electron')

const root = path.join(__dirname, '..', '..')
const url = (file) => 'file://' + path.join(root, file).replace(/\\/g, '/')

const colors = {
  page: '#f1dfbf',
  card: '#fff8e8',
  panel: '#f8ecd6',
  edge: '#ead6b4',
  text: '#6b4c32',
  muted: '#806347'
}

const style = `
  @font-face {
    font-family: Nunito;
    font-weight: 200 1000;
    src: url(${url('site/nunito-latin-wght-normal.woff2')}) format('woff2');
  }
  html, body { margin: 0; overflow: hidden; }
  body { font-family: Nunito, sans-serif; color: ${colors.text}; }
  .mark { font-weight: 900; letter-spacing: -0.02em; line-height: 1; }
  .mark sup { font-weight: 800; letter-spacing: 0; vertical-align: top; }
  .icon { display: block; }
`

const images = {
  installerSidebar: {
    width: 164,
    height: 314,
    html: `
      <body style="width:164px;height:314px;background:${colors.page}
        url(${url('site/pattern.svg')}) center/80px;">
        <!-- The pattern fades out behind the icon and the text. -->
        <div style="position:absolute;inset:0;background:linear-gradient(${colors.page}cc,
          ${colors.page} 18%, ${colors.page} 76%, ${colors.page}cc)"></div>
        <div style="position:relative;display:flex;flex-direction:column;
          align-items:center;padding-top:54px;text-align:center">
          <img class="icon" src="${url('icons/nook.png')}" width="80" height="80">
          <div class="mark" style="font-size:40px;margin-top:16px">nook<sup
            style="font-size:13px">café</sup></div>
          <div style="font-weight:700;font-size:11.5px;line-height:1.35;
            color:${colors.muted};margin-top:10px">cozy hourly game music<br>for your desktop</div>
        </div>
      </body>`
  },
  installerHeader: {
    width: 150,
    height: 57,
    html: `
      <body style="width:150px;height:57px;background:${colors.card};
        display:flex;align-items:center;justify-content:flex-end;gap:7px;
        box-sizing:border-box;padding-right:8px">
        <div class="mark" style="font-size:22px">nook<sup
          style="font-size:9px">café</sup></div>
        <img class="icon" src="${url('icons/nook.png')}" width="40" height="40">
      </body>`
  }
}

// The Mac disk image's window: drag the app to Applications, and what to
// expect the first time it opens. The app and Applications icons sit at
// x 140 and 400, y 150 (package.json, build.dmg.contents); Finder writes
// their names under them.
const dmg = (scale) => ({
  width: 540 * scale,
  height: 380 * scale,
  file: scale === 1 ? 'background.png' : `background@${scale}x.png`,
  html: `
    <body style="zoom:${scale};width:540px;height:380px;background:${colors.page}
      url(${url('site/pattern.svg')}) center/90px;position:relative">
      <div style="position:absolute;inset:0;background:${colors.page};opacity:0.92"></div>
      <div class="mark" style="position:absolute;top:24px;width:100%;text-align:center;
        font-size:26px">nook<sup style="font-size:10px">café</sup></div>
      <svg style="position:absolute;left:196px;top:136px" width="148" height="28"
        viewBox="0 0 148 28" fill="none" stroke="${colors.text}" stroke-width="3"
        stroke-linecap="round" stroke-linejoin="round" opacity="0.75">
        <path d="M4 14h134" stroke-dasharray="2 8"/>
        <path d="M128 5l10 9-10 9"/>
      </svg>
      <div style="position:absolute;top:172px;left:196px;width:148px;text-align:center;
        font-weight:800;font-size:12px;line-height:1.3;color:${colors.muted}">drag nook café<br>into applications</div>
      <div style="position:absolute;left:34px;right:34px;top:250px;height:104px;
        box-sizing:border-box;padding:12px 18px;border-radius:14px;background:${colors.card};
        border:1px solid ${colors.edge};font-size:11.5px;line-height:1.45">
        <div style="font-weight:900;font-size:12.5px;margin-bottom:3px">opening it the first time</div>
        nook café isn't signed by Apple yet, so macOS stops it the first time.
        open it once from applications, then go to <b>System Settings →
        Privacy &amp; Security</b>
        and choose <b>Open Anyway</b>. if macOS says it's damaged, see the
        readme on github.
      </div>
    </body>`
})
images.background = dmg(1)
images['background@2x'] = dmg(2)

// A bottom-up, 24-bit BMP from Electron's BGRA bitmap.
function bmp (bgra, width, height) {
  const row = Math.ceil((width * 3) / 4) * 4
  const size = 54 + row * height
  const out = Buffer.alloc(size)
  out.write('BM', 0)
  out.writeUInt32LE(size, 2)
  out.writeUInt32LE(54, 10)
  out.writeUInt32LE(40, 14)
  out.writeInt32LE(width, 18)
  out.writeInt32LE(height, 22)
  out.writeUInt16LE(1, 26)
  out.writeUInt16LE(24, 28)
  out.writeUInt32LE(row * height, 34)
  out.writeInt32LE(2835, 38) // 72 dpi
  out.writeInt32LE(2835, 42)
  for (let y = 0; y < height; y++) {
    const from = (height - 1 - y) * width * 4
    const to = 54 + y * row
    for (let x = 0; x < width; x++) {
      out[to + x * 3] = bgra[from + x * 4]
      out[to + x * 3 + 1] = bgra[from + x * 4 + 1]
      out[to + x * 3 + 2] = bgra[from + x * 4 + 2]
    }
  }
  return out
}

async function render (name, { width, height, html, file }) {
  const win = new BrowserWindow({
    width,
    height,
    show: false,
    useContentSize: true,
    webPreferences: { offscreen: true, zoomFactor: 1 }
  })
  const page = `<!doctype html><meta charset="utf-8"><style>${style}</style>${html}`
  const pageFile = path.join(dir, `${name}.html`)
  fs.writeFileSync(pageFile, page)
  await win.loadFile(pageFile)
  await win.webContents.executeJavaScript('document.fonts.ready.then(() => true)')
  await new Promise((resolve) => setTimeout(resolve, 300))
  const image = (await win.webContents.capturePage({ x: 0, y: 0, width, height }))
    .resize({ width, height, quality: 'best' })
  const size = image.getSize()
  if (size.width !== width || size.height !== height) {
    throw new Error(`${name}: captured ${size.width}x${size.height}, wanted ${width}x${height}`)
  }
  const out = path.join(root, 'build', file || `${name}.bmp`)
  fs.writeFileSync(out, out.endsWith('.png') ? image.toPNG() : bmp(image.toBitmap(), width, height))
  win.destroy()
  console.log(`${path.relative(root, out)}: ${width}x${height}`)
}

let dir
app.disableHardwareAcceleration()
// Keep the app running between the two windows.
app.on('window-all-closed', () => {})
app.whenReady().then(async () => {
  dir = fs.mkdtempSync(path.join(app.getPath('temp'), 'nook-installer-'))
  try {
    for (const [name, image] of Object.entries(images)) await render(name, image)
  } catch (err) {
    console.error(err)
    process.exitCode = 1
  }
  fs.rmSync(dir, { recursive: true, force: true })
  app.quit()
})
