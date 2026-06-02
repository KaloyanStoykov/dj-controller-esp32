import { useState } from 'react'
import { RefreshCw, Plug, Unplug, ChevronDown } from 'lucide-react'
import { cn } from '../lib/utils'
import type { SerialState } from '../hooks/useSerial'
import type { PortInfo } from '../../../preload/index.d'

type Props = {
  state: SerialState
  onRefresh: () => void
  onConnect: (path: string) => void
  onDisconnect: () => void
}

const statusConfig = {
  disconnected: {
    dot: 'bg-zinc-500',
    text: 'text-zinc-400',
    label: 'Disconnected'
  },
  connecting: {
    dot: 'bg-yellow-400 animate-pulse',
    text: 'text-yellow-400',
    label: 'Connecting…'
  },
  connected: {
    dot: 'bg-green-400',
    text: 'text-green-400',
    label: 'Connected'
  },
  error: {
    dot: 'bg-red-500',
    text: 'text-red-400',
    label: 'Error'
  }
}

function PortSelect({
  ports,
  selected,
  onChange,
  disabled
}: {
  ports: PortInfo[]
  selected: string
  onChange: (v: string) => void
  disabled: boolean
}) {
  return (
    <div className="relative">
      <select
        value={selected}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled || ports.length === 0}
        className={cn(
          'appearance-none w-full bg-zinc-800 border border-zinc-700 rounded-md',
          'px-3 py-2 pr-8 text-sm text-zinc-200 cursor-pointer',
          'focus:outline-none focus:ring-1 focus:ring-purple-500',
          'disabled:opacity-40 disabled:cursor-not-allowed'
        )}
      >
        {ports.length === 0 ? (
          <option value="">No ports found</option>
        ) : (
          <>
            <option value="">Select a port…</option>
            {ports.map((p) => (
              <option key={p.path} value={p.path}>
                {p.path}
                {p.manufacturer ? ` — ${p.manufacturer}` : ''}
              </option>
            ))}
          </>
        )}
      </select>
      <ChevronDown
        size={14}
        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 pointer-events-none"
      />
    </div>
  )
}

export function ConnectionPanel({ state, onRefresh, onConnect, onDisconnect }: Props) {
  const [selectedPort, setSelectedPort] = useState('')
  const cfg = statusConfig[state.status]
  const isConnected = state.status === 'connected'
  const isBusy = state.status === 'connecting'

  return (
    <div className="flex items-center gap-3 px-4 py-2.5 bg-zinc-900 border-b border-zinc-800">
      {/* Status indicator */}
      <div className="flex items-center gap-2 min-w-0">
        <span className={cn('w-2 h-2 rounded-full flex-shrink-0', cfg.dot)} />
        <span className={cn('text-sm font-medium', cfg.text)}>{cfg.label}</span>
        {isConnected && (
          <span className="text-sm text-zinc-500 font-mono truncate">{state.connectedPort}</span>
        )}
      </div>

      <div className="flex-1" />

      {!isConnected && (
        <>
          <PortSelect
            ports={state.ports}
            selected={selectedPort}
            onChange={setSelectedPort}
            disabled={isBusy}
          />

          <button
            onClick={onRefresh}
            disabled={isBusy}
            title="Refresh ports"
            className={cn(
              'p-2 rounded-md text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800',
              'transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
            )}
          >
            <RefreshCw size={15} />
          </button>

          <button
            onClick={() => selectedPort && onConnect(selectedPort)}
            disabled={!selectedPort || isBusy}
            className={cn(
              'flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium',
              'bg-purple-600 hover:bg-purple-500 text-white transition-colors',
              'disabled:opacity-40 disabled:cursor-not-allowed'
            )}
          >
            <Plug size={14} />
            Connect
          </button>
        </>
      )}

      {isConnected && (
        <button
          onClick={onDisconnect}
          className={cn(
            'flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium',
            'bg-zinc-700 hover:bg-zinc-600 text-zinc-200 transition-colors'
          )}
        >
          <Unplug size={14} />
          Disconnect
        </button>
      )}

      {state.error && (
        <span className="text-xs text-red-400 max-w-48 truncate" title={state.error}>
          {state.error}
        </span>
      )}
    </div>
  )
}
