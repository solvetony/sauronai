/**
 * SauronAI chat agent — Overpay commerce (Amazon, Shop, credits, AI, code).
 * Server-only. See document/overpay.md.
 */
import {
  LISTING,
  OverpayError,
  account,
  aiModels,
  allowanceAddress,
  checkoutAndPay,
  creditBalances,
  creditLedger,
  declineQuote,
  getOrder,
  listShop,
  listOrders,
  loadZcash,
  normalizeAmazonRef,
  orderSnapshot,
  payWithCredits,
  previewMarkdown,
  requestAmazonQuote,
  runInference,
  safeImageUrl,
  searchAmazon,
  shopCartLink,
  shopItemLink,
  webSession
} from './overpay.js'
import { extractCodeFiles, isCodeRequest } from './codegen.js'

/** Top-level Shop categories (https://overpay.com/listings.md). */
export const SHOP_CATEGORIES = [
  { slug: 'audio', label: 'Audio & hi-fi' },
  { slug: 'computers', label: 'Computers & networking' },
  { slug: 'electronics', label: 'Phones & electronics' },
  { slug: 'creators', label: 'Music & creator gear' },
  { slug: 'maker', label: 'Maker & 3D printing' },
  { slug: 'preparedness', label: 'Preparedness & power' },
  { slug: 'crypto', label: 'Crypto & privacy' },
  { slug: 'home', label: 'Home' },
  { slug: 'kitchen', label: 'Kitchen & coffee' },
  { slug: 'outdoors', label: 'Sports & outdoors' },
  { slug: 'toys', label: 'Toys, games & LEGO' },
  { slug: 'baby', label: 'Baby' },
  { slug: 'clothing', label: 'Clothing & accessories' },
  { slug: 'beauty', label: 'Health & beauty' },
  { slug: 'fun', label: 'Fun & gag gifts' },
  { slug: 'other', label: 'Other' }
]

export class Notice extends Error {}

const usd = n =>
  n == null || !Number.isFinite(Number(n))
    ? '—'
    : Number(n).toLocaleString('en-US', { style: 'currency', currency: 'USD' })

function save (db, owner, question, payload) {
  const id = crypto.randomUUID()
  db.prepare('INSERT INTO history(id,owner,question,response,updated) VALUES(?,?,?,?,?)')
    .run(id, owner, question, typeof payload === 'string' ? payload : JSON.stringify(payload), Date.now())
  db.prepare('DELETE FROM history WHERE owner=? AND id NOT IN (SELECT id FROM history WHERE owner=? ORDER BY updated DESC LIMIT 120)').run(owner, owner)
  return id
}

function dash (title, description, components, extra = {}) {
  return {
    type: 'dashboard',
    workflow: extra.workflow || 'overpay',
    id: crypto.randomUUID(),
    title,
    description,
    params: extra.params || {},
    actions: extra.actions || ['refresh'],
    currency: 'usd',
    components,
    notes: extra.notes || [],
    source: 'Overpay',
    at: Date.now(),
    ...extra
  }
}

function reply (db, owner, text, response, dashboard, results = []) {
  const list = dashboard ? [dashboard, ...results] : results
  if (list.length) save(db, owner, text || 'result', { response, results: list, dashboard })
  return {
    response,
    results: list,
    dashboard,
    sources: [{ path: 'https://overpay.com', at: Date.now() }]
  }
}

function helpDash () {
  return dash('Overpay commands', 'Buy with Zcash credits. Nothing is charged until you accept a quote.', [{
    type: 'table',
    title: 'Commands',
    columns: ['Command', 'Action'],
    rows: [
      { Command: 'search <query>', Action: 'Amazon + Shop product cards' },
      { Command: 'buy <amazon-url> [qty]', Action: 'Delivered quote → address → pay' },
      { Command: 'orders / order <id>', Action: 'Status, tracking, downloads' },
      { Command: 'credits · load $10', Action: 'Balance, ledger, load with ZEC' },
      { Command: 'shop · cart SLUG:2', Action: 'Overpay Shop (you pay on site)' },
      { Command: 'models · ai [model] <prompt>', Action: 'Paid AI, model picker' },
      { Command: 'code <task>', Action: 'Generate source you can download' },
      { Command: 'account', Action: 'Account + open overpay.com' }
    ]
  }], { workflow: 'help', notes: ['US shipping only. Never share seeds or card numbers.'] })
}

function errorDash (e) {
  const code = e?.code || 'error'
  const hints = {
    insufficient_credits: 'Load credits with ZEC (load $10) then retry.',
    no_credits: 'Load credits with ZEC first.',
    spend_limit_reached: 'Raise the API key spend limit on overpay.com.',
    checkout_invalid: 'Check the US address fields.',
    checkout_incomplete: 'Add a shipping address before paying.',
    quote_not_active: 'Quote expired — run buy again.',
    quote_required: 'This listing needs a quote first.',
    order_not_payable: 'Order is already paid, cancelled, or expired.',
    listing_unavailable: 'Listing is not live.',
    missing_key: 'Set OVERPAY_API_KEY in server .env.',
    invalid_amazon_ref: 'Paste a full amazon.com product link (…/dp/B0…).',
    unauthorized: 'API key rejected — check OVERPAY_API_KEY.'
  }
  return dash('Overpay · ' + code, e?.message || 'Request failed', [{
    type: 'metrics',
    title: 'Error',
    rows: [{ Code: code, Hint: hints[code] || 'See document/overpay.md' }]
  }], { workflow: 'error', notes: hints[code] ? [hints[code]] : [] })
}

function mapError (e) {
  return e instanceof OverpayError ? e : new OverpayError(e?.message || 'Overpay request failed.', 'client_error', 0)
}

function creditDash (balances, ledgerRows, allowance) {
  return dash(
    'Credits',
    'ZEC-funded balance. Load anytime; unused quotes never charge.',
    [
      {
        type: 'metrics',
        title: 'Balances',
        rows: (balances || []).map(b => ({
          Account: b.name,
          Balance: b.formatted || usd(b.balanceCents / 100),
          Redeemed: usd((b.totalRedeemed || 0) / 100)
        }))
      },
      allowance
        ? {
            type: 'metrics',
            title: 'Standing ZEC address',
            rows: [{
              Address: allowance.address,
              'Payment URI': allowance.payment_uri,
              'Core balance': usd((allowance.balance_cents || 0) / 100)
            }]
          }
        : null,
      ledgerRows?.length
        ? {
            type: 'table',
            title: 'Recent ledger',
            columns: ['When', 'Type', 'Label', 'Amount', 'Balance'],
            rows: ledgerRows.slice(0, 15).map(t => ({
              When: (t.created_at || '').slice(0, 19),
              Type: t.type,
              Label: t.label,
              Amount: usd((t.amount_cents || 0) / 100) + (t.type === 'spend' ? ' out' : ' in'),
              Balance: usd((t.balance_after_cents || 0) / 100)
            }))
          }
        : null
    ].filter(Boolean),
    {
      workflow: 'credits',
      actions: ['refresh'],
      params: { allowLoad: true },
      notes: [
        'Load more: `load 10` for a one-time ZEC payment URI, or send any ZEC to the standing address.',
        'Or open https://overpay.com/credits/load'
      ]
    }
  )
}

function loadZecDash (data) {
  return dash(
    'Load credits with ZEC',
    'Send the exact ZEC amount to the shielded address (ZIP-321 URI).',
    [{
      type: 'metrics',
      title: 'Payment',
      rows: [{
        'USD to load': usd((data.amount_cents || 0) / 100),
        'Amount ZEC': data.amount_zec,
        Address: data.address,
        'Payment URI': data.payment_uri,
        Expires: data.expires_at,
        Order: data.order_id
      }]
    }],
    {
      workflow: 'load-zec',
      params: { paymentUri: data.payment_uri, address: data.address },
      notes: ['Rate is locked until expiry. Poll `credits` after sending.']
    }
  )
}

function quoteDash (snap) {
  const quoted = snap.paymentStatus === 'quoted' && !snap.quote?.declined
  const declined = snap.quote?.declined || snap.paymentStatus === 'cancelled'
  return dash(
    declined ? 'Quote declined' : quoted ? 'Delivered quote' : 'Requesting quote…',
    snap.productTitle || snap.buyerNote || snap.id,
    [{
      type: 'metrics',
      title: quoted ? 'Final delivered price' : 'Status',
      rows: [quoted
        ? {
            Price: snap.totalUsd || usd((snap.totalCents || 0) / 100),
            Qty: snap.quantity || 1,
            Expires: snap.quote?.expiresAt || '—',
            Order: snap.id
          }
        : {
            Payment: snap.paymentStatus,
            Fulfillment: snap.fulfillmentStatus || '—',
            Order: snap.id,
            Note: declined ? (snap.quote?.declineReason || 'Declined') : 'Waiting for Overpay to price this…'
          }]
    }],
    {
      workflow: 'amazon-quote',
      params: {
        orderId: snap.id,
        asin: snap.buyerNote || '',
        quoted,
        declined,
        expiresAt: snap.quote?.expiresAt || null,
        totalCents: snap.totalCents,
        quantity: snap.quantity || 1
      },
      actions: ['refresh', 'poll'],
      notes: quoted
        ? ['Price includes item, shipping, tax and Overpay fee (5%, min $2). Accept to pay from credits.']
        : declined
          ? ['Nothing was charged.']
          : ['Auto-updates. You can also say: order ' + snap.id]
    }
  )
}

function orderDash (snap, extraNotes = []) {
  const steps = [
    ['Payment', snap.paymentStatus],
    ['Fulfillment', snap.fulfillmentStatus || '—'],
    ['Total', snap.totalUsd],
    ['Paid', snap.paidAt ? snap.paidAt.slice(0, 19) : '—'],
    ['Tracking', snap.trackingNumber || '—'],
    ['Carrier', snap.carrier || '—'],
    ['ETA', snap.estimatedDeliveryAt ? String(snap.estimatedDeliveryAt).slice(0, 19) : '—'],
    ['Order', snap.id]
  ]
  const components = [{
    type: 'metrics',
    title: snap.productTitle || 'Order',
    rows: [Object.fromEntries(steps)]
  }]
  if (snap.deliveredContent) {
    components.push({
      type: 'table',
      title: 'Delivered',
      rows: [{ Content: String(snap.deliveredContent).slice(0, 2000) }]
    })
  }
  return dash(
    'Order · ' + (snap.paymentStatus || ''),
    snap.productTitle || snap.buyerNote || snap.id,
    components,
    {
      workflow: snap.paymentStatus === 'quoted' ? 'amazon-quote' : 'order',
      params: {
        orderId: snap.id,
        quoted: snap.paymentStatus === 'quoted',
        declined: !!snap.quote?.declined,
        trackingUrl: snap.trackingUrl,
        orderUrl: snap.orderUrl,
        asin: snap.buyerNote
      },
      actions: ['refresh', 'poll'],
      notes: [
        ...(snap.trackingUrl ? ['Tracking: ' + snap.trackingUrl] : []),
        ...(snap.orderUrl ? ['Overpay: ' + snap.orderUrl] : []),
        ...extraNotes
      ]
    }
  )
}

function ordersDash (rows) {
  return dash(
    'Orders',
    'Newest first. Click an order id to refresh it.',
    [{
      type: 'table',
      title: 'All orders',
      columns: ['Id', 'Title', 'Payment', 'Fulfillment', 'Total', 'Created'],
      rows: rows.length
        ? rows
        : [{ Id: '—', Title: 'No orders yet', Payment: '—', Fulfillment: '—', Total: '—', Created: '—' }]
    }],
    {
      workflow: 'orders',
      actions: ['refresh'],
      notes: rows.length ? ['Detail: `order <id>`'] : ['Start with `shop` or `search`.']
    }
  )
}

function priceTag (m) {
  const cents = m.inputPerMtok
  if (cents == null) return ''
  if (cents <= 15) return 'cheap'
  if (cents <= 30) return 'fast'
  if (cents <= 150) return 'balanced'
  return 'pro'
}

/** Compact chip for the model picker: family + short name + price tag. */
function modelChip (m) {
  const raw = String(m.title || m.id || '')
  const family = (raw.split(/[:\s]/)[0] || '').replace(/[:]/g, '')
  const name = raw.includes(':') ? raw.split(':').slice(1).join(':').trim() : raw
  return {
    id: m.id,
    label: name.replace(/\s+Latest$/i, '').trim() || raw,
    family,
    tag: priceTag(m)
  }
}

function searchDash (products, catalog, query) {
  const components = []
  if (products?.length) {
    components.push({
      type: 'products',
      title: 'Amazon matches',
      rows: products.slice(0, 10).map(p => ({
        title: p.title,
        description: p.description || '',
        price: p.price,
        asin: p.asin,
        url: p.url,
        image: safeImageUrl(p.image),
        badge: p.asin ? 'Amazon' : 'Product',
        cta: 'Buy · quote'
      }))
    })
  }
  if (catalog?.length) {
    components.push({
      type: 'products',
      title: 'Overpay Shop / services',
      rows: catalog.slice(0, 10).map(l => toShopCard(l))
    })
  }
  if (!components.length) {
    components.push({
      type: 'metrics',
      title: 'No results',
      rows: [{ Query: query, Next: 'Try another phrase, or paste an amazon.com product link after buy.' }]
    })
  }
  return dash('Search · ' + query, 'Buy from Amazon via quote. Shop items open a cart on overpay.com.', components, {
    workflow: 'search',
    params: { query },
    actions: ['refresh'],
    notes: ['Amazon rows: **Buy** requests a delivered quote. Shop rows: open cart (you pay on site).']
  })
}

function toShopCard (l) {
  const slug = l.slug || l.id
  const desc = String(l.description || '').replace(/\s+/g, ' ').trim()
  return {
    title: l.title,
    description: desc,
    tagline: desc.slice(0, 100),
    price: l.price || l.price_usd || (l.price_cents != null ? usd(l.price_cents / 100) : '—'),
    image: safeImageUrl(l.image || l.main_image_url) || null,
    badge: l.category || l.seller?.name || 'Overpay',
    category: l.category || '',
    url: l.url || (l.slug ? shopItemLink(l.slug) : l.checkout_url),
    cartUrl: l.cartUrl || shopCartLink(slug),
    listingId: l.listingId || l.id,
    slug,
    cta: 'Shop cart'
  }
}

function shopDash (items, q, category, page = 1) {
  return dash(
    q ? 'Shop · ' + q : category ? 'Shop · ' + category : 'Overpay Shop',
    'Browse like overpay.com — you pay on their site.',
    [
      {
        type: 'categories',
        title: 'Categories',
        rows: SHOP_CATEGORIES.map(c => ({ ...c, active: c.slug === category }))
      },
      (items || []).length
        ? {
            type: 'products',
            title: q || category ? 'Matches' : 'Featured',
            rows: items.map(l => toShopCard(l))
          }
        : {
            type: 'metrics',
            title: 'No items',
            rows: [{ Hint: 'Try another category or search term.' }]
          }
    ].filter(Boolean),
    {
      workflow: 'shop',
      params: {
        q: q || '',
        category: category || '',
        page: page || 1,
        hasMore: (items || []).length >= 6
      },
      actions: ['refresh'],
      notes: [
        'Cart: `cart ' + (q || 'ITEM') + '`'
      ]
    }
  )
}

function modelsDash (catalog) {
  return dash(
    'AI models',
    'Metered tokens from Overpay credits. Unused deposit is refunded.',
    [{
      type: 'table',
      title: 'Marketplace models',
      columns: ['Model', 'Id', 'In $/Mtok', 'Out $/Mtok', 'Min auth'],
      rows: catalog.models.map(m => ({
        Model: m.title,
        Id: m.id,
        'In $/Mtok': m.inputPerMtok != null ? usd(m.inputPerMtok / 100) : '—',
        'Out $/Mtok': m.outputPerMtok != null ? usd(m.outputPerMtok / 100) : '—',
        'Min auth': m.minAuthCents != null ? usd(m.minAuthCents / 100) : '—'
      }))
    }],
    {
      workflow: 'models',
      params: { defaultModel: catalog.defaultModel },
      actions: ['refresh'],
      notes: ['Pick a model id, then: `ai <model-id> your request` (or `code <task>`).']
    }
  )
}

function aiDash (result, prompt) {
  const failed = result.rejection || result.fulfillmentStatus === 'failed' || result.fulfillmentStatus === 'rejected'
  return dash(
    failed ? 'AI · unavailable' : 'AI · ' + result.model,
    result.rejection?.message || prompt.slice(0, 140),
    [
      {
        type: 'metrics',
        title: 'Usage',
        rows: [{
          Model: result.model,
          Charged: result.chargedCents != null ? usd(result.chargedCents / 100) : '—',
          Tokens: result.usage ? JSON.stringify(result.usage) : '—',
          Order: result.orderId,
          Status: result.fulfillmentStatus || result.paymentStatus || '—',
          Rejection: result.rejection?.code || '—'
        }]
      },
      result.text
        ? { type: 'markdown', title: 'Reply', text: result.text }
        : { type: 'metrics', title: 'No output', rows: [{ Hint: result.rejection?.message || 'Provider returned empty output. Try `models` and another id.' }] }
    ],
    {
      workflow: 'ai',
      params: {
        prompt,
        model: result.model,
        chargedCents: result.chargedCents,
        reply: result.text
      },
      actions: ['refresh'],
      notes: result.chargedCents != null ? ['Billed ' + usd(result.chargedCents / 100) + ' from credits.'] : []
    }
  )
}

function codeDash (result, prompt, files) {
  return dash(
    'Code · ' + result.model,
    prompt.slice(0, 140),
    [
      { type: 'markdown', title: 'Generated', text: result.text || '' },
      {
        type: 'code',
        title: 'Downloadable source',
        rows: files.map(f => ({ name: f.name, language: f.language, body: f.body }))
      }
    ],
    {
      workflow: 'code',
      params: {
        prompt,
        model: result.model,
        files,
        chargedCents: result.chargedCents,
        reply: result.text
      },
      actions: ['refresh'],
      notes: ['Use Download on each file. Cost: ' + (result.chargedCents != null ? usd(result.chargedCents / 100) : '—')]
    }
  )
}

async function snapshotOrder (id) {
  return orderSnapshot(await getOrder(id))
}

export async function runAgent (db, owner, input) {
  const structured = typeof input === 'object' && input ? input : null
  const text = typeof input === 'string' ? input.trim() : ''
  const lower = text.toLowerCase()

  if (structured?.action) return runAction(db, owner, structured)

  if (/^(help|commands|menu)\b/.test(lower)) {
    return reply(db, owner, text, 'Commands', helpDash())
  }

  if (/^(account|whoami)\b/.test(lower)) {
    try {
      const a = await account()
      let session = null
      try {
        session = await webSession()
      } catch {}
      return reply(db, owner, text, 'Account', dash('Account', 'Overpay identity (no email required).', [{
        type: 'metrics',
        title: 'Account',
        rows: [{
          Number: a.formatted_account_number || a.account_number,
          Username: a.username || '—',
          'Open Overpay': session?.login_url || 'https://overpay.com/account'
        }]
      }], { workflow: 'account', params: { loginUrl: session?.login_url || 'https://overpay.com/account' } }))
    } catch (e) {
      return reply(db, owner, text, mapError(e).message, errorDash(mapError(e)))
    }
  }

  if (/^(credits?|balance)\b/.test(lower)) {
    try {
      const [balances, ledger, allowance] = await Promise.all([
        creditBalances(),
        creditLedger(20).catch(() => ({ data: [] })),
        allowanceAddress().catch(() => null)
      ])
      return reply(db, owner, text, 'Credits', creditDash(balances, ledger?.data || ledger || [], allowance))
    } catch (e) {
      return reply(db, owner, text, mapError(e).message, errorDash(mapError(e)))
    }
  }

  if (/^load\b/.test(lower)) {
    const amt = Number((text.match(/(\d+(?:\.\d+)?)/) || [])[1])
    const cents = text.includes('$') || !text.match(/\d/) ? (amt ? Math.round(amt * 100) : 1000) : Math.round(amt * 100)
    if (!Number.isFinite(cents) || cents < 1) throw new Notice('Usage: load $10')
    try {
      const data = await loadZcash(cents)
      return reply(db, owner, text, 'ZEC load ready', loadZecDash(data))
    } catch (e) {
      return reply(db, owner, text, mapError(e).message, errorDash(mapError(e)))
    }
  }

  if (/^models?\b/.test(lower)) {
    try {
      const catalog = await aiModels()
      return reply(db, owner, text, 'AI models', modelsDash(catalog))
    } catch (e) {
      return reply(db, owner, text, mapError(e).message, errorDash(mapError(e)))
    }
  }

  if (/^(my\s+)?orders\b/.test(lower)) {
    const status = text.match(/(awaiting_quote|quoted|pending|paid|expired|cancelled)/i)?.[1]
    try {
      const page = await listOrders({ limit: 20, status })
      const rows = (page?.data || page || []).map(o => ({
        Id: o.id,
        Title: o.product_title || o.listing?.title || '—',
        Payment: o.payment_status,
        Fulfillment: o.fulfillment_status || '—',
        Total: o.total_usd || '—',
        Created: (o.created_at || '').slice(0, 19)
      }))
      return reply(db, owner, text, 'Orders', ordersDash(rows))
    } catch (e) {
      return reply(db, owner, text, mapError(e).message, errorDash(mapError(e)))
    }
  }

  if (/^order\s+/i.test(text) || /^order\s+[0-9a-f-]{8}/i.test(text)) {
    const id = text.split(/\s+/)[1]
    try {
      const snap = await snapshotOrder(id)
      return reply(db, owner, text, 'Order ' + snap.paymentStatus, orderDash(snap))
    } catch (e) {
      return reply(db, owner, text, mapError(e).message, errorDash(mapError(e)))
    }
  }

  if (/^shop\b/.test(lower) || /^categories?\b/.test(lower)) {
    let q = text.replace(/^shop\b/i, '').replace(/^categories?\b/i, '').trim()
    let category = null
    let page = 1
    const pageHit = q.match(/(?:page|p)\s+(\d+)/i)
    if (pageHit) {
      page = Math.max(1, Number(pageHit[1]) || 1)
      q = q.replace(pageHit[0], '').trim()
    }
    if (/^(more|next)$/i.test(q)) {
      page = 2
      q = ''
    }
    const catHit = SHOP_CATEGORIES.find(c => q.toLowerCase() === c.slug || q.toLowerCase() === c.label.toLowerCase())
    if (catHit) {
      category = catHit.slug
      q = ''
    } else {
      const m = q.match(/(?:category|cat)\s+(\S+)/i)
      if (m && SHOP_CATEGORIES.some(c => c.slug === m[1].toLowerCase())) {
        category = m[1].toLowerCase()
        q = q.replace(m[0], '').trim()
      }
    }
    try {
      // Real Overpay Shop (listings.md) — products with photos, not API services.
      const items = await listShop({ q, category, page, limit: 6 })
      return reply(db, owner, text, 'Shop', shopDash(items, q, category, page))
    } catch (e) {
      return reply(db, owner, text, mapError(e).message, errorDash(mapError(e)))
    }
  }

  if (/^cart\b/.test(lower)) {
    const slugs = text.replace(/^cart\b/i, '').trim().split(/[\s,]+/).filter(Boolean)
    const link = shopCartLink(slugs)
    let preview = ''
    try {
      const md = await previewMarkdown('https://overpay.com/cart/add.md?items=' + slugs.join(','))
      preview = md.text.slice(0, 2000)
    } catch {}
    return reply(db, owner, text, 'Cart preview', dash(
      'Shop cart',
      'Review on overpay.com, then pay there.',
      [{
        type: 'metrics',
        title: 'Cart link',
        rows: [{ Items: slugs.join(', ') || '—', Link: link }]
      },
      preview ? { type: 'markdown', title: 'Preview (no purchase)', text: preview } : null
      ].filter(Boolean),
      {
        workflow: 'shop',
        params: { cartUrl: link, slugs },
        notes: ['Opening the link adds items to your Overpay cart only when you press the button.']
      }
    ))
  }

  if (/^(search|find)\b/.test(lower)) {
    const query = text.replace(/^(search|find)\b/i, '').trim()
    if (!query) throw new Notice('Usage: search <query>')
    let products = []
    try {
      const found = await searchAmazon(query, { clientSessionId: owner })
      products = found.products || []
    } catch {}
    let catalog = []
    try {
      catalog = await listShop({ q: query, limit: 8 })
      if (!catalog.length) catalog = await listShop({ limit: 6 })
    } catch {}
    return reply(db, owner, text, 'Search “' + query + '”', searchDash(products, catalog, query))
  }

  if (/^(ai|code)\b/.test(lower) || isCodeRequest(text)) {
    const wantCode = /^code\b/i.test(text) || isCodeRequest(text)
    let rest = text.replace(/^(ai|code)\b/i, '').trim()
    let model = null
    const modelMatch = rest.match(/^(~?[a-z0-9._/-]+)\s+/i)
    if (modelMatch && modelMatch[1].includes('/')) {
      model = modelMatch[1]
      rest = rest.slice(modelMatch[0].length)
    }
    const prompt = rest.trim()
    if (!model && !prompt) {
      const catalog = await aiModels()
      return reply(db, owner, text, 'Select a model', modelsDash(catalog))
    }
    if (!prompt && model) throw new Notice('Type your request after the model id.')
    if (wantCode && !prompt) throw new Notice('Usage: code <task>')
    if (!prompt) throw new Notice('Select a model first, then type your request.')
    const fullPrompt = wantCode
      ? 'You are a senior engineer. Write complete, runnable source for this task. ' +
        'Put each file in one fenced code block. Start the first line of each file with: // file: name.ext (or # file: name.ext). ' +
        'No placeholders. Task: ' + prompt
      : prompt
    try {
      const result = await runInference(fullPrompt, {
        model: model || undefined,
        clientSessionId: owner,
        authorizationCents: 50
      })
      if (wantCode) {
        const files = extractCodeFiles(result.text)
        return reply(db, owner, text, (result.text || result.rejection?.message || 'Code ready').slice(0, 4000), codeDash(result, prompt, files))
      }
      return reply(db, owner, text, (result.text || result.rejection?.message || 'No output').slice(0, 4000), aiDash(result, prompt))
    } catch (e) {
      return reply(db, owner, text, mapError(e).message, errorDash(mapError(e)))
    }
  }

  const buyHit = text.match(/(?:^|\s)(?:buy|order|purchase)\s+(.+)$/i) ||
    text.match(/https?:\/\/(?:www\.)?amazon\.[a-z.]+\/\S+/i) ||
    (/^[A-Z0-9]{10}$/i.test(text) ? [text, text] : null)

  if (buyHit) {
    const target = String(buyHit[1] || buyHit[0] || '').trim().split(/\s+/)
    const ref = normalizeAmazonRef(target[0])
    const qty = Number(target.find(x => /^\d+$/.test(x))) || 1
    if (ref.kind === 'unknown') throw new Notice('Paste an amazon.com product link after buy (looks like …/dp/B08N5WRWNW).')
    try {
      const { order } = await requestAmazonQuote(ref.buyerNote, qty, owner)
      const snap = await snapshotOrder(order.id)
      return reply(db, owner, text, 'Quote ' + snap.paymentStatus, quoteDash(snap))
    } catch (e) {
      return reply(db, owner, text, mapError(e).message, errorDash(mapError(e)))
    }
  }

  throw new Notice('Try: shop, search <query>, buy <amazon-link>, orders, credits, load $10, models, ai <model> <prompt>, help.')
}

async function runAction (db, owner, payload) {
  const action = payload.action

  if (action === 'models_snapshot') {
    try {
      const catalog = await aiModels()
      return {
        response: 'models',
        results: [],
        dashboard: null,
        models: {
          defaultModel: catalog.defaultModel,
          models: (catalog.models || []).map(m => modelChip(m))
        },
        sources: []
      }
    } catch (e) {
      return { response: 'models', results: [], dashboard: null, models: { models: [] }, sources: [] }
    }
  }

  if (action === 'credits_snapshot') {
    try {
      const balances = await creditBalances()
      const core = balances.find(b => b.core) || balances[0]
      return {
        response: 'credits',
        results: [],
        dashboard: null,
        credits: {
          balances,
          formatted: core?.formatted || usd((core?.balanceCents || 0) / 100),
          balanceCents: core?.balanceCents || 0
        },
        sources: []
      }
    } catch (e) {
      return {
        response: 'credits',
        results: [],
        dashboard: null,
        credits: { balances: [], formatted: '—', balanceCents: 0, error: mapError(e).message },
        sources: []
      }
    }
  }

  if (action === 'clear') {
    db.prepare('DELETE FROM history WHERE owner=?').run(owner)
    db.prepare('UPDATE sessions SET context=NULL WHERE id=?').run(owner)
    return { response: 'Chat cleared.', results: [], sources: [] }
  }

  if (action === 'poll_order' || (action === 'refresh' && payload.orderId)) {
    const snap = await snapshotOrder(payload.orderId)
    const dash = snap.paymentStatus === 'quoted' || snap.paymentStatus === 'awaiting_quote'
      ? quoteDash(snap)
      : orderDash(snap)
    return reply(db, owner, 'refresh', 'Order · ' + snap.paymentStatus, dash)
  }

  if (action === 'refresh') {
    // Re-run lightweight snapshots
    if (payload.intent === 'credits' || payload.workflow === 'credits') {
      const [balances, ledger, allowance] = await Promise.all([
        creditBalances(),
        creditLedger(20).catch(() => ({ data: [] })),
        allowanceAddress().catch(() => null)
      ])
      return reply(db, owner, 'refresh', 'Credits', creditDash(balances, ledger?.data || [], allowance))
    }
    if (payload.intent === 'orders' || payload.workflow === 'orders') {
      const page = await listOrders({ limit: 20 })
      const rows = (page?.data || page || []).map(o => ({
        Id: o.id,
        Title: o.product_title || '—',
        Payment: o.payment_status,
        Fulfillment: o.fulfillment_status || '—',
        Total: o.total_usd || '—',
        Created: (o.created_at || '').slice(0, 19)
      }))
      return reply(db, owner, 'refresh', 'Orders', ordersDash(rows))
    }
    if (payload.workflow === 'models') {
      const catalog = await aiModels()
      return reply(db, owner, 'refresh', 'AI models', modelsDash(catalog))
    }
    return reply(db, owner, 'refresh', 'Up to date', dash('Updated', 'No cached order id — send `orders` or `credits`.', [{ type: 'metrics', title: 'Status', rows: [{ State: 'idle' }] }], { workflow: 'overpay' }))
  }

  if (action === 'checkout' && payload.orderId) {
    try {
      const { order } = await checkoutAndPay(payload.orderId, payload.address || payload)
      const snap = orderSnapshot(order)
      return reply(db, owner, 'pay', 'Paid · ' + (snap.fulfillmentStatus || 'placed'), orderDash(snap, ['Paid with Zcash-funded credits.']))
    } catch (e) {
      return reply(db, owner, 'pay', mapError(e).message, errorDash(mapError(e)))
    }
  }

  if (action === 'pay' && payload.orderId) {
    try {
      const result = await payWithCredits(payload.orderId)
      const snap = await snapshotOrder(payload.orderId)
      return reply(db, owner, 'pay', 'Paid · ' + (result?.status || snap.fulfillmentStatus), orderDash(snap))
    } catch (e) {
      return reply(db, owner, 'pay', mapError(e).message, errorDash(mapError(e)))
    }
  }

  if (action === 'decline' && payload.orderId) {
    const order = await declineQuote(payload.orderId)
    return reply(db, owner, 'decline', 'Quote declined', quoteDash(orderSnapshot(order)))
  }

  if (action === 'buy' && (payload.asin || payload.link)) {
    const ref = normalizeAmazonRef(payload.asin || payload.link)
    const { order } = await requestAmazonQuote(ref.buyerNote, payload.quantity || 1, owner)
    return reply(db, owner, 'buy', 'Quoting…', quoteDash(await snapshotOrder(order.id)))
  }

  throw new Notice('Unsupported action.')
}

export { LISTING }
