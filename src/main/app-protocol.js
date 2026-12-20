'use strict'

// Serves the app's own pages from nook://app/ instead of file://.
//
// Pages on file:// get extra powers (reading other local files, among others)
// unless the grantFileProtocolExtraPrivileges fuse is turned off, and the fuse
// can only be turned off once nothing loads from file://. This scheme serves
// only the files inside the app/ folder, read-only, so a page can reach
// nothing else on disk.

const fs = require('fs')
const path = require('path')

const SCHEME = 'nook'
const HOST = 'app'
const ORIGIN = `${SCHEME}://${HOST}`

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ogg': 'audio/ogg'
}

// Must run before the app is ready.
const registerScheme = (protocol) => {
  protocol.registerSchemesAsPrivileged([{
    scheme: SCHEME,
    // standard: relative URLs and origins work like https; secure: a secure
    // context. No fetch, CORS, service worker or CSP-bypass privileges.
    privileges: { standard: true, secure: true }
  }])
}

// The file under root that a nook://app/ URL names, or null if it names
// anything else (another host, a path outside root, an unknown file type).
const resolve = (root, url) => {
  let parsed
  try {
    parsed = new URL(url)
  } catch (err) {
    return null
  }
  if (parsed.protocol !== `${SCHEME}:` || parsed.host !== HOST) return null
  let rel
  try {
    rel = decodeURIComponent(parsed.pathname)
  } catch (err) {
    return null
  }
  if (rel.includes('\0')) return null
  const file = path.resolve(root, '.' + path.posix.normalize('/' + rel))
  if (file !== root && !file.startsWith(root + path.sep)) return null
  if (!TYPES[path.extname(file).toLowerCase()]) return null
  return file
}

const notFound = () => new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain' } })

const handleScheme = (protocol, root) => {
  root = path.resolve(root)
  protocol.handle(SCHEME, async (request) => {
    if (request.method !== 'GET') return new Response(null, { status: 405 })
    const file = resolve(root, request.url)
    if (!file) return notFound()
    try {
      const body = await fs.promises.readFile(file)
      return new Response(body, {
        headers: {
          'content-type': TYPES[path.extname(file).toLowerCase()],
          'x-content-type-options': 'nosniff'
        }
      })
    } catch (err) {
      return notFound()
    }
  })
}

const pageUrl = (rel) => `${ORIGIN}/${rel}`

module.exports = { registerScheme, handleScheme, resolve, pageUrl, ORIGIN }
