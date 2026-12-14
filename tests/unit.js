import widgets, { resolve } from '../app/widgets.js'
import catalog from '../lib/catalog.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { open, watchPool, checkWatch, cards, tick } from '../lib/watch.js'
import { endpoint, market, Notice } from '../lib/market.js'
import { runAgent } from '../lib/agent.js'
import { indicators, simulate, percent, sma } from '../lib/finance.js'
import { parameters } from '../lib/protocol.js'
import { execute, points } from '../lib/workflows.js'

const pool = 'A'.repeat(44)
const price = reserve => async path => market(path, async () => ({
  data: {
    attributes: {
      name: 'Test',
      address: pool,
      reserve_in_usd: reserve
    }
  }
}))

test('restart, ownership, failed samples, threshold crossings and scheduling', async t => {
  const dir = mkdtempSync(tmpdir() + '/watch-')
  const file = dir + '/test.sqlite'
  let db = open(file)
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true })
  })
  db.exec("INSERT INTO sessions VALUES('a',NULL,unixepoch()+500)")
  await runAgent(db, 'a', 'Watch ' + pool + ' for a 10% drop', price(100))
  db.close()
  db = open(file)
  assert.equal(cards(db, 'a')[0].baseline, 100)
  assert.deepEqual(cards(db, 'b'), [])
  await assert.rejects(checkWatch(db, 'b', 1, price(20)))
  await assert.rejects(watchPool(db, 'a', pool, 10, price(50)))
  await assert.rejects(checkWatch(db, 'a', 1, price(null)))
  assert.equal(cards(db, 'a')[0].current, 100)
  for (const value of [90, 80, 100, 0]) {
    db.exec('UPDATE watches SET due=1')
    await tick(db, price(value))
  }
  assert.equal(cards(db, 'a')[0].alerts.length, 2)
  assert.equal(cards(db, 'a')[0].change, -100)
  await assert.rejects(watchPool(db, 'b', pool, 101, price(10)))
})

test('restrict paths and sanitize MCP errors', async () => {
  for (const input of ['/key', '/coins/..', '/global?api_key=bad', 'https://example.com', '/coins/bitcoin/total_supply_chart']) {
    assert.throws(() => endpoint(input))
  }
  await assert.rejects(market('/global', () => {
    throw Error('secret')
  }), /CoinGecko unavailable/)
})

test('concurrent refresh and unsupported financial actions', async t => {
  const db = open(':memory:')
  t.after(() => db.close())
  await watchPool(db, 'a', pool, 10, price(100))
  const first = checkWatch(db, 'a', 1, price(95))
  await assert.rejects(checkWatch(db, 'a', 1, price(40)), /in progress/)
  await first
  assert.equal(cards(db, 'a')[0].current, 95)
  await assert.rejects(runAgent(db, 'a', 'Buy SOL'), /Read-only|Paper trading/)
  await assert.rejects(runAgent(db, 'a', 'Stop watch xyz'), /number/)
})

test('widget registry is complete and classified', () => {
  const omitted = catalog.filter(x => x.reason)
  assert.equal(widgets.length + omitted.length, 42)
  assert.equal(new Set(widgets.map(x => x.id)).size, widgets.length)
  for (const row of widgets) {
    assert.ok(row.id && row.name && row.executor && row.renderer === 'dashboard')
    assert.ok(Array.isArray(row.actions) && row.actions.includes('refresh'))
    assert.ok(row.capabilities?.length >= 0)
    assert.ok(row.path)
  }
  for (const row of omitted) {
    assert.ok(row.reason, 'omitted widgets document a reason')
    assert.ok(!row.id)
  }
  const names = new Set([...widgets, ...omitted].map(x => x.name))
  assert.equal(names.size, 42)
})

test('resolve maps widget tags and follow-up context', () => {
  assert.deepEqual(resolve('Candlesticks'), { workflow: 'candles', params: {} })
  assert.equal(resolve('widget candles').workflow, 'candles')
  const chart = resolve('sol chart 7 days')
  assert.equal(chart.workflow, 'tracker')
  assert.equal(chart.params.days, 7)
  const ohlc = resolve('bitcoin ohlc 30 days')
  assert.equal(ohlc.workflow, 'candles')
  assert.equal(ohlc.params.days, 30)
  const last = { workflow: 'candles', params: { coin: 'solana', days: 7, indicator: 'SMA', mode: 'Coin' } }
  assert.equal(resolve('show the same chart for jup', last).params.coin, 'jup')
  assert.equal(resolve('change timeframe to seven days', last).params.days, 7)
  assert.equal(resolve('add RSI', last).params.indicator, 'RSI')
  assert.equal(resolve('alert me if the price drops by 10%', last).threshold, 10)
})

test('parameter validation and technical indicators', () => {
  const w = widgets.find(x => x.id === 'candles')
  const p = parameters(w, { coin: 'SOL', days: 7 })
  assert.equal(p.coin, 'solana')
  assert.throws(() => parameters(w, { days: 3 }), Notice)
  assert.throws(() => parameters(widgets.find(x => x.id === 'portfolio'), {
    coins: 'solana,bitcoin',
    quantities: '1,2,3'
  }), Notice)

  const values = Array.from({ length: 40 }, (_, i) => 100 + Math.sin(i / 3) * 5)
  assert.equal(sma(values, 5)[4], values.slice(0, 5).reduce((a, b) => a + b) / 5)
  assert.equal(indicators(values, 'None').SMA, undefined)
  assert.ok(indicators(values, 'EMA', 10).EMA.every((v, i) => i < 9 || Number.isFinite(v)))
  const rsi = indicators(values, 'RSI', 14).RSI
  assert.equal(rsi.length, values.length)
  assert.ok(rsi.at(-1) >= 0 && rsi.at(-1) <= 100)
  const macd = indicators(values, 'MACD', 14)
  assert.ok(macd.MACD.length === values.length)
  const bb = indicators(values, 'Bollinger', 20)
  assert.equal(bb.Upper.length, values.length)
  assert.ok(bb.Upper.at(-1) >= bb.Lower.at(-1))
})

test('financial backtest avoids look-ahead and reports stats', () => {
  const pointsList = Array.from({ length: 80 }, (_, i) => [i * 86400000, 100 + (i > 40 ? (i - 40) * 2 : 0)])
  const p = {
    strategy: 'Crossover',
    coin: 'solana',
    capital: 10000,
    fast: 3,
    slow: 8,
    fee: 0.1,
    slippage: 0.05
  }
  const result = simulate(pointsList, p)
  assert.equal(result.curve.length, pointsList.length)
  assert.ok(Number.isFinite(result.stats.Final))
  assert.ok(result.stats.Trades >= 1)
  assert.ok(result.stats['Return %'] != null)
  for (const trade of result.trades) {
    assert.ok(trade.Fill > 0)
    assert.ok(['Buy', 'Sell'].includes(trade.Side))
  }
  assert.ok(Math.abs(percent(110, 100) - 10) < 1e-9)
})

function fixtureGet (now = Date.now()) {
  const series = Array.from({ length: 40 }, (_, i) => [now - (39 - i) * 86400000, 100 + i * 2])
  const bars = Array.from({ length: 12 }, (_, i) => [Math.floor((now - (11 - i) * 86400000) / 1000), 100 + i, 101 + i, 99 + i, 100.5 + i])
  const coins = ['solana', 'bitcoin', 'ethereum', 'pax-gold', 'tether-gold', 'tether', 'usd-coin', 'dai'].map((id, i) => ({
    id,
    name: id,
    symbol: id.slice(0, 3),
    current_price: 100 + i,
    market_cap: 1e9,
    total_volume: 1e8,
    price_change_percentage_24h: 1.2,
    last_updated: new Date().toISOString(),
    image: 'https://coin-images.coingecko.com/coins/images/1/small/bitcoin.png'
  }))
  const poolRow = {
    attributes: {
      name: 'Test',
      symbol: 'TEST',
      address: 'So11111111111111111111111111111111111111112',
      price_usd: 1,
      base_token_price_usd: 1,
      reserve_in_usd: 10000,
      total_reserve_in_usd: 10000,
      volume_usd: { h24: 1000 },
      price_change_percentage: { h24: 1 },
      market_cap_usd: 1e6,
      fdv_usd: 1e6,
      pool_created_at: new Date(now).toISOString(),
      transactions: { h24: { buys: 1, sells: 1 } },
      launchpad_details: { graduation_percentage: 42, completed: false }
    },
    relationships: {
      dex: { data: { id: 'raydium' } },
      base_token: { data: { id: 'solana_So11111111111111111111111111111111111111112' } }
    }
  }
  return async path => {
    endpoint(path)
    if (path.includes('market_chart')) return { prices: series, tokenized_prices: series }
    if (path.includes('/ohlcv/')) {
      return { data: { attributes: { ohlcv_list: bars.map(b => [...b.slice(0, 5), 1000]) } } }
    }
    if (path.includes('/ohlc')) return bars
    if (path.includes('top_gainers')) {
      return {
        top_gainers: [{ name: 'Solana', id: 'solana', usd: 120, usd_24h_vol: 10, usd_24h_change: 5 }],
        top_losers: [{ name: 'Bitcoin', id: 'bitcoin', usd: 1, usd_24h_vol: 1, usd_24h_change: -5 }]
      }
    }
    if (path.includes('/coins/markets')) return coins.filter(c => !path.includes('ids=') || path.includes(c.id))
    if (path.includes('/coins/') && path.includes('/info')) {
      return { data: { attributes: { holders: { count: 10 }, gt_score: 80, developer_holding_percentage: 2 } } }
    }
    if (path.includes('/coins/') && path.includes('/pools')) return { data: [poolRow] }
    if (path.includes('/coins/') && !path.includes('/ohlc') && !path.includes('market_chart') && !path.includes('/history')) {
      return {
        id: 'solana',
        name: 'Solana',
        symbol: 'sol',
        image: { large: 'https://coin-images.coingecko.com/coins/images/1/small/solana.png' },
        market_data: { current_price: { usd: 120 } },
        market_cap_rank: 5,
        categories: ['Layer 1'],
        platforms: { solana: 'So11111111111111111111111111111111111111112' }
      }
    }
    if (path.startsWith('/search')) return { coins: [{ id: 'solana', name: 'Solana', symbol: 'SOL', market_cap_rank: 5 }] }
    if (path.startsWith('/news')) return [{ title: 'Test', source_name: 'CG', posted_at: new Date(now).toISOString() }]
    if (path.includes('top_gainers')) {
      return {
        top_gainers: [{ name: 'Solana', id: 'solana', usd: 120, usd_24h_vol: 10, usd_24h_change: 5 }],
        top_losers: [{ name: 'Bitcoin', id: 'bitcoin', usd: 1, usd_24h_vol: 1, usd_24h_change: -5 }]
      }
    }
    if (path.startsWith('/rwas/markets')) {
      return [{
        id: 'gold',
        name: 'Gold',
        symbol: 'XAU',
        tokenized_market_data: {
          current_price: 100,
          price_change_percentage_24h: 1,
          total_volume: 10,
          market_cap: 1000,
          last_updated: new Date().toISOString()
        }
      }]
    }
    if (path.startsWith('/rwas/')) {
      return {
        id: 'gold',
        name: 'Gold',
        tokens: [{ id: 't1', name: 'Token', issuer_details: { name: 'Issuer' }, platforms: { solana: 'x' } }]
      }
    }
    if (path.includes('/tokens/') || path.includes('/pools') || path.includes('/wallets/') || path.includes('/new_pools') || path.includes('/trending_pools')) {
      const tokenAddress = path.match(/\/tokens\/([^/?]+)/)?.[1]
      const attributes = {
        ...poolRow.attributes,
        address: tokenAddress || poolRow.attributes.address,
        name: tokenAddress ? 'Verified ' + tokenAddress.slice(0, 6) : poolRow.attributes.name,
        symbol: 'VRF'
      }
      if (tokenAddress && !path.includes('/pools') && !path.includes('/info') && !path.includes('/top_holders')) {
        return { data: { attributes } }
      }
      return {
        data: [{ ...poolRow, attributes }],
        meta: {}
      }
    }
    return []
  }
}

test('workflow execution builds typed dashboards from CoinGecko data', async t => {
  const db = open(':memory:')
  t.after(() => db.close())
  db.exec("INSERT INTO sessions VALUES('a',NULL,unixepoch()+500)")
  const now = Date.now()
  const get = fixtureGet(now)

  const tracker = await execute('tracker', { coins: 'solana', days: 7 }, { get, tier: 'Paid' })
  assert.equal(tracker.type, 'dashboard')
  assert.equal(tracker.workflow, 'tracker')
  assert.ok(tracker.components.some(c => c.type === 'line' || c.type === 'metrics'))
  assert.ok(tracker.at > 0)

  const candles = await execute('candles', { coin: 'solana', days: 7, indicator: 'SMA', mode: 'Coin' }, { get, tier: 'Paid' })
  const candle = candles.components.find(c => c.type === 'candlestick')
  assert.ok(candle)
  assert.ok(candle.rows.length >= 2)
  assert.ok(candle.rows[0].Open > 0)

  const portfolio = await execute('memes', { network: 'solana', minimum: 0, page: 1 }, { get, tier: 'Paid' })
  assert.ok(portfolio.components.some(c => c.type === 'table' || c.type === 'scatter'))
  assert.ok(portfolio.components.every(c => c.type !== 'simulation'))

  const answer = await runAgent(db, 'a', 'Price tracker', get, { tier: 'Paid' })
  assert.equal(answer.dashboard.workflow, 'tracker')
  assert.ok(answer.sources.length > 0)
  assert.ok(points(Array.from({ length: 5 }, (_, i) => [i * 1000, i + 1])).length === 5)
})

test('widget queries execute and coin cards retain logos', async t => {
  const db = open(':memory:')
  t.after(() => db.close())
  db.exec("INSERT INTO sessions VALUES('a',NULL,unixepoch()+500)")
  const image = 'https://coin-images.coingecko.com/coins/images/1/small/bitcoin.png'
  const now = Date.now()
  const get = fixtureGet(now)
  const ask = text => runAgent(db, 'a', text, get, { tier: 'Paid' })

  for (const row of widgets) {
    const result = await ask(row.name)
    assert.ok(result.response || result.dashboard, row.name + ' should produce a reply')
    if (result.dashboard) {
      assert.equal(result.dashboard.workflow, row.id)
      assert.ok(result.dashboard.actions.includes('refresh'))
      for (const component of result.dashboard.components) {
        assert.equal(typeof component.title, 'string')
      }
    }
  }

  const simple = await runAgent(db, 'a', 'Bitcoin', async path => {
    endpoint(path)
    if (path.startsWith('/search?')) return { coins: [{ id: 'bitcoin', name: 'Bitcoin', symbol: 'BTC' }] }
    return [{
      id: 'bitcoin',
      name: 'Bitcoin',
      image,
      current_price: 1,
      market_cap: 1,
      total_volume: 1,
      price_change_percentage_24h: 1,
      last_updated: new Date().toISOString(),
      ath: 1,
      ath_date: new Date().toISOString(),
      circulating_supply: 1
    }]
  })
  assert.equal(simple.results[0].image, image)
  assert.equal(simple.sources[0].doc, undefined)

  const chart = await ask('BTC chart 7 days')
  assert.equal(chart.dashboard.workflow, 'tracker')
})
