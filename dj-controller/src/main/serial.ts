import { ipcMain, BrowserWindow } from 'electron'
import { SerialPort } from 'serialport'

let activePort: SerialPort | null = null

export type PortInfo = {
  path: string
  manufacturer?: string
  serialNumber?: string
  vendorId?: string
  productId?: string
}

ipcMain.handle('serial:list', async (): Promise<PortInfo[]> => {
  const ports = await SerialPort.list()
  return ports.map((p) => ({
    path: p.path,
    manufacturer: p.manufacturer,
    serialNumber: p.serialNumber,
    vendorId: p.vendorId,
    productId: p.productId
  }))
})

ipcMain.handle('serial:connect', async (_, path: string): Promise<{ ok: boolean; error?: string }> => {
  if (activePort?.isOpen) {
    activePort.close()
    activePort = null
  }

  return new Promise((resolve) => {
    const port = new SerialPort({ path, baudRate: 115200, autoOpen: false })

    port.open((err) => {
      if (err) {
        resolve({ ok: false, error: err.message })
        return
      }

      activePort = port

      port.on('data', (chunk: Buffer) => {
        const line = chunk.toString().trim()
        if (line.startsWith('EVT:')) {
          const win = BrowserWindow.getAllWindows()[0]
          win?.webContents.send('serial:event', line.slice(4))
        }
      })

      port.on('close', () => {
        activePort = null
        const win = BrowserWindow.getAllWindows()[0]
        win?.webContents.send('serial:disconnected')
      })

      resolve({ ok: true })
    })
  })
})

ipcMain.handle('serial:disconnect', async (): Promise<void> => {
  if (activePort?.isOpen) {
    activePort.close()
    activePort = null
  }
})

ipcMain.handle('serial:send', async (_, cmd: string): Promise<void> => {
  if (activePort?.isOpen) {
    activePort.write(`${cmd}\n`)
  }
})
