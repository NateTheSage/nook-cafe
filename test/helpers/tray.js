'use strict'

// Start and stop a fake tray host (see fake-tray-watcher.py). Needs Python 3
// with PyGObject (Debian/Ubuntu: python3-gi).

const path = require('path')
const { spawn, spawnSync } = require('child_process')

const SCRIPT = path.join(__dirname, 'fake-tray-watcher.py')

// The first Python that can import gi.
const findPython = () => {
  const candidates = [process.env.NOOK_TEST_PYTHON, 'python3', '/usr/bin/python3', '/usr/bin/python3.12', '/usr/bin/python3.13']
  for (const py of candidates.filter(Boolean)) {
    const r = spawnSync(py, ['-c', 'import gi'], { stdio: 'ignore' })
    if (r.status === 0) return py
  }
  return null
}

const startFakeTray = async () => {
  const python = findPython()
  if (!python) throw new Error('no Python with PyGObject (install python3-gi)')
  const child = spawn(python, [SCRIPT], { stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('exit', code => reject(new Error(`fake tray exited (${code})`)))
    child.stdout.once('data', resolve)
  })
  return { stop: () => child.kill() }
}

module.exports = { startFakeTray, findPython }
