'use strict'

// The update notice: version comparison, when GitHub is asked, and what
// counts as a newer release.

const test = require('node:test')
const assert = require('node:assert')
const { UpdateChecker, parseVersion, isNewer, updatedByStore, latestReleaseApi, CHECK_EVERY_MS } = require('../../src/main/updates')

// An in-memory stand-in for src/main/settings.js.
const memorySettings = (initial = {}) => {
  const values = { ...initial }
  return {
    values,
    get: (key) => structuredClone(values[key] || {}),
    set: async (key, value) => { values[key] = structuredClone(value) }
  }
}

// A fetch that answers like GitHub's latest-release endpoint.
const fakeGitHub = (release, { status = 200 } = {}) => {
  const calls = []
  const fetch = async (url, opts) => {
    calls.push({ url, opts })
    if (release instanceof Error) throw release
    const body = typeof release === 'string' ? release : JSON.stringify(release)
    return new Response(body, { status, headers: { 'content-type': 'application/json' } })
  }
  return { fetch, calls }
}

const checker = (opts = {}) => {
  const settings = opts.settings || memorySettings()
  const changes = []
  let clock = opts.time || 1_000_000_000_000
  const updates = new UpdateChecker({
    fetch: opts.fetch,
    settings,
    currentVersion: opts.currentVersion || '2.0.0',
    projectUrl: 'https://github.com/NateTheSage/nook-cafe',
    supported: opts.supported,
    onChange: (state) => changes.push(state),
    now: () => clock
  })
  return { updates, settings, changes, advance: (ms) => { clock += ms } }
}

test('versions: plain x.y.z with an optional v, compared number by number', () => {
  assert.deepStrictEqual(parseVersion('v2.10.3'), [2, 10, 3])
  assert.deepStrictEqual(parseVersion('2.0.0'), [2, 0, 0])
  for (const bad of ['2.0', '2.0.0-beta.1', 'latest', '', null, '../2.0.0', 'v2.0.0 extra']) {
    assert.strictEqual(parseVersion(bad), null, String(bad))
  }
  assert.ok(isNewer('2.0.1', '2.0.0'))
  assert.ok(isNewer('2.10.0', '2.9.9'))
  assert.ok(isNewer('v3.0.0', '2.99.99'))
  assert.ok(!isNewer('2.0.0', '2.0.0'))
  assert.ok(!isNewer('1.9.9', '2.0.0'))
  assert.ok(!isNewer('2.1.0-beta', '2.0.0'))
})

test('Flatpak and Snap builds are left to their stores', () => {
  assert.ok(updatedByStore({ FLATPAK_ID: 'io.github.NateTheSage.nook-cafe' }))
  // The .flatpak bundle from a GitHub release: nothing updates it.
  assert.ok(!updatedByStore({ FLATPAK_ID: 'io.github.NateTheSage.nook-cafe', NOOK_FLATPAK_BUNDLE: '1' }))
  assert.ok(updatedByStore({ SNAP: '/snap/nook-cafe/12', SNAP_REVISION: '12' }))
  // Installed from a downloaded .snap: nothing updates it.
  assert.ok(!updatedByStore({ SNAP: '/snap/nook-cafe/x1', SNAP_REVISION: 'x1' }))
  // The Arch package, which pacman updates (its launcher says so).
  assert.ok(updatedByStore({ NOOK_UPDATED_BY: 'pacman' }))
  assert.ok(!updatedByStore({ NOOK_UPDATED_BY: '' }))
  assert.ok(!updatedByStore({}, { execPath: '/usr/bin/node', exists: () => true }))
})

test('the API address comes from the project page, and nothing else', () => {
  assert.strictEqual(latestReleaseApi('https://github.com/NateTheSage/nook-cafe'),
    'https://api.github.com/repos/NateTheSage/nook-cafe/releases/latest')
  assert.strictEqual(latestReleaseApi('https://example.com/NateTheSage/nook-cafe'), null)
  assert.strictEqual(latestReleaseApi('https://github.com/a/b/c'), null)
})

test('a newer release is found, remembered, and points at its release page', async () => {
  const gh = fakeGitHub({ tag_name: 'v2.1.0', html_url: 'https://evil.example/' })
  const { updates, settings, changes } = checker({ fetch: gh.fetch })
  assert.strictEqual(await updates.check(), '2.1.0')
  assert.strictEqual(gh.calls[0].url, 'https://api.github.com/repos/NateTheSage/nook-cafe/releases/latest')
  assert.deepStrictEqual(updates.state(), { supported: true, enabled: true, available: '2.1.0' })
  // The page is built from the version, never taken from the response.
  assert.strictEqual(updates.releaseUrl(), 'https://github.com/NateTheSage/nook-cafe/releases/tag/v2.1.0')
  assert.strictEqual(changes.length, 1)
  assert.strictEqual(settings.values.updateState.latest, '2.1.0')
})

test('the same or an older version shows nothing', async () => {
  for (const tag of ['v2.0.0', 'v1.0.10']) {
    const { updates, changes } = checker({ fetch: fakeGitHub({ tag_name: tag }).fetch })
    assert.strictEqual(await updates.check(), null, tag)
    assert.strictEqual(updates.releaseUrl(), null)
    assert.strictEqual(changes.length, 0)
  }
})

test('once updated to that version, the notice goes away', async () => {
  const settings = memorySettings({ updateState: { lastChecked: 1, latest: '2.1.0' } })
  const { updates } = checker({ settings, currentVersion: '2.1.0', fetch: fakeGitHub({ tag_name: 'v2.1.0' }).fetch })
  assert.strictEqual(updates.available, null)
})

test('GitHub is asked at most once a day', async () => {
  const gh = fakeGitHub({ tag_name: 'v2.0.0' })
  const { updates, advance } = checker({ fetch: gh.fetch })
  await updates.check()
  advance(CHECK_EVERY_MS - 1000)
  await updates.check()
  assert.strictEqual(gh.calls.length, 1)
  advance(2000)
  await updates.check()
  assert.strictEqual(gh.calls.length, 2)
})

test('two checks at once make one request', async () => {
  const gh = fakeGitHub({ tag_name: 'v2.0.1' })
  const { updates } = checker({ fetch: gh.fetch })
  const [a, b] = await Promise.all([updates.check(), updates.check()])
  assert.strictEqual(gh.calls.length, 1)
  assert.strictEqual(a, '2.0.1')
  assert.strictEqual(b, '2.0.1')
})

test('failures and odd answers show nothing and are tried again later', async () => {
  const answers = [
    new Error('offline'),
    'not json',
    { tag_name: 'nightly' },
    { tag_name: 'v9.0.0', draft: true },
    { tag_name: 'v9.0.0', prerelease: true },
    null
  ]
  for (const answer of answers) {
    const gh = fakeGitHub(answer)
    const { updates, settings, changes } = checker({ fetch: gh.fetch })
    assert.strictEqual(await updates.check(), null, JSON.stringify(String(answer)))
    assert.strictEqual(changes.length, 0)
    assert.strictEqual(settings.values.updateState, undefined) // so the next wake-up asks again
  }
  const { updates } = checker({ fetch: fakeGitHub({ message: 'rate limited' }, { status: 403 }).fetch })
  assert.strictEqual(await updates.check(), null)
})

test('turned off: no requests and no notice, even one found earlier', async () => {
  const gh = fakeGitHub({ tag_name: 'v2.1.0' })
  const settings = memorySettings({ updateState: { lastChecked: 0, latest: '2.1.0' } })
  const { updates, changes } = checker({ fetch: gh.fetch, settings })
  await updates.setEnabled(false)
  assert.deepStrictEqual(updates.state(), { supported: true, enabled: false, available: null })
  assert.strictEqual(await updates.check({ force: true }), null)
  assert.strictEqual(gh.calls.length, 0)
  // Back on: checks straight away.
  await updates.setEnabled(true)
  assert.strictEqual(gh.calls.length, 1)
  assert.strictEqual(updates.available, '2.1.0')
  assert.deepStrictEqual(changes.map(c => c.enabled), [false, true])
})

test('unsupported builds never ask', async () => {
  const gh = fakeGitHub({ tag_name: 'v2.1.0' })
  const { updates } = checker({ fetch: gh.fetch, supported: false })
  assert.strictEqual(await updates.check({ force: true }), null)
  assert.strictEqual(gh.calls.length, 0)
  assert.deepStrictEqual(updates.state(), { supported: false, enabled: false, available: null })
})

test('a .deb or .rpm is left to apt or dnf only when installed from the repositories', () => {
  const opt = '/opt/Nook Café/nook-cafe'
  const files = (...present) => (f) => present.includes(f)
  assert.ok(updatedByStore({}, { execPath: opt, exists: files('/etc/apt/sources.list.d/nook-cafe.sources') }))
  assert.ok(updatedByStore({}, { execPath: opt, exists: files('/etc/yum.repos.d/nook-cafe.repo') }))
  assert.ok(!updatedByStore({}, { execPath: opt, exists: files() }), 'downloaded by hand: Nook Café says when there\'s a new version')
  assert.ok(!updatedByStore({}, { execPath: '/home/me/Nook Café.AppImage', exists: files('/etc/apt/sources.list.d/nook-cafe.sources') }), 'an AppImage beside the repository')
})
