'use strict'

// The main window, in one of two kinds.
//
// Since Electron 30, a BrowserWindow's page sits under an empty pane the size
// of the window, and Windows screen readers find that pane instead of the
// page: Narrator's cursor and NVDA's mouse tracking land on the whole window
// (electron/electron#42945, still open in Electron 45). So on Windows the main
// window is a BaseWindow whose content view is the page's own
// WebContentsView: nothing sits over the page.
//
// Mac and Linux keep the BrowserWindow, which works there. The tests can ask
// for the BaseWindow anywhere (NOOK_TEST_WINDOW=base), so the app's tests run
// on it in CI too.

const { BaseWindow, BrowserWindow, WebContentsView } = require('electron')

const kindFor = (platform, testing, env) => {
  if (testing && (env.NOOK_TEST_WINDOW === 'base' || env.NOOK_TEST_WINDOW === 'browser')) return env.NOOK_TEST_WINDOW
  return platform === 'win32' ? 'base' : 'browser'
}

// Returns { win, page, kind }: the window, its page's webContents, and which
// kind it is. `onReady` is called once the page can be shown.
const createMainWindow = ({ kind, options, webPreferences, onReady }) => {
  if (kind !== 'base') {
    const win = new BrowserWindow({ ...options, webPreferences })
    win.once('ready-to-show', onReady)
    return { win, page: win.webContents, kind: 'browser' }
  }

  const win = new BaseWindow(options)
  const view = new WebContentsView({ webPreferences })
  const page = view.webContents
  // The window is transparent and frameless: so is the page's view, as a
  // BrowserWindow's would be.
  if (options.transparent) view.setBackgroundColor('#00000000')
  win.setContentView(view)
  // A BrowserWindow gives its page the keyboard when it's focused; this one
  // has to be told.
  win.on('focus', () => { if (!page.isDestroyed()) page.focus() })
  // The page's title doesn't name a BaseWindow; keep the one given.
  // A BaseWindow doesn't close its page with it.
  win.on('closed', () => { if (!page.isDestroyed()) page.close() })
  // There's no 'ready-to-show' for a BaseWindow: its page is ready once
  // loaded. The window is transparent, so nothing shows before it paints.
  page.once('did-finish-load', onReady)
  return { win, page, kind: 'base' }
}

module.exports = { createMainWindow, kindFor }
