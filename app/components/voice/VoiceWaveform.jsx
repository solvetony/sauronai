'use client'

export default function VoiceWaveform ({ level = 0, active = false }) {
  const bars = 12
  const values = []
  for (let i = 0; i < bars; i++) {
    const wave = Math.sin((i / bars) * Math.PI)
    const h = active ? Math.max(2, (0.25 + level * 1.4) * wave * 16) : 2
    values.push(h)
  }
  return (
    <span className={'voice-wave' + (active ? ' active' : '')} aria-hidden='true'>
      {values.map((h, i) => (
        <i key={i} style={{ height: h + 'px' }} />
      ))}
    </span>
  )
}
