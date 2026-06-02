import { useState } from 'react'
import { useSerial } from './hooks/useSerial'
import { ConnectionPanel } from './components/ConnectionPanel'
import { SdCardPanel } from './components/SdCardPanel'
import { PlayedPanel } from './components/PlayedPanel'
import { Cpu, Send } from 'lucide-react'
import { cn } from './lib/utils'

function App(): React.JSX.Element {
  const { state, refreshPorts, connect, disconnect, send } = useSerial()
  const [cmdInput, setCmdInput] = useState('')

  const handleSend = () => {
    const trimmed = cmdInput.trim()
    if (!trimmed) return
    send(trimmed)
    setCmdInput('')
  }

  return (
    <div className="flex flex-col h-screen bg-[hsl(222,47%,6%)] text-zinc-100">
      <ConnectionPanel
        state={state}
        onRefresh={refreshPorts}
        onConnect={connect}
        onDisconnect={disconnect}
      />

      <div className="flex-1 flex overflow-hidden">
        <SdCardPanel />

        <main className="flex-1 flex items-center justify-center">
          <div className="text-center space-y-4 w-full max-w-sm px-4">
            <div className="flex justify-center">
              <div className="p-4 rounded-full bg-zinc-800 border border-zinc-700">
                <Cpu size={40} className="text-purple-400" />
              </div>
            </div>
            <h1 className="text-2xl font-bold text-zinc-100">DJ Controller</h1>
            <p className="text-zinc-500 text-sm">
              {state.status === 'connected'
                ? 'Board connected'
                : 'Connect your ESP32 to get started'}
            </p>

            {state.lastEvent && (
              <div className="px-4 py-2 bg-zinc-800 border border-zinc-700 rounded-md font-mono text-xs text-zinc-400">
                Last event: <span className="text-purple-400">{state.lastEvent}</span>
              </div>
            )}

            {state.status === 'connected' && (
              <div className="flex gap-2 mt-2">
                <input
                  type="text"
                  value={cmdInput}
                  onChange={(e) => setCmdInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                  placeholder="CMD:payload"
                  className={cn(
                    'flex-1 bg-zinc-800 border border-zinc-700 rounded-md',
                    'px-3 py-2 text-sm text-zinc-200 font-mono',
                    'focus:outline-none focus:ring-1 focus:ring-purple-500',
                    'placeholder:text-zinc-600'
                  )}
                />
                <button
                  onClick={handleSend}
                  disabled={!cmdInput.trim()}
                  className={cn(
                    'flex items-center gap-1.5 px-3 py-2 rounded-md text-sm font-medium',
                    'bg-purple-600 hover:bg-purple-500 text-white transition-colors',
                    'disabled:opacity-40 disabled:cursor-not-allowed'
                  )}
                >
                  <Send size={14} />
                </button>
              </div>
            )}
          </div>
        </main>

        <PlayedPanel />
      </div>
    </div>
  )
}

export default App
