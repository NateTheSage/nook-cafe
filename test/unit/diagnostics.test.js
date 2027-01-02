'use strict'

const test = require('node:test')
const assert = require('node:assert')
const { RecentLog, makeRedact, packageKind, report, MAX_LINES } = require('../../src/main/diagnostics')

const fixedNow = () => new Date('2027-01-02T10:00:00Z')

test('log lines lose the home folder, the user name and web addresses', () => {
  const redact = makeRedact({ home: '/home/robin', user: 'robin' })
  assert.strictEqual(redact("cache x: ENOENT: no such file, open '/home/robin/.config/nook-cafe/userSettings/sound/x.ogg'"),
    "cache x: ENOENT: no such file, open '~/.config/nook-cafe/userSettings/sound/x.ogg'")
  assert.strictEqual(redact('signed in as Robin on robin-laptop'), 'signed in as <user> on <user>-laptop')
  assert.strictEqual(redact('weather: fetch https://api.example.test/v1/forecast?latitude=52.37&longitude=4.89 failed'),
    'weather: fetch <server>/v1/forecast failed')
  assert.strictEqual(redact('load nook: HTTP 503 for https://music.example.test/new-leaf/3pm.ogg'), 'load nook: HTTP 503 for <server>/new-leaf/3pm.ogg')
  const windows = makeRedact({ home: 'C:\\Users\\Robin', user: 'Robin' })
  assert.strictEqual(windows('open C:\\Users\\Robin\\AppData\\Roaming\\nook-cafe failed'), 'open ~\\AppData\\Roaming\\nook-cafe failed')
})

test('the recent log keeps the last lines, each short and on one line', () => {
  const log = new RecentLog({ now: fixedNow, redact: makeRedact({ home: '/home/robin', user: 'robin' }) })
  for (let i = 0; i < MAX_LINES + 5; i++) log.add(`line ${i}`)
  assert.strictEqual(log.lines.length, MAX_LINES)
  assert.strictEqual(log.lines[0], '2027-01-02T10:00:00.000Z line 5')
  log.add('two\nlines', new Error('in /home/robin/x'), { id: 'nook' })
  assert.strictEqual(log.lines.at(-1), '2027-01-02T10:00:00.000Z two lines in ~/x {"id":"nook"}')
  log.add('x'.repeat(1000))
  assert(log.lines.at(-1).length < 340)
})

test('the package kind, from how the app was started', () => {
  const none = () => false
  assert.strictEqual(packageKind({ packaged: false }), 'from source')
  assert.strictEqual(packageKind({ platform: 'win32', env: {} }), 'Windows installer')
  assert.strictEqual(packageKind({ platform: 'win32', env: { PORTABLE_EXECUTABLE_DIR: 'D:\\' } }), 'Windows portable')
  assert.strictEqual(packageKind({ platform: 'darwin', env: {} }), 'macOS app')
  assert.strictEqual(packageKind({ platform: 'linux', env: { FLATPAK_ID: 'io.github.NateTheSage.nook-cafe' } }), 'Flatpak')
  assert.strictEqual(packageKind({ platform: 'linux', env: { FLATPAK_ID: 'x', NOOK_FLATPAK_BUNDLE: '1' } }), 'Flatpak bundle')
  assert.strictEqual(packageKind({ platform: 'linux', env: { SNAP: '/snap/x', SNAP_REVISION: '12' } }), 'Snap Store')
  assert.strictEqual(packageKind({ platform: 'linux', env: { SNAP: '/snap/x', SNAP_REVISION: 'x1' } }), 'Snap, installed from a file')
  assert.strictEqual(packageKind({ platform: 'linux', env: { APPIMAGE: '/a' } }), 'AppImage')
  assert.strictEqual(packageKind({ platform: 'linux', env: { NOOK_UPDATED_BY: 'pacman' } }), 'Arch package')
  const opt = { platform: 'linux', env: {}, execPath: '/opt/Nook Café/nook-cafe' }
  assert.strictEqual(packageKind({ ...opt, exists: f => f.includes('apt') }), '.deb, from the APT repository')
  assert.strictEqual(packageKind({ ...opt, exists: f => f.includes('yum') }), '.rpm, from the DNF repository')
  assert.strictEqual(packageKind({ ...opt, exists: none }), '.deb or .rpm, downloaded')
  assert.strictEqual(packageKind({ platform: 'linux', env: {}, execPath: '/home/x/nook/nook-cafe', exists: none }), 'Linux, unpacked (.tar.gz)')
})

test('the report says whether personal settings are set, never what they are', () => {
  const text = report({
    app: { version: '2.4.0' },
    system: { os: 'Linux 6.1' },
    settings: {
      game: 'new-leaf',
      place: { name: 'Amsterdam', latitude: 52.37, longitude: 4.89 },
      birthday: { month: 3, day: 14 },
      tune: ['G', 'E'],
      tuneEnabled: true,
      kkEnabled: ['K.K. Bossa', 'K.K. Cruisin\''],
      hemisphere: 'north'
    },
    defaultTune: ['C', 'E'],
    library: { downloadedFiles: 24 },
    health: { nook: 'fine' },
    log: ['2027-01-02T10:00:00.000Z a ``` fence']
  })
  assert.match(text, /^```\nNook Café diagnostics\n/)
  assert.match(text, /\n```\n$/)
  assert.match(text, /\nversion: 2\.4\.0\n/)
  assert.match(text, /\nplace: set\n/)
  assert.match(text, /\nbirthday: set\n/)
  assert.match(text, /\ntune: custom\n/)
  assert.match(report({ app: {}, system: {}, settings: { tune: ['C', 'E'] }, defaultTune: ['C', 'E'] }), /\ntune: default\n/)
  assert.match(text, /\nkkEnabled: 2 songs\n/)
  assert.match(text, /\ngame: "new-leaf"\n/)
  assert.doesNotMatch(text, /Amsterdam|52\.37|4\.89|Bossa/)
  assert.strictEqual(text.match(/```/g).length, 2, 'a fence in a log line cannot close the block')
  assert.match(report({ app: {}, system: {}, settings: { place: null } }), /\nplace: not set\n[\s\S]*\(nothing logged\)/)
})
