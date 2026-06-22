import { useEffect, useRef, useState } from 'react'

interface WaveformVisualizerProps {
  trackName: string | null
  progress: number // 0 to 1
  accentColor: string // e.g. '#22c55e' (green), '#3b82f6' (blue)
  localFile: File | null
}

function seedRandom(seedStr: string) {
  let h = 0
  for (let i = 0; i < seedStr.length; i++) {
    h = (Math.imul(31, h) + seedStr.charCodeAt(i)) | 0
  }
  return function () {
    h = (h + 0x9e3779b9) | 0
    let z = h
    z ^= z >>> 16
    z = Math.imul(z, 0x21f0aa7d)
    z ^= z >>> 15
    z = Math.imul(z, 0x735a2d97)
    z ^= z >>> 15
    return (z >>> 0) / 4294967296
  }
}

export function WaveformVisualizer({
  trackName,
  progress,
  accentColor,
  localFile
}: WaveformVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [peaks, setPeaks] = useState<number[]>([])
  const [decoding, setDecoding] = useState(false)

  // 1. Decode local audio file if provided
  useEffect(() => {
    if (!localFile) {
      setPeaks([])
      return
    }

    setDecoding(true)
    const reader = new FileReader()

    reader.onload = async (e) => {
      try {
        const arrayBuffer = e.target?.result as ArrayBuffer
        const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)()
        const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer)
        const channelData = audioBuffer.getChannelData(0) // Left channel

        // Generate 300 peaks
        const numPeaks = 300
        const step = Math.floor(channelData.length / numPeaks)
        const newPeaks: number[] = []

        for (let i = 0; i < numPeaks; i++) {
          let max = 0
          const start = i * step
          const end = Math.min(start + step, channelData.length)
          for (let j = start; j < end; j++) {
            const val = Math.abs(channelData[j])
            if (val > max) max = val
          }
          newPeaks.push(max)
        }

        // Normalize peaks
        const maxPeak = Math.max(...newPeaks, 0.01)
        const normalized = newPeaks.map((p) => p / maxPeak)

        setPeaks(normalized)
      } catch (err) {
        console.error('Failed to decode local file:', err)
      } finally {
        setDecoding(false)
      }
    }

    reader.readAsArrayBuffer(localFile)
  }, [localFile])

  // 2. Generate pseudo-peaks if no local file but track name exists
  useEffect(() => {
    if (localFile || !trackName) return

    const rand = seedRandom(trackName)
    const numPeaks = 300
    const newPeaks: number[] = []

    // Generate a smooth rolling waveform using moving averages of random values
    let current = 0.2
    for (let i = 0; i < numPeaks; i++) {
      const target = rand()
      current = current * 0.85 + target * 0.15
      // Add some high frequency peaks
      const noise = rand() * 0.1
      const finalVal = Math.min(1, Math.max(0.05, current + noise))
      newPeaks.push(finalVal)
    }

    setPeaks(newPeaks)
  }, [trackName, localFile])

  // 3. Render loop
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const resizeCanvas = () => {
      const rect = canvas.getBoundingClientRect()
      canvas.width = rect.width * window.devicePixelRatio
      canvas.height = rect.height * window.devicePixelRatio
      ctx.scale(window.devicePixelRatio, window.devicePixelRatio)
    }

    resizeCanvas()

    const width = canvas.width / window.devicePixelRatio
    const height = canvas.height / window.devicePixelRatio

    ctx.clearRect(0, 0, width, height)

    if (decoding) {
      ctx.fillStyle = '#71717a'
      ctx.font = '10px monospace'
      ctx.textAlign = 'center'
      ctx.fillText('DECODING LOCAL AUDIO...', width / 2, height / 2 + 3)
      return
    }

    if (!trackName || peaks.length === 0) {
      ctx.fillStyle = '#3f3f46'
      ctx.font = '10px monospace'
      ctx.textAlign = 'center'
      ctx.fillText('NO TRACK LOADED', width / 2, height / 2 + 3)
      return
    }

    // Draw scrolling waveform
    const barWidth = 2
    const barGap = 1
    const totalWidth = peaks.length * (barWidth + barGap)
    
    // The current playhead center is at width / 2
    const playheadX = width / 2
    const currentProgressX = progress * totalWidth

    peaks.forEach((peak, index) => {
      const x = playheadX - currentProgressX + index * (barWidth + barGap)

      // Only draw visible bars
      if (x < -barWidth || x > width) return

      // Draw bottom-up mirrored bars
      const barHeight = peak * (height - 12)
      const y = (height - barHeight) / 2

      // Past bars are dimmer, future bars are bright accent colored
      const isPast = x < playheadX
      ctx.fillStyle = isPast ? '#52525b' : accentColor
      
      // Draw rounded rectangle for premium look
      ctx.fillRect(x, y, barWidth, barHeight)
    })

    // Draw center playhead marker
    ctx.strokeStyle = '#ef4444' // Red playhead
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(playheadX, 0)
    ctx.lineTo(playheadX, height)
    ctx.stroke()

    // Draw time tick or subtle highlight at the bottom
    ctx.fillStyle = 'rgba(239, 68, 68, 0.2)'
    ctx.beginPath()
    ctx.moveTo(playheadX - 6, height)
    ctx.lineTo(playheadX + 6, height)
    ctx.lineTo(playheadX, height - 6)
    ctx.closePath()
    ctx.fill()

  }, [peaks, progress, trackName, decoding, accentColor])

  return (
    <div className="w-full h-16 bg-zinc-950/80 border border-zinc-800/60 rounded-lg overflow-hidden relative">
      <canvas ref={canvasRef} className="w-full h-full block" />
    </div>
  )
}
