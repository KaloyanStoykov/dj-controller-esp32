import { ElectronAPI } from '@electron-toolkit/preload'

export type PortInfo = {
  path: string
  manufacturer?: string
  serialNumber?: string
  vendorId?: string
  productId?: string
}

export type SerialAPI = {
  listPorts: () => Promise<PortInfo[]>
  connect: (path: string) => Promise<{ ok: boolean; error?: string }>
  disconnect: () => Promise<void>
  send: (cmd: string) => Promise<void>
  onEvent: (cb: (event: string) => void) => void
  onDisconnected: (cb: () => void) => void
  removeAllListeners: () => void
}

declare global {
  interface Window {
    electron: ElectronAPI
    serial: SerialAPI
  }
}
