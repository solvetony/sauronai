import { NextResponse } from 'next/server'
import { runAgent } from '../../../lib/agent.js'
import { cards, open } from '../../../lib/watch.js'
import { Notice } from '../../../lib/market.js'

const cookie = 'sauron_session'
const lifetime = 30 * 86400
const store = () => (globalThis.sauronDb ??= open())
const origin = req => process.env.APP_ORIGIN || req.nextUrl.protocol + '//' + req.headers.get('host')
const rates = new Map()
function limited (key, limit) {
  const now = Date.now()
  for (const [id, item] of rates) if (item.until < now) rates.delete(id)
  if (!rates.has(key)) rates.set(key, { count: 0, until: now + 60000 })
  return ++rates.get(key).count > limit
}
function sessionFor (req) {
  return store().prepare('SELECT id FROM sessions WHERE id=? AND expires>unixepoch()').get(req.cookies.get(cookie)?.value || '')?.id
}
function messages (id) {
  return store().prepare('SELECT id,question,response,updated FROM history WHERE owner=? ORDER BY updated ASC, rowid ASC').all(id).flatMap(row => {
    const out = []
    if (row.question && row.question !== 'workflow' && row.question !== 'action') {
      out.push({ id: row.id + '-u', sender: 'user', text: row.question })
    }
    try {
      const data = JSON.parse(row.response)
      if (data?.type === 'dashboard') {
        out.push({
          id: row.id,
          sender: 'agent',
          text: data.notes?.[0] || data.title,
          results: [data],
          sources: [],
          dashboard: data
        })
        return out
      }
      if (data?.response) {
        out.push({
          id: row.id,
          sender: 'agent',
          text: data.response,
          results: data.results || [],
          sources: data.sources || []
        })
        return out
      }
    } catch {
      out.push({ id: row.id, sender: 'agent', text: row.response })
    }
    return out
  })
}
function reply (id, data = {}) {
  return NextResponse.json({
    ...data,
    cards: cards(store(), id),
    messages: messages(id),
    snapshot: Date.now()
  }, { headers: { 'Cache-Control': 'private, no-store' } })
}
const error = (error, status) => NextResponse.json({ error }, { status })
export function GET (req) {
  const existing = sessionFor(req)
  if (existing) return reply(existing)
  if (limited('sessions', 100)) return error('Try again later.', 429)
  const id = crypto.randomUUID()
  store().prepare('INSERT INTO sessions VALUES(?,NULL,unixepoch()+?)').run(id, lifetime)
  const res = reply(id)
  res.cookies.set(cookie, id, {
    path: '/',
    maxAge: lifetime,
    httpOnly: true,
    sameSite: 'strict',
    secure: origin(req).startsWith('https:')
  })
  return res
}
export async function POST (req) {
  if (req.headers.get('origin') !== origin(req) || req.headers.get('x-sauron-request') !== '1' || req.headers.get('content-type') !== 'application/json') return error('Invalid origin or headers.', 403)
  const id = sessionFor(req)
  if (!id) return error('Refresh to start a session.', 401)
  if (limited(id, 20) || limited('chat', 80)) return error('Please wait a minute.', 429)
  try {
    let size = 0
    const chunks = []
    for await (const chunk of req.body) {
      size += chunk.length
      if (size > 32768) return error('Message too large.', 413)
      chunks.push(chunk)
    }
    const body = JSON.parse(Buffer.concat(chunks).toString())
    if (body.action && body.action !== 'message') {
      return reply(id, await runAgent(store(), id, body))
    }
    const text = body.userMessage
    if (typeof text !== 'string' || !text.trim() || text.length > 1500) return error('Enter up to 1500 characters.', 400)
    return reply(id, await runAgent(store(), id, text))
  } catch (e) {
    return error(e instanceof Notice ? e.message : 'Could not complete request. Check your input and try again.', 400)
  }
}
