/**
 * Overpay API client (server-only).
 * Bearer token from process.env.OVERPAY_API_KEY — never expose to the browser.
 * Docs: document/overpay.md · https://overpay.com/docs/reference
 */

const BASE = 'https://overpay.com/api/v1'

export const LISTING = {
  amazonOrder: 'cf87ebba-d53f-5e5b-8fd5-6ac34b50cc8d',
  amazonSearch: '2c588e02-c33d-551b-b8a2-dd513798083d',
  aiInference: '7d695e95-6c9c-5a26-a685-57fec7f8bfad'
}

export class OverpayError extends Error {
  constructor (message, code, status) {
    super(message)
    this.name = 'OverpayError'
    this.code = code
    this.status = status
  }
}

function token () {
  const t = process.env.OVERPAY_API_KEY || process.env.OVERPAY_TOKEN
  if (!t) throw new OverpayError('Set OVERPAY_API_KEY on the server.', 'missing_key', 0)
  return t
}

export function newIdempotencyKey () {
  return crypto.randomUUID()
}

export async function api (path, options = {}) {
  const { method = 'GET', body, idempotencyKey, signal } = options
  const headers = {
    Authorization: 'Bearer ' + token(),
    Accept: 'application/json'
  }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey

  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: 'error',
    cache: 'no-store',
    signal: signal || AbortSignal.timeout(60000)
  })

  const text = await res.text()
  let data = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = null
  }

  if (!res.ok) {
    const code = data?.code || ('http_' + res.status)
    const message = data?.error || data?.message || ('Overpay HTTP ' + res.status)
    throw new OverpayError(message, code, res.status)
  }
  return data?.data !== undefined && data && 'data' in data && Object.keys(data).length <= 2
    ? data.data
    : data
}

/** Unwrap CreateOrderResponse / OrderResponse shapes. */
function orderOf (payload) {
  if (!payload) return null
  if (payload.order) return payload.order
  if (payload.data && payload.data.payment_status) return payload.data
  return payload
}

export async function account () {
  return api('/account')
}

export async function credits () {
  return api('/merchant_credits')
}

export async function listOrders (params = {}) {
  const q = new URLSearchParams()
  if (params.status) q.set('payment_status', params.status)
  if (params.clientSessionId) q.set('client_session_id', params.clientSessionId)
  if (params.limit) q.set('limit', String(params.limit))
  const suffix = q.toString() ? '?' + q.toString() : ''
  return api('/orders' + suffix)
}

export async function getOrder (id) {
  return orderOf(await api('/orders/' + encodeURIComponent(id)))
}

export async function createOrder (payload, idempotencyKey = newIdempotencyKey()) {
  const raw = await api('/orders', {
    method: 'POST',
    body: payload,
    idempotencyKey
  })
  return { order: orderOf(raw), payment: raw?.payment || null, raw }
}

export async function checkout (orderId, checkoutData) {
  return orderOf(await api('/orders/' + encodeURIComponent(orderId) + '/checkout', {
    method: 'PATCH',
    body: { checkout_data: checkoutData },
    idempotencyKey: newIdempotencyKey()
  }))
}

export async function acceptQuote (orderId) {
  return orderOf(await api('/orders/' + encodeURIComponent(orderId) + '/accept_quote', {
    method: 'POST',
    idempotencyKey: newIdempotencyKey()
  }))
}

export async function declineQuote (orderId) {
  return orderOf(await api('/orders/' + encodeURIComponent(orderId) + '/decline_quote', {
    method: 'POST'
  }))
}

export async function payWithCredits (orderId) {
  return api('/merchant_credits/core/redeem', {
    method: 'POST',
    body: { order_id: orderId },
    idempotencyKey: newIdempotencyKey()
  })
}

/**
 * Poll an order.
 * mode "quote" (default): until payment leaves awaiting_quote.
 * mode "deliver": until fulfillment is terminal or delivered_content exists.
 */
export async function pollOrder (id, options = {}) {
  const timeoutMs = options.timeoutMs ?? 120000
  const intervalMs = options.intervalMs ?? 2000
  const mode = options.mode || 'quote'
  const deadline = Date.now() + timeoutMs
  let last = await getOrder(id)
  const done = (o) => {
    if (!o) return true
    if (options.signal?.aborted) return true
    if (mode === 'deliver') {
      return ['delivered', 'failed', 'cancelled', 'rejected'].includes(o.fulfillment_status) ||
        (o.delivered_content != null && o.delivered_content !== '') ||
        !!o.delivered_content_url
    }
    return o.payment_status && o.payment_status !== 'awaiting_quote'
  }
  while (Date.now() < deadline && !done(last)) {
    await new Promise(resolve => setTimeout(resolve, intervalMs))
    last = await getOrder(id)
  }
  return last
}

/** Normalize Amazon link or ASIN to what the listing expects. */
export function normalizeAmazonRef (input) {
  const raw = String(input || '').trim()
  const asin = raw.match(/\/dp\/([A-Z0-9]{10})/i) || raw.match(/\/gp\/product\/([A-Z0-9]{10})/i)
  if (asin) return { kind: 'asin', value: asin[1].toUpperCase(), buyerNote: 'https://www.amazon.com/dp/' + asin[1].toUpperCase() }
  if (/^[A-Z0-9]{10}$/i.test(raw)) {
    const id = raw.toUpperCase()
    return { kind: 'asin', value: id, buyerNote: 'https://www.amazon.com/dp/' + id }
  }
  if (/amazon\.[a-z.]+\//i.test(raw)) {
    return { kind: 'url', value: raw, buyerNote: raw.split(/[?#]/)[0] }
  }
  return { kind: 'unknown', value: raw, buyerNote: raw }
}

/** Amazon request_quote order (delivered price later). */
export async function requestAmazonQuote (linkOrAsin, quantity = 1, clientSessionId) {
  const ref = normalizeAmazonRef(linkOrAsin)
  if (ref.kind === 'unknown') {
    throw new OverpayError('Paste an amazon.com product URL or 10-character ASIN.', 'invalid_amazon_ref', 422)
  }
  const { order } = await createOrder({
    listing_id: LISTING.amazonOrder,
    buyer_note: ref.buyerNote,
    quantity: Math.min(100, Math.max(1, Number(quantity) || 1)),
    ...(clientSessionId ? { client_session_id: clientSessionId } : {})
  })
  return { order, ref }
}

/**
 * Accept quote with a US address and pay from merchant credits.
 * Address is sent to Overpay only — not stored here.
 */
export async function checkoutAndPay (orderId, shippingAddress) {
  const fields = {
    first_name: shippingAddress.first_name || shippingAddress.firstName,
    last_name: shippingAddress.last_name || shippingAddress.lastName,
    address_line1: shippingAddress.address_line1 || shippingAddress.addressLine1,
    address_line2: shippingAddress.address_line2 || shippingAddress.addressLine2 || '',
    city: shippingAddress.city,
    state: (shippingAddress.state || '').toUpperCase(),
    zip_code: shippingAddress.zip_code || shippingAddress.zipCode,
    country: 'US',
    phone: shippingAddress.phone || ''
  }
  if (!fields.first_name || !fields.last_name || !fields.address_line1 || !fields.city || !fields.state || !fields.zip_code) {
    throw new OverpayError('Enter a full US shipping address.', 'checkout_invalid', 422)
  }
  const pending = await checkout(orderId, { shipping_address: fields })
  const payment = await payWithCredits(orderId)
  return { order: await getOrder(orderId), checkout: pending, payment }
}

/**
 * Amazon product search ($0.03). Returns parsed products when possible.
 * Throws OverpayError(code=listing_unavailable) if the listing cannot run —
 * caller should fall back to the catalog.
 */
export async function searchAmazon (query, options = {}) {
  const note = {
    query: String(query || '').trim(),
    output_format: options.outputFormat || 'json'
  }
  if (!note.query) throw new OverpayError('Enter a search query.', 'invalid_query', 422)
  let created
  try {
    created = await createOrder({
      listing_id: LISTING.amazonSearch,
      buyer_note: JSON.stringify(note),
      pay: 'merchant_credits',
      ...(options.clientSessionId ? { client_session_id: options.clientSessionId } : {})
    })
  } catch (e) {
    if (e instanceof OverpayError) {
      e.code = e.code === 'not_found' ? 'listing_unavailable' : e.code
    }
    throw e
  }
  const orderId = created.order?.id || created.raw?.order?.id
  if (!orderId) throw new OverpayError('Search order did not start.', 'search_failed', 502)
  const done = await pollOrder(orderId, { timeoutMs: options.timeoutMs ?? 60000, mode: 'deliver' })
  return parseAmazonSearch(done, orderId)
}

function parseAmazonSearch (order, orderId) {
  const text = order?.delivered_content || ''
  if (order?.fulfillment_status === 'failed' || order?.payment_status === 'cancelled') {
    return { orderId, products: [], raw: text, failed: true }
  }
  const products = []
  const push = (title, price, asin, url, image, description) => {
    const id = normalizeAsin(asin) || extractAsin(url) || extractAsin(title)
    products.push({
      title: title || 'Item',
      description: description || '',
      price: price == null ? null : String(price),
      asin: id,
      url: url || (id ? 'https://www.amazon.com/dp/' + id : null),
      image: image || null
    })
  }
  try {
    const parsed = JSON.parse(text)
    const list = Array.isArray(parsed) ? parsed : (parsed.products || parsed.results || parsed.items || parsed.data || [])
    for (const p of list) {
      if (!p || typeof p !== 'object') continue
      push(
        p.title || p.name || p.product_title || p.asin || 'Item',
        p.price ?? p.price_usd ?? p.value ?? p.amount ?? null,
        p.asin || p.ASIN || p.id,
        p.url || p.link || p.href || null,
        p.image || p.image_url || p.thumbnail || p.img || null,
        p.description || p.desc || p.summary || ''
      )
    }
  } catch {
    for (const line of String(text).split('\n')) {
      if (!line.trim()) continue
      const url = line.match(/https?:\/\/\S+/)?.[0] || null
      const asin = extractAsin(line) || extractAsin(url)
      const price = line.match(/\$\s*([\d,]+(?:\.\d{2})?)/)?.[1] || null
      push(line.replace(/https?:\/\/\S+/g, '').replace(/\$\s*[\d,.]+/g, '').trim().slice(0, 120) || 'Item', price, asin, url, null)
      if (products.length >= 12) break
    }
  }
  return { orderId, products, raw: text, failed: products.length === 0 }
}

function normalizeAsin (v) {
  if (!v) return null
  const s = String(v).trim()
  if (/^[A-Za-z0-9]{10}$/.test(s)) return s.toUpperCase()
  return extractAsin(s)
}

function extractAsin (s) {
  if (!s) return null
  const m = String(s).match(/\/dp\/([A-Z0-9]{10})/i) || String(s).match(/\/gp\/product\/([A-Z0-9]{10})/i) || String(s).match(/\b([A-Z0-9]{10})\b/)
  return m ? m[1].toUpperCase() : null
}
/** Public Overpay listings (catalog / Shop). */
export async function listCatalog (limit = 20, category) {
  const q = new URLSearchParams({ limit: String(Math.min(20, limit)) })
  if (category) q.set('category', category)
  return api('/listings?' + q.toString())
}

/**
 * Parse AI Inference `delivered_content` (docs: JSON string).
 * Answer text is `description` (markdown). See document/overpay.md.
 */
function modelHint (order) {
  try {
    return JSON.parse(order?.buyer_note || '{}').model || order?.variant_key || null
  } catch {
    return order?.variant_key || null
  }
}

export function parseInferenceDelivery (order) {
  const raw = order?.delivered_content
  let parsed = {}
  if (raw != null && raw !== '') {
    try {
      parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
      if (typeof parsed === 'string') parsed = { description: parsed }
    } catch {
      parsed = { description: String(raw) }
    }
  }
  if (parsed == null || typeof parsed !== 'object') parsed = {}
  const rejection = order?.rejection
  let message = rejection?.message
  if (!message && parsed.error && parsed.description) message = parsed.description
  if (rejection?.reason_code === 'upstream_unavailable' && modelHint(order)) {
    message = 'The model provider could not serve this request on ' + modelHint(order) +
      '. Nothing was charged. Try again later or pick another model.'
  }
  return {
    text: parsed.description || '',
    model: parsed.model || modelHint(order),
    usage: parsed.usage || null,
    toolCalls: parsed.tool_calls || [],
    error: parsed.error === true || !!rejection,
    reasonCode: parsed.reason_code || rejection?.reason_code || null,
    chargedCents: parsed.charged_cents ?? null,
    estimatedCostCents: parsed.estimated_cost_cents ?? null,
    requiredAuthorizationCents: parsed.required_authorization_cents ?? null,
    creditsRefunded: parsed.credits_refunded ?? (rejection ? true : null),
    fulfillmentStatus: order?.fulfillment_status,
    paymentStatus: order?.payment_status,
    rejection: (rejection || parsed.reason_code)
      ? {
          code: rejection?.reason_code || parsed.reason_code,
          message: message || 'Inference failed.'
        }
      : null,
    raw: parsed
  }
}

/** Models Norman/owallet actually streams (`~…-latest` marketplace variants). */
export const PREFERRED_MODELS = [
  '~openai/gpt-sol-latest',
  '~openai/gpt-mini-latest',
  '~anthropic/claude-haiku-latest',
  '~deepseek/deepseek-flash-latest',
  'openai/gpt-5-mini',
  'anthropic/claude-haiku-4.5',
  'meta-llama/llama-3.3-70b-instruct'
]

/**
 * AI Inference (metered) via Overpay orders.
 * Docs: buyer_note JSON string; result is order.delivered_content.description.
 */
export async function runInference (prompt, options = {}) {
  const primary = options.model || PREFERRED_MODELS[0]
  const authCents = options.authorizationCents
  const timeoutMs = options.timeoutMs ?? 90000

  const attempt = async (model) => {
    const note = {
      model,
      prompt: String(prompt || '').slice(0, 4000)
    }
    if (options.maxTokens) note.max_tokens = options.maxTokens
    if (options.sessionId) note.session_id = String(options.sessionId).slice(0, 256)
    if (options.messages?.length) {
      note.messages = options.messages
      delete note.prompt
    }
    // Docs: buyer_note is a JSON string. model in the note selects the variant.
    const created = await createOrder({
      listing_id: LISTING.aiInference,
      buyer_note: JSON.stringify(note),
      pay: 'merchant_credits',
      ...(authCents != null ? { authorization_cents: authCents } : {}),
      ...(options.clientSessionId ? { client_session_id: options.clientSessionId } : {})
    })
    const orderId = created.order?.id || created.raw?.order?.id || created.raw?.id
    if (!orderId) throw new OverpayError('Inference order was not created.', 'order_missing', 502)
    const done = await pollOrder(orderId, { timeoutMs, mode: 'deliver' })
    const parsed = parseInferenceDelivery(done)
    return { orderId, model: parsed.model || model, ...parsed }
  }

  let result = await attempt(primary)
  // One automatic fallback when the marketplace rejects the upstream provider.
  if (result.rejection?.code === 'upstream_unavailable' && options.fallbackModel !== false) {
    const fallback = options.fallbackModel && typeof options.fallbackModel === 'string'
      ? options.fallbackModel
      : primary.startsWith('openai/gpt-5-mini')
        ? 'meta-llama/llama-3.3-70b-instruct'
        : 'openai/gpt-5-mini'
    if (fallback !== primary) {
      try {
        result = await attempt(fallback)
      } catch {
        /* keep first rejection */
      }
    }
  }
  return result
}

/**
 * Real Overpay Shop catalog from listings.md (the public shop, with
 * product taglines — not the 3 API service listings).
 */
export async function listShop ({ q = '', category = '', page = 1, limit = 20 } = {}) {
  const params = new URLSearchParams()
  if (q) params.set('q', q)
  if (category) params.set('category', category)
  if (page > 1) params.set('page', String(page))
  const url = 'https://overpay.com/listings.md' + (params.toString() ? '?' + params.toString() : '')
  const res = await fetch(url, {
    headers: { Accept: 'text/markdown' },
    redirect: 'follow',
    signal: AbortSignal.timeout(20000)
  })
  const text = await res.text()
  const items = parseShopMarkdown(text, { limit })
  await enrichShopImages(items)
  return items
}

/** Resolve real product art (og:image on the specials page) when /image 404s. */
async function enrichShopImages (items, max = Infinity) {
  const list = max === Infinity ? items : items.slice(0, max)
  await Promise.all(list.map(async (item) => {
    if (!item.slug) return
    try {
      const res = await fetch(item.url || ('https://overpay.com/specials/' + item.slug), {
        redirect: 'follow',
        signal: AbortSignal.timeout(12000)
      })
      const html = await res.text()
      const og = html.match(/property="og:image"\s+content="([^"]+)"/) || html.match(/content="([^"]+)"\s+property="og:image"/)
      if (og?.[1]) {
        item.image = safeImageUrl(og[1])
      } else {
        // rare: fall back to /specials/<slug>/image (may 404 — UI monogram covers that)
        item.image = safeImageUrl(shopImageUrl(item.slug))
      }
    } catch {}
  }))
}

/** HTML entities in URL query strings break image loads (&amp; → &). */
export function safeImageUrl (url) {
  if (!url) return null
  return String(url)
    .replace(/&amp;/g, '&')
    .replace(/&#38;/g, '&')
    .replace(/&quot;/g, '"')
    .trim()
}

export function shopImageUrl (slug) {
  return slug ? 'https://overpay.com/specials/' + slug + '/image?v=1' : null
}

export function parseShopMarkdown (text, { limit = 20 } = {}) {
  const items = []
  const parts = String(text || '').split(/^## /m).slice(1)
  for (const part of parts) {
    const lines = part.split('\n')
    const title = (lines[0] || '').trim()
    if (!title || title.startsWith('Categories')) break
    let description = ''
    let price = null
    let category = ''
    let slug = null
    let url = null
    for (const line of lines.slice(1)) {
      const t = line.trim()
      if (!t) continue
      if (!description && !t.startsWith('-') && !t.startsWith('#')) {
        description = t
        continue
      }
      if (/^- Price:/.test(t)) price = t.replace(/^- Price:\s*/, '').split('(')[0].trim()
      else if (/^- (From|Bought|Bought and)/.test(t)) {
        const m = t.match(/,\s*([^,]+)$/)
        category = m ? m[1].trim() : ''
      } else if (/^- Item slug:/.test(t)) {
        slug = t.match(/`([^`]+)`/)?.[1] || null
      } else if (/^- Page:/.test(t)) {
        url = t.match(/https?:\/\/\S+/)?.[0] || null
      }
    }
    if (!title) continue
    items.push({
      title,
      description,
      tagline: description,
      price: price || '—',
      category,
      slug,
      image: null,
      url: url || (slug ? 'https://overpay.com/specials/' + slug : null),
      cartUrl: slug ? shopCartLink(slug) : null,
      badge: category || 'Overpay',
      cta: 'Shop cart',
      kind: 'shop'
    })
    if (items.length >= limit) break
  }
  return items
}

/** Human checkout links for Shop (never auto-pay). */
export function shopCartLink (slugs) {
  const list = (Array.isArray(slugs) ? slugs : [slugs]).filter(Boolean).join(',')
  return 'https://overpay.com/cart/add?items=' + list
}

export function shopSearchLink (q) {
  return 'https://overpay.com/listings.md?q=' + encodeURIComponent(q || '')
}

export { parseAmazonSearch as parseAmazonSearchForTest }

/** Core + seller balances. */
export async function creditBalances () {
  const list = await api('/merchant_credits')
  return (Array.isArray(list) ? list : [list]).map(c => ({
    id: c.id,
    seller: c.seller_slug || c.organization_slug || 'core',
    name: c.organization_name || c.seller_name || c.seller_slug || 'Core',
    core: !!c.core,
    balanceCents: Number(c.balance_cents) || 0,
    formatted: c.formatted_balance || usd(c.balance_cents),
    totalPurchased: c.total_purchased_cents,
    totalRedeemed: c.total_redeemed_cents
  }))
}

export async function creditLedger (limit = 50) {
  return api('/merchant_credits/transactions?limit=' + Math.min(100, limit))
}

/** Standing shielded ZEC address for core credits. */
export async function allowanceAddress () {
  return api('/merchant_credits/allowance_address')
}

/** Start a one-shot ZEC load; returns payment_uri and quoted ZEC. */
export async function loadZcash (amountCents) {
  return api('/merchant_credits/load/zcash', {
    method: 'POST',
    body: { amount_cents: Number(amountCents) },
    idempotencyKey: newIdempotencyKey()
  })
}

export async function sellerBalance (sellerSlug) {
  return api('/merchant_credits/' + encodeURIComponent(sellerSlug))
}

/** One-time browser login for this API key's account. */
export async function webSession () {
  return api('/buyer/web_session', { method: 'POST' })
}

export async function getListing (id = LISTING.aiInference) {
  return api('/listings/' + encodeURIComponent(id))
}

/** AI model variants with list prices (from listing detail). */
export async function aiModels () {
  const listing = await getListing(LISTING.aiInference)
  const variants = listing?.variants || []
  const defaultModel = listing?.buyer_note_schema?.properties?.model?.default || 'openai/gpt-5-mini'
  return {
    defaultModel: defaultModel || 'openai/gpt-5-mini',
    maxAuthCents: listing?.max_authorization_cents ?? 500,
    minAuthCents: listing?.min_authorization_cents ?? 1,
    models: variants.map(v => {
      const rc = v.rate_card || {}
      return {
        id: v.key,
        title: v.title || v.key,
        inputPerMtok: rc.input_cents_per_mtok,
        outputPerMtok: rc.output_cents_per_mtok,
        minAuthCents: v.min_authorization_cents,
        contextLength: v.metadata?.context_length || null
      }
    })
  }
}

/** Preview Overpay handoff page as markdown (does not buy). */
export async function previewMarkdown (url) {
  const res = await fetch(url, {
    headers: { Accept: 'text/markdown' },
    redirect: 'follow',
    signal: AbortSignal.timeout(30000)
  })
  const text = await res.text()
  return { ok: res.ok, text: text.slice(0, 8000), url }
}

export function shopItemLink (slug) {
  return 'https://overpay.com/specials/' + encodeURIComponent(slug) + '.md'
}

export function bundleLink (slug) {
  return slug ? 'https://overpay.com/bundles/' + encodeURIComponent(slug) : 'https://overpay.com/bundles'
}

export function personalShopperLink (zip) {
  return 'https://overpay.com/personal-shopper?via=agent' + (zip ? '&zip=' + encodeURIComponent(zip) : '')
}

export function amazonHandoffLink (asinOrUrl, qty = 1) {
  const ref = normalizeAmazonRef(asinOrUrl)
  return 'https://overpay.com/?link=' + encodeURIComponent(ref.buyerNote) + '&quantity=' + (qty || 1) + '&via=agent'
}

/** Order status snapshot for the UI. */
export function orderSnapshot (o) {
  if (!o) return null
  return {
    id: o.id,
    paymentStatus: o.payment_status,
    fulfillmentStatus: o.fulfillment_status,
    productTitle: o.product_title || o.listing?.title,
    totalUsd: o.total_usd,
    totalCents: o.total_usd_cents,
    settledCents: o.settled_amount_cents,
    quantity: o.quantity,
    buyerNote: o.buyer_note,
    trackingNumber: o.tracking_number,
    trackingUrl: o.tracking_url,
    carrier: o.carrier,
    orderUrl: o.order_url,
    quote: o.quote
      ? {
          expiresAt: o.quote.expires_at,
          declined: o.quote.declined,
          declineReason: o.quote.decline_reason,
          description: o.quote.description,
          image: o.quote.product_image_url
        }
      : null,
    checkoutRequired: !!o.checkout?.required,
    checkoutComplete: !!o.checkout?.complete,
    deliveredContent: o.delivered_content,
    deliveredContentUrl: o.delivered_content_url,
    deliveredContentFilename: o.delivered_content_filename,
    createdAt: o.created_at,
    paidAt: o.paid_at,
    deliveredAt: o.delivered_at,
    estimatedDeliveryAt: o.estimated_delivery_at || o.expected_delivered_at
  }
}

function usd (n) {
  return n == null || !Number.isFinite(Number(n))
    ? '—'
    : Number(n).toLocaleString('en-US', { style: 'currency', currency: 'USD' })
}
