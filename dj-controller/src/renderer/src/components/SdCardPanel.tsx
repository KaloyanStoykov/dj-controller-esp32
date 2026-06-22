import { useMemo, useState, useEffect } from 'react'
import { HardDrive, FolderOpen, Folder, Music, ChevronRight, ChevronDown, Loader2, Play } from 'lucide-react'
import { cn } from '../lib/utils'
import type { FileEntry, SdSpace } from '../hooks/useSerial'

type Props = {
  files: FileEntry[]
  sdSpace: SdSpace | null
  loading: boolean
  connected: boolean
  sdCardStatus?: 'unknown' | 'ok' | 'failed'
  onSendToPanel: (text: string, panel: 'A' | 'B') => void
  onPlayTrack: (path: string) => void
}

type ContextMenu = { x: number; y: number; text: string; path: string }

function formatBytes(bytes: number): string {
  if (bytes >= 1_073_741_824) return (bytes / 1_073_741_824).toFixed(1) + ' GB'
  if (bytes >= 1_048_576) return (bytes / 1_048_576).toFixed(1) + ' MB'
  return (bytes / 1024).toFixed(0) + ' KB'
}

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

function displayText(path: string): string {
  const bpm = parseBpmFromPath(path)
  const name = cleanTrackName(path)
  return bpm ? `${name} (${bpm} BPM)` : name
}

export function SdCardPanel({ files, sdSpace, loading, connected, sdCardStatus = 'unknown', onSendToPanel, onPlayTrack }: Props) {
  const [openFolders, setOpenFolders] = useState<Set<string>>(new Set())
  const [menu, setMenu] = useState<ContextMenu | null>(null)

  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(null)
    document.addEventListener('click', close)
    return () => document.removeEventListener('click', close)
  }, [menu])

  const folders = useMemo(() => {
    const map = new Map<string, FileEntry[]>()
    for (const file of files) {
      const slash = file.path.indexOf('/')
      const folder = slash !== -1 ? file.path.slice(0, slash) : ''
      if (!map.has(folder)) map.set(folder, [])
      map.get(folder)!.push(file)
    }
    return map
  }, [files])

  const toggleFolder = (name: string) => {
    setOpenFolders((prev) => {
      const next = new Set(prev)
      next.has(name) ? next.delete(name) : next.add(name)
      return next
    })
  }

  const usedFraction = sdSpace ? (sdSpace.total - sdSpace.free) / sdSpace.total : 0

  return (
    <div className="w-[280px] flex-shrink-0 flex flex-col border-r border-zinc-800 bg-zinc-900">
      <div className="flex items-center gap-2 px-3 py-2.5 border-b border-zinc-800">
        <HardDrive size={14} className="text-purple-400 flex-shrink-0" />
        <span className="text-xs font-semibold text-zinc-200 tracking-wider uppercase">SD Card</span>
        {loading && <Loader2 size={12} className="ml-1 text-purple-400 animate-spin" />}
        {connected && sdCardStatus === 'failed' && (
          <span className="ml-auto text-[9px] font-bold bg-red-500/10 border border-red-500/20 text-red-400 px-1.5 py-0.5 rounded uppercase tracking-wider">
            Failed
          </span>
        )}
        {connected && sdCardStatus === 'ok' && (
          <span className="ml-auto text-[9px] font-bold bg-green-500/10 border border-green-500/20 text-green-400 px-1.5 py-0.5 rounded uppercase tracking-wider">
            Ready
          </span>
        )}
        {connected && sdCardStatus === 'unknown' && !sdSpace && (
          <span className="ml-auto text-[9px] font-bold bg-zinc-500/10 border border-zinc-500/20 text-zinc-400 px-1.5 py-0.5 rounded uppercase tracking-wider">
            Checking...
          </span>
        )}
        {sdSpace && sdCardStatus !== 'failed' && (
          <span className="ml-auto text-xs text-zinc-650 font-mono">
            {formatBytes(sdSpace.free)} free
          </span>
        )}
      </div>

      <div className="flex-1 overflow-y-auto py-1">
        {!connected && (
          <p className="px-3 py-4 text-xs text-zinc-600 text-center">Connect to board to load files</p>
        )}

        {connected && !loading && files.length === 0 && (
          <p className="px-3 py-4 text-xs text-zinc-600 text-center">No audio files found</p>
        )}

        {folders.size > 0 && (
          <div className="flex items-center gap-1.5 px-3 py-1.5">
            <FolderOpen size={13} className="text-yellow-500/70" />
            <span className="text-xs font-mono text-zinc-400">SD Card</span>
          </div>
        )}

        {Array.from(folders.entries()).map(([folder, folderFiles]) => {
          const isOpen = openFolders.has(folder)
          const label = folder || 'ROOT'
          return (
            <div key={label}>
              <div
                className="flex items-center gap-1.5 px-3 py-1.5 pl-6 hover:bg-zinc-800/50 cursor-pointer"
                onClick={() => toggleFolder(folder)}
              >
                {isOpen ? (
                  <ChevronDown size={11} className="text-zinc-600" />
                ) : (
                  <ChevronRight size={11} className="text-zinc-600" />
                )}
                {isOpen ? (
                  <FolderOpen size={13} className="text-yellow-500/70" />
                ) : (
                  <Folder size={13} className="text-zinc-600" />
                )}
                <span className="text-xs font-mono text-zinc-300">{label}/</span>
                <span className="ml-auto text-xs text-zinc-600">{folderFiles.length}</span>
              </div>

              {isOpen &&
                folderFiles.map((file, i) => {
                  const displayName = cleanTrackName(file.path)
                  const bpm = parseBpmFromPath(file.path)
                  return (
                    <div
                      key={i}
                      draggable={true}
                      onDragStart={(e) => {
                        e.dataTransfer.setData('text/plain', file.path)
                        e.dataTransfer.effectAllowed = 'copy'
                      }}
                      className={cn(
                        'flex items-center gap-2 px-3 py-1.5 pl-10',
                        'border-l-2 border-transparent hover:border-purple-500',
                        'hover:bg-purple-500/10 cursor-pointer group transition-colors'
                      )}
                      onContextMenu={(e) => {
                        e.preventDefault()
                        setMenu({ x: e.clientX, y: e.clientY, text: displayText(file.path), path: file.path })
                      }}
                      onDoubleClick={() => onPlayTrack(file.path)}
                    >
                      <div className="relative w-3.5 h-3.5 flex items-center justify-center flex-shrink-0">
                        <Music size={11} className="text-purple-400/60 group-hover:opacity-0 transition-opacity" />
                        <Play 
                          size={11} 
                          className="text-purple-400 absolute opacity-0 group-hover:opacity-100 transition-opacity hover:scale-125"
                          onClick={(e) => {
                            e.stopPropagation();
                            onPlayTrack(file.path);
                          }}
                        />
                      </div>
                      <span className="text-xs font-mono text-zinc-400 group-hover:text-zinc-200 truncate transition-colors">
                        {displayName}
                      </span>
                      {bpm && (
                        <span className="px-1 py-0.2 text-[8px] font-bold bg-purple-500/15 text-purple-300 border border-purple-500/20 rounded flex-shrink-0">
                          {bpm} BPM
                        </span>
                      )}
                      <span className="ml-auto text-xs text-zinc-700 font-mono flex-shrink-0">
                        {formatBytes(file.size)}
                      </span>
                    </div>
                  )
                })}
            </div>
          )
        })}
      </div>

      <div className="px-3 py-2 border-t border-zinc-800 flex items-center gap-2">
        <div className="flex-1 h-1 bg-zinc-800 rounded-full overflow-hidden">
          <div
            className="h-full bg-purple-500/50 rounded-full transition-all"
            style={{ width: `${usedFraction * 100}%` }}
          />
        </div>
        <span className="text-xs text-zinc-600 font-mono">
          {sdSpace ? formatBytes(sdSpace.total) : '—'}
        </span>
      </div>

      {/* Context menu */}
      {menu && (
        <div
          className="fixed z-50 bg-zinc-800 border border-zinc-700 rounded-md shadow-xl py-1 min-w-[180px]"
          style={menu.x ? { top: menu.y, left: menu.x } : { top: '50%', left: '50%', transform: 'translate(-50%,-50%)' }}
          onClick={(e) => e.stopPropagation()}
        >
          <p className="px-3 py-1.5 text-xs text-zinc-500 truncate max-w-[200px] border-b border-zinc-700">
            {menu.text}
          </p>
          <button
            className="w-full text-left px-3 py-2 text-xs text-zinc-300 hover:bg-zinc-700 flex items-center gap-2 transition-colors border-b border-zinc-700/60"
            onClick={() => { onPlayTrack(menu.path); setMenu(null) }}
          >
            <Play size={11} className="text-purple-400 flex-shrink-0" />
            Play Audio
          </button>
          <button
            className="w-full text-left px-3 py-2 text-xs text-zinc-300 hover:bg-zinc-700 flex items-center gap-2 transition-colors"
            onClick={() => { onSendToPanel(menu.text, 'A'); setMenu(null) }}
          >
            <span className="w-2 h-2 rounded-sm bg-green-500 flex-shrink-0" />
            Set on Panel A
          </button>
          <button
            className="w-full text-left px-3 py-2 text-xs text-zinc-300 hover:bg-zinc-700 flex items-center gap-2 transition-colors"
            onClick={() => { onSendToPanel(menu.text, 'B'); setMenu(null) }}
          >
            <span className="w-2 h-2 rounded-sm bg-blue-500 flex-shrink-0" />
            Set on Panel B
          </button>
        </div>
      )}
    </div>
  )
}
