/** Microphone capture → mono PCM for Whisper (16 kHz preferred). */

export const TARGET_SAMPLE_RATE = 16000
const MAX_SECONDS = 120

/** Insert recognized speech at the caret without dropping existing text. */
export function insertAtCursor (value, text, selectionStart, selectionEnd) {
  const source = String(value ?? '')
  const piece = String(text ?? '').replace(/\s+/g, ' ').trim()
  if (!piece) return { value: source, caret: selectionStart ?? source.length }
  const start = clamp(selectionStart ?? source.length, 0, source.length)
  const end = clamp(selectionEnd ?? start, start, source.length)
  const before = source.slice(0, start)
  const after = source.slice(end)
  const wordLeft = /[A-Za-z0-9]$/.test(before)
  const wordRight = /^[A-Za-z0-9]/.test(piece)
  const joinAfter = /^[A-Za-z0-9]/.test(after) && /[A-Za-z0-9]$/.test(piece)
  const insert = (wordLeft && wordRight ? ' ' : '') + piece + (joinAfter ? ' ' : '')
  const next = before + insert + after
  return { value: next, caret: before.length + insert.length }
}

function clamp (n, lo, hi) {
  return Math.min(hi, Math.max(lo, n))
}

/** Merge Float32 chunks into one buffer, bounded by MAX_SECONDS at `sampleRate`. */
export function concatChunks (chunks, sampleRate) {
  const max = Math.floor(sampleRate * MAX_SECONDS)
  let total = 0
  for (const c of chunks) total += c.length
  if (total <= max) {
    const out = new Float32Array(total)
    let offset = 0
    for (const c of chunks) {
      out.set(c, offset)
      offset += c.length
    }
    return out
  }
  // Keep the most recent `max` samples so long recordings stay bounded.
  const out = new Float32Array(max)
  let remaining = max
  for (let i = chunks.length - 1; i >= 0 && remaining > 0; i--) {
    const c = chunks[i]
    const take = Math.min(remaining, c.length)
    out.set(c.subarray(c.length - take), remaining - take)
    remaining -= take
  }
  return out
}

/** Peak amplitude 0..1 for a compact waveform. */
export function peakLevel (samples) {
  if (!samples || !samples.length) return 0
  let peak = 0
  const step = Math.max(1, Math.floor(samples.length / 256))
  for (let i = 0; i < samples.length; i += step) {
    const v = Math.abs(samples[i])
    if (v > peak) peak = v
  }
  return Math.min(1, peak)
}

/** True when the buffer is effectively silent. */
export function isSilent (samples, threshold = 0.01) {
  return peakLevel(samples) < threshold
}

/**
 * Open the microphone and collect mono Float32 PCM until stop().
 * Releases tracks and the AudioContext immediately on stop.
 */
export async function openMic () {
  if (!navigator.mediaDevices?.getUserMedia) {
    const err = new Error('Microphone capture is not supported in this browser.')
    err.code = 'unsupported'
    throw err
  }
  let stream
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      }
    })
  } catch (e) {
    const err = new Error(
      e?.name === 'NotAllowedError'
        ? 'Microphone permission denied.'
        : e?.name === 'NotFoundError'
          ? 'No microphone was found.'
          : 'Could not open the microphone.'
    )
    err.code = e?.name === 'NotAllowedError' ? 'denied' : 'mic'
    err.cause = e
    throw err
  }

  const AudioCtx = window.AudioContext || window.webkitAudioContext
  const ctx = new AudioCtx()
  const source = ctx.createMediaStreamSource(stream)
  const chunks = []
  let level = 0
  let stopped = false

  // ScriptProcessor is deprecated but widely available; AudioWorklet is
  // preferred where the browser supports it without extra bundle weight.
  let node
  if (ctx.audioWorklet && typeof AudioWorkletNode === 'function') {
    const worklet = makeWorklet()
    const url = URL.createObjectURL(new Blob([worklet], { type: 'application/javascript' }))
    try {
      await ctx.audioWorklet.addModule(url)
      node = new AudioWorkletNode(ctx, 'sauron-mic')
      node.port.onmessage = (ev) => {
        if (stopped) return
        const data = ev.data
        if (data instanceof Float32Array) {
          chunks.push(data)
          level = peakLevel(data)
        } else if (data?.samples) {
          const samples = Float32Array.from(data.samples)
          chunks.push(samples)
          level = peakLevel(samples)
        }
      }
    } catch {
      node = createProcessor(ctx, chunks, (v) => { level = v })
    } finally {
      URL.revokeObjectURL(url)
    }
  } else {
    node = createProcessor(ctx, chunks, (v) => { level = v })
  }

  source.connect(node)
  if (node.connect) node.connect(ctx.destination)
  if (ctx.state === 'suspended') await ctx.resume().catch(() => {})

  return {
    sampleRate: ctx.sampleRate,
    get level () { return level },
    async stop () {
      if (stopped) return { samples: new Float32Array(0), sampleRate: ctx.sampleRate }
      stopped = true
      try { source.disconnect() } catch {}
      try { node.disconnect() } catch {}
      if (node.port) node.port.onmessage = null
      if (node.onaudioprocess) node.onaudioprocess = null
      stream.getTracks().forEach(t => t.stop())
      await ctx.close().catch(() => {})
      return { samples: concatChunks(chunks, ctx.sampleRate), sampleRate: ctx.sampleRate }
    },
    cancel () {
      stopped = true
      try { source.disconnect() } catch {}
      try { node.disconnect() } catch {}
      stream.getTracks().forEach(t => t.stop())
      return ctx.close().catch(() => {})
    }
  }
}

function createProcessor (ctx, chunks, onLevel) {
  const node = ctx.createScriptProcessor(4096, 1, 1)
  node.onaudioprocess = (ev) => {
    const input = ev.inputBuffer.getChannelData(0)
    const copy = new Float32Array(input.length)
    copy.set(input)
    chunks.push(copy)
    onLevel(peakLevel(copy))
  }
  return node
}

function makeWorklet () {
  return `
class Mic extends AudioWorkletProcessor {
  process (inputs) {
    const input = inputs[0]
    if (input && input[0] && input[0].length) {
      this.port.postMessage(input[0].slice(0))
    }
    return true
  }
}
registerProcessor('sauron-mic', Mic)
`
}
