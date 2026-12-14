'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { insertAtCursor, isSilent, openMic } from '../../lib/voice/audio'
import { downloadStatus, getSpeechModel, transcribeAudio } from '../../lib/voice/engine'

const STATUS = {
  idle: 'idle',
  initializing: 'initializing',
  downloading: 'downloading',
  recording: 'recording',
  transcribing: 'transcribing',
  completed: 'completed',
  error: 'error'
}

/**
 * Voice typing for the chat input — 100% in the user's browser.
 *
 * Mic capture + WebSLM Whisper (WebGPU / WASM) run in this tab. The Node
 * server and API never receive audio and never run recognition. Text is
 * inserted at the caret; the message is not auto-sent.
 */
export function useVoiceInput ({ value, onChange, inputRef }) {
  const [status, setStatus] = useState(STATUS.idle)
  const [level, setLevel] = useState(0)
  const [progress, setProgress] = useState(null)
  const [error, setError] = useState('')
  const [partial, setPartial] = useState('')
  const [language, setLanguage] = useState('auto')
  const [meta, setMeta] = useState(null)

  const micRef = useRef(null)
  const abortRef = useRef(null)
  const busyRef = useRef(false)
  const valueRef = useRef(value)
  valueRef.current = value

  const stopMic = useCallback(async (commit) => {
    const mic = micRef.current
    micRef.current = null
    setLevel(0)
    if (!mic) return null
    if (!commit) {
      await mic.cancel()
      return null
    }
    return mic.stop()
  }, [])

  const cancel = useCallback(async () => {
    abortRef.current?.abort()
    abortRef.current = null
    await stopMic(false)
    setPartial('')
    setStatus(STATUS.idle)
    setError('')
  }, [stopMic])

  const start = useCallback(async () => {
    if (busyRef.current) return
    busyRef.current = true
    setError('')
    setPartial('')
    try {
      setStatus(STATUS.initializing)
      const loading = getSpeechModel({
        onProgress: (p) => {
          const d = downloadStatus(p)
          setProgress(d)
          if (d?.phase === 'download' && !d.cached) setStatus(STATUS.downloading)
          else if (d?.phase === 'load' || d?.phase === 'resolve') setStatus(STATUS.initializing)
        }
      })
      const [{ info }] = await Promise.all([loading])
      setMeta(info)

      setStatus(STATUS.recording)
      const mic = await openMic()
      micRef.current = mic

      // Lightweight level meter while recording (no extra VAD model).
      const meter = setInterval(() => {
        if (!micRef.current) return
        setLevel(micRef.current.level || 0)
      }, 100)

      // Recompute meter stop when the session ends.
      micRef.current = Object.assign(mic, {
        _clearMeter: () => clearInterval(meter)
      })
    } catch (e) {
      await stopMic(false)
      setError(e?.message || 'Voice typing failed.')
      setStatus(STATUS.error)
    } finally {
      busyRef.current = false
    }
  }, [stopMic])

  const finish = useCallback(async (commit) => {
    const mic = micRef.current
    if (mic?._clearMeter) mic._clearMeter()
    if (!commit) {
      await cancel()
      return
    }
    setStatus(STATUS.transcribing)
    try {
      const { samples, sampleRate } = await stopMic(true)
      if (!samples?.length || isSilent(samples)) {
        setError('No speech detected.')
        setStatus(STATUS.error)
        return
      }
      const abort = new AbortController()
      abortRef.current = abort
      const result = await transcribeAudio(samples, {
        sampleRate,
        language,
        signal: abort.signal,
        onToken: (piece) => setPartial(prev => prev + piece)
      })
      setPartial('')
      const text = result.text
      if (!text) {
        setError('No speech detected.')
        setStatus(STATUS.error)
        return
      }
      const current = valueRef.current ?? ''
      const el = inputRef?.current
      const startSel = el && typeof el.selectionStart === 'number' ? el.selectionStart : current.length
      const endSel = el && typeof el.selectionEnd === 'number' ? el.selectionEnd : startSel
      const next = insertAtCursor(current, text, startSel, endSel)
      onChange?.(next.value)
      // Place caret after the inserted phrase on the next frame.
      requestAnimationFrame(() => {
        if (el && el.setSelectionRange) {
          el.focus()
          el.setSelectionRange(next.caret, next.caret)
        }
      })
      setMeta(prev => ({ ...prev, lastLanguage: result.language, lastMs: result.elapsedMs }))
      setStatus(STATUS.completed)
      setTimeout(() => {
        setStatus(STATUS.idle)
      }, 600)
    } catch (e) {
      if (e?.code === 'ABORTED' || e?.name === 'AbortError') {
        setStatus(STATUS.idle)
        setPartial('')
        return
      }
      setError(e?.message || 'Speech recognition failed.')
      setStatus(STATUS.error)
    } finally {
      abortRef.current = null
    }
  }, [cancel, inputRef, language, onChange, stopMic])

  const toggle = useCallback(() => {
    if (status === STATUS.recording) return finish(true)
    if (status === STATUS.transcribing || busyRef.current) return
    return start()
  }, [finish, start, status])

  // Stop recording when the tab is hidden or the component unmounts.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden' && micRef.current) {
        if (micRef.current._clearMeter) micRef.current._clearMeter()
        stopMic(false)
        setStatus(STATUS.idle)
        setPartial('')
      }
    }
    document.addEventListener('visibilitychange', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      if (micRef.current) {
        if (micRef.current._clearMeter) micRef.current._clearMeter()
        stopMic(false)
      }
      abortRef.current?.abort()
    }
  }, [stopMic])

  return {
    status,
    level,
    progress,
    error,
    partial,
    language,
    setLanguage,
    meta,
    start,
    cancel,
    toggle,
    isRecording: status === STATUS.recording,
    isBusy: status === STATUS.initializing || status === STATUS.downloading || status === STATUS.transcribing
  }
}

export { STATUS as VOICE_STATUS }
