/** Runtime capability detection for local speech backends. */

// Same SIMD128 probe as webslm (`i8x16.splat` + `i8x16.popcnt`).
const SIMD_PROBE = new Uint8Array([
  0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, 0x01, 0x05, 0x01, 0x60, 0x00, 0x01, 0x7b, 0x03,
  0x02, 0x01, 0x00, 0x0a, 0x0a, 0x01, 0x08, 0x00, 0x41, 0x00, 0xfd, 0x0f, 0xfd, 0x62, 0x0b
])

function supportsSimd () {
  if (typeof WebAssembly === 'undefined' || typeof WebAssembly.validate !== 'function') return false
  try {
    return WebAssembly.validate(SIMD_PROBE)
  } catch {
    return false
  }
}

export function detectRuntime () {
  const webgpu = typeof navigator !== 'undefined' && !!navigator.gpu
  const isolated = globalThis.crossOriginIsolated === true
  const simd = supportsSimd()
  const threads = isolated && typeof SharedArrayBuffer === 'function'
  return {
    webgpu,
    crossOriginIsolated: isolated,
    simd,
    threads,
    secure: typeof window === 'undefined' || window.isSecureContext !== false
  }
}

/** Human-readable backend preference used in the mic status line. */
export function describeBackend (runtime, device) {
  if (device === 'webgpu' || device === 'gpu') return 'WebGPU'
  if (runtime?.threads) return 'WASM threads'
  if (runtime?.simd) return 'WASM SIMD'
  return 'WASM CPU'
}
