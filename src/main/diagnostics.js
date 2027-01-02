'use strict'

// "Copy diagnostics", in place of telemetry: what a bug report needs, put on
// the clipboard when someone asks for it. Nothing is sent anywhere.
//
// The app's recent log lines are kept in memory, from every build, with what
// could say who or where someone is taken out as each line comes in: their
// home folder and user name, and from web addresses the server and anything
// after the path (a weather request carries the town's location there). The
// path stays: it says which file failed.

const os = require('os')

const MAX_LINES = 100
const MAX_LINE = 300

// Settings that are personal: the report says whether they're set, not what.
const PRIVATE_SETTINGS = new Set(['place', 'birthday'])

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const makeRedact = ({ home = os.homedir(), user = safeUser() } = {}) => {
  const rules = []
  // Longest first: the home folder usually contains the user name.
  if (home && home.length > 1) rules.push([new RegExp(escapeRegExp(home), 'gi'), '~'])
  if (user && user.length > 1) rules.push([new RegExp(`\\b${escapeRegExp(user)}\\b`, 'gi'), '<user>'])
  rules.push([/\b(?:https?|wss?|file):\/\/[^\s'")\]]+/gi, pathOnly])
  return (text) => rules.reduce((t, [re, to]) => t.replace(re, to), String(text))
}

// https://server/a/b.ogg?x=1 -> <server>/a/b.ogg
function pathOnly (address) {
  try {
    const url = new URL(address)
    return `<${url.protocol === 'file:' ? 'file' : 'server'}>${url.pathname}`
  } catch {
    return '<address>'
  }
}

function safeUser () {
  try { return os.userInfo().username } catch { return '' }
}

class RecentLog {
  constructor ({ max = MAX_LINES, now = () => new Date(), redact = makeRedact() } = {}) {
    this.max = max
    this.now = now
    this.redact = redact
    this.lines = []
  }

  add (...args) {
    const text = args.map(a => a instanceof Error ? a.message : typeof a === 'string' ? a : safeJson(a)).join(' ')
    let line = this.redact(text).replace(/\s+/g, ' ').trim()
    if (line.length > MAX_LINE) line = `${line.slice(0, MAX_LINE - 1)}…`
    this.lines.push(`${this.now().toISOString()} ${line}`)
    if (this.lines.length > this.max) this.lines.splice(0, this.lines.length - this.max)
  }
}

function safeJson (value) {
  try { return JSON.stringify(value) } catch { return String(value) }
}

// How this copy was installed, as far as it can tell.
const packageKind = ({ platform = process.platform, env = process.env, execPath = process.execPath, packaged = true, exists = require('fs').existsSync } = {}) => {
  if (!packaged) return 'from source'
  if (platform === 'win32') return env.PORTABLE_EXECUTABLE_DIR ? 'Windows portable' : 'Windows installer'
  if (platform === 'darwin') return 'macOS app'
  if (env.FLATPAK_ID) return env.NOOK_FLATPAK_BUNDLE === '1' ? 'Flatpak bundle' : 'Flatpak'
  if (env.SNAP) return /^x\d+$/.test(env.SNAP_REVISION || '') ? 'Snap, installed from a file' : 'Snap Store'
  if (env.APPIMAGE) return 'AppImage'
  if (env.NOOK_UPDATED_BY === 'pacman') return 'Arch package'
  if (typeof execPath === 'string' && execPath.startsWith('/opt/Nook Café/')) {
    if (exists('/etc/apt/sources.list.d/nook-cafe.sources')) return '.deb, from the APT repository'
    if (exists('/etc/yum.repos.d/nook-cafe.repo')) return '.rpm, from the DNF repository'
    return '.deb or .rpm, downloaded'
  }
  return 'Linux, unpacked (.tar.gz)'
}

const describeSetting = (name, value, { defaultTune } = {}) => {
  if (PRIVATE_SETTINGS.has(name)) return value === null || value === undefined ? 'not set' : 'set'
  if (name === 'tune') return safeJson(value) === safeJson(defaultTune) ? 'default' : 'custom'
  if (name === 'kkEnabled' && Array.isArray(value)) return `${value.length} songs`
  return safeJson(value)
}

// The report, in English whatever the window's language: it's for whoever
// reads the bug report. A fenced block, so it pastes tidily into an issue.
const report = ({ app, system, settings = {}, defaultTune, library = {}, health = {}, log = [] }) => {
  const lines = ['```', 'Nook Café diagnostics']
  const section = (title, entries) => {
    lines.push('', `[${title}]`)
    for (const [k, v] of entries) lines.push(`${k}: ${v}`)
  }
  section('app', Object.entries(app))
  section('system', Object.entries(system))
  section('settings', Object.keys(settings).sort().map(name => [name, describeSetting(name, settings[name], { defaultTune })]))
  section('music library', Object.entries(library))
  section('music sources', Object.entries(health))
  lines.push('', `[recent log, ${log.length} line${log.length === 1 ? '' : 's'}]`)
  lines.push(...(log.length ? log : ['(nothing logged)']))
  lines.push('```', '')
  // Only ever text: no fence inside to break the block out.
  return lines.map((l, i) => (i === 0 || l === '```') ? l : l.replace(/`{3,}/g, "'''")).join('\n')
}

module.exports = { RecentLog, makeRedact, packageKind, report, PRIVATE_SETTINGS, MAX_LINES }
