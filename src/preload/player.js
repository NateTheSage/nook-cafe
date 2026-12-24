'use strict'

// Bridge for the hidden audio player window. The page has no Node.js access;
// files, downloads and settings are handled by the main process, which
// sends the settings and every change to them.

const { contextBridge, ipcRenderer } = require('electron')

const SEND = new Set(['toWindow', 'playing', 'media', 'skipState'])

const toArrayBuffer = (bytes) =>
  bytes ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) : null

contextBridge.exposeInMainWorld('nook', {
  init: () => ipcRenderer.invoke('player:init'),
  // Resolves to { audio: ArrayBuffer, loop: {start, end} | null, source } or null.
  loadTrack: async (track) => {
    const res = await ipcRenderer.invoke('library:load', track)
    if (!res) return null
    return { audio: toArrayBuffer(res.bytes), loop: res.loop, source: res.source }
  },
  loadChime: async () => toArrayBuffer(await ipcRenderer.invoke('player:chime')),
  send: (channel, arg) => {
    if (SEND.has(channel)) ipcRenderer.send(channel, arg)
  },
  onCommand: (callback) => {
    ipcRenderer.on('toPlayer', (event, args) => callback(args))
  },
  onSettings: (callback) => {
    ipcRenderer.on('settings:changed', (event, changes) => callback(changes))
  }
})
