'use strict'

// A simple update notice: once a day, ask GitHub for the latest release and,
// when it is newer than this version, tell the page and the tray. Nothing
// is downloaded or installed; the notice opens the release page in the
// browser. Sends nothing about the user beyond the request itself.
//
// Flatpaks from a repository (Nook Café's own, on GitHub Pages), Snap
// Store builds and the Arch package (packaging/arch, from Nook Café's
// pacman repository or the AUR; its launcher sets NOOK_UPDATED_BY=pacman)
// are updated by Flatpak, the store or pacman and don't check. A snap
// installed from a downloaded file (revision "x1", "x2"...) or the .flatpak
// bundle from a GitHub release (NOOK_FLATPAK_BUNDLE, set by packaging/flatpak
// and removed by packaging/flatpak/publish-repo.sh) never updates itself, so
// it does.

const CHECK_EVERY_MS = 24 * 60 * 60 * 1000
const WAKE_EVERY_MS = 60 * 60 * 1000 // look whether a check is due this often
const FIRST_CHECK_DELAY_MS = 15000
const TIMEOUT_MS = 15000
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024

// "2.0.0" or "v2.0.0" -> [2, 0, 0]; anything else (pre-releases included) -> null.
const parseVersion = (text) => {
  const m = /^v?(\d{1,5})\.(\d{1,5})\.(\d{1,5})$/.exec(String(text || '').trim())
  return m ? m.slice(1).map(Number) : null
}

// Is version a newer than version b? Both as strings.
const isNewer = (a, b) => {
  const va = parseVersion(a)
  const vb = parseVersion(b)
  if (!va || !vb) return false
  for (let i = 0; i < 3; i++) {
    if (va[i] !== vb[i]) return va[i] > vb[i]
  }
  return false
}

// The .deb and .rpm install under /opt; their repositories' files, which
// people add to install from them (the download page, packaging/deb and
// packaging/rpm).
const DEB_RPM_DIR = '/opt/Nook Café/'
const REPO_FILES = ['/etc/apt/sources.list.d/nook-cafe.sources', '/etc/yum.repos.d/nook-cafe.repo']

// Is this a build that a store or a package manager updates for the user?
// The .deb and .rpm count only when installed from Nook Café's repositories:
// downloaded by hand, nothing updates them.
const updatedByStore = (env = process.env, { execPath = process.execPath, exists = require('fs').existsSync } = {}) =>
  (!!env.FLATPAK_ID && env.NOOK_FLATPAK_BUNDLE !== '1') ||
  (!!env.SNAP && !/^x\d+$/.test(env.SNAP_REVISION || '')) ||
  env.NOOK_UPDATED_BY === 'pacman' ||
  (typeof execPath === 'string' && execPath.startsWith(DEB_RPM_DIR) && REPO_FILES.some(f => exists(f)))

// https://github.com/<owner>/<repo> -> its latest-release API URL.
const latestReleaseApi = (projectUrl) => {
  const m = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)\/?$/.exec(projectUrl || '')
  return m ? `https://api.github.com/repos/${m[1]}/${m[2]}/releases/latest` : null
}

class UpdateChecker {
  constructor ({
    fetch,
    settings,
    currentVersion,
    projectUrl,
    apiUrl = latestReleaseApi(projectUrl),
    supported = true,
    firstCheckDelayMs = FIRST_CHECK_DELAY_MS,
    onChange = () => {},
    onLog = () => {},
    now = () => Date.now()
  }) {
    this.fetch = fetch
    this.settings = settings
    this.currentVersion = currentVersion
    this.projectUrl = projectUrl
    this.apiUrl = apiUrl
    this.supported = supported && !!apiUrl && !!parseVersion(currentVersion)
    this.onChange = onChange
    this.log = onLog
    this.now = now
    this.firstCheckDelayMs = firstCheckDelayMs
    this.timers = []
    this.checking = null
  }

  // On unless turned off in settings.
  get enabled () {
    return this.supported && this.settings.get('updateCheck').enabled !== false
  }

  // The newer version known to be out, or null.
  get available () {
    if (!this.enabled) return null
    const latest = this.settings.get('updateState').latest
    return isNewer(latest, this.currentVersion) ? latest : null
  }

  // The page the notice opens, for the version found.
  releaseUrl () {
    const version = this.available
    return version ? `${this.projectUrl}/releases/tag/v${version}` : null
  }

  state () {
    return { supported: this.supported, enabled: this.enabled, available: this.available }
  }

  start () {
    if (!this.supported) return
    this.timers.push(setTimeout(() => this.check(), this.firstCheckDelayMs))
    this.timers.push(setInterval(() => this.check(), WAKE_EVERY_MS))
    for (const t of this.timers) if (t.unref) t.unref()
  }

  stop () {
    for (const t of this.timers) { clearTimeout(t); clearInterval(t) }
    this.timers = []
  }

  async setEnabled (enabled) {
    await this.settings.set('updateCheck', { enabled: !!enabled })
    this.onChange(this.state())
    if (enabled) await this.check()
  }

  // Ask GitHub, unless it was asked in the last day (or force).
  // Resolves to the newer version found, or null.
  check ({ force = false } = {}) {
    if (!this.enabled) return Promise.resolve(null)
    const last = Number(this.settings.get('updateState').lastChecked) || 0
    const elapsed = this.now() - last
    if (!force && elapsed >= 0 && elapsed < CHECK_EVERY_MS) return Promise.resolve(this.available)
    if (!this.checking) {
      this.checking = this.ask().finally(() => { this.checking = null })
    }
    return this.checking
  }

  async ask () {
    const before = this.available
    let latest
    try {
      const res = await this.fetch(this.apiUrl, {
        headers: { Accept: 'application/vnd.github+json' },
        signal: AbortSignal.timeout(TIMEOUT_MS)
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const size = Number(res.headers.get('content-length'))
      if (size > MAX_RESPONSE_BYTES) throw new Error('response too large')
      const text = await res.text()
      if (text.length > MAX_RESPONSE_BYTES) throw new Error('response too large')
      const release = JSON.parse(text)
      if (!release || release.draft || release.prerelease) throw new Error('not a release')
      latest = parseVersion(release.tag_name) && release.tag_name.replace(/^v/, '').trim()
      if (!latest) throw new Error(`unexpected tag ${JSON.stringify(release.tag_name)}`)
    } catch (err) {
      // Try again at the next wake-up; nothing is shown.
      this.log(`update check: ${err.message}`)
      return this.available
    }
    // The setting may have been turned off while the request was out.
    if (!this.enabled) return null
    await this.settings.set('updateState', { lastChecked: this.now(), latest })
    const after = this.available
    if (after !== before) this.onChange(this.state())
    return after
  }
}

module.exports = { UpdateChecker, parseVersion, isNewer, updatedByStore, latestReleaseApi, CHECK_EVERY_MS }
