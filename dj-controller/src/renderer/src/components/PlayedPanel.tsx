import { Clock, Music } from 'lucide-react'
import { cn } from '../lib/utils'

type PlayedTrack = {
  title: string
  artist: string
  ago: string
  duration: string
}

const PLAYED_TRACKS: PlayedTrack[] = [
  { title: 'Subzero Mix', artist: 'Ben Klock', ago: 'now', duration: '7:42' },
  { title: 'Can You Feel It', artist: 'Larry Heard', ago: '8m ago', duration: '9:15' },
  { title: 'Force+ Resistance', artist: 'Surgeon', ago: '17m ago', duration: '6:08' },
  { title: 'Spaces', artist: 'Kerri Chandler', ago: '26m ago', duration: '8:33' },
  { title: 'Collision Course', artist: 'Phase', ago: '34m ago', duration: '7:55' },
  { title: 'Needle & Thread', artist: 'Objekt', ago: '43m ago', duration: '6:28' }
]

export function PlayedPanel() {
  return (
    <div className="w-[260px] flex-shrink-0 flex flex-col border-l border-zinc-800 bg-zinc-900">
      <div className="flex items-center gap-2 px-3 py-2.5 border-b border-zinc-800">
        <Clock size={14} className="text-purple-400 flex-shrink-0" />
        <span className="text-xs font-semibold text-zinc-200 tracking-wider uppercase">Played</span>
        <span className="ml-auto text-xs text-zinc-600">{PLAYED_TRACKS.length} tracks</span>
      </div>

      <div className="flex-1 overflow-y-auto">
        {PLAYED_TRACKS.map((track, i) => (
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
              <p
                className={cn(
                  'text-xs font-medium truncate',
                  i === 0 ? 'text-zinc-100' : 'text-zinc-300'
                )}
              >
                {track.title}
              </p>
              <p className="text-xs text-zinc-500 truncate">{track.artist}</p>
            </div>
            <div className="flex flex-col items-end flex-shrink-0 gap-0.5">
              <span
                className={cn(
                  'text-xs font-mono',
                  i === 0 ? 'text-purple-400' : 'text-zinc-600'
                )}
              >
                {track.ago}
              </span>
              <span className="text-xs font-mono text-zinc-700">{track.duration}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="px-3 py-2 border-t border-zinc-800">
        <p className="text-xs text-zinc-600 text-center">Session started 43m ago</p>
      </div>
    </div>
  )
}
