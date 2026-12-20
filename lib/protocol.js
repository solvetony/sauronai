import { z } from 'zod'
import { Notice } from './agent.js'

const WORKFLOWS = ['overpay', 'help', 'credits', 'orders', 'shop', 'search', 'ai', 'amazon-quote', 'order-paid', 'error']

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
  workflow: z.enum(WORKFLOWS),
  title: z.string(),
  description: z.string(),
  params: row,
  currency: z.string(),
  source: z.enum(['Overpay', 'CoinGecko', 'GeckoTerminal', 'Both', 'Local']),
  at: z.number(),
  notes: z.array(z.string()),
  components: z.array(component),
  actions: z.array(z.enum(['refresh', 'configure', 'export', 'watch', 'buy', 'checkout', 'decline']))
})
/** Validate light payload fields for Overpay checkout / search. */
export function parameters (spec, input = {}) {
  const p = { ...(spec?.defaults || {}), ...input }
  if (p.query !== undefined) {
    const q = String(p.query || '').trim()
    if (!q || q.length > 200) throw new Notice('Enter a search query up to 200 characters.')
    p.query = q
  }
  if (p.asin !== undefined) {
    const a = String(p.asin || '').trim().toUpperCase()
    if (!/^[A-Z0-9]{10}$/.test(a)) throw new Notice('Use a 10-character Amazon ASIN.')
    p.asin = a
  }
  if (p.quantity !== undefined) {
    const q = Number(p.quantity)
    if (!Number.isFinite(q) || q < 1 || q > 100) throw new Notice('Quantity must be 1–100.')
    p.quantity = q
  }
  return p
}
