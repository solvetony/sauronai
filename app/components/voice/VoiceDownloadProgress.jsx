'use client'

export default function VoiceDownloadProgress ({ progress }) {
  if (!progress) return null
  const { label, pct, loaded, total, cached } = progress
  return (
    <div className='voice-progress' role='status' aria-live='polite'>
      <div className='voice-progress-label'>
        <span>{label}</span>
        <span>{cached ? 'cached' : pct != null ? pct + '%' : ''} · {loaded}{total && total !== '—' ? ' / ' + total : ''}</span>
      </div>
      <div className='voice-progress-track'>
        <div className='voice-progress-fill' style={{ width: (pct ?? (cached ? 100 : 8)) + '%' }} />
      </div>
    </div>
  )
}
