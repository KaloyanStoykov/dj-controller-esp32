import { useState, useEffect, useCallback, useRef } from 'react'
import type { PortInfo } from '../../../preload/index.d'

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error'

export type FileEntry = {
  path: string
  size: number
}

export type SdSpace = {
  free: number
  total: number
}

export type PlayedTrack = {
  path: string
  playedAt: Date
}

export type SerialState = {
  status: ConnectionStatus
  connectedPort: string | null
  ports: PortInfo[]
  error: string | null
  lastEvent: string | null
  files: FileEntry[]
  sdSpace: SdSpace | null
  loadingFiles: boolean
  playedTracks: PlayedTrack[]
  displayA: string
  displayB: string
  sdCardStatus: 'unknown' | 'ok' | 'failed'

  // Deck A State
  isPlayingA: boolean
  isPausedA: boolean
  currentTrackA: string | null
  volumeA: number
  progressA: number // 0 to 1 percentage
  playErrorA: string | null
  speedA: number

  // Deck B State
  isPlayingB: boolean
  isPausedB: boolean
  currentTrackB: string | null
  volumeB: number
  progressB: number // 0 to 1 percentage
  playErrorB: string | null
  speedB: number

  crossfader: number // 0 to 100
}

export function useSerial() {
  const [state, setState] = useState<SerialState>({
    status: 'disconnected',
    connectedPort: null,
    ports: [],
    error: null,
    lastEvent: null,
    files: [],
    sdSpace: null,
    loadingFiles: false,
    playedTracks: [],
    displayA: '',
    displayB: '',
    sdCardStatus: 'unknown',
    isPlayingA: false,
    isPausedA: false,
    currentTrackA: null,
    volumeA: 100,
    progressA: 0,
    playErrorA: null,
    speedA: 1.0,
    isPlayingB: false,
    isPausedB: false,
    currentTrackB: null,
    volumeB: 100,
    progressB: 0,
    playErrorB: null,
    speedB: 1.0,
    crossfader: 50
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
    setState((s) => ({
      ...s,
      status: 'disconnected',
      connectedPort: null,
      files: [],
      sdSpace: null,
      loadingFiles: false,
      playedTracks: [],
      displayA: '',
      displayB: '',
      sdCardStatus: 'unknown',
      playErrorA: null,
      playErrorB: null
    }))
  }, [])

  const send = useCallback((cmd: string) => {
    window.serial.send(cmd)
  }, [])

  const requestFiles = useCallback(() => {
    setState((s) => ({ ...s, files: [], loadingFiles: true }))
    window.serial.send('CMD:LIST_FILES')
  }, [])

  // Dual deck helpers
  const playTrack = useCallback((deck: 'A' | 'B', path: string) => {
    window.serial.send(`CMD:PLAY:${deck}:${path}`)
  }, [])

  const pauseTrack = useCallback((deck: 'A' | 'B') => {
    window.serial.send(`CMD:PAUSE:${deck}`)
  }, [])

  const resumeTrack = useCallback((deck: 'A' | 'B') => {
    window.serial.send(`CMD:RESUME:${deck}`)
  }, [])

  const stopTrack = useCallback((deck: 'A' | 'B') => {
    window.serial.send(`CMD:STOP:${deck}`)
  }, [])

  const setVolume = useCallback((deck: 'A' | 'B', vol: number) => {
    window.serial.send(`CMD:SET_VOL:${deck}:${vol}`)
  }, [])

  const setCrossfader = useCallback((val: number) => {
    window.serial.send(`CMD:CROSSFADER:${val}`)
  }, [])

  const setSpeed = useCallback((deck: 'A' | 'B', spd: number) => {
    window.serial.send(`CMD:SET_SPEED:${deck}:${spd.toFixed(4)}`)
  }, [])

  useEffect(() => {
    window.serial.onEvent((event) => {
      if (event.startsWith('FILE:')) {
        const rest = event.slice(5)
        const lastColon = rest.lastIndexOf(':')
        const path = rest.slice(0, lastColon)
        const size = parseInt(rest.slice(lastColon + 1), 10)
        setState((s) => ({ ...s, files: [...s.files, { path, size }] }))
      } else if (event.startsWith('FILE_END:')) {
        const parts = event.slice(9).split(':')
        const free = parseInt(parts[0], 10)
        const total = parseInt(parts[1], 10)
        setState((s) => ({ ...s, sdSpace: { free, total }, loadingFiles: false }))
      } else if (event.startsWith('TRACK_PLAY:')) {
        const parts = event.split(':')
        const deck = parts[1] // 'A' or 'B'
        const path = parts.slice(2).join(':')
        setState((s) => {
          const update = deck === 'A'
            ? { isPlayingA: true, isPausedA: false, currentTrackA: path, playErrorA: null }
            : { isPlayingB: true, isPausedB: false, currentTrackB: path, playErrorB: null }
          return {
            ...s,
            ...update,
            playedTracks: [{ path, playedAt: new Date() }, ...s.playedTracks]
          }
        })
      } else if (event.startsWith('PLAY_FAIL:')) {
        const parts = event.split(':')
        const deck = parts[1]
        const reason = parts[2] || 'UNKNOWN'
        setState((s) => {
          const update = deck === 'A'
            ? { playErrorA: reason, isPlayingA: false, currentTrackA: null, progressA: 0 }
            : { playErrorB: reason, isPlayingB: false, currentTrackB: null, progressB: 0 }
          return { ...s, ...update }
        })
      } else if (event.startsWith('SD_OK')) {
        setState((s) => ({ ...s, sdCardStatus: 'ok' }))
      } else if (event.startsWith('SD_FAIL')) {
        setState((s) => ({ ...s, sdCardStatus: 'failed' }))
      } else if (event.startsWith('PROGRESS:')) {
        const parts = event.split(':')
        const deck = parts[1] // 'A' or 'B'
        const pos = parseInt(parts[2], 10)
        const total = parseInt(parts[3], 10)
        const percentage = total > 0 ? pos / total : 0
        setState((s) => {
          const update = deck === 'A' ? { progressA: percentage } : { progressB: percentage }
          return { ...s, ...update }
        })
      } else if (event.startsWith('TRACK_END:')) {
        const deck = event.slice(10) // 'A' or 'B'
        setState((s) => {
          const update = deck === 'A'
            ? { isPlayingA: false, isPausedA: false, currentTrackA: null, progressA: 0 }
            : { isPlayingB: false, isPausedB: false, currentTrackB: null, progressB: 0 }
          return { ...s, ...update }
        })
      } else if (event.startsWith('STOPPED:')) {
        const deck = event.slice(8) // 'A' or 'B'
        setState((s) => {
          const update = deck === 'A'
            ? { isPlayingA: false, isPausedA: false, currentTrackA: null, progressA: 0 }
            : { isPlayingB: false, isPausedB: false, currentTrackB: null, progressB: 0 }
          return { ...s, ...update }
        })
      } else if (event.startsWith('PAUSED:')) {
        const deck = event.slice(7) // 'A' or 'B'
        setState((s) => {
          const update = deck === 'A' ? { isPausedA: true } : { isPausedB: true }
          return { ...s, ...update }
        })
      } else if (event.startsWith('RESUMED:')) {
        const deck = event.slice(8) // 'A' or 'B'
        setState((s) => {
          const update = deck === 'A' ? { isPausedA: false } : { isPausedB: false }
          return { ...s, ...update }
        })
      } else if (event.startsWith('VOLUME:')) {
        const parts = event.split(':')
        if (parts.length === 3) {
          const deck = parts[1]
          const vol = parseInt(parts[2], 10)
          setState((s) => {
            const update = deck === 'A' ? { volumeA: vol } : { volumeB: vol }
            return { ...s, ...update }
          })
        } else {
          const vol = parseInt(parts[1], 10)
          setState((s) => ({ ...s, volumeA: vol, volumeB: vol }))
        }
      } else if (event.startsWith('CROSSFADER:')) {
        const val = parseInt(event.slice(11), 10)
        setState((s) => ({ ...s, crossfader: val }))
      } else if (event.startsWith('SPEED:')) {
        const parts = event.split(':')
        const deck = parts[1]
        const spd = parseFloat(parts[2])
        setState((s) => {
          const update = deck === 'A' ? { speedA: spd } : { speedB: spd }
          return { ...s, ...update }
        })
      } else if (event.startsWith('DISPLAY_A:')) {
        setState((s) => ({ ...s, displayA: event.slice(10) }))
      } else if (event.startsWith('DISPLAY_B:')) {
        setState((s) => ({ ...s, displayB: event.slice(10) }))
      } else {
        setState((s) => ({ ...s, lastEvent: event }))
      }
    })

    window.serial.onDisconnected(() => {
      connectedPortRef.current = null
      setState((s) => ({
        ...s,
        status: 'disconnected',
        connectedPort: null,
        error: 'Device disconnected unexpectedly',
        files: [],
        sdSpace: null,
        loadingFiles: false,
        playedTracks: [],
        sdCardStatus: 'unknown',
        playErrorA: null,
        playErrorB: null
      }))
    })

    refreshPorts()

    return () => {
      window.serial.removeAllListeners()
    }
  }, [refreshPorts])

  return { 
    state, 
    refreshPorts, 
    connect, 
    disconnect, 
    send, 
    requestFiles,
    playTrack,
    pauseTrack,
    resumeTrack,
    stopTrack,
    setVolume,
    setCrossfader,
    setSpeed
  }
}
