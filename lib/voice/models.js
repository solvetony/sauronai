/** Whisper checkpoints used for local voice typing (multilingual, transcribe mode). */
export const WHISPER_DEFAULT = 'whisper-small'
export const WHISPER_FALLBACK = 'whisper-base'

/** Selectable speech engines in the voice UI. */
export const DEFAULT_ENGINE = 'whisper-small'

export const SPEECH_ENGINES = {
  'whisper-small': {
    id: 'whisper-small',
    kind: 'whisper',
    label: 'Whisper Small',
    hub: 'openai/whisper-small',
    multilingual: true,
    quant: 'q8',
    dir: 'whisper-small',
    note: 'WebSLM Whisper · good accuracy'
  },
  'parakeet-tdt-0.6b-v3': {
    id: 'parakeet-tdt-0.6b-v3',
    kind: 'parakeet',
    label: 'Parakeet TDT 0.6B v3',
    hub: 'ysdede/parakeet-tdt-0.6b-v3-onnx',
    multilingual: true,
    encoderQuant: 'fp16',
    decoderQuant: 'int8',
    dir: 'parakeet-tdt-0.6b-v3',
    languages: ['en', 'fr', 'de', 'es', 'it', 'pt', 'nl', 'pl', 'ru', 'uk', 'ja', 'ko', 'zh'],
    note: 'NVIDIA Parakeet · WebGPU fp16'
  }
}

export function engineConfig (id = DEFAULT_ENGINE) {
  return SPEECH_ENGINES[id] || SPEECH_ENGINES[DEFAULT_ENGINE]
}

export const SPEECH_MODELS = {
  'whisper-small': {
    id: 'whisper-small',
    hub: 'openai/whisper-small',
    label: 'Whisper Small',
    multilingual: true,
    quant: 'q8',
    dir: 'whisper-small'
  },
  'whisper-base': {
    id: 'whisper-base',
    hub: 'openai/whisper-base',
    label: 'Whisper Base',
    multilingual: true,
    quant: 'q8',
    dir: 'whisper-base'
  },
  'whisper-tiny': {
    id: 'whisper-tiny',
    hub: 'openai/whisper-tiny',
    label: 'Whisper Tiny',
    multilingual: true,
    quant: 'q8',
    dir: 'whisper-tiny'
  }
}

export const REQUIRED_FILES = [
  'config.json',
  'tokenizer.json',
  'tokenizer_config.json',
  'preprocessor_config.json',
  'special_tokens_map.json',
  'model.safetensors'
]

export function modelConfig (id = WHISPER_DEFAULT) {
  return SPEECH_MODELS[id] || SPEECH_MODELS[WHISPER_DEFAULT]
}

/** Public URL prefix for self-hosted weights under `public/models/`. */
export function selfHostBase (id = WHISPER_DEFAULT) {
  return '/models/' + modelConfig(id).dir
}

/**
 * Fetch source that reads self-hosted files from `public/models/<dir>/`.
 * Returns `null` for a missing file so the engine can probe optional names.
 */
export function selfHostSource (id = WHISPER_DEFAULT) {
  const base = selfHostBase(id)
  return {
    fetch: async (path, range) => {
      const headers = {}
      if (range && range[0] != null) {
        const end = range[1] != null ? range[1] - 1 : ''
        headers.Range = 'bytes=' + range[0] + '-' + end
      }
      const res = await fetch(base + '/' + path, { headers })
      if (res.status === 404 || res.status === 416) return null
      if (!res.ok && res.status !== 206) {
        throw new Error('Model file failed: ' + path + ' (' + res.status + ')')
      }
      return res.arrayBuffer()
    }
  }
}

/** True when the self-hosted config is reachable (cheap probe). */
export async function hasSelfHosted (id = WHISPER_DEFAULT) {
  try {
    const res = await fetch(selfHostBase(id) + '/config.json', { method: 'HEAD' })
    return res.ok
  } catch {
    return false
  }
}

/** Production build flag (not used to force self-host; Hub is the default). */
export function isProduction () {
  return typeof process !== 'undefined' && process.env?.NODE_ENV === 'production'
}

/**
 * Resolve a speech model source.
 *
 * Default: **Hugging Face in the user's browser** (`cfg.hub`) — webslm
 * caches downloads in OPFS. This app's server does not host weights.
 *
 * Optional: pass `{ preferSelfHost: true }` to use `public/models/` when
 * present (offline demos). `requireSelfHost` still errors if that mode is
 * asked for and files are missing.
 */
export async function resolveSpeechSource (id = WHISPER_DEFAULT, options = {}) {
  const cfg = modelConfig(id)
  const requireSelfHost = options.requireSelfHost === true
  const preferSelfHost = options.preferSelfHost === true || requireSelfHost

  if (preferSelfHost && await hasSelfHosted(id)) {
    return { source: selfHostSource(id), cfg, selfHosted: true }
  }
  if (requireSelfHost) {
    const err = new Error(
      'Speech model is not on this origin. Allow Hugging Face in the browser or run `npm run voice:models` and deploy `public/models/`.'
    )
    err.code = 'model-not-self-hosted'
    throw err
  }
  return { source: cfg.hub, cfg, selfHosted: false }
}

export function formatBytes (n) {
  if (!Number.isFinite(n) || n < 0) return '—'
  if (n < 1024) return n + ' B'
  const units = ['KB', 'MB', 'GB']
  let value = n / 1024
  let i = 0
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024
    i++
  }
  return (value >= 10 ? value.toFixed(0) : value.toFixed(1)) + ' ' + units[i]
}
