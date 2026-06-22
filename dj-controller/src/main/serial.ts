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

function setupPortListeners(port: SerialPort): void {
  let rxBuffer = ''
  port.on('data', (chunk: Buffer) => {
    rxBuffer += chunk.toString()
    let boundary = rxBuffer.indexOf('\n')
    while (boundary !== -1) {
      const line = rxBuffer.slice(0, boundary).trim()
      rxBuffer = rxBuffer.slice(boundary + 1)
      if (line.startsWith('EVT:')) {
        const win = BrowserWindow.getAllWindows()[0]
        win?.webContents.send('serial:event', line.slice(4))
      }
      boundary = rxBuffer.indexOf('\n')
    }
  })

  port.on('close', () => {
    activePort = null
    const win = BrowserWindow.getAllWindows()[0]
    win?.webContents.send('serial:disconnected')
  })
}

ipcMain.handle('serial:list', async (): Promise<PortInfo[]> => {
  const ports = await SerialPort.list()
  return ports
    .filter((p) => p.vendorId != null) // exclude legacy ttyS* ports — USB devices always have a vendorId
    .map((p) => ({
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
    const port = new SerialPort({ path, baudRate: 115200, autoOpen: false, hupcl: false })

    port.open((err) => {
      if (err) {
        resolve({ ok: false, error: err.message })
        return
      }

      // PING handshake — confirm the ESP32 is on the other end
      let rxBuf = ''
      let done = false

      const onData = (chunk: Buffer) => {
        rxBuf += chunk.toString()
        if (rxBuf.includes('EVT:PONG')) {
          if (done) return
          done = true
          clearTimeout(timer)
          port.removeListener('data', onData)
          activePort = port
          setupPortListeners(port)
          resolve({ ok: true })
        }
      }

      const timer = setTimeout(() => {
        if (done) return
        done = true
        port.removeListener('data', onData)
        port.close()
        resolve({ ok: false, error: 'No response from board — is this the right port?' })
      }, 2000)

      port.on('data', onData)
      port.write('PING\n')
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
