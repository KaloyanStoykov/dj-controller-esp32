import { useState, useEffect } from 'react'
import { Monitor, Send } from 'lucide-react'
import { cn } from '../lib/utils'

type Props = {
  displayA: string
  displayB: string
  activePanel: 'A' | 'B' | null
  connected: boolean
  onSetA: (text: string) => void
  onSetB: (text: string) => void
}

function TftPreview({
  textA,
  textB,
  activePanel
}: {
  textA: string
  textB: string
  activePanel: 'A' | 'B' | null
}) {
  return (
    <div className="w-full aspect-square max-w-[240px] mx-auto rounded-lg overflow-hidden border-2 border-zinc-700 bg-black font-mono text-xs">
      {/* Panel A */}
      <div
        className={cn(
          'h-1/2 relative flex flex-col border-b border-zinc-800',
          activePanel === 'A' ? 'bg-[#001900]' : 'bg-[#080808]'
        )}
      >
        <div
          className={cn(
            'absolute inset-0 border-2 pointer-events-none',
            activePanel === 'A' ? 'border-[#07E0]' : 'border-zinc-800'
          )}
        />
        <span
          className={cn(
            'text-[10px] text-center pt-1.5 tracking-widest',
            activePanel === 'A' ? 'text-[#07E060]' : 'text-zinc-700'
          )}
        >
          PANEL A
        </span>
        <div
          className={cn(
            'flex-1 flex items-center justify-center px-2 text-center text-sm font-bold leading-tight',
            activePanel === 'A' ? 'text-white' : 'text-zinc-600'
          )}
        >
          {textA || <span className="text-zinc-800 italic text-xs">empty</span>}
        </div>
        {activePanel === 'A' && (
          <span className="text-[9px] text-[#07E060] px-1.5 pb-1">SELECTED</span>
        )}
      </div>

      {/* Panel B */}
      <div
        className={cn(
          'h-1/2 relative flex flex-col',
          activePanel === 'B' ? 'bg-[#000010]' : 'bg-[#080808]'
        )}
      >
        <div
          className={cn(
            'absolute inset-0 border-2 pointer-events-none',
            activePanel === 'B' ? 'border-[#001F]' : 'border-zinc-800'
          )}
        />
        <span
          className={cn(
            'text-[10px] text-center pt-1.5 tracking-widest',
            activePanel === 'B' ? 'text-[#007FFF]' : 'text-zinc-700'
          )}
        >
          PANEL B
        </span>
        <div
          className={cn(
            'flex-1 flex items-center justify-center px-2 text-center text-sm font-bold leading-tight',
            activePanel === 'B' ? 'text-white' : 'text-zinc-600'
          )}
        >
          {textB || <span className="text-zinc-800 italic text-xs">empty</span>}
        </div>
        {activePanel === 'B' && (
          <span className="text-[9px] text-[#007FFF] px-1.5 pb-1">SELECTED</span>
        )}
      </div>
    </div>
  )
}

function PanelInput({
  label,
  current,
  connected,
  accentClass,
  onSend
}: {
  label: string
  current: string
  connected: boolean
  accentClass: string
  onSend: (text: string) => void
}) {
  const [input, setInput] = useState('')

  useEffect(() => {
    setInput(current)
  }, [current])

  return (
    <div className="space-y-1.5">
      <label className={cn('text-xs font-semibold tracking-wider uppercase', accentClass)}>
        {label}
      </label>
      <div className="flex gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && connected && onSend(input)}
          disabled={!connected}
          maxLength={63}
          placeholder={connected ? 'Type text for this panel…' : 'Not connected'}
          className={cn(
            'flex-1 bg-zinc-800 border border-zinc-700 rounded-md',
            'px-3 py-1.5 text-sm text-zinc-200 font-mono',
            'focus:outline-none focus:ring-1 focus:ring-purple-500',
            'placeholder:text-zinc-600 disabled:opacity-40'
          )}
        />
        <button
          onClick={() => onSend(input)}
          disabled={!connected || !input.trim()}
          className={cn(
            'flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors',
            'bg-purple-600 hover:bg-purple-500 text-white',
            'disabled:opacity-40 disabled:cursor-not-allowed'
          )}
        >
          <Send size={13} />
        </button>
      </div>
    </div>
  )
}

export function DisplayPanel({ displayA, displayB, activePanel, connected, onSetA, onSetB }: Props) {
  return (
    <div className="flex flex-col gap-6 w-full max-w-sm">
      <div className="flex items-center gap-2">
        <Monitor size={16} className="text-purple-400" />
        <span className="text-sm font-semibold text-zinc-200">TFT Display</span>
        <span className={cn('ml-auto text-xs', connected ? 'text-green-500' : 'text-zinc-600')}>
          {connected ? 'live' : 'disconnected'}
        </span>
      </div>

      <TftPreview textA={displayA} textB={displayB} activePanel={activePanel} />

      <div className="space-y-4">
        <PanelInput
          label="Panel A"
          current={displayA}
          connected={connected}
          accentClass="text-green-400"
          onSend={onSetA}
        />
        <PanelInput
          label="Panel B"
          current={displayB}
          connected={connected}
          accentClass="text-blue-400"
          onSend={onSetB}
        />
      </div>
    </div>
  )
}
