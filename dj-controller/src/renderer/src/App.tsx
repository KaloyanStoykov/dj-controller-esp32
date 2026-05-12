import { useSerial } from './hooks/useSerial'
import { ConnectionPanel } from './components/ConnectionPanel'
import { Cpu } from 'lucide-react'

function App(): React.JSX.Element {
  const { state, refreshPorts, connect, disconnect } = useSerial()

  return (
    <div className="flex flex-col h-screen bg-[hsl(222,47%,6%)] text-zinc-100">
      <ConnectionPanel
        state={state}
        onRefresh={refreshPorts}
        onConnect={connect}
        onDisconnect={disconnect}
      />

      <main className="flex-1 flex items-center justify-center">
        <div className="text-center space-y-4">
          <div className="flex justify-center">
            <div className="p-4 rounded-full bg-zinc-800 border border-zinc-700">
              <Cpu size={40} className="text-purple-400" />
            </div>
          </div>
          <h1 className="text-2xl font-bold text-zinc-100">DJ Controller</h1>
          <p className="text-zinc-500 text-sm">
            {state.status === 'connected'
              ? 'Board connected — UI coming soon'
              : 'Connect your ESP32 to get started'}
          </p>

          {state.lastEvent && (
            <div className="mt-6 px-4 py-2 bg-zinc-800 border border-zinc-700 rounded-md font-mono text-xs text-zinc-400">
              Last event: <span className="text-purple-400">{state.lastEvent}</span>
            </div>
          )}
        </div>
      </main>
    </div>
  )
}

export default App
