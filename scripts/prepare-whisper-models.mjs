#!/usr/bin/env node
/**
 * Download and pin Whisper assets for self-hosted voice typing.
 *
 *   node scripts/prepare-whisper-models.mjs [whisper-small|whisper-base|whisper-tiny]
 *
 * Writes model files into public/models/<id>/ so the app never fetches
 * Hugging Face at runtime. Do not commit the downloaded weights.
 */
import { createWriteStream } from 'node:fs'
import { mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { createHash } from 'node:crypto'

const ROOT = path.resolve(process.cwd())
const OUT = path.join(ROOT, 'public', 'models')
const HF = 'https://huggingface.co'

// Pin revisions so deployments are reproducible. Update deliberately.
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

async function resolveCommit (hub) {
  const res = await fetch(HF + '/' + hub + '/resolve/main/config.json', { method: 'HEAD', redirect: 'manual' })
  const loc = res.headers.get('location') || ''
  const m = loc.match(/\/resolve\/([0-9a-f]{40})\//)
  return m ? m[1] : 'main'
}

async function download (url, file) {
  const res = await fetch(url, { redirect: 'follow' })
  if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + url)
  const tmp = file + '.part'
  await pipeline(res.body, createWriteStream(tmp))
  const buf = await readFile(tmp)
  const sha256 = createHash('sha256').update(buf).digest('hex')
  await writeFile(file, buf)
  await rm(tmp, { force: true })
  return { bytes: buf.length, sha256 }
}

async function main () {
  await mkdir(dest, { recursive: true })
  const commit = await resolveCommit(model.hub)
  console.log('Preparing', arg, 'from', model.hub, '@', commit)
  const manifest = { model: arg, hub: model.hub, revision: commit, files: {} }
  for (const name of model.files) {
    const url = HF + '/' + model.hub + '/resolve/' + commit + '/' + name
    const file = path.join(dest, name)
    process.stdout.write('  ' + name + ' … ')
    try {
      const { bytes, sha256 } = await download(url, file)
      manifest.files[name] = { bytes, sha256 }
      console.log((bytes / 1e6).toFixed(1) + ' MB')
    } catch (e) {
      if (name === 'model.safetensors') {
        // Some Whisper mirrors only ship pytorch_model.bin; try that next.
        console.log('missing, trying pytorch_model.bin')
        const alt = 'pytorch_model.bin'
        const { bytes, sha256 } = await download(
          HF + '/' + model.hub + '/resolve/' + commit + '/' + alt,
          path.join(dest, alt)
        )
        manifest.files[alt] = { bytes, sha256 }
        console.log('  ' + alt + ' … ' + (bytes / 1e6).toFixed(1) + ' MB')
        console.warn('Warning: safetensors not published; engine may need a safetensors mirror.')
      } else {
        throw e
      }
    }
  }
  await writeFile(path.join(dest, 'revision.json'), JSON.stringify(manifest, null, 2) + '\n')
  console.log('Done. Assets in', path.relative(ROOT, dest))
  console.log('Do not commit model binaries. public/models/ is gitignored.')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
