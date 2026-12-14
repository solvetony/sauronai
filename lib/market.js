import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { z } from 'zod'
import routes from './routes.js'

export class Notice extends Error {}
export function endpoint (request) {
  const [path, query] = request.split('?')
  const parts = path.split('/')
  const template = Object.keys(routes).find(pattern => {
    const segments = pattern.split('/')
    return segments.length === parts.length && segments.every((s, i) =>
      s.startsWith('{') ? /^[a-z0-9_-][a-z0-9_,.-]*$/i.test(parts[i]) : s === parts[i])
  })
  const params = new URLSearchParams(query)
  if (!template || request.length > 1500 || [...params.keys()].some(k => !/^[a-z_]+$/.test(k) || /key|callback|interval_enterprise/.test(k))) throw new Notice('Unsupported request. Type help for the endpoint directory.')
  return { path, params, doc: routes[template] }
}

export const plan = () => process.env.COINGECKO_PRO_API_KEY ? 'Paid' : 'Demo'
const cache = new Map()
const pending = new Map()
const queue = []
let active = 0
let until = 0
let remaining = 0
let blocked = 0
export function permit (now = Date.now()) {
  if (now >= until) {
    until = now + 60000
    remaining = Number(process.env.COINGECKO_RPM) || (plan() === 'Demo' ? 30 : 100)
  }
  if (now < blocked || --remaining < 0) throw new Notice('CoinGecko request budget exhausted. Retry after ' + Math.ceil(((now < blocked ? blocked : until) - now) / 1000) + ' seconds.')
}
async function read (request) {
  const { path, params } = endpoint(request)
  const paid = plan() === 'Paid'
  const key = paid ? process.env.COINGECKO_PRO_API_KEY : process.env.COINGECKO_DEMO_API_KEY
  if (!key) throw new Notice('Configure a CoinGecko Demo or Pro key on the server.')
  const url = (paid ? 'https://pro-api.coingecko.com' : 'https://api.coingecko.com') + '/api/v3' + path + '?' + params
  const headers = { [paid ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key']: key }
  for (let attempt = 0; attempt < 2; attempt++) {
    permit()
    const res = await fetch(url, { headers, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(12000) })
    if (res.status === 429 || res.status >= 500) {
      const retry = res.headers.get('retry-after')
      const delay = retry ? Math.max(0, Number(retry) * 1000 || Date.parse(retry) - Date.now() || 1000) : 1500
      if (res.status === 429) blocked = Date.now() + delay
      if (!attempt && delay <= 3000) {
        await new Promise(resolve => setTimeout(resolve, delay))
        continue
      }
      throw new Notice('CoinGecko HTTP ' + res.status + '. Retry after ' + Math.ceil(delay / 1000) + ' seconds.')
    }
    if (!res.ok) throw new Notice('CoinGecko HTTP ' + res.status + ' for ' + path + ([401, 403].includes(res.status) ? '. Check key and subscription access.' : '. Check parameters and availability.'))
    const body = await res.text()
    if (body.includes(key) || body.length > 16000000) throw new Notice('Response withheld. Narrow the query.')
    const data = JSON.parse(body)
    if (!data || typeof data !== 'object' || data.error) throw new Notice('Unexpected CoinGecko response.')
    return data
  }
}

export async function cached (path, signal, provider = market) {
  signal?.throwIfAborted()
  const old = cache.get(path)
  if (old?.expires > Date.now()) return old.data
  if (!pending.has(path)) {
    const job = (async () => {
      if (active >= 4) await new Promise(resolve => queue.push(resolve))
      active++
      try {
        const data = await provider(path)
        if (JSON.stringify(data).length <= 500000) {
          if (cache.size >= 100) cache.delete(cache.keys().next().value)
          cache.set(path, { data, expires: Date.now() + 15000 })
        }
        return data
      } finally {
        active--
        queue.shift()?.()
      }
    })().finally(() => pending.delete(path))
    pending.set(path, job)
  }
  const data = await pending.get(path)
  signal?.throwIfAborted()
  return data
}

export async function market (request, fetchData = read) {
  endpoint(request)
  const server = new McpServer({ name: 'coingecko-read', version: '1' })
  server.registerTool('market_data', { inputSchema: { request: z.string().max(1500) }, annotations: { readOnlyHint: true } }, async ({ request }) => {
    try {
      const data = await fetchData(request)
      return { content: [{ type: 'text', text: JSON.stringify(data) }] }
    } catch (e) {
      return { isError: true, content: [{ type: 'text', text: e instanceof Notice ? e.message : 'CoinGecko unavailable. Try again.' }] }
    }
  })
  const client = new Client({ name: 'sauronai', version: '1' })
  const [a, b] = InMemoryTransport.createLinkedPair()
  try {
    await server.connect(a)
    await client.connect(b)
    const { tools } = await client.listTools()
    if (!tools.some(t => t.name === 'market_data')) throw new Notice('Market tool unavailable.')
    const result = await client.callTool({ name: 'market_data', arguments: { request } })
    const text = result.content[0].text
    if (result.isError) throw new Notice(text)
    return JSON.parse(text)
  } finally {
    await client.close()
    await server.close()
  }
}
