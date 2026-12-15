#!/usr/bin/env node
/**
 * Download and pin Whisper assets for self-hosted voice typing.
 *
 *   node scripts/prepare-whisper-models.mjs [whisper-small|whisper-base|whisper-tiny]
 *
 * Streams large weight files to public/models/<id>/ with progress,
 * SHA-256 while writing, and resume for interrupted downloads.
 * Do not commit the downloaded weights.
 */
import { createWriteStream, createReadStream, existsSync, statSync, unlinkSync } from 'node:fs'
import { mkdir, writeFile, rename, stat } from 'node:fs/promises'
import path from 'node:path'
import { createHash } from 'node:crypto'

const ROOT = path.resolve(process.cwd())
const OUT = path.join(ROOT, 'public', 'models')
const HF = 'https://huggingface.co'

const FILES = [
  'config.json',
  'preprocessor_config.json',
  'tokenizer.json',
  'tokenizer_config.json',
  'special_tokens_map.json',
  'model.safetensors'
]

const MODELS = {
  'whisper-small': { hub: 'openai/whisper-small', files: FILES },
  'whisper-base': { hub: 'openai/whisper-base', files: FILES },
  'whisper-tiny': { hub: 'openai/whisper-tiny', files: FILES }
}

const arg = process.argv[2] || 'whisper-small'
const model = MODELS[arg]
if (!model) {
  console.error('Unknown model. Use whisper-small, whisper-base or whisper-tiny.')
  process.exit(1)
}

const dest = path.join(OUT, arg)

function formatMB (n) {
  return (n / 1e6).toFixed(1) + ' MB'
}

function formatRate (bytes, ms) {
  if (!ms) return ''
  const mbps = (bytes / 1e6) / (ms / 1000)
  return mbps >= 1 ? mbps.toFixed(1) + ' MB/s' : (mbps * 1000).toFixed(0) + ' KB/s'
}

async function resolveCommit (hub) {
  const res = await fetch(HF + '/' + hub + '/resolve/main/config.json', {
    method: 'HEAD',
    redirect: 'manual',
    signal: AbortSignal.timeout(30000)
  })
  const loc = res.headers.get('location') || res.headers.get('x-repo-commit') || ''
  const m = loc.match(/\/resolve\/([0-9a-f]{40})\//) || String(loc).match(/^([0-9a-f]{40})$/)
  return m ? m[1] : 'main'
}

function progressLine (label, done, total, started) {
  const pct = total ? Math.min(100, (done / total) * 100).toFixed(1) : '?'
  const elapsed = Date.now() - started
  const rate = formatRate(done, elapsed)
  const eta = total && done > 0
    ? ' ETA ' + Math.max(1, Math.round((elapsed / done) * (total - done) / 1000)) + 's'
    : ''
  process.stdout.write(
    '\r  ' + label + '  ' + pct + '%  ' + formatMB(done) +
    (total ? ' / ' + formatMB(total) : '') + '  ' + rate + eta + '   '
  )
}

/**
 * Stream download with SHA-256 while writing. Resumes a .part file when
 * the server supports Range. Never loads the whole weight file in memory.
 */
async function download (url, file, label) {
  const tmp = file + '.part'
  let existing = 0
  if (existsSync(tmp)) {
    existing = statSync(tmp).size
    console.log('  resuming ' + label + ' from ' + formatMB(existing))
  }

  const headers = {}
  if (existing > 0) headers.Range = 'bytes=' + existing + '-'

  const res = await fetch(url, {
    headers,
    redirect: 'follow',
    signal: AbortSignal.timeout(15 * 60 * 1000)
  })
  if (res.status === 416) {
    // Range not satisfiable — treat as complete.
    await rename(tmp, file)
    const bytes = statSync(file).size
    return { bytes, sha256: await hashFile(file), resumed: true }
  }
  if (!res.ok && res.status !== 206) {
    throw new Error('HTTP ' + res.status + ' for ' + url)
  }

  const totalHeader = Number(res.headers.get('content-length') || 0)
  const contentRange = res.headers.get('content-range') || ''
  const total = contentRange.includes('/')
    ? Number(contentRange.split('/')[1])
    : (res.status === 206 ? existing + totalHeader : totalHeader)

  const hash = createHash('sha256')
  if (existing > 0 && res.status === 206) {
    // Hash bytes already on disk so the digest matches the full file.
    for await (const chunk of createReadStream(tmp)) hash.update(chunk)
  } else if (existing > 0 && res.status === 200) {
    existing = 0
    unlinkSync(tmp)
  }

  const out = createWriteStream(tmp, { flags: existing > 0 ? 'a' : 'w' })
  const started = Date.now()
  let done = existing
  let lastPaint = 0

  const reader = res.body.getReader()
  try {
    while (true) {
      const { value, done: eof } = await reader.read()
      if (eof) break
      hash.update(value)
      await new Promise((resolve, reject) => {
        out.write(value, err => (err ? reject(err) : resolve()))
      })
      done += value.length
      const now = Date.now()
      if (now - lastPaint > 250 || done === total) {
        progressLine(label, done, total, started)
        lastPaint = now
      }
    }
    await new Promise((resolve, reject) => out.end(err => (err ? reject(err) : resolve())))
  } catch (e) {
    out.destroy()
    throw e
  }
  process.stdout.write('\n')

  await rename(tmp, file)
  return { bytes: done, sha256: hash.digest('hex') }
}

async function hashFile (file) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}

async function downloadOptional (url, file, label) {
  try {
    return await download(url, file, label)
  } catch (e) {
    if (e?.message?.includes('HTTP 404')) return null
    throw e
  }
}

async function main () {
  await mkdir(dest, { recursive: true })
  const commit = await resolveCommit(model.hub)
  console.log('Preparing', arg, 'from', model.hub, '@', commit)
  console.log('Output:', path.relative(ROOT, dest))
  console.log('Note: whisper-small model.safetensors is ~967 MB — allow several minutes.\n')

  const manifest = { model: arg, hub: model.hub, revision: commit, files: {} }

  for (const name of model.files) {
    const url = HF + '/' + model.hub + '/resolve/' + commit + '/' + name
    const file = path.join(dest, name)

    if (existsSync(file) && name === 'model.safetensors') {
      const { size } = await stat(file)
      if (size > 1_000_000) {
        console.log('  ' + name + ' already present (' + formatMB(size) + ') — hashing…')
        manifest.files[name] = { bytes: size, sha256: await hashFile(file), cached: true }
        continue
      }
    }

    try {
      const { bytes, sha256 } = await download(url, file, name)
      manifest.files[name] = { bytes, sha256 }
      console.log('  ✓ ' + name + ' (' + formatMB(bytes) + ')')
    } catch (e) {
      if (name === 'model.safetensors') {
        console.log('  ' + name + ' failed (' + e.message + ') — trying pytorch_model.bin')
        const alt = 'pytorch_model.bin'
        const result = await download(
          HF + '/' + model.hub + '/resolve/' + commit + '/' + alt,
          path.join(dest, alt),
          alt
        )
        manifest.files[alt] = result
        console.log('  ✓ ' + alt + ' (' + formatMB(result.bytes) + ')')
        console.warn('  Warning: webslm expects safetensors. Prefer a safetensors checkpoint.')
      } else {
        throw e
      }
    }
  }

  await writeFile(path.join(dest, 'revision.json'), JSON.stringify(manifest, null, 2) + '\n')
  console.log('\nDone. Assets in', path.relative(ROOT, dest))
  console.log('Do not commit model binaries. public/models/ is gitignored.')
}

main().catch((e) => {
  console.error('\n' + (e?.stack || e))
  process.exit(1)
})
