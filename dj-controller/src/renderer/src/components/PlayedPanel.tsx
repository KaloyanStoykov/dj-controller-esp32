import { Clock, Music } from 'lucide-react'
import { cn } from '../lib/utils'
import type { PlayedTrack } from '../hooks/useSerial'

type Props = {
  tracks: PlayedTrack[]
  connected: boolean
}

function timeAgo(date: Date): string {
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000)
  if (seconds < 10) return 'now'
  if (seconds < 60) return `${seconds}s ago`
  const minutes = Math.floor(seconds / 60)
  return `${minutes}m ago`
}

function trackName(path: string): string {
  return path.split('/').pop()?.replace(/\.[^.]+$/, '').replace(/_/g, ' ') ?? path
}

export function PlayedPanel({ tracks, connected }: Props) {
  return (
    <div className="w-[260px] flex-shrink-0 flex flex-col border-l border-zinc-800 bg-zinc-900">
      <div className="flex items-center gap-2 px-3 py-2.5 border-b border-zinc-800">
        <Clock size={14} className="text-purple-400 flex-shrink-0" />
        <span className="text-xs font-semibold text-zinc-200 tracking-wider uppercase">Played</span>
        {tracks.length > 0 && (
          <span className="ml-auto text-xs text-zinc-600">{tracks.length} tracks</span>
        )}
      </div>

      <div className="flex-1 overflow-y-auto">
        {!connected && tracks.length === 0 && (
          <p className="px-3 py-4 text-xs text-zinc-600 text-center">Connect to board to track playback</p>
        )}

        {connected && tracks.length === 0 && (
          <p className="px-3 py-4 text-xs text-zinc-600 text-center">No tracks played yet</p>
        )}

        {tracks.map((track, i) => (
          <div
            key={i}
            className={cn(
              'flex items-start gap-2.5 px-3 py-2.5',
              'border-b border-zinc-800/60 last:border-0',
              i === 0 && 'bg-purple-500/5 border-l-2 border-l-purple-500'
            )}
          >
            <div className="w-7 h-7 rounded-md bg-zinc-800 flex items-center justify-center flex-shrink-0 mt-0.5">
              <Music size={13} className={i === 0 ? 'text-purple-400' : 'text-zinc-600'} />
            </div>
            <div className="min-w-0 flex-1">
              <p className={cn('text-xs font-medium truncate', i === 0 ? 'text-zinc-100' : 'text-zinc-300')}>
                {trackName(track.path)}
              </p>
              <p className="text-xs text-zinc-500 font-mono truncate">{track.path}</p>
            </div>
            <span className={cn('text-xs font-mono flex-shrink-0', i === 0 ? 'text-purple-400' : 'text-zinc-600')}>
              {timeAgo(track.playedAt)}
            </span>
          </div>
        ))}
      </div>

      {tracks.length > 0 && (
        <div className="px-3 py-2 border-t border-zinc-800">
          <p className="text-xs text-zinc-600 text-center">
            Session started {timeAgo(tracks[tracks.length - 1].playedAt)}
          </p>
        </div>
      )}
    </div>
  )
}
