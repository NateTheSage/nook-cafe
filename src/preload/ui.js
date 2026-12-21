'use strict'

// Bridge for the main window. The page has no Node.js access; it can only
// use the calls below.

const { contextBridge, ipcRenderer } = require('electron')

const SEND = new Set(['toPlayer', 'min', 'close', 'quit', 'openProject', 'clearSettings', 'library:download', 'ui:ready', 'ui:openUpdate'])

contextBridge.exposeInMainWorld('nook', {
  init: () => ipcRenderer.invoke('ui:init'),
  setLook: (look) => ipcRenderer.invoke('ui:setLook', look),
  answerMusicOffer: (answer) => ipcRenderer.invoke('ui:musicOffer', answer),
  setUpdateCheck: (enabled) => ipcRenderer.invoke('ui:setUpdateCheck', enabled),
  send: (channel, arg) => {
    if (SEND.has(channel)) ipcRenderer.send(channel, arg)
  },
  onMessage: (callback) => {
    ipcRenderer.on('toWindow', (event, args) => callback(args))
  }
})
