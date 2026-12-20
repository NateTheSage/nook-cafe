'use strict'

// Thin promise wrapper around electron-json-storage. Keys and value shapes are
// the same as in earlier versions, so existing settings carry over.

const storage = require('electron-json-storage')

const settings = {
  init (dataPath) {
    storage.setDataPath(dataPath)
  },
  get (key) {
    try {
      return storage.getSync(key) || {}
    } catch (err) {
      return {}
    }
  },
  set (key, value) {
    return new Promise((resolve, reject) => storage.set(key, value, err => err ? reject(err) : resolve()))
  },
  remove (key) {
    return new Promise((resolve, reject) => storage.remove(key, err => err ? reject(err) : resolve()))
  },
  clear () {
    return new Promise(resolve => storage.clear(err => resolve(err)))
  }
}

// Settings the player window may read and write, with their stored shape.
// Anything else (download metadata, internal state) stays in the main process.
const PLAYER_KEYS = [
  'soundVol', 'rainVol', 'grandFather', 'game', 'lang', 'tuneEnabled', 'closeToBackground',
  'tune', 'paused', 'gameRain', 'peacefulRain', 'kkEnabled', 'kkSaturday', 'openOnStartup',
  'latestVersion', 'musicSource'
]

module.exports = { settings, PLAYER_KEYS }
