import { useState, useEffect, useRef } from 'react'
import { useSerial } from './hooks/useSerial'
import { ConnectionPanel } from './components/ConnectionPanel'
import { SdCardPanel } from './components/SdCardPanel'
import { PlayedPanel } from './components/PlayedPanel'
import { DisplayPanel } from './components/DisplayPanel'
import { WaveformVisualizer } from './components/WaveformVisualizer'
import { Cpu, Monitor, Play, Pause, Square, Volume2, VolumeX, Shuffle } from 'lucide-react'
import { cn } from './lib/utils'

type Tab = 'overview' | 'display'

function parseBpmFromPath(path: string): number | null {
  const filename = path.split('/').pop() || ''
  const match = filename.match(/^(\d+)_/)
  return match ? parseInt(match[1], 10) : null
}

function cleanTrackName(path: string): string {
  let name = path.split('/').pop()?.replace(/\.[^.]+$/, '') ?? path
  name = name.replace(/^(\d+)_/, '') // remove "120_" prefix
  return name.replace(/_/g, ' ')
}

function trackName(path: string): string {
  return cleanTrackName(path)
}

function App(): React.JSX.Element {
  const { 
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
  } = useSerial()
  
  const [tab, setTab] = useState<Tab>('overview')
  const prevStatus = useRef(state.status)

  const bpmA = state.currentTrackA ? parseBpmFromPath(state.currentTrackA) : null
  const bpmB = state.currentTrackB ? parseBpmFromPath(state.currentTrackB) : null

  const effectiveBpmA = bpmA ? (bpmA * state.speedA).toFixed(1) : null
  const effectiveBpmB = bpmB ? (bpmB * state.speedB).toFixed(1) : null

  // Local files loaded for visualizer
  const [localFileA, setLocalFileA] = useState<File | null>(null)
  const [localFileB, setLocalFileB] = useState<File | null>(null)

  useEffect(() => {
    if (state.status === 'connected' && prevStatus.current !== 'connected') {
      requestFiles()
      send('CMD:GET_DISPLAY')
    }
    prevStatus.current = state.status
  }, [state.status, requestFiles, send])

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
  }

  const handleDrop = (deck: 'A' | 'B', e: React.DragEvent) => {
    e.preventDefault()
    const files = e.dataTransfer.files
    if (files && files.length > 0) {
      const file = files[0]
      if (deck === 'A') {
        setLocalFileA(file)
      } else {
        setLocalFileB(file)
      }
      // Play filename on ESP32
      const name = file.name.startsWith('/') ? file.name : '/' + file.name
      playTrack(deck, name)
    } else {
      const path = e.dataTransfer.getData('text/plain')
      if (path) {
        if (deck === 'A') {
          setLocalFileA(null)
        } else {
          setLocalFileB(null)
        }
        playTrack(deck, path)
      }
    }
  }

  return (
    <div className="flex flex-col h-screen bg-[hsl(222,47%,6%)] text-zinc-100 select-none">
      <ConnectionPanel
        state={state}
        onRefresh={refreshPorts}
        onConnect={connect}
        onDisconnect={disconnect}
      />

      <div className="flex-1 flex overflow-hidden">
        <SdCardPanel
          files={state.files}
          sdSpace={state.sdSpace}
          loading={state.loadingFiles}
          connected={state.status === 'connected'}
          sdCardStatus={state.sdCardStatus}
          onSendToPanel={(text, panel) => send(`CMD:SET_${panel}:${text}`)}
          onPlayTrack={(path) => playTrack('A', path)} // Default double click plays on Deck A
        />

        <main className="flex-1 flex flex-col overflow-hidden">
          {/* Tab bar */}
          <div className="flex border-b border-zinc-800 px-4">
            {([
              { id: 'overview', label: 'Mixer Overview', icon: Cpu },
              { id: 'display',  label: 'TFT Display',  icon: Monitor }
            ] as { id: Tab; label: string; icon: React.ElementType }[]).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={cn(
                  'flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium border-b-2 -mb-px transition-colors',
                  tab === id
                    ? 'border-purple-500 text-purple-400'
                    : 'border-transparent text-zinc-500 hover:text-zinc-300'
                )}
              >
                <Icon size={13} />
                {label}
              </button>
            ))}
          </div>

          {/* Tab content */}
          <div className="flex-1 flex flex-col overflow-y-auto p-6 space-y-6">
            {tab === 'overview' && (
              state.status === 'connected' ? (
                <div className="w-full max-w-5xl mx-auto space-y-6">
                  {/* Board Info & Status Bar */}
                  <div className="bg-zinc-900/40 backdrop-blur-md border border-zinc-800/80 px-5 py-3 rounded-xl shadow-xl flex items-center gap-4">
                    <div className="p-2 rounded-lg bg-purple-500/10 border border-purple-500/20">
                      <Cpu size={18} className="text-purple-400" />
                    </div>
                    <div>
                      <h2 className="text-xs font-semibold text-zinc-200 uppercase tracking-wider">ESP32 Dual-Deck Controller</h2>
                      <p className="text-[10px] text-zinc-500">Port: {state.connectedPort}</p>
                    </div>
                    {state.sdSpace && (
                      <div className="ml-6 text-[10px] text-zinc-400 font-mono">
                        SD Space: {((state.sdSpace.total - state.sdSpace.free) / 1_048_576).toFixed(0)}MB / {(state.sdSpace.total / 1_048_576).toFixed(0)}MB used
                      </div>
                    )}
                    <div className="ml-auto flex items-center gap-1.5 bg-green-500/10 border border-green-500/20 px-2.5 py-1 rounded-full">
                      <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                      <span className="text-[9px] font-bold text-green-400 uppercase tracking-widest">Active</span>
                    </div>
                  </div>

                  {/* Dual Decks Container */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* DECK A */}
                    <div
                      onDragOver={handleDragOver}
                      onDrop={(e) => handleDrop('A', e)}
                      className={cn(
                        'bg-zinc-900/50 backdrop-blur-md border rounded-2xl p-5 space-y-4 relative overflow-hidden transition-all duration-300',
                        state.isPlayingA && !state.isPausedA ? 'border-green-500/40 shadow-lg shadow-green-950/20' : 'border-zinc-800',
                        'hover:bg-zinc-900/75'
                      )}
                    >
                      {/* Top Gradient bar for color coding */}
                      <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-green-600 to-emerald-400" />

                      <div className="flex justify-between items-start">
                        <div className="min-w-0 flex-1 pr-3">
                          <span className="text-[8px] font-bold text-green-400 tracking-widest uppercase">DECK A</span>
                          <div className="flex items-center gap-2 mt-0.5">
                            <h3 className="text-sm font-semibold text-zinc-200 truncate">
                              {state.currentTrackA ? trackName(state.currentTrackA) : 'Drop Track Here'}
                            </h3>
                            {effectiveBpmA && (
                              <span className="px-1.5 py-0.2 text-[9px] font-bold bg-green-500/20 text-green-300 border border-green-500/30 rounded flex-shrink-0">
                                {effectiveBpmA} BPM
                              </span>
                            )}
                          </div>
                          <p className="text-[9px] text-zinc-500 font-mono truncate mt-0.5">
                            {state.currentTrackA || 'Drag from SD panel or drop local file'}
                          </p>
                          {state.playErrorA && (
                            <div className="text-[10px] font-mono font-semibold text-red-400 bg-red-950/20 border border-red-500/20 px-2 py-1 mt-1 rounded uppercase tracking-wider animate-pulse">
                              Error: {state.playErrorA.replace(/_/g, ' ')}
                            </div>
                          )}
                        </div>
                        <div className="h-2 w-2 rounded-full bg-green-500 mt-1 animate-pulse" style={{ opacity: state.isPlayingA && !state.isPausedA ? 1 : 0 }} />
                      </div>

                      {/* Waveform Visualizer */}
                      <WaveformVisualizer
                        trackName={state.currentTrackA}
                        progress={state.progressA}
                        accentColor="#22c55e"
                        localFile={localFileA}
                      />

                      {/* Tempo / Pitch Control */}
                      <div className="flex items-center gap-4 bg-zinc-950/40 p-2.5 rounded-xl border border-zinc-800/60">
                        <div className="flex flex-col flex-1">
                          <div className="flex justify-between items-center mb-1">
                            <span className="text-[10px] text-zinc-500 font-mono">TEMPO</span>
                            <span className="text-[10px] text-green-400 font-mono font-semibold">
                              {state.speedA > 1.0 ? '+' : ''}{((state.speedA - 1.0) * 100).toFixed(1)}% ({state.speedA.toFixed(3)}x)
                            </span>
                          </div>
                          <input
                            type="range"
                            min="0.90"
                            max="1.10"
                            step="0.001"
                            value={state.speedA}
                            onChange={(e) => setSpeed('A', parseFloat(e.target.value))}
                            className="w-full h-1 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-green-500 focus:outline-none"
                          />
                        </div>
                        <button
                          disabled={!bpmA || !bpmB || !state.isPlayingA}
                          onClick={() => {
                            if (bpmA && bpmB) {
                              setSpeed('A', bpmB / bpmA)
                            }
                          }}
                          className={cn(
                            'px-2.5 py-1.5 rounded-lg text-[10px] font-bold border border-green-500/30 bg-green-500/10 text-green-400',
                            'hover:bg-green-500/25 transition-all active:scale-95 disabled:opacity-40 disabled:pointer-events-none'
                          )}
                          title="Sync Tempo to Deck B"
                        >
                          SYNC
                        </button>
                      </div>

                      {/* Deck A Controls */}
                      <div className="flex items-center justify-between pt-2">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => stopTrack('A')}
                            disabled={!state.currentTrackA}
                            className={cn(
                              'p-2.5 rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-red-400 hover:border-red-500/20 transition-all active:scale-95 disabled:opacity-40 disabled:pointer-events-none'
                            )}
                            title="Stop Deck A"
                          >
                            <Square size={12} fill="currentColor" />
                          </button>

                          <button
                            onClick={() => state.isPausedA ? resumeTrack('A') : pauseTrack('A')}
                            disabled={!state.isPlayingA && !state.isPausedA}
                            className={cn(
                              'p-2.5 rounded-lg text-white shadow-md transition-all active:scale-95 disabled:opacity-40 disabled:pointer-events-none',
                              state.isPausedA 
                                ? 'bg-green-600 hover:bg-green-500 shadow-green-950/20' 
                                : 'bg-zinc-800 border border-zinc-700 hover:bg-zinc-700'
                            )}
                            title={state.isPausedA ? 'Resume' : 'Pause'}
                          >
                            {state.isPausedA ? <Play size={12} fill="currentColor" /> : <Pause size={12} fill="currentColor" />}
                          </button>
                        </div>

                        {/* Deck A Volume Slider */}
                        <div className="flex items-center gap-2 w-1/2">
                          {state.volumeA === 0 ? <VolumeX size={13} className="text-zinc-650" /> : <Volume2 size={13} className="text-green-400" />}
                          <input
                            type="range"
                            min="0"
                            max="100"
                            value={state.volumeA}
                            onChange={(e) => setVolume('A', parseInt(e.target.value, 10))}
                            className="w-full h-1 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-green-500 focus:outline-none"
                          />
                          <span className="text-[10px] font-mono text-zinc-400 w-8 text-right">{state.volumeA}%</span>
                        </div>
                      </div>
                    </div>

                    {/* DECK B */}
                    <div
                      onDragOver={handleDragOver}
                      onDrop={(e) => handleDrop('B', e)}
                      className={cn(
                        'bg-zinc-900/50 backdrop-blur-md border rounded-2xl p-5 space-y-4 relative overflow-hidden transition-all duration-300',
                        state.isPlayingB && !state.isPausedB ? 'border-blue-500/40 shadow-lg shadow-blue-950/20' : 'border-zinc-800',
                        'hover:bg-zinc-900/75'
                      )}
                    >
                      {/* Top Gradient bar for color coding */}
                      <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-600 to-cyan-400" />

                      <div className="flex justify-between items-start">
                        <div className="min-w-0 flex-1 pr-3">
                          <span className="text-[8px] font-bold text-blue-400 tracking-widest uppercase">DECK B</span>
                          <div className="flex items-center gap-2 mt-0.5">
                            <h3 className="text-sm font-semibold text-zinc-200 truncate">
                              {state.currentTrackB ? trackName(state.currentTrackB) : 'Drop Track Here'}
                            </h3>
                            {effectiveBpmB && (
                              <span className="px-1.5 py-0.2 text-[9px] font-bold bg-blue-500/20 text-blue-300 border border-blue-500/30 rounded flex-shrink-0">
                                {effectiveBpmB} BPM
                              </span>
                            )}
                          </div>
                          <p className="text-[9px] text-zinc-500 font-mono truncate mt-0.5">
                            {state.currentTrackB || 'Drag from SD panel or drop local file'}
                          </p>
                          {state.playErrorB && (
                            <div className="text-[10px] font-mono font-semibold text-red-400 bg-red-950/20 border border-red-500/20 px-2 py-1 mt-1 rounded uppercase tracking-wider animate-pulse">
                              Error: {state.playErrorB.replace(/_/g, ' ')}
                            </div>
                          )}
                        </div>
                        <div className="h-2 w-2 rounded-full bg-blue-500 mt-1 animate-pulse" style={{ opacity: state.isPlayingB && !state.isPausedB ? 1 : 0 }} />
                      </div>

                      {/* Waveform Visualizer */}
                      <WaveformVisualizer
                        trackName={state.currentTrackB}
                        progress={state.progressB}
                        accentColor="#3b82f6"
                        localFile={localFileB}
                      />

                      {/* Tempo / Pitch Control */}
                      <div className="flex items-center gap-4 bg-zinc-950/40 p-2.5 rounded-xl border border-zinc-800/60">
                        <div className="flex flex-col flex-1">
                          <div className="flex justify-between items-center mb-1">
                            <span className="text-[10px] text-zinc-500 font-mono">TEMPO</span>
                            <span className="text-[10px] text-blue-400 font-mono font-semibold">
                              {state.speedB > 1.0 ? '+' : ''}{((state.speedB - 1.0) * 100).toFixed(1)}% ({state.speedB.toFixed(3)}x)
                            </span>
                          </div>
                          <input
                            type="range"
                            min="0.90"
                            max="1.10"
                            step="0.001"
                            value={state.speedB}
                            onChange={(e) => setSpeed('B', parseFloat(e.target.value))}
                            className="w-full h-1 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-blue-500 focus:outline-none"
                          />
                        </div>
                        <button
                          disabled={!bpmA || !bpmB || !state.isPlayingB}
                          onClick={() => {
                            if (bpmA && bpmB) {
                              setSpeed('B', bpmA / bpmB)
                            }
                          }}
                          className={cn(
                            'px-2.5 py-1.5 rounded-lg text-[10px] font-bold border border-blue-500/30 bg-blue-500/10 text-blue-400',
                            'hover:bg-blue-500/25 transition-all active:scale-95 disabled:opacity-40 disabled:pointer-events-none'
                          )}
                          title="Sync Tempo to Deck A"
                        >
                          SYNC
                        </button>
                      </div>

                      {/* Deck B Controls */}
                      <div className="flex items-center justify-between pt-2">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => stopTrack('B')}
                            disabled={!state.currentTrackB}
                            className={cn(
                              'p-2.5 rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-red-400 hover:border-red-500/20 transition-all active:scale-95 disabled:opacity-40 disabled:pointer-events-none'
                            )}
                            title="Stop Deck B"
                          >
                            <Square size={12} fill="currentColor" />
                          </button>

                          <button
                            onClick={() => state.isPausedB ? resumeTrack('B') : pauseTrack('B')}
                            disabled={!state.isPlayingB && !state.isPausedB}
                            className={cn(
                              'p-2.5 rounded-lg text-white shadow-md transition-all active:scale-95 disabled:opacity-40 disabled:pointer-events-none',
                              state.isPausedB 
                                ? 'bg-blue-600 hover:bg-blue-500 shadow-blue-950/20' 
                                : 'bg-zinc-800 border border-zinc-700 hover:bg-zinc-700'
                            )}
                            title={state.isPausedB ? 'Resume' : 'Pause'}
                          >
                            {state.isPausedB ? <Play size={12} fill="currentColor" /> : <Pause size={12} fill="currentColor" />}
                          </button>
                        </div>

                        {/* Deck B Volume Slider */}
                        <div className="flex items-center gap-2 w-1/2">
                          {state.volumeB === 0 ? <VolumeX size={13} className="text-zinc-650" /> : <Volume2 size={13} className="text-blue-400" />}
                          <input
                            type="range"
                            min="0"
                            max="100"
                            value={state.volumeB}
                            onChange={(e) => setVolume('B', parseInt(e.target.value, 10))}
                            className="w-full h-1 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-blue-500 focus:outline-none"
                          />
                          <span className="text-[10px] font-mono text-zinc-400 w-8 text-right">{state.volumeB}%</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Crossfader Card */}
                  <div className="bg-zinc-900/40 backdrop-blur-md border border-zinc-800 p-6 rounded-2xl shadow-xl space-y-4">
                    <div className="flex justify-between items-center text-xs">
                      <span className="font-semibold text-green-400 uppercase tracking-wider">Deck A</span>
                      <span className="font-bold text-purple-400 flex items-center gap-1">
                        <Shuffle size={13} />
                        Crossfader: {state.crossfader}%
                      </span>
                      <span className="font-semibold text-blue-400 uppercase tracking-wider">Deck B</span>
                    </div>

                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={state.crossfader}
                      onChange={(e) => setCrossfader(parseInt(e.target.value, 10))}
                      className="w-full h-2 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-purple-550 focus:outline-none"
                    />
                    <div className="flex justify-between text-[9px] text-zinc-500 font-mono">
                      <span>100% DECK A</span>
                      <span>50% BLEND</span>
                      <span>100% DECK B</span>
                    </div>
                  </div>

                  {state.lastEvent && (
                    <div className="px-4 py-2 bg-zinc-900/30 border border-zinc-800/80 rounded-md font-mono text-[10px] text-zinc-500 text-center">
                      Last raw event: <span className="text-purple-450">{state.lastEvent}</span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-center space-y-4 w-full max-w-sm mx-auto my-auto">
                  <div className="flex justify-center">
                    <div className="p-4 rounded-full bg-zinc-850 border border-zinc-800 animate-bounce">
                      <Cpu size={40} className="text-purple-400" />
                    </div>
                  </div>
                  <h1 className="text-2xl font-bold text-zinc-100">ESP32 DJ Mixer</h1>
                  <p className="text-zinc-500 text-sm">Please connect to your ESP32 controller using the Connection Panel above to begin mixing.</p>
                </div>
              )
            )}

            {tab === 'display' && (
              <DisplayPanel
                displayA={state.displayA}
                displayB={state.displayB}
                activePanel={null}
                connected={state.status === 'connected'}
                onSetA={(text) => send(`CMD:SET_A:${text}`)}
                onSetB={(text) => send(`CMD:SET_B:${text}`)}
              />
            )}
          </div>
        </main>

        <PlayedPanel
          tracks={state.playedTracks}
          connected={state.status === 'connected'}
        />
      </div>
    </div>
  )
}

export default App
