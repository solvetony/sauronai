import test from 'node:test'
import assert from 'node:assert/strict'
import {
  insertAtCursor,
  concatChunks,
  isSilent,
  peakLevel,
  TARGET_SAMPLE_RATE
} from '../lib/voice/audio.js'
import {
  formatBytes,
  modelConfig,
  selfHostSource,
  selfHostBase,
  resolveSpeechSource,
  SPEECH_MODELS,
  WHISPER_DEFAULT,
  WHISPER_FALLBACK
} from '../lib/voice/models.js'
import { describeBackend, detectRuntime } from '../lib/voice/capabilities.js'
import { applyCryptoGlossary } from '../lib/voice/glossary.js'

test('insertAtCursor preserves existing text and spacing', () => {
  assert.equal(insertAtCursor('', 'Hello', 0, 0).value, 'Hello')
  const mid = insertAtCursor('Show me SOL', ' price chart', 11, 11)
  assert.equal(mid.value, 'Show me SOL price chart')
  assert.equal(mid.caret, 'Show me SOL price chart'.length)
  const spaced = insertAtCursor('Buy', ' Bitcoin', 3, 3)
  assert.equal(spaced.value, 'Buy Bitcoin')
  const caret = insertAtCursor('Buy', 'Bitcoin', 3, 3)
  assert.equal(caret.value, 'Buy Bitcoin')
  assert.equal(caret.caret, 'Buy Bitcoin'.length)
  const prefix = insertAtCursor('SOL chart', 'price', 0, 0)
  assert.equal(prefix.value, 'price SOL chart')
  assert.equal(insertAtCursor('Hello', '   ', 5, 5).value, 'Hello')
  const words = insertAtCursor('Show SOL', ' price', 8, 8)
  assert.equal(words.value, 'Show SOL price')
})

test('concatChunks bounds buffer length', () => {
  const a = new Float32Array(100)
  const b = new Float32Array(50)
  const joined = concatChunks([a, b], 1000)
  assert.equal(joined.length, 150)
  // 1 kHz, max 120 s = 120000 samples
  const big = concatChunks([new Float32Array(50000), new Float32Array(80000)], 1000)
  assert.ok(big.length <= 120000)
})

test('silence detection uses peak level', () => {
  assert.ok(isSilent(new Float32Array(64)))
  const loud = new Float32Array(64)
  loud[0] = 0.5
  assert.ok(!isSilent(loud))
  assert.ok(peakLevel(loud) > 0.4)
  assert.equal(TARGET_SAMPLE_RATE, 16000)
})

test('speech models are multilingual small/base/tiny Q8', () => {
  assert.equal(WHISPER_DEFAULT, 'whisper-small')
  assert.equal(WHISPER_FALLBACK, 'whisper-base')
  for (const id of ['whisper-small', 'whisper-base', 'whisper-tiny']) {
    const cfg = modelConfig(id)
    assert.equal(cfg.multilingual, true)
    assert.equal(cfg.quant, 'q8')
    assert.ok(!cfg.hub.endsWith('.en'))
    assert.equal(cfg.dir, id)
  }
  assert.equal(Object.keys(SPEECH_MODELS).length, 3)
  assert.equal(selfHostBase('whisper-small'), '/models/whisper-small')
  assert.equal(selfHostBase('nope'), '/models/whisper-small')
})

test('selfHostSource probes optional files as null', async (t) => {
  const original = globalThis.fetch
  t.after(() => { globalThis.fetch = original })
  globalThis.fetch = async (url) => {
    if (String(url).endsWith('missing.json')) return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) }
    return { ok: true, status: 200, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }
  }
  const src = selfHostSource('whisper-small')
  assert.equal(await src.fetch('missing.json'), null)
  const buf = await src.fetch('config.json')
  assert.ok(buf instanceof ArrayBuffer)
  assert.equal(buf.byteLength, 3)
})

test('defaults to Hugging Face in the browser; self-host is optional', async (t) => {
  const original = globalThis.fetch
  t.after(() => { globalThis.fetch = original })
  globalThis.fetch = async () => ({ ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) })
  const hub = await resolveSpeechSource('whisper-small')
  assert.equal(hub.selfHosted, false)
  assert.equal(hub.source, 'openai/whisper-small')
  await assert.rejects(
    () => resolveSpeechSource('whisper-small', { requireSelfHost: true }),
    /not on this origin|voice:models/
  )
  // preferSelfHost still uses Hub when public/models is missing
  const optional = await resolveSpeechSource('whisper-small', { preferSelfHost: true })
  assert.equal(optional.selfHosted, false)
})

test('formatBytes is compact', () => {
  assert.equal(formatBytes(512), '512 B')
  assert.equal(formatBytes(2048), '2.0 KB')
  assert.equal(formatBytes(140 * 1024 * 1024).endsWith('MB'), true)
  assert.equal(formatBytes(-1), '—')
})

test('runtime capability labels', () => {
  assert.equal(typeof detectRuntime().webgpu, 'boolean')
  assert.equal(describeBackend({ threads: true }, 'cpu'), 'WASM threads')
  assert.equal(describeBackend({ simd: true }, 'cpu'), 'WASM SIMD')
  assert.equal(describeBackend({}, 'webgpu'), 'WebGPU')
  assert.equal(describeBackend({}, 'cpu'), 'WASM CPU')
})

test('crypto glossary fixes Solana and option terms', () => {
  assert.equal(applyCryptoGlossary('show me selena price'), 'show me Solana price')
  assert.equal(applyCryptoGlossary('so lana chart 7 days'), 'Solana chart 7 days')
  assert.equal(applyCryptoGlossary('solana ohlcv and rsi'), 'Solana OHLCV and RSI')
  assert.equal(applyCryptoGlossary('coin gecko'), 'CoinGecko')
  assert.equal(applyCryptoGlossary('show me the Solana price'), 'show me the Solana price')
  assert.equal(applyCryptoGlossary('if I hold this dip'), 'if I hold this dip')
  assert.equal(applyCryptoGlossary('usd eur gbp'), 'USD EUR GBP')
  assert.equal(applyCryptoGlossary('pay with z cash'), 'pay with Zcash')
  assert.equal(applyCryptoGlossary('zec balance'), 'ZEC balance')
})
