import { useState, useEffect, useCallback, useRef } from 'react'
import type { PortInfo } from '../../../preload/index.d'

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error'

export type SerialState = {
  status: ConnectionStatus
  connectedPort: string | null
  ports: PortInfo[]
  error: string | null
  lastEvent: string | null
}

export function useSerial() {
  const [state, setState] = useState<SerialState>({
    status: 'disconnected',
    connectedPort: null,
    ports: [],
    error: null,
    lastEvent: null
  })

  const connectedPortRef = useRef<string | null>(null)

  const refreshPorts = useCallback(async () => {
    const ports = await window.serial.listPorts()
    setState((s) => ({ ...s, ports }))
    return ports
  }, [])

  const connect = useCallback(async (path: string) => {
    setState((s) => ({ ...s, status: 'connecting', error: null }))
    const result = await window.serial.connect(path)
    if (result.ok) {
      connectedPortRef.current = path
      setState((s) => ({ ...s, status: 'connected', connectedPort: path, error: null }))
    } else {
      setState((s) => ({ ...s, status: 'error', error: result.error ?? 'Unknown error' }))
    }
  }, [])

  const disconnect = useCallback(async () => {
    await window.serial.disconnect()
    connectedPortRef.current = null
    setState((s) => ({ ...s, status: 'disconnected', connectedPort: null }))
  }, [])

  const send = useCallback((cmd: string) => {
    window.serial.send(cmd)
  }, [])

  useEffect(() => {
    window.serial.onEvent((event) => {
      setState((s) => ({ ...s, lastEvent: event }))
    })

    window.serial.onDisconnected(() => {
      connectedPortRef.current = null
      setState((s) => ({
        ...s,
        status: 'disconnected',
        connectedPort: null,
        error: 'Device disconnected unexpectedly'
      }))
    })

    refreshPorts()

    return () => {
      window.serial.removeAllListeners()
    }
  }, [refreshPorts])

  return { state, refreshPorts, connect, disconnect, send }
}
