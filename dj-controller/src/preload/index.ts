import { contextBridge, ipcRenderer } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'

const serialAPI = {
  listPorts: () => ipcRenderer.invoke('serial:list'),
  connect: (path: string) => ipcRenderer.invoke('serial:connect', path),
  disconnect: () => ipcRenderer.invoke('serial:disconnect'),
  send: (cmd: string) => ipcRenderer.invoke('serial:send', cmd),
  onEvent: (cb: (event: string) => void) => {
    ipcRenderer.on('serial:event', (_, event) => cb(event))
  },
  onDisconnected: (cb: () => void) => {
    ipcRenderer.on('serial:disconnected', () => cb())
  },
  removeAllListeners: () => {
    ipcRenderer.removeAllListeners('serial:event')
    ipcRenderer.removeAllListeners('serial:disconnected')
  }
}

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('serial', serialAPI)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore
  window.electron = electronAPI
  // @ts-ignore
  window.serial = serialAPI
}
