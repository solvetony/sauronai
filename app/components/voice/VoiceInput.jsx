'use client'

import VoiceDownloadProgress from './VoiceDownloadProgress'
import VoiceWaveform from './VoiceWaveform'

const MIC_PATH = 'M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Zm7 9a7 7 0 0 1-14 0M12 18v4M8 22h8'
const STOP_PATH = 'M7 7h10v10H7z'
const SPINNER = 'M12 3a9 9 0 1 0 9 9'

function Icon ({ path }) {
  return (
    <svg aria-hidden='true' width='18' height='18' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round'>
      <path d={path} />
    </svg>
  )
}

/**
 * Microphone controls for the chat form.
 * `VoiceInput` is the compact mic (right-aligned next to Send).
 * `VoicePanel` is the status strip below the form.
 */
export function VoicePanel ({ voice }) {
  const { status, progress, error, partial, language, setLanguage, isBusy, isRecording, toggle } = voice
  const showProgress = status === 'downloading' || status === 'initializing'
  return (
    <div className='voice-panel'>
      {showProgress && <VoiceDownloadProgress progress={progress} />}
      {isRecording && partial && (
        <p className='voice-partial' aria-live='polite'>{partial}</p>
      )}
      <div className='voice-meta'>
        <label className='voice-lang'>
          <span>Lang</span>
          <select value={language} onChange={e => setLanguage(e.target.value)} disabled={isBusy || isRecording} aria-label='Spoken language'>
            <option value='auto'>Auto</option>
            <option value='en'>English</option>
            <option value='ru'>Russian</option>
            <option value='de'>German</option>
            <option value='fr'>French</option>
            <option value='es'>Spanish</option>
            <option value='zh'>Chinese</option>
            <option value='uk'>Ukrainian</option>
          </select>
        </label>
        <small>Local · not uploaded</small>
        {status === 'transcribing' && <small>Transcribing…</small>}
        {showProgress && <small>{status === 'downloading' ? 'Downloading model' : 'Loading model'}</small>}
      </div>
      {error && (
        <p className='voice-error' role='alert'>
          {error}
          <button type='button' onClick={toggle}>Retry</button>
        </p>
      )}
    </div>
  )
}

export default function VoiceInput ({ voice, disabled }) {
  const {
    status,
    level,
    toggle,
    cancel,
    isRecording,
    isBusy
  } = voice

  const label = status === 'recording'
    ? 'Stop and transcribe'
    : status === 'transcribing'
      ? 'Transcribing…'
      : status === 'downloading'
        ? 'Downloading speech model…'
        : status === 'initializing'
          ? 'Starting voice typing…'
          : 'Voice type'

  return (
    <div className='voice-controls'>
      {isRecording && (
        <button type='button' className='voice-cancel' onClick={cancel} title='Cancel recording' aria-label='Cancel recording'>
          <Icon path='M6 6l12 12M18 6 6 18' />
        </button>
      )}
      {isRecording && <VoiceWaveform level={level} active />}
      <button
        type='button'
        className={
          'voice-mic' +
          (isRecording ? ' recording' : '') +
          (isBusy ? ' busy' : '') +
          (status === 'error' ? ' error' : '')
        }
        disabled={disabled || isBusy}
        onClick={toggle}
        title={label}
        aria-label={label}
        aria-pressed={isRecording}
      >
        {isBusy
          ? <span className='voice-spin' aria-hidden='true'><Icon path={SPINNER} /></span>
          : isRecording
            ? <Icon path={STOP_PATH} />
            : <Icon path={MIC_PATH} />}
      </button>
    </div>
  )
}
