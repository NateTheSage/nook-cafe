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
  // What a tray host would show for each registered icon: icon properties and
  // menu labels. See fake-tray-watcher.py --query.
  const items = () => {
    const r = spawnSync(python, [SCRIPT, '--query'], { encoding: 'utf8' })
    if (r.status !== 0) throw new Error(`tray query failed: ${r.stderr}`)
    return JSON.parse(r.stdout)
  }
  // Choose a menu item (in submenu parent), as a tray host does when it's
  // clicked. False if the menu changed under it; try again.
  const click = (label, parent) => {
    const r = spawnSync(python, [SCRIPT, '--click', label, ...(parent ? [parent] : [])], { encoding: 'utf8' })
    return r.status === 0
  }
  return { stop: () => child.kill(), items, click }
}

module.exports = { startFakeTray, findPython }
