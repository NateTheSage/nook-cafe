'use strict'

// Minimal session-bus calls through the `gdbus` command (part of GLib, present
// on practically every Linux desktop and in the Freedesktop Flatpak runtime).
// Avoids pulling a D-Bus library into the app for two calls.

const { execFile } = require('child_process')

const gdbus = (args, timeout = 3000) => new Promise(resolve => {
  execFile('gdbus', args, { timeout }, (err, stdout) => {
    resolve(err ? { ok: false, error: err } : { ok: true, stdout: String(stdout) })
  })
})

// Is anything on the session bus currently providing this name?
const nameHasOwner = async (name) => {
  const res = await gdbus([
    'call', '--session',
    '--dest', 'org.freedesktop.DBus',
    '--object-path', '/org/freedesktop/DBus',
    '--method', 'org.freedesktop.DBus.NameHasOwner', name
  ])
  if (!res.ok) return null // gdbus missing or bus unreachable: unknown
  return res.stdout.includes('true')
}

// Ask the Background portal to start us at login (Flatpak's replacement for
// writing ~/.config/autostart). The desktop shows its own permission prompt.
const requestBackground = async ({ autostart, commandline, reason }) => {
  const esc = s => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
  const cmd = commandline.map(c => `'${esc(c)}'`).join(', ')
  const options = `{'reason': <'${esc(reason)}'>, 'autostart': <${autostart ? 'true' : 'false'}>, ` +
    `'commandline': <[${cmd}]>, 'dbus-activatable': <false>}`
  return gdbus([
    'call', '--session',
    '--dest', 'org.freedesktop.portal.Desktop',
    '--object-path', '/org/freedesktop/portal/desktop',
    '--method', 'org.freedesktop.portal.Background.RequestBackground',
    '', options
  ], 10000)
}

module.exports = { nameHasOwner, requestBackground }
