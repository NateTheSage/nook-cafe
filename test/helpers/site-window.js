'use strict'

// A bare Electron window for the download page's tests (test/e2e/site.test.js):
// Electron's own Chromium opens the built page from a file, so the tests need
// no browser of their own. The page, its user agent (and the platform that
// goes with it) and whether scripts run come from the command line.

const { app, BrowserWindow } = require('electron')

const arg = (name) => {
  const found = process.argv.find(a => a.startsWith(`--site-${name}=`))
  return found && found.slice(name.length + 8)
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 900,
    height: 1000,
    show: false,
    webPreferences: { javascript: arg('javascript') !== 'off', sandbox: true }
  })
  const agent = arg('agent')
  if (!agent) return win.loadURL(arg('page'))
  // The page looks at the platform before the user agent, and a real browser's
  // agree; fake both, or a Mac running the tests would look like a Mac to it
  // whatever the agent says.
  let [platform, name] = ['Linux x86_64', 'Linux']
  if (/Windows/.test(agent)) [platform, name] = ['Win32', 'Windows']
  else if (/Mac OS/.test(agent)) [platform, name] = ['MacIntel', 'macOS']
  // Chromium answers the override only once the window has a page.
  await win.loadURL('about:blank')
  const cdp = win.webContents.debugger
  cdp.attach()
  await cdp.sendCommand('Emulation.setUserAgentOverride', {
    userAgent: agent,
    platform,
    userAgentMetadata: { brands: [], platform: name, platformVersion: '', architecture: '', model: '', mobile: false }
  })
  win.loadURL(arg('page'))
})
