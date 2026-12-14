import widgets, { networkLabel } from '../app/widgets.js'
import { cached, Notice, plan } from './market.js'
import { dashboard, parameters } from './protocol.js'
import { indicators, percent } from './finance.js'

export const numeric = x => x == null || x === '' || !Number.isFinite(Number(x)) ? null : Number(x)
const day = 86400000
const coinPath = (ids, currency = 'usd') => '/coins/markets?vs_currency=' + currency + '&ids=' + ids
const history = (id, days, currency = 'usd') => '/coins/' + id + '/market_chart?vs_currency=' + currency + '&days=' + days
export function points (values) {
  return [...new Map((values || []).filter(x => Array.isArray(x) && Number.isFinite(x[0]) && numeric(x[1]) > 0).map(([t, n]) => [t, +n]))].sort((a, b) => a[0] - b[0])
}
function quote (c) {
  const m = c.tokenized_market_data || c
  return { Name: c.name, ID: c.id, Symbol: c.symbol, Price: numeric(m.current_price), '24h %': numeric(m.price_change_percentage_24h), Volume: numeric(m.total_volume), Cap: numeric(m.market_cap), Updated: m.last_updated || c.last_updated }
}
function poolRow (item) {
  const a = item.attributes
  const flow = a.transactions?.h24
  return {
    Pool: a.name,
    DEX: item.relationships?.dex?.data?.id,
    Price: numeric(a.base_token_price_usd),
    '24h %': numeric(a.price_change_percentage?.h24),
    Liquidity: numeric(a.reserve_in_usd),
    Volume: numeric(a.volume_usd?.h24),
    Buys: flow?.buys,
    Sells: flow?.sells,
    Cap: numeric(a.market_cap_usd),
    FDV: numeric(a.fdv_usd),
    Created: a.pool_created_at,
    Address: a.address,
    Token: item.relationships?.base_token?.data?.id?.split('_').slice(1).join('_')
  }
}
function align (series) {
  const [first, ...rest] = series
  if (!first?.length) return []
  const indexes = rest.map(() => -1)
  const rows = []
  for (const [time, value] of first) {
    const values = [value]
    rest.forEach((list, i) => {
      while (list[indexes[i] + 1]?.[0] <= time) indexes[i]++
      const item = list[indexes[i]]
      if (item && time - item[0] <= day) values.push(item[1])
    })
    if (values.length === series.length) rows.push([time, values])
  }
  return rows
}

export async function execute (id, input, { get = cached, previous, action = 'refresh', tier = plan(), signal } = {}) {
  const w = widgets.find(item => item.id === id)
  if (!w || !w.actions.includes(action) || (previous && previous.workflow !== id)) throw new Notice('Unsupported workflow or action.')
  const p = parameters(w, input)
  const currency = p.currency || 'usd'
  const components = []
  const notes = []
  let chain = false
  let market = false
  const add = (type, title, rows = [], columns, markers) => components.push({
    type,
    title: title || type.charAt(0).toUpperCase() + type.slice(1),
    rows,
    columns,
    markers
  })
  const metrics = (title, values) => add('metrics', title, [values])
  const table = (title, rows) => add('table', title, rows)
  async function load (path) {
    signal?.throwIfAborted()
    if (path.startsWith('/onchain/')) chain = true
    else market = true
    return get(path, signal)
  }
  async function optional (path) {
    try { return await load(path) } catch (e) {
      if (!(e instanceof Notice)) throw e
      notes.push(e.message)
    }
  }
  const net = '/onchain/networks/' + p.network
  const chart = async coin => points((await load(history(coin, p.days || 7, currency))).prices)
  const ids = (p.coins || p.coin || '').split(',')
  const finish = () => dashboard.parse({
    type: 'dashboard',
    workflow: id,
    id: previous?.id ?? crypto.randomUUID(),
    title: w.name,
    description: w.description,
    params: p,
    actions: w.actions,
    currency,
    components,
    notes,
    source: chain ? market ? 'Both' : 'GeckoTerminal' : market ? 'CoinGecko' : 'Local',
    at: Date.now()
  })
  if (w.required.some(k => p[k] === '') || (p.mode === 'Pool' && !p.pool)) {
    add('form', 'Enter a public address to continue', [])
    return finish()
  }
  if (tier === 'Demo' && w.minimum === 'Analyst') throw new Notice(w.name + ' requires CoinGecko Analyst or higher.')
  switch (w.executor) {
    case 'candles': {
      const pool = p.mode === 'Pool'
      const payload = await load(pool ? net + '/pools/' + p.pool + '/ohlcv/' + p.timeframe + '?limit=250&currency=usd' : '/coins/' + p.coin + '/ohlc?vs_currency=usd&days=' + p.days)
      const bars = (pool ? payload.data?.attributes?.ohlcv_list : payload) || []
      const rows = bars.filter(b => Array.isArray(b) && b.slice(0, 5).length === 5 && b.slice(0, 5).every(v => numeric(v) > 0)).map(([t, o, h, l, c, v]) => ({
        time: t * (pool ? 1000 : 1), Open: +o, High: +h, Low: +l, Close: +c, ...(pool && numeric(v) != null ? { Volume: +v } : {})
      })).sort((a, b) => a.time - b.time)
      if (!rows.length) throw new Notice('No candles for this market and interval.')
      const closes = rows.map(x => x.Close)
      const lines = indicators(closes, p.indicator, p.period)
      const compared = p.compare ? await chart(p.compare) : []
      let j = -1
      let base
      for (const [i, r] of rows.entries()) {
        const convert = v => p.display === 'Percent' ? percent(v, closes[0]) : v
        for (const key of ['Open', 'High', 'Low', 'Close']) r[key] = convert(r[key])
        for (const [key, values] of Object.entries(lines)) r[key] = values[i] == null || ['RSI', 'MACD', 'Signal'].includes(key) ? values[i] : convert(values[i])
        while (compared[j + 1]?.[0] <= r.time) j++
        if (j >= 0) {
          base ??= compared[j][1]
          r['vs ' + p.compare] = p.display === 'Percent' ? percent(compared[j][1], base) : compared[j][1]
        }
      }
      const interval = rows.length > 1 ? (rows[1].time - rows[0].time) / 60000 : null
      metrics(pool ? networkLabel(p.network) + ' DEX pool' : p.coin + ' · aggregate market', { 'Last USD': closes.at(-1), Candles: rows.length, 'Interval min': interval })
      add('candlestick', (pool ? 'Pool OHLCV' : p.coin + ' OHLC') + (p.display === 'Percent' ? ' · % from first close' : ' · USD'), rows, [...Object.keys(lines), ...(p.compare ? ['vs ' + p.compare] : [])])
      if (!pool) notes.push('Aggregate candles have no volume. Resolution is selected by CoinGecko.')
      if (Object.values(lines).some(a => a.at(-1) == null)) notes.push('Insufficient candles for the selected indicator. Reduce the period or change the window.')
      table('Candle data', rows)
      break
    }
    case 'portfolio':
    case 'market': {
      const list = await load(coinPath(p.coins, currency))
      const rows = ids.map(cid => list.find(c => c.id === cid)).map(c => {
        if (!c || !(c.current_price > 0)) throw new Notice('Missing quote. Check CoinGecko IDs in Token search.')
        return quote(c)
      })
      const series = await Promise.all(ids.map(chart))
      const aligned = align(series)
      const changes = aligned.map(([time, values]) => ({ time, ...Object.fromEntries(values.map((v, i) => [ids[i], id === 'peg' ? percent(v, 1) : percent(v, aligned[0][1][i])])) }))
      if (p.quantities) {
        const q = p.quantities.split(',').map(Number)
        const costs = p.costs?.split(',').map(Number)
        rows.forEach((r, i) => {
          r.Quantity = q[i]
          r.Value = q[i] * r.Price
          if (costs) r['Open P&L'] = (r.Price - costs[i]) * q[i]
        })
        const total = rows.reduce((s, r) => s + r.Value, 0)
        const nav = aligned.map(([time, values]) => ({ time, Portfolio: values.reduce((s, v, i) => s + v * q[i], 0) }))
        metrics('Fixed holdings · constant quantities', { Value: total, 'Period return %': percent(total, nav[0]?.Portfolio), 'Open P&L': costs ? rows.reduce((s, r) => s + r['Open P&L'], 0) : undefined })
        add('donut', 'Allocation', rows, ['Name', 'Value'])
        add('line', 'Historical value at constant quantities', nav, ['Portfolio'])
      } else if (id === 'peg') {
        for (const row of rows) {
          row['Deviation %'] = percent(row.Price, 1)
          row.Status = Math.abs(row['Deviation %']) >= p.threshold ? 'Outside band' : 'Within band'
        }
        add('heatmap', 'USD peg deviation %', rows, ['Name', 'Deviation %'])
      } else {
        add('line', ids[0] + ' · ' + currency.toUpperCase(), series[0].map(([time, Price]) => ({ time, Price })), ['Price'])
      }
      if (id === 'gold') {
        const weekends = new Map()
        for (const [t, values] of aligned) {
          const weekday = new Date(t).getUTCDay()
          if (weekday > 0 && weekday < 6) continue
          const date = new Date(t - (weekday === 0 ? day : 0)).toISOString().slice(0, 10)
          if (!weekends.has(date)) weekends.set(date, { start: values })
          weekends.get(date).end = values
        }
        table('UTC weekends · first to last sampled change %', [...weekends].map(([Weekend, v]) => ({ Weekend, ...Object.fromEntries(ids.map((key, i) => [key, percent(v.end[i], v.start[i])])) })))
      }
      if (ids.length > 1 || id === 'peg') add('line', id === 'peg' ? 'Deviation from $1 (%)' : 'Relative performance %', changes, ids)
      table('Latest quotes', rows)
      if (!aligned.length) notes.push('No overlapping history for these assets.')
      break
    }
    case 'movers': {
      const data = await load('/coins/top_gainers_losers?vs_currency=usd&duration=' + p.duration + '&price_change_percentage=' + p.duration)
      for (const key of ['top_gainers', 'top_losers']) {
        const rows = data[key].map(c => ({ Name: c.name, ID: c.id, 'Move %': c['usd_' + p.duration + '_change'], Price: c.usd, Volume: c.usd_24h_vol }))
        add('bar', key.replace('_', ' '), rows.slice(0, 8), ['Name', 'Move %'])
        table('Rankings · ' + p.duration, rows)
      }
      break
    }
    case 'news': {
      const news = await load('/news?coin_id=' + p.coin + '&page=' + p.page)
      const moves = await chart(p.coin)
      add('line', p.coin + ' · last seven days', moves.map(([time, Price]) => ({ time, Price })), ['Price'])
      add('timeline', 'Headlines · association does not imply causation', news.map(n => {
        const t = Date.parse(n.posted_at)
        const price = moves.find(x => x[0] >= t)
        return { time: t, Headline: n.title, Publisher: n.source_name, 'Next 24h %': price && t >= moves[0][0] ? percent(moves.find(x => x[0] >= price[0] + day)?.[1] ?? NaN, price[1]) : null }
      }))
      break
    }
    case 'stocks':
    case 'rwa': {
      const stocks = id === 'stocks'
      const path = stocks ? '/coins/markets?vs_currency=usd&category=' + p.category : id === 'preipo' ? '/rwas/markets?ids=' + p.asset : '/rwas/markets?asset_type=' + p.category
      const rows = (await load(path + '&per_page=25&page=' + (p.page || 1))).map(quote)
      table(stocks ? 'Tokenized stocks' : 'Tokenized markets', rows)
      add('treemap', 'Relative market cap', rows, ['Name', 'Cap'])
      if (stocks) {
        const chosen = rows.slice(0, 3).map(x => x.ID)
        const series = align(await Promise.all(chosen.map(chart)))
        add('line', 'Top three · change %', series.map(([time, values]) => ({ time, ...Object.fromEntries(values.map((v, i) => [chosen[i], percent(v, series[0][1][i])])) })), chosen)
      } else {
        const path = '/rwas/' + p.asset
        const asset = await load(path + '?tokens=true&tokenized_market_data=true')
        if (!asset || typeof asset !== 'object') throw new Notice('Tokenized asset unavailable.')
        metrics(asset.name || p.asset, quote(asset))
        table('Issuers and tokens', (asset.tokens || []).map(t => ({ ID: t.id, Name: t.name, Issuer: t.issuer_details?.name, Networks: Object.keys(t.platforms || {}).join(', ') })))
        if (tier === 'Demo') notes.push('RWA history requires Basic or higher.')
        else {
          const data = await optional(path + '/market_chart?days=' + p.days)
          if (data) add('line', asset.name + ' · tokenized USD', points(data.tokenized_prices).map(([time, Price]) => ({ time, Price })), ['Price'])
        }
      }
      break
    }
    case 'profile': {
      const c = await load('/coins/' + p.coin + '?localization=false&tickers=false&community_data=false&developer_data=false')
      if (!c || typeof c !== 'object' || !c.name) throw new Notice('Coin profile unavailable for this id.')
      add('token', c.name, [{ Name: c.name, Symbol: c.symbol, Image: c.image?.large, Price: c.market_data?.current_price?.usd, Rank: c.market_cap_rank, Categories: c.categories?.filter(Boolean).join(', ') }])
      table('Platform contracts', Object.entries(c.platforms || {}).filter(([, a]) => a).map(([Network, Address]) => ({ Network, Address })))
      break
    }
    case 'search':
    case 'pools':
    case 'token': {
      let path
      if (id === 'search') {
        const query = encodeURIComponent(p.query)
        const matches = (await load('/search?query=' + query)).coins
        table('Coin matches', matches.slice(0, 100).map(c => ({ Name: c.name, ID: c.id, Symbol: c.symbol, Rank: c.market_cap_rank, Image: c.thumb })))
        path = '/onchain/search/pools?network=' + p.network + '&query=' + query
        if (matches.length > 100) notes.push('First 100 coin matches. Refine the query to narrow the list.')
      } else if (w.executor === 'token') {
        const base = net + '/tokens/' + p.address
        const a = (await load(base))?.data?.attributes
        if (!a?.address) throw new Notice('Token could not be verified on ' + networkLabel(p.network) + '.')
        const info = (await optional(base + '/info'))?.data?.attributes
        add('token', a.name, [{ Name: a.name, Symbol: a.symbol, Image: a.image_url, ID: a.coingecko_coin_id, Address: a.address, Price: numeric(a.price_usd), Liquidity: numeric(a.total_reserve_in_usd), Cap: numeric(a.market_cap_usd), FDV: numeric(a.fdv_usd), Holders: info?.holders?.count, 'GT score': numeric(info?.gt_score), 'Developer %': numeric(info?.developer_holding_percentage) }])
        const launch = a.launchpad_details
        if (launch) add('progress', 'Graduation', [{ Progress: numeric(launch.graduation_percentage), Completed: launch.completed, At: launch.completed_at, Destination: launch.migrated_destination_pool_address }])
        else if (id === 'curves') notes.push('CoinGecko reports no bonding curve for this token.')
        if (id === 'checks') {
          notes.push('Low liquidity or few sells are screening signals only. No safety verdict.')
          if (tier === 'Demo') notes.push('Top holders require Analyst or higher.')
          else {
            const holders = (await optional(base + '/top_holders'))?.data?.attributes?.holders
            if (holders) table('Largest holders', holders.map(h => ({ Address: h.address, 'Share %': numeric(h.percentage), Value: numeric(h.value) })))
          }
        }
        path = base + '/pools'
      } else {
        path = w.capabilities[0].replace('{network}', p.network).replace('{address}', p.address) + '?page=' + p.page
      }
      const payload = w.executor === 'pools' ? await load(path) : await optional(path)
      let rows = (payload?.data || []).map(poolRow).filter(r => !p.minimum || r.Liquidity >= p.minimum)
      if (id === 'dex') {
        rows = rows.filter(r => r.Token?.toLowerCase() === p.address.toLowerCase())
        rows.forEach(r => { r['Spot USD'] = r.Price == null ? null : r.Price * p.amount })
        notes.push('Base token spot value only. No fees, price impact or executable routing.')
      }
      if (id === 'pump') {
        rows = rows.slice(0, 5)
        for (const row of rows) {
          if (!row.Token) continue
          const launch = (await optional(net + '/tokens/' + row.Token))?.data?.attributes?.launchpad_details
          row['Graduation %'] = numeric(launch?.graduation_percentage)
          row.Graduated = launch?.completed
        }
        notes.push('First five Pump.fun pools on this page with token-level launch data where reported.')
      }
      if (id === 'memes') {
        rows.forEach(r => { r.Turnover = r.Liquidity > 0 && r.Volume != null ? r.Volume / r.Liquidity : null })
        rows.sort((a, b) => b.Turnover - a.Turnover)
        notes.push('Trending pool candidates ranked by volume / liquidity. Meme classification is not verified.')
      }
      if (['new', 'launches'].includes(id)) rows.sort((a, b) => Date.parse(b.Created) - Date.parse(a.Created))
      add('scatter', 'Liquidity vs 24h volume', rows, ['Liquidity', 'Volume', 'Pool'])
      table('Pools · ' + networkLabel(p.network), rows)
      break
    }
    case 'wallet': {
      const base = '/onchain/wallets/' + p.wallet
      if (!p.view || p.view === 'PnL') {
        const a = (await load(base + (p.view ? '/pnl' : '/balances') + '?networks=' + p.network + '&page=' + p.page)).data.attributes
        if (!p.view) {
          const rows = a.balances.map(b => ({ Token: b.symbol, Network: b.network, Address: b.address, Balance: b.balance ?? b.balance_raw, Decimals: b.decimals, Raw: b.balance == null, Price: numeric(b.price_usd), Value: numeric(b.value_usd), '24h %': numeric(b.h24_price_change_percentage), ID: b.coingecko_coin_id }))
          metrics('Reported wallet value', { USD: numeric(a.total_value_usd), Holdings: a.total_holdings })
          add('donut', 'Priced balances · this page', rows, ['Token', 'Value'])
          table('Public holdings', rows)
        } else {
          metrics('Reported P&L · USD', { Realized: numeric(a.total_realized_pnl_usd), Unrealized: numeric(a.total_unrealized_pnl_usd) })
          table('Token P&L', a.token_stats.map(t => ({ Token: t.symbol, Address: t.address, Realized: numeric(t.realized_pnl_usd), Unrealized: numeric(t.unrealized_pnl_usd), Buys: t.total_buy_count, Sells: t.total_sell_count })))
        }
      } else {
        const end = Date.now() - (p.page - 1) * 7 * day
        const date = ms => new Date(ms).toISOString().slice(0, 10)
        const data = await load(net + '/wallets/' + p.wallet + '/' + p.view.toLowerCase() + '?from=' + date(end - 7 * day) + '&to=' + date(end))
        add('timeline', p.view + ' · ' + date(end - 7 * day) + ' to ' + date(end), data.data.map(({ attributes: a }) => ({
          time: Date.parse(a.block_timestamp), Type: a.direction || a.kind, Token: a.token_address || a.from_token_address, To: a.to_token_address || a.to_address, From: a.from_address, Amount: a.amount || a.from_token_amount, Received: a.to_token_amount, USD: numeric(a.volume_in_usd ?? a.value_usd), Transaction: a.tx_hash
        })))
        notes.push('Page selects a seven-day window. Native transfers are not included.' + (data.meta?.next_cursor ? ' More events exist beyond this first batch.' : ''))
      }
      break
    }
  }
  return finish()
}
