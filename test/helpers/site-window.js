'use strict'

// A bare Electron window for the download page's tests (test/e2e/site.test.js):
// Electron's own Chromium opens the built page from a file, so the tests need
// no browser of their own. The page, its user agent and whether scripts run
// come from the command line.

const { app, BrowserWindow } = require('electron')

const arg = (name) => {
  const found = process.argv.find(a => a.startsWith(`--site-${name}=`))
  return found && found.slice(name.length + 8)
}

app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: 900,
    height: 1000,
    show: false,
    webPreferences: { javascript: arg('javascript') !== 'off', sandbox: true }
  })
  if (arg('agent')) win.webContents.setUserAgent(arg('agent'))
  win.loadURL(arg('page'))
})
