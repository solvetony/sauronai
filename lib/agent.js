import { market, Notice } from './market.js'
import { network, address, watchPool, checkWatch, cards, watchResult } from './watch.js'
import widgets, { resolve, networkLabel } from '../app/widgets.js'
import { execute } from './workflows.js'
import { coinHints } from './coinQuery.js'
import { ensureCoinNameIndex, resolveCoinName } from './coinNames.js'

const usd = n => n == null || !Number.isFinite(+n) ? 'Unavailable' : Number(n).toLocaleString('en-US', { currency: 'USD', style: 'currency', maximumSignificantDigits: 8 })
const aliases = new Map(Object.entries({ btc: 'bitcoin', sol: 'solana', eth: 'ethereum', doge: 'dogecoin' }))
const shortcuts = [
  [/new pools/, network + '/new_pools'],
  [/trending pools|hot pools/, network + '/trending_pools'],
  [/top pools/, network + '/pools'],
  [/trending/, '/search/trending'],
  [/gainers|losers/, '/coins/top_gainers_losers?vs_currency=usd'],
  [/new listings/, '/coins/list/new'],
  [/categories/, '/coins/categories'],
  [/defi/, '/global/decentralized_finance_defi'],
  [/global/, '/global'],
  [/funding|derivatives/, '/derivatives'],
  [/exchange rates/, '/exchange_rates'],
  [/exchanges/, '/exchanges'],
  [/treasur/, '/entities/list?entity=companies'],
  [/real world assets|rwa\b/, '/rwas/markets?vs_currency=usd'],
  [/news/, '/news'],
  [/top coins/, '/coins/markets?vs_currency=usd&per_page=10']
]

function pools (data) {
  return data.map(p => p.attributes).filter(a => address.test(a?.address)).slice(0, 5).map(a => ({
    title: a.name,
    pool: a.address,
    fields: {
      Liquidity: usd(a.reserve_in_usd),
      '24h volume': usd(a.volume_usd?.h24)
    }
  }))
}
async function inspectToken (mint, get) {
  const path = network + '/tokens/' + mint
  const a = (await get(path)).data?.attributes
  if (a?.address !== mint) throw new Notice('Token could not be verified.')
  const list = pools((await get(path + '/pools')).data)
  return [{
    title: a.name,
    image: a.image_url,
    fields: {
      Mint: mint,
      Price: usd(a.price_usd),
      'Market cap': usd(a.market_cap_usd),
      FDV: usd(a.fdv_usd)
    }
  }, ...list]
}
export const tools = {
  inspect_token: inspectToken,
  watch_pool: watchPool,
  check_watch: checkWatch
}

function lastResult (db, owner) {
  const rows = db.prepare('SELECT response FROM history WHERE owner=? AND question=? ORDER BY updated DESC LIMIT 1').all(owner, 'workflow')
  for (const row of rows) {
    try {
      const data = JSON.parse(row.response)
      if (data?.type === 'dashboard' && data.workflow) return data
    } catch {}
  }
  return null
}

function save (db, owner, question, payload) {
  const id = crypto.randomUUID()
  db.prepare('INSERT INTO history(id,owner,question,response,updated) VALUES(?,?,?,?,?)')
    .run(id, owner, question, typeof payload === 'string' ? payload : JSON.stringify(payload), Date.now())
  db.prepare('DELETE FROM history WHERE owner=? AND id NOT IN (SELECT id FROM history WHERE owner=? ORDER BY updated DESC LIMIT 80)').run(owner, owner)
  return id
}

function dashboardReply (dashboard, sources = []) {
  return {
    response: dashboard.components.some(c => c.type === 'form')
      ? 'Adjust the parameters and run the workflow.'
      : dashboard.title + ' · ' + (dashboard.notes[0] || 'Interactive CoinGecko result.'),
    results: [dashboard],
    sources,
    dashboard
  }
}

export async function runAgent (db, owner, input, provider = market, options = {}) {
  const text = typeof input === 'string' ? input.trim() : ''
  const lower = text.toLowerCase()
  const structured = typeof input === 'object' && input ? input : null
  const sources = []
  async function get (path) {
    const result = await provider(path)
    sources.push({ path, at: Date.now() })
    return result
  }
  function reply (response, results = []) {
    const pool = results.find(r => r.pool)?.pool
    if (pool) db.prepare('UPDATE sessions SET context=? WHERE id=?').run(pool, owner)
    if (results.length) save(db, owner, text || 'result', { response, results })
    return { response, results, sources }
  }

  if (structured?.type === 'action' || structured?.action) {
    return runAction(db, owner, structured, get, sources, provider)
  }

  const key = text.match(/\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/)?.[0]
  if (/^(buy|sell|swap|send|transfer|trade)\b/.test(lower) && !structured) throw new Notice('Read-only market data. Live orders are not supported.')
  if (text.startsWith('/')) return raw(text)
  if (/^(help|tools|api|docs)\b/.test(lower)) {
    return reply('CoinGecko workflows run as interactive apps in chat. Select a widget tag or name a workflow.', [
      {
        title: 'Interactive widgets',
        routes: Object.fromEntries(widgets.map(w => [w.id + ' · ' + w.name, w.description]))
      }
    ])
  }

  const last = lastResult(db, owner)
  const match = resolve(text, last)
  if (match?.workflow) {
    return runWorkflow(db, owner, match.workflow, match.params || {}, get, sources, text, options)
  }
  if (match?.rule) {
    const id = await watchResult(db, owner, { workflow: match.target, components: [], params: match.params || {} }, match.rule, match.threshold, get)
    return reply('Watching ' + match.rule + ' at ' + match.threshold + '% as watch #' + id + '.')
  }

  if (/^(check|stop|remove|delete|list|show)\b/.test(lower) && /watch/.test(lower)) {
    const all = cards(db, owner)
    if (/^(list|show)/.test(lower)) return reply('Active watches: ' + all.length)
    const selected = lower.match(/watch\s*#?(\d+)$/)?.[1]
    if (!selected && !/^(check|remove|delete|stop) (my )?(last |latest )?watch$/.test(lower)) throw new Notice('Use a watch number, e.g. check watch #1.')
    const id = Number(selected || all[0]?.id)
    if (!all.some(w => w.id === id)) throw new Notice('No matching watch. Select a pool first.')
    if (!lower.startsWith('check')) {
      db.prepare('DELETE FROM watches WHERE owner=? AND id=?').run(owner, id)
      return reply('Stopped watch #' + id + '.')
    }
    const delta = await tools.check_watch(db, owner, id, get)
    return reply('Watch #' + id + (delta == null ? ' updated.' : ' changed by ' + delta.toFixed(3) + '% since creation.'))
  }
  if (/^(?:please )?(watch|track|monitor|alert)\b/.test(lower)) {
    const pool = key || (/\b(it|this|that|first|last|top)\b/.test(lower) && last?.id)
    if (!pool) throw new Notice('Provide a Solana pool address or choose a pool below.')
    if (/rise|increase|above|gain|every|\+\d/.test(lower)) throw new Notice('Supported rule: liquidity drop from baseline, checked every 5 minutes.')
    const threshold = Number(lower.match(/(?:^|\s)(\d+(?:\.\d+)?)\s*%/)?.[1])
    const id = await tools.watch_pool(db, owner, pool, threshold, get)
    return reply('Watching pool #' + id + ' every 5 minutes. Alert at a ' + threshold + '% drop from initial USD liquidity.')
  }
  if (key) {
    const token = network + '/tokens/' + key
    const wallet = network + '/wallets/' + key
    const pool = network + '/pools/' + key
    for (const [pattern, path] of [
      [/top holders/, token + '/top_holders'],
      [/top traders/, token + '/top_traders'],
      [/liquidity events/, pool + '/liquidity_events'],
      [/transfers/, wallet + '/transfers'],
      [/wallet trades/, wallet + '/trades'],
      [/trades/, (/pool/.test(lower) ? pool : token) + '/trades'],
      [/balances|holdings/, '/onchain/wallets/' + key + '/balances'],
      [/pnl/, '/onchain/wallets/' + key + '/pnl']
    ]) if (pattern.test(lower)) return raw(path)
  }
  if (key && /pool\b/.test(lower)) return reply(networkLabel('solana') + ' pool', pools([(await get(network + '/pools/' + key)).data]))
  if (key) return reply(networkLabel('solana') + ' token and its top pools', await tools.inspect_token(key, get))
  if (/\bnfts?\b/.test(lower)) {
    const count = Math.min(25, Number(lower.match(/\d+/)?.[0]) || 5)
    const list = await get('/nfts/markets?per_page=' + count)
    return reply('NFT collections in CoinGecko market order', list.slice(0, count).map(n => ({
      title: n.name,
      image: n.image?.small,
      fields: {
        Floor: usd(n.floor_price?.usd),
        'Market cap': usd(n.market_cap?.usd)
      }
    })))
  }
  for (const [pattern, path] of shortcuts) {
    if (!pattern.test(lower)) continue
    if (path.startsWith(network)) return reply(networkLabel('solana') + ' pools ranked by CoinGecko', pools((await get(path)).data))
    return raw(path)
  }
  // Any-script coin resolution (e.g. “Solana price”, “Цена Солана”).
  const hints = coinHints(text, aliases)
  let coin = null
  for (const hint of hints) {
    if (aliases.has(hint)) {
      coin = aliases.get(hint)
      break
    }
    if ([...aliases.values()].includes(hint)) {
      coin = hint
      break
    }
  }
  if (!coin) {
    // Multilingual CoinGecko titles (localization) + /search fallback.
    await ensureCoinNameIndex(db, get).catch(() => {})
    for (const hint of hints) {
      if (!hint || hint.length < 2) continue
      const id = await resolveCoinName(db, get, hint)
      if (id) {
        coin = id
        break
      }
    }
  }
  if (!coin) throw new Notice('Name a coin, paste a Solana mint, select a widget tag or type help.')
  if (/^inspect |pools for /.test(lower)) {
    const metadata = await get('/coins/' + coin + '?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false')
    const mint = metadata.platforms?.solana
    if (mint && address.test(mint)) return reply(networkLabel('solana') + ' token and its top pools', await tools.inspect_token(mint, get))
    if (/pools for /.test(lower)) throw new Notice('No Solana mint listed. Paste the mint to inspect its pools.')
  }
  if (/chart|ohlc/.test(lower) && !match) {
    return runWorkflow(db, owner, lower.includes('ohlc') ? 'candles' : 'tracker', {
      coin,
      coins: coin,
      days: Number(lower.match(/(\d+)\s*days?/)?.[1] || 7),
      mode: lower.includes('ohlc') ? 'Coin' : undefined,
      indicator: lower.includes('ohlc') ? 'SMA' : undefined
    }, get, sources, text, options)
  }
  const date = lower.match(/\d{4}-\d\d-\d\d/)?.[0]
  if (/invest|history|historical/.test(lower) && !date) throw new Notice('Include a date like 2024-01-01 and a USD amount like $100 for investment returns.')
  const [c] = await get('/coins/markets?vs_currency=usd&ids=' + coin)
  if (!c || c.id !== coin || !Number.isFinite(c.current_price)) throw new Notice('Coin price unavailable.')
  const fields = {
    Price: usd(c.current_price),
    'Market cap': usd(c.market_cap),
    '24h volume': usd(c.total_volume),
    'All-time high': usd(c.ath),
    'ATH date': c.ath_date,
    'Circulating supply': c.circulating_supply
  }
  if (date) {
    if (!Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date || Date.parse(date) > Date.now()) throw new Notice('Use a valid past date.')
    const price = (await get('/coins/' + coin + '/history?date=' + date.split('-').reverse().join('-'))).market_data?.current_price?.usd
    if (!(price > 0)) throw new Notice('Historical price unavailable.')
    fields[date] = usd(price)
    const stake = Number(lower.match(/\$([\d,.]+)/)?.[1]?.replaceAll(',', ''))
    if (stake > 0) fields[usd(stake) + ' today, excluding fees'] = usd(stake / price * c.current_price)
  }
  return reply(c.name + ' trades at ' + usd(c.current_price) + '.', [{ title: c.name, image: c.image, fields }])

  async function raw (path) {
    const data = await get(path)
    if (!text.startsWith('/') && path === '/coins/markets?vs_currency=usd&per_page=10') {
      return reply('Top coins by market cap', data.map(c => ({
        title: c.name,
        image: c.image,
        fields: {
          Price: usd(c.current_price),
          'Market cap': usd(c.market_cap)
        }
      })))
    }
    if (!text.startsWith('/') && path === '/search/trending') {
      return reply('Trending coins', data.coins.map(({ item }) => ({
        title: item.name,
        image: item.small,
        fields: {
          Symbol: item.symbol,
          Rank: item.market_cap_rank
        }
      })))
    }
    const list = Array.isArray(data) ? data : Array.isArray(data.data) ? data.data : [data]
    return reply('CoinGecko result', [{ title: path.split('?')[0], records: list }])
  }
}

async function runWorkflow (db, owner, id, params, get, sources, text, options = {}) {
  const previous = lastResult(db, owner)
  const result = await execute(id, params, {
    get,
    previous: previous?.workflow === id ? previous : options.previous,
    action: options.action || 'refresh',
    tier: options.tier,
    signal: options.signal
  })
  save(db, owner, text || id, result)
  db.prepare('UPDATE sessions SET context=? WHERE id=?').run(JSON.stringify({ workflow: id, params: result.params, id: result.id }), owner)
  return dashboardReply(result, sources)
}

async function runAction (db, owner, payload, get, sources, provider) {
  const action = payload.action
  if (action === 'clear') {
    db.prepare('DELETE FROM history WHERE owner=?').run(owner)
    db.prepare('UPDATE sessions SET context=NULL WHERE id=?').run(owner)
    return { response: 'Chat cleared.', results: [], sources: [] }
  }
  const id = payload.workflow || payload.resultId
  let previous = payload.result || lastResult(db, owner)
  if (payload.resultId && previous?.id !== payload.resultId) {
    const rows = db.prepare('SELECT response FROM history WHERE owner=? ORDER BY updated DESC LIMIT 40').all(owner)
    for (const row of rows) {
      try {
        const data = JSON.parse(row.response)
        if (data?.id === payload.resultId) {
          previous = data
          break
        }
      } catch {}
    }
  }
  if (!previous?.workflow && !id) throw new Notice('No workflow result to update.')
  const workflow = id || previous.workflow
  const params = { ...(previous.params || {}), ...(payload.params || {}) }
  if (action === 'watch') {
    const watchId = await watchResult(db, owner, previous, payload.rule, Number(payload.threshold), get)
    return {
      response: 'Created watch #' + watchId + ' for ' + payload.rule + '.',
      results: [],
      sources,
      watchId
    }
  }
  return runWorkflow(db, owner, workflow, params, get, sources, payload.label || workflow, {
    action: action === 'configure' ? 'refresh' : action,
    previous,
    tier: payload.tier
  })
}

export function listWorkflows () {
  return widgets
}
