'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { SourceHealth } = require('../../src/main/health')

const setup = () => {
  let t = 1000
  const changes = []
  const health = new SourceHealth({ ids: ['nook', 'acmusicext'], now: () => t++, onChange: (c) => changes.push(c) })
  return { health, changes }
}

test('a server is down after two failures in a row, once another answers', () => {
  const { health, changes } = setup()
  health.failed('nook')
  health.answered('acmusicext')
  assert.equal(health.isDown('nook'), false, 'one failure is not enough')
  health.failed('nook')
  assert.equal(health.isDown('nook'), true)
  assert.deepEqual(health.down(), ['nook'])
  assert.deepEqual(changes, [{ id: 'nook', down: true }])
})

test('the other server answering after the failures counts too', () => {
  const { health } = setup()
  health.failed('nook')
  health.failed('nook')
  assert.equal(health.isDown('nook'), false, 'no other answer yet: maybe offline')
  health.answered('acmusicext')
  assert.equal(health.isDown('nook'), true)
})

test('offline: every server failing blames none', () => {
  const { health, changes } = setup()
  for (let i = 0; i < 5; i++) { health.failed('nook'); health.failed('acmusicext') }
  assert.deepEqual(health.down(), [])
  assert.deepEqual(changes, [])
})

test('an answer from before the failures doesn\'t count', () => {
  const { health } = setup()
  health.answered('acmusicext')
  health.failed('nook')
  health.failed('nook')
  assert.equal(health.isDown('nook'), false, 'the network may have gone since')
})

test('one answer brings a server back, and a success resets the count', () => {
  const { health, changes } = setup()
  health.failed('nook')
  health.answered('nook')
  health.failed('nook')
  health.answered('acmusicext')
  assert.equal(health.isDown('nook'), false, 'not two in a row')
  health.failed('nook')
  assert.equal(health.isDown('nook'), true)
  health.answered('nook')
  assert.equal(health.isDown('nook'), false)
  assert.deepEqual(changes, [{ id: 'nook', down: true }, { id: 'nook', down: false }])
  health.answered('nook')
  assert.equal(changes.length, 2, 'no change, no news')
})

test('unknown servers are ignored', () => {
  const { health } = setup()
  health.failed('elsewhere')
  health.answered('elsewhere')
  assert.equal(health.isDown('elsewhere'), false)
})
