import test from 'node:test'
import assert from 'node:assert/strict'
import {
  LISTING,
  OverpayError,
  normalizeAmazonRef,
  parseInferenceDelivery,
  shopCartLink,
  shopSearchLink
} from '../lib/overpay.js'

import * as overpay from '../lib/overpay.js'

function parseSearch (order) {
  if (typeof overpay.parseAmazonSearchForTest === 'function') return overpay.parseAmazonSearchForTest(order, 'o1')
  return null
}

test('normalizes Amazon URL and ASIN', () => {
  const asin = normalizeAmazonRef('B08N5WRWNW')
  assert.equal(asin.kind, 'asin')
  assert.equal(asin.value, 'B08N5WRWNW')
  assert.equal(asin.buyerNote, 'https://www.amazon.com/dp/B08N5WRWNW')

  const url = normalizeAmazonRef('https://www.amazon.com/dp/B08N5WRWNW?tag=x#y')
  assert.equal(url.kind, 'asin')
  assert.equal(url.value, 'B08N5WRWNW')

  const full = normalizeAmazonRef('https://www.amazon.com/Some-Product/dp/B01N5G5R2Q')
  assert.equal(full.value, 'B01N5G5R2Q')

  assert.equal(normalizeAmazonRef('hello world').kind, 'unknown')
})

test('shop links are handoff only', () => {
  assert.equal(shopCartLink('watch'), 'https://overpay.com/cart/add?items=watch')
  assert.ok(shopCartLink(['a', 'b']).includes('a,b'))
  assert.ok(shopSearchLink('watch').includes('listings.md?q=watch'))
})

test('listing ids are stable constants', () => {
  assert.match(LISTING.amazonOrder, /^[0-9a-f-]{36}$/)
  assert.match(LISTING.amazonSearch, /^[0-9a-f-]{36}$/)
  assert.match(LISTING.aiInference, /^[0-9a-f-]{36}$/)
})

test('OverpayError carries machine codes', () => {
  const e = new OverpayError('nope', 'insufficient_credits', 402)
  assert.equal(e.code, 'insufficient_credits')
  assert.equal(e.status, 402)
})

test('parses search delivered_content JSON when exported', (t) => {
  if (typeof overpay.parseAmazonSearchForTest !== 'function') {
    t.skip('parse helper not exported')
    return
  }
  const parsed = parseSearch({
    delivered_content: JSON.stringify({
      products: [{ title: 'Mouse', price: 12, asin: 'B08N5WRWNW', url: 'https://www.amazon.com/dp/B08N5WRWNW' }]
    })
  })
  assert.equal(parsed.products.length, 1)
  assert.equal(parsed.products[0].asin, 'B08N5WRWNW')
})

test('parses inference delivered_content per Overpay docs', () => {
  const order = {
    payment_status: 'paid',
    fulfillment_status: 'delivered',
    delivered_content: JSON.stringify({
      error: false,
      model: 'openai/gpt-5-mini',
      usage: { prompt_tokens: 10, completion_tokens: 4 },
      tool_calls: [],
      description: 'Hello from the sea.',
      reason_code: 'ok',
      charged_cents: 0.12,
      estimated_cost_cents: 0,
      required_authorization_cents: 25,
      credits_refunded: true
    })
  }
  const parsed = parseInferenceDelivery(order)
  assert.equal(parsed.text, 'Hello from the sea.')
  assert.equal(parsed.model, 'openai/gpt-5-mini')
  assert.equal(parsed.chargedCents, 0.12)
  assert.equal(parsed.error, false)
  assert.deepEqual(parsed.usage, { prompt_tokens: 10, completion_tokens: 4 })
})

test('parses inference rejection and plain-text delivery', () => {
  const rejected = parseInferenceDelivery({
    fulfillment_status: 'rejected',
    delivered_content: null,
    rejection: { reason_code: 'upstream_unavailable', message: 'down' }
  })
  assert.equal(rejected.text, '')
  assert.equal(rejected.error, true)
  assert.equal(rejected.reasonCode, 'upstream_unavailable')
  assert.equal(rejected.rejection.message, 'down')

  const plain = parseInferenceDelivery({ delivered_content: 'just text' })
  assert.equal(plain.text, 'just text')
})
