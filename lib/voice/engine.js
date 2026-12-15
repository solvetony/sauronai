/**
 * Browser-only speech engines (WebSLM Whisper + parakeet.js).
 *
 * Inference runs entirely in the user's tab (WebGPU or WASM). This Node
 * server and the API never receive audio and never execute a model.
 */
import { detectRuntime, describeBackend } from './capabilities.js'
import { applyCryptoGlossary } from './glossary.js'
import {
  DEFAULT_ENGINE,
  engineConfig,
  formatBytes,
  resolveSpeechSource,
  WHISPER_DEFAULT
} from './models.js'

/** Loaded instances keyed by engine id. */
const loaded = new Map()
const inflight = new Map()

function ensureSecure () {
  const runtime = detectRuntime()
  if (runtime.secure === false) {
    const err = new Error('Voice typing needs a secure browser context (HTTPS or localhost).')
    err.code = 'insecure'
    throw err
  }
  return runtime
}

/**
 * Load the selected speech engine in this browser only.
 * On failure the caller should disable voice — we do not silently
 * switch to another checkpoint.
 */
export async function getSpeechModel (options = {}) {
  const onProgress = options.onProgress
  const id = options.modelId || options.engineId || DEFAULT_ENGINE
  const cached = loaded.get(id)
  if (cached) return cached
  if (inflight.has(id)) return inflight.get(id)

  const promise = loadEngine(id, onProgress).then((result) => {
    loaded.set(id, result)
    inflight.delete(id)
    return result
  }, (err) => {
    inflight.delete(id)
    throw err
  })
  inflight.set(id, promise)
  return promise
}

async function loadEngine (id, onProgress) {
  const runtime = ensureSecure()
  const cfg = engineConfig(id)
  if (cfg.kind === 'parakeet') return loadParakeet(cfg, onProgress, runtime)
  return loadWhisper(cfg, onProgress, runtime)
}

async function loadWhisper (cfg, onProgress, runtime) {
  const { loadModel } = await import('webslm')
  // Default: Hugging Face in the user's browser (webslm OPFS cache).
  const { source, selfHosted } = await resolveSpeechSource(cfg.id, {
    requireSelfHost: false
  })
  const model = await loadModel(source, {
    device: 'auto',
    quant: cfg.quant || 'q8',
    worker: true,
    weightCache: true,
    onProgress
  })
  const speech = model.info?.().speech
  const device = model.info?.().device
  return {
    kind: 'whisper',
    model,
    info: {
      id: cfg.id,
      label: cfg.label,
      hub: cfg.hub,
      selfHosted,
      quant: cfg.quant,
      device,
      backend: describeBackend(runtime, device),
      languages: speech?.languages || cfg.languages || [],
      multilingual: speech?.multilingual !== false,
      sampleRate: speech?.sampleRate || 16000
    }
  }
}

async function loadParakeet (cfg, onProgress, runtime) {
  const { fromHub, getModelConfig } = await import('parakeet.js')
  const modelKey = cfg.id
  const info0 = getModelConfig?.(modelKey)
  const model = await fromHub(modelKey, {
    backend: runtime.webgpu ? 'webgpu' : 'wasm',
    encoderQuant: cfg.encoderQuant || 'fp16',
    decoderQuant: cfg.decoderQuant || 'int8',
    progress: (p) => {
      if (!onProgress) return
      onProgress({
        phase: 'download',
        file: p?.file,
        loadedBytes: p?.loaded || 0,
        totalBytes: p?.total || 0,
        overallLoadedBytes: p?.loaded || 0,
        overallTotalBytes: p?.total || 0,
        cached: false
      })
    }
  })
  return {
    kind: 'parakeet',
    model,
    info: {
      id: cfg.id,
      label: cfg.label,
      hub: cfg.hub,
      selfHosted: false,
      quant: cfg.encoderQuant,
      device: runtime.webgpu ? 'webgpu' : 'wasm',
      backend: describeBackend(runtime, runtime.webgpu ? 'webgpu' : 'cpu'),
      languages: info0?.languages || cfg.languages || [],
      multilingual: (info0?.languages || []).length > 1,
      sampleRate: 16000
    }
  }
}

export function getLoadInfo (id = DEFAULT_ENGINE) {
  return loaded.get(id)?.info || null
}

/** Drop a loaded engine (model switch / free GPU memory). */
export async function unloadSpeechModel (id) {
  if (id) {
    const entry = loaded.get(id)
    loaded.delete(id)
    if (entry?.model?.unload) await entry.model.unload().catch(() => {})
    return
  }
  for (const [key, entry] of loaded) {
    loaded.delete(key)
    if (entry?.model?.unload) await entry.model.unload().catch(() => {})
  }
}

/**
 * Transcribe finalized PCM. Always client-side.
 * Whisper: auto language + transcribe (no translation).
 * Parakeet: multilingual TDT (en/ru/… per model card).
 */
export async function transcribeAudio (audio, options = {}) {
  const { model, kind, info } = await getSpeechModel(options)
  const started = performance.now()
  let raw = ''
  let language = options.language
  let duration = null
  let segments = 0
  let tokens = 0

  if (kind === 'parakeet') {
    const samples = audio instanceof Float32Array ? audio : new Float32Array(audio || [])
    const result = await model.transcribe(samples, options.sampleRate || 16000)
    raw = (result?.utterance_text || result?.text || '').trim()
    duration = result?.metrics ? null : samples.length / (options.sampleRate || 16000)
    tokens = result?.tokens?.length || 0
    if (options.onToken && raw) options.onToken(raw)
  } else {
    const result = await model.transcribe(audio, {
      sampleRate: options.sampleRate,
      task: 'transcribe',
      language: options.language && options.language !== 'auto' ? options.language : undefined,
      onToken: options.onToken,
      signal: options.signal
    })
    raw = (result?.text || '').trim()
    language = result?.language
    duration = result?.duration
    segments = result?.segments?.length || 0
    tokens = result?.tokens
  }

  return {
    text: applyCryptoGlossary(raw),
    rawText: raw,
    language,
    duration,
    segments,
    tokens,
    elapsedMs: Math.round(performance.now() - started),
    model: info?.id,
    backend: info?.backend
  }
}

export function downloadStatus (progress) {
  if (!progress) return null
  const { phase, overallLoadedBytes, overallTotalBytes, cached } = progress
  const pct = overallTotalBytes > 0
    ? Math.min(100, Math.round((overallLoadedBytes / overallTotalBytes) * 100))
    : null
  return {
    phase,
    pct,
    loaded: formatBytes(overallLoadedBytes),
    total: formatBytes(overallTotalBytes),
    cached: !!cached,
    label: phase === 'download'
      ? (cached ? 'Using cached model' : 'Downloading model')
      : phase === 'load'
        ? 'Loading model'
        : phase === 'resolve'
          ? 'Preparing model'
          : 'Ready'
  }
}

export { DEFAULT_ENGINE, WHISPER_DEFAULT, engineConfig }
