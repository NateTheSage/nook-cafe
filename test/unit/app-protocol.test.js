'use strict'

const test = require('node:test')
const assert = require('node:assert')
const path = require('path')
const { resolve, pageUrl } = require('../../src/main/app-protocol')

const root = path.resolve(__dirname, '..', '..', 'app')

test('nook://app/ URLs map to files inside app/', () => {
  assert.strictEqual(resolve(root, pageUrl('main/index.html')), path.join(root, 'main', 'index.html'))
  assert.strictEqual(resolve(root, 'nook://app/main/css/main.css?v=1#x'), path.join(root, 'main', 'css', 'main.css'))
  assert.strictEqual(resolve(root, 'nook://app/main/font/OpenSans%2DRegular.ttf'), path.join(root, 'main', 'font', 'OpenSans-Regular.ttf'))
})

test('nothing outside app/ can be reached', () => {
  const outside = [
    'nook://app/../package.json',
    'nook://app/%2e%2e/package.json',
    'nook://app/main/%2e%2e%2f%2e%2e%2fpackage.json',
    'nook://app/main/..%5c..%5cpackage.json',
    'nook://app/%2fetc%2fpasswd.json',
    'nook://app/main/index.html%00.png',
    'nook://app/%E0%A4%A'
  ]
  for (const url of outside) {
    const file = resolve(root, url)
    assert(file === null || file.startsWith(root + path.sep), `${url} -> ${file}`)
    assert.notStrictEqual(file, path.resolve(root, '..', 'package.json'), url)
  }
})

test('other hosts, schemes and file types are refused', () => {
  for (const url of [
    'nook://other/main/index.html',
    'file:///etc/passwd',
    'https://app/main/index.html',
    'nook://app/main/',
    'nook://app/hidden/secret.sh',
    'not a url'
  ]) assert.strictEqual(resolve(root, url), null, url)
})
