'use strict'
// The download page (site/build.sh), built both ways: on its own, and with
// the Flatpak repository's section.

const { test } = require('node:test')
const assert = require('node:assert')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const root = path.join(__dirname, '..', '..')
const { version } = require('../../package.json')
const RELEASE = `https://github.com/NateTheSage/nook-cafe/releases/download/v${version}/`
// The shell script needs sh, which Windows runners don't have.
const skip = process.platform === 'win32' && 'needs sh'

function build (...flags) {
  const env = { ...process.env, NOOK_SITE_NO_DNF: '' }
  if (flags.at(-1) && typeof flags.at(-1) === 'object') Object.assign(env, flags.pop())
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'nook-site-'))
  execFileSync('sh', [path.join(root, 'site', 'build.sh'), out, 'https://example.test/nook-cafe/', version, ...flags], { stdio: 'pipe', env })
  return { out, html: fs.readFileSync(path.join(out, 'index.html'), 'utf8') }
}

function checkPage ({ out, html }) {
  // downloads.js shows one system at a time (test/e2e/site.test.js).
  assert.match(html, /<script src="downloads\.js"><\/script>/)
  assert.ok(fs.existsSync(path.join(out, 'downloads.js')), 'copies downloads.js')
  assert.doesNotMatch(html, /@[A-Z]+@/, 'every placeholder is filled')
  assert.doesNotMatch(html, /flatpak-repo -->/, 'no marker comments are left')
  // Files the page loads are in the site.
  for (const [, file] of html.matchAll(/(?:href|src)="([^":#]+)"/g)) {
    if (file.endsWith('.flatpakref') || file.endsWith('.flatpakrepo') || file.endsWith('.gpg')) continue
    assert.ok(fs.existsSync(path.join(out, file)), `${file} is in the site`)
  }
  for (const file of fs.readFileSync(path.join(out, 'style.css'), 'utf8').matchAll(/url\(([^)]+)\)/g)) {
    assert.ok(fs.existsSync(path.join(out, file[1])), `${file[1]} is in the site`)
  }
  // Downloads are this version's files.
  const downloads = [...html.matchAll(/href="(https:\/\/github\.com\/[^"]+\/releases\/download\/[^"]+)"/g)].map(m => m[1])
  assert.ok(downloads.length >= 8)
  for (const link of downloads) {
    assert.ok(link.startsWith(RELEASE + `nook-cafe-${version}-`), link)
  }
  fs.rmSync(out, { recursive: true })
}

test('the screenshots software centers show are The Perch first, and on the site', { skip }, () => {
  const metainfo = fs.readFileSync(path.join(root, 'packaging', 'flatpak', 'io.github.NateTheSage.nook-cafe.metainfo.xml'), 'utf8')
  const images = [...metainfo.matchAll(/<image>([^<]+)<\/image>/g)].map(m => m[1])
  assert.deepStrictEqual(images.map(u => path.basename(u)), ['promo.png', 'promo-night.png', 'promo-classic.png'], 'The Perch first')
  const { out } = build()
  for (const url of images) {
    assert.ok(url.startsWith('https://natethesage.github.io/nook-cafe/screenshots/'), `${url} is on the site`)
    assert.ok(fs.existsSync(path.join(out, 'screenshots', path.basename(url))), `${path.basename(url)} is in the site`)
  }
  fs.rmSync(out, { recursive: true })
  assert.match(metainfo, /<color type="primary" scheme_preference="light">#[0-9a-f]{6}<\/color>/)
  assert.match(metainfo, /<color type="primary" scheme_preference="dark">#[0-9a-f]{6}<\/color>/)
})

test('the download page on its own says nothing about the Flatpak repository', { skip }, () => {
  const page = build()
  assert.doesNotMatch(page.html, /flatpakref|flatpakrepo|nook-cafe\.gpg|id="flatpak"|id="arch"|id="apt"|id="dnf"|pacman-key/)
  assert.match(page.html, /linux-amd64\.deb">\.deb</, 'offers the .deb file')
  assert.match(page.html, /linux-x86_64\.rpm">\.rpm</, 'offers the .rpm file')
  assert.match(page.html, /linux-x64\.pacman"/, 'offers the .pacman file')
  assert.match(page.html, /linux-x86_64\.flatpak"/, 'offers the .flatpak file')
  assert.match(page.html, /class="main-pick" href="[^"]+\.AppImage"/, 'starts Linux with the AppImage')
  checkPage(page)
})

test('with --flatpak, the page shows how to install from the repository', { skip }, () => {
  const page = build('--flatpak')
  assert.match(page.html, /<a class="main-pick" href="#flatpak">/)
  assert.match(page.html, /<section id="flatpak"/)
  assert.match(page.html, /flatpak install --user https:\/\/example\.test\/nook-cafe\/nook-cafe\.flatpakref/)
  // The .flatpak files are in the Flatpak section, as download buttons.
  assert.match(page.html, /class="download" href="[^"]+linux-x86_64\.flatpak">x86_64</)
  assert.match(page.html, /class="download" href="[^"]+linux-aarch64\.flatpak">aarch64</)
  // And the pacman repository, signed with the same key.
  assert.match(page.html, /<a href="#arch">arch<\/a>/)
  assert.match(page.html, /<section id="arch"/)
  assert.match(page.html, /Server = https:\/\/example\.test\/nook-cafe\/arch\/\$arch/)
  assert.match(page.html, /pacman-key --lsign-key 958032F3E74D3D92CEE7308710323BBF820FB5D5/)
  // The .pacman file moves into the Arch section, both architectures.
  assert.match(page.html, /class="download" href="[^"]+linux-x64\.pacman">x86_64</)
  assert.match(page.html, /class="download" href="[^"]+linux-aarch64\.pacman">aarch64</)
  assert.match(page.html, /sudo pacman -U nook-cafe-\*\.pacman/)
  checkPage(page)
})

test('the build refuses a version that is not a release', { skip }, () => {
  assert.throws(() => execFileSync('sh', [path.join(root, 'site', 'build.sh'), os.tmpdir(), '.', 'main'], { stdio: 'pipe' }))
})

test('the build refuses to write into site/ itself', { skip }, () => {
  const site = path.join(root, 'site')
  assert.throws(() => execFileSync('sh', [path.join(site, 'build.sh'), site, '.', version], { stdio: 'pipe' }))
})

test('with --flatpak, the page shows the APT and DNF repositories too', { skip }, () => {
  const page = build('--flatpak')
  assert.match(page.html, /<a href="#apt">debian &amp; ubuntu<\/a>/)
  assert.match(page.html, /<a href="#dnf">fedora<\/a>/)
  assert.match(page.html, /<section id="apt"/)
  assert.match(page.html, /sudo wget -qO \/etc\/apt\/keyrings\/nook-cafe\.gpg \\\n {2}https:\/\/example\.test\/nook-cafe\/nook-cafe\.gpg/)
  assert.match(page.html, /https:\/\/example\.test\/nook-cafe\/apt\/nook-cafe\.sources/)
  assert.match(page.html, /<section id="dnf"/)
  assert.match(page.html, /https:\/\/example\.test\/nook-cafe\/rpm\/nook-cafe\.repo/)
  for (const file of ['linux-amd64.deb">amd64', 'linux-arm64.deb">arm64', 'linux-x86_64.rpm">x86_64', 'linux-aarch64.rpm">aarch64']) {
    assert.ok(page.html.includes(file), file)
  }
  checkPage(page)
})

test('for a release with unsigned .rpm files, the page leaves out the DNF repository', { skip }, () => {
  const page = build('--flatpak', { NOOK_SITE_NO_DNF: '1' })
  assert.doesNotMatch(page.html, /id="dnf"|href="#dnf"|nook-cafe\.repo/)
  assert.match(page.html, /linux-x86_64\.rpm">\.rpm</, 'offers the .rpm file instead')
  assert.match(page.html, /<section id="apt"/, 'the APT repository stays')
  checkPage(page)
})
