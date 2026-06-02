import { HardDrive, FolderOpen, Folder, Music, ChevronRight, ChevronDown } from 'lucide-react'
import { cn } from '../lib/utils'

type FileItem = {
  name: string
  size: string
  type: 'mp3' | 'wav'
}

type FolderItem = {
  name: string
  open: boolean
  files: FileItem[]
}

const SD_FOLDERS: FolderItem[] = [
  {
    name: 'TECHNO',
    open: true,
    files: [
      { name: 'Ben_Klock-Subzero_Mix.mp3', size: '8.4 MB', type: 'mp3' },
      { name: 'Surgeon-Force+_Resistance.mp3', size: '6.1 MB', type: 'mp3' },
      { name: 'Phase-Collision_Course.wav', size: '42.3 MB', type: 'wav' },
      { name: 'Objekt-Needle_Thread.mp3', size: '7.8 MB', type: 'mp3' }
    ]
  },
  {
    name: 'HOUSE',
    open: true,
    files: [
      { name: 'Larry_Heard-Can_You_Feel_It.mp3', size: '5.9 MB', type: 'mp3' },
      { name: 'Kerri_Chandler-Spaces.wav', size: '38.7 MB', type: 'wav' },
      { name: 'Ron_Trent-Morning_Factory.mp3', size: '9.2 MB', type: 'mp3' }
    ]
  },
  {
    name: 'DRUM_N_BASS',
    open: false,
    files: [
      { name: 'Calibre-Downlink.mp3', size: '7.2 MB', type: 'mp3' },
      { name: 'dBridge-Dying_Art.mp3', size: '6.8 MB', type: 'mp3' }
    ]
  },
  {
    name: 'SAMPLES',
    open: false,
    files: [
      { name: 'kick_909.wav', size: '0.2 MB', type: 'wav' },
      { name: 'hat_open.wav', size: '0.1 MB', type: 'wav' },
      { name: 'clap_rm.wav', size: '0.1 MB', type: 'wav' }
    ]
  }
]

export function SdCardPanel() {
  return (
    <div className="w-[280px] flex-shrink-0 flex flex-col border-r border-zinc-800 bg-zinc-900">
      <div className="flex items-center gap-2 px-3 py-2.5 border-b border-zinc-800">
        <HardDrive size={14} className="text-purple-400 flex-shrink-0" />
        <span className="text-xs font-semibold text-zinc-200 tracking-wider uppercase">SD Card</span>
        <span className="ml-auto text-xs text-zinc-600 font-mono">14.2 GB free</span>
      </div>

      <div className="flex-1 overflow-y-auto py-1">
        <div className="flex items-center gap-1.5 px-3 py-1.5">
          <FolderOpen size={13} className="text-yellow-500/70" />
          <span className="text-xs font-mono text-zinc-400">MUSIC/</span>
        </div>

        {SD_FOLDERS.map((folder) => (
          <div key={folder.name}>
            <div className="flex items-center gap-1.5 px-3 py-1.5 pl-6 hover:bg-zinc-800/50 cursor-pointer group">
              {folder.open ? (
                <ChevronDown size={11} className="text-zinc-600" />
              ) : (
                <ChevronRight size={11} className="text-zinc-600" />
              )}
              {folder.open ? (
                <FolderOpen size={13} className="text-yellow-500/70" />
              ) : (
                <Folder size={13} className="text-zinc-600" />
              )}
              <span className="text-xs font-mono text-zinc-300">{folder.name}/</span>
              <span className="ml-auto text-xs text-zinc-600">{folder.files.length}</span>
            </div>

            {folder.open &&
              folder.files.map((file, i) => (
                <div
                  key={i}
                  className={cn(
                    'flex items-center gap-2 px-3 py-1.5 pl-10',
                    'border-l-2 border-transparent hover:border-purple-500',
                    'hover:bg-purple-500/10 cursor-pointer group transition-colors'
                  )}
                >
                  <Music size={11} className="text-purple-400/60 flex-shrink-0" />
                  <span className="text-xs font-mono text-zinc-400 group-hover:text-zinc-200 truncate transition-colors">
                    {file.name}
                  </span>
                  <span className="ml-auto text-xs text-zinc-700 font-mono flex-shrink-0">
                    {file.size}
                  </span>
                </div>
              ))}
          </div>
        ))}
      </div>

      <div className="px-3 py-2 border-t border-zinc-800 flex items-center gap-2">
        <div className="flex-1 h-1 bg-zinc-800 rounded-full overflow-hidden">
          <div className="h-full w-[65%] bg-purple-500/50 rounded-full" />
        </div>
        <span className="text-xs text-zinc-600 font-mono">64 GB</span>
      </div>
    </div>
  )
}
