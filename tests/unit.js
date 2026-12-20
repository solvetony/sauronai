import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { open } from '../lib/watch.js'
import { runAgent, Notice } from '../lib/agent.js'
import { parameters } from '../lib/protocol.js'
import { normalizeAmazonRef, LISTING } from '../lib/overpay.js'

/** Mock Overpay HTTP */
function mockOverpay () {
  const calls = []
  const original = globalThis.fetch
  const prevKey = process.env.OVERPAY_API_KEY
  process.env.OVERPAY_API_KEY = 'test-key'
  const state = {
    orders: new Map(),
    quoteAfter: 1,
    failSearch: false
  }
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url)
    const method = (opts.method || 'GET').toUpperCase()
    const body = opts.body ? JSON.parse(opts.body) : null
    calls.push({ method, url: u, body })
    const json = (data, status = 200) => ({
      ok: status >= 200 && status < 300,
      status,
      text: async () => JSON.stringify(data)
    })
    if (u.endsWith('/merchant_credits')) {
      return json({ data: [{ seller_slug: 'core', balance_cents: 12345 }] })
    }
    if (u.endsWith('/orders') && method === 'GET') {
      return json({ data: [...state.orders.values()], next_cursor: null })
    }
    if (u.endsWith('/orders') && method === 'POST') {
      const id = 'ord-' + (state.orders.size + 1)
      const listing = body.listing_id
      if (listing === LISTING.amazonSearch && state.failSearch) {
        return json({ error: 'gone', code: 'not_found' }, 404)
      }
      const order = {
        id,
        listing_id: listing,
        payment_status: listing === LISTING.amazonOrder ? 'awaiting_quote' : 'paid',
        fulfillment_status: listing === LISTING.amazonSearch ? 'delivered' : 'pending',
        quantity: body.quantity || 1,
        buyer_note: body.buyer_note,
        delivered_content: listing === LISTING.amazonSearch
          ? JSON.stringify({ products: [{ title: 'Mouse', price: '$9', asin: 'B08N5WRWNW', url: 'https://www.amazon.com/dp/B08N5WRWNW' }] })
          : listing === LISTING.aiInference
            ? JSON.stringify({ model: 'openai/gpt-5-mini', description: 'Haiku', charged_cents: 1, usage: { tokens: 3 } })
            : '',
        total_usd_cents: 4599,
        quote: { expires_at: new Date(Date.now() + 3600e3).toISOString() }
      }
      if (listing === LISTING.amazonOrder) {
        setTimeout(() => {
          order.payment_status = 'quoted'
        }, 10)
      }
      state.orders.set(id, order)
      return json({ order, payment: listing === LISTING.amazonOrder ? undefined : { status: 'ok' } }, 201)
    }
    if (u.includes('/orders/') && u.endsWith('/checkout') && method === 'PATCH') {
      const id = u.split('/orders/')[1].split('/')[0]
      const o = state.orders.get(id)
      o.payment_status = 'pending'
      return json({ order: o })
    }
    if (u.includes('/orders/') && method === 'GET') {
      const id = u.split('/orders/')[1]
      const o = state.orders.get(id)
      if (!o) return json({ error: 'missing', code: 'not_found' }, 404)
      if (o.payment_status === 'awaiting_quote') o.payment_status = 'quoted'
      return json({ data: o })
    }
    if (u.endsWith('/merchant_credits/core/redeem') && method === 'POST') {
      const id = body.order_id
      const o = state.orders.get(id)
      o.payment_status = 'paid'
      o.fulfillment_status = 'awaiting_seller'
      return json({ data: { id, paid: true } })
    }
    if (u.includes('/listings')) {
      return json({ data: [{ id: 'x', title: 'Watch', price_cents: 1000, listing_type: 'fixed_price', slug: 'watch' }], next_cursor: null })
    }
    return json({ error: 'unmapped ' + u }, 404)
  }
  return {
    calls,
    state,
    restore () {
      globalThis.fetch = original
      if (prevKey === undefined) delete process.env.OVERPAY_API_KEY
      else process.env.OVERPAY_API_KEY = prevKey
    }
  }
}

test('help lists Overpay commands', async t => {
  const db = open(':memory:')
  const mock = mockOverpay()
  t.after(() => { db.close(); mock.restore() })
  db.exec("INSERT INTO sessions VALUES('a',NULL,unixepoch()+500)")
  const out = await runAgent(db, 'a', 'help')
  assert.ok(out.dashboard)
  assert.equal(out.dashboard.source, 'Overpay')
  assert.match(JSON.stringify(out.dashboard), /search|buy|credits/i)
})

test('credits renders balance from Overpay', async t => {
  const db = open(':memory:')
  const mock = mockOverpay()
  t.after(() => { db.close(); mock.restore() })
  db.exec("INSERT INTO sessions VALUES('a',NULL,unixepoch()+500)")
  const out = await runAgent(db, 'a', 'credits')
  assert.match(JSON.stringify(out.dashboard), /12,345|12345/)
  assert.ok(mock.calls.some(c => c.url.includes('/merchant_credits')))
})

test('buy quotes an Amazon ASIN and accepts checkout+pay', async t => {
  const db = open(':memory:')
  const mock = mockOverpay()
  t.after(() => { db.close(); mock.restore() })
  db.exec("INSERT INTO sessions VALUES('a',NULL,unixepoch()+500)")
  const out = await runAgent(db, 'a', 'buy B08N5WRWNW')
  assert.equal(out.dashboard.workflow, 'amazon-quote')
  assert.ok(out.dashboard.params.orderId)
  assert.match(JSON.stringify(out.dashboard), /Delivered|quoted|Status/i)

  const paid = await runAgent(db, 'a', {
    action: 'checkout',
    orderId: out.dashboard.params.orderId,
    address: {
      first_name: 'Ada',
      last_name: 'L',
      address_line1: '1 Main',
      city: 'Austin',
      state: 'tx',
      zip_code: '78701'
    }
  })
  assert.ok(['order', 'order-paid'].includes(paid.dashboard.workflow))
  assert.ok(mock.calls.some(c => c.url.includes('/checkout')))
  assert.ok(mock.calls.some(c => c.url.includes('/redeem')))
})

test('search falls back to catalog when Amazon listing fails', async t => {
  const db = open(':memory:')
  const mock = mockOverpay()
  mock.state.failSearch = true
  t.after(() => { db.close(); mock.restore() })
  db.exec("INSERT INTO sessions VALUES('a',NULL,unixepoch()+500)")
  const out = await runAgent(db, 'a', 'search wireless mouse')
  assert.equal(out.dashboard.workflow, 'search')
  assert.match(JSON.stringify(out.dashboard), /Shop|catalog|services/i)
})

test('shop and ai intents hit Overpay only', async t => {
  const db = open(':memory:')
  const mock = mockOverpay()
  t.after(() => { db.close(); mock.restore() })
  db.exec("INSERT INTO sessions VALUES('a',NULL,unixepoch()+500)")
  const shop = await runAgent(db, 'a', 'shop watch')
  assert.equal(shop.dashboard.workflow, 'shop')
  const ai = await runAgent(db, 'a', 'ai say hi')
  assert.equal(ai.dashboard.workflow, 'ai')
  assert.match(JSON.stringify(ai.dashboard), /Haiku|openai/)
})

test('unknown commands raise a notice', async t => {
  const db = open(':memory:')
  t.after(() => db.close())
  await assert.rejects(runAgent(db, 'a', 'xyzzy'), (e) => e instanceof Notice || /Try:/.test(e.message))
})

test('protocol parameters validate ASIN and quantity', () => {
  assert.equal(parameters({ defaults: {} }, { asin: 'b08n5wrwnw', quantity: 2 }).asin, 'B08N5WRWNW')
  assert.throws(() => parameters({ defaults: {} }, { asin: 'no' }))
  assert.throws(() => parameters({ defaults: {} }, { quantity: 0 }))
})

test('normalizeAmazonRef accepts product URLs', () => {
  assert.equal(normalizeAmazonRef('https://www.amazon.com/dp/B08N5WRWNW').value, 'B08N5WRWNW')
})

test('sqlite history stores overpay replies', async t => {
  const dir = mkdtempSync(tmpdir() + '/opay-')
  const file = dir + '/t.sqlite'
  let db = open(file)
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true })
  })
  db.exec("INSERT INTO sessions VALUES('a',NULL,unixepoch()+500)")
  await runAgent(db, 'a', 'help')
  db.close()
  db = open(file)
  const rows = db.prepare('SELECT count(*) n FROM history').get()
  assert.ok(rows.n >= 1)
})
