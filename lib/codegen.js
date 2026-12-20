/**
 * Extract downloadable source from AI output (programming session).
 */

export function extractCodeFiles (text) {
  const src = String(text || '')
  const files = []
  const fence = /```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g
  let m
  let n = 0
  while ((m = fence.exec(src))) {
    const lang = (m[1] || 'txt').toLowerCase()
    const body = m[2].replace(/\n$/, '')
    if (!body.trim()) continue
    n++
    const ext = {
      javascript: 'js',
      js: 'js',
      jsx: 'jsx',
      typescript: 'ts',
      ts: 'ts',
      python: 'py',
      py: 'py',
      bash: 'sh',
      sh: 'sh',
      json: 'json',
      html: 'html',
      css: 'css',
      sql: 'sql',
      rust: 'rs',
      go: 'go'
    }[lang] || 'txt'
    const header = body.match(/^(?:#|\/\/|<!--)\s*file:\s*(\S+)/i)
    const name = header ? header[1] : n === 1 ? 'snippet.' + ext : 'snippet-' + n + '.' + ext
    files.push({ name: name.replace(/[^a-zA-Z0-9._-]/g, '_'), language: lang || 'txt', body })
  }
  return files
}

export function isCodeRequest (text) {
  return /^\s*(code|write me |write |script|program|function)\b/i.test(String(text || ''))
}
