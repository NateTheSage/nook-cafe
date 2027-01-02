'use strict'

// Bridge for the main window. The page has no Node.js access; it can only
// use the calls below.

const { contextBridge, ipcRenderer } = require('electron')

const SEND = new Set(['player:preview', 'min', 'close', 'quit', 'openProject', 'clearSettings', 'library:download', 'ui:openUpdate', 'ui:copyTuneCode', 'ui:openWeatherCredit'])

contextBridge.exposeInMainWorld('nook', {
  init: () => ipcRenderer.invoke('ui:init'),
  // Resolves to the setting's value afterwards (the old one if refused).
  setSetting: (name, value) => ipcRenderer.invoke('settings:set', name, value),
  setLook: (look) => ipcRenderer.invoke('settings:set', 'look', look),
  answerMusicOffer: (answer) => ipcRenderer.invoke('ui:musicOffer', answer),
  setUpdateCheck: (enabled) => ipcRenderer.invoke('ui:setUpdateCheck', enabled),
  // Puts a diagnostics report on the clipboard; resolves to true once it's there.
  copyDiagnostics: () => ipcRenderer.invoke('ui:copyDiagnostics'),
  // Minutes until the music pauses, or 0 for off. Resolves to { minutes, endsAt }.
  setSleepTimer: (minutes) => ipcRenderer.invoke('sleep:set', minutes),
  findPlaces: (name) => ipcRenderer.invoke('weather:search', name),
  send: (channel, arg) => {
    if (SEND.has(channel)) ipcRenderer.send(channel, arg)
  },
  onMessage: (callback) => {
    ipcRenderer.on('toWindow', (event, args) => callback(args))
  },
  // Settings changed here, in the tray or by the main process: { name: value }.
  onSettings: (callback) => {
    ipcRenderer.on('settings:changed', (event, changes) => callback(changes))
  }
})
