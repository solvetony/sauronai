import { z } from 'zod'
import widgets, { options, networkLabel } from '../app/widgets.js'
import { Notice } from './market.js'

const scalar = z.union([z.string().max(5000), z.number(), z.boolean(), z.null()])
const row = z.record(z.string(), scalar.optional())
const component = z.strictObject({
  type: z.enum(['metrics', 'table', 'token', 'line', 'bar', 'candlestick', 'donut', 'heatmap', 'treemap', 'scatter', 'progress', 'timeline', 'form', 'simulation', 'monitor', 'directory']),
  title: z.string(),
  rows: z.array(row).max(5000),
  columns: z.array(z.string()).optional(),
  markers: z.array(row).optional()
})
export const dashboard = z.strictObject({
  type: z.literal('dashboard'),
  id: z.string().uuid(),
  workflow: z.enum(widgets.map(x => x.id)),
  title: z.string(),
  description: z.string(),
  params: row,
  currency: z.string(),
  source: z.enum(['CoinGecko', 'GeckoTerminal', 'Both', 'Local']),
  at: z.number(),
  notes: z.array(z.string()),
  components: z.array(component),
  actions: z.array(z.enum(['refresh', 'configure', 'export', 'watch', 'buy', 'sell', 'reset']))
})
const limits = {
  days: 365,
  capital: 1e10,
  fast: 200,
  slow: 365,
  dip: 100,
  stop: 100,
  take: 1000,
  fee: 10,
  slippage: 10,
  every: 365,
  installment: 1e10,
  weight: 100,
  period: 200,
  page: 100,
  size: 1e10,
  threshold: 100,
  amount: 1e10,
  minimum: 1e12
}
const aliases = new Map(Object.entries({ sol: 'solana', btc: 'bitcoin', eth: 'ethereum', jup: 'jupiter-exchange-solana', doge: 'dogecoin', usdt: 'tether', usdc: 'usd-coin', paxg: 'pax-gold' }))
const coinId = x => aliases.get(x) || x
const id = z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9._-]{0,79}$/)
function schema (key, w) {
  if (key === 'category' && w.executor === 'rwa') return z.enum(['commodity', 'stock', 'etf'])
  if (key === 'network') return z.enum(w.networks)
  if (key === 'days') return z.number().refine(x => options.days.includes(x))
  if (Object.hasOwn(options, key)) return z.enum(options[key])
  if (Object.hasOwn(limits, key)) {
    const number = z.number().min(['fee', 'slippage', 'stop', 'take', 'minimum'].includes(key) ? 0 : 1e-10).max(limits[key])
    return ['period', 'fast', 'slow', 'every', 'page'].includes(key) ? number.int() : number
  }
  switch (key) {
    case 'coin': return id.transform(coinId)
    case 'compare': return id.transform(coinId).or(z.literal(''))
    case 'coins': return z.string().transform(x => x.split(',')).pipe(z.array(id.transform(coinId)).min(1).max(5)).refine(a => new Set(a).size === a.length).transform(a => a.join(','))
    case 'costs':
    case 'quantities': return z.string().max(150).regex(/^\s*\d+(?:\.\d+)?(?:,\s*\d+(?:\.\d+)?)*$/).refine(x => x.split(',').every(n => +n <= 1e12))
    case 'address':
    case 'wallet':
    case 'pool': return z.string().trim().max(44)
    case 'start':
    case 'end': return z.iso.date().or(z.literal(''))
    case 'query': return z.string().trim().min(1).max(80)
    default: return id
  }
}
export function parameters (w, input = {}) {
  const parsed = z.strictObject(Object.fromEntries(Object.keys(w.defaults).map(k => [k, schema(k, w)]))).safeParse({ ...w.defaults, ...input })
  if (!parsed.success) throw new Notice('Invalid parameter: ' + (parsed.error.issues[0].path[0] || 'unknown field'))
  const p = parsed.data
  for (const key of ['wallet', 'pool', 'address']) {
    if (!p[key]) continue
    const pattern = p.network === 'solana' ? /^[1-9A-HJ-NP-Za-km-z]{32,44}$/ : /^0x[a-fA-F0-9]{40}$/
    if (!pattern.test(p[key])) throw new Notice('Use a public ' + networkLabel(p.network) + ' ' + key + ' address.')
  }
  if (p.fast >= p.slow) throw new Notice('Fast period must be shorter than slow period.')
  if (p.quantities && (!p.quantities.split(',').some(Number) || [p.quantities, p.costs].some(x => x && x.split(',').length !== p.coins.split(',').length))) throw new Notice('Enter matching quantities and costs in coin order, with at least one positive holding.')
  if (p.start !== undefined) {
    p.end ||= new Date().toISOString().slice(0, 10)
    p.start ||= new Date(Date.parse(p.end) - 364 * 86400000).toISOString().slice(0, 10)
    const span = Date.parse(p.end) - Date.parse(p.start)
    if (span < 2 * 86400000 || span > 3650 * 86400000 || Date.parse(p.end) > Date.now()) throw new Notice('Choose 2 to 3650 days ending today or earlier.')
  }
  return p
}
