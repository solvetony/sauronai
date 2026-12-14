import catalog from '../lib/catalog.js'

export const options = {
  strategy: ['Hold', 'Golden', 'Crossover', 'Dip', 'DCA', 'RSI', 'MACD', 'Rebalance'],
  network: ['solana', 'eth', 'base', 'bsc', 'polygon_pos', 'arbitrum', 'arc'],
  indicator: ['None', 'SMA', 'EMA', 'RSI', 'MACD', 'Bollinger'],
  mode: ['Coin', 'Pool'],
  timeframe: ['minute', 'hour', 'day'],
  days: [1, 7, 14, 30, 90, 180, 365],
  currency: ['usd', 'eur', 'gbp'],
  duration: ['1h', '24h', '7d', '14d', '30d'],
  view: ['Transfers', 'Trades', 'PnL'],
  display: ['Price', 'Percent']
}

export const networkNames = {
  solana: 'Solana',
  eth: 'Ethereum',
  base: 'Base',
  bsc: 'BNB Chain',
  polygon_pos: 'Polygon',
  arbitrum: 'Arbitrum',
  arc: 'Arc'
}

export const networkLabel = id => networkNames[id] || id

const shared = {
  candles: {
    mode: 'Coin',
    coin: 'solana',
    days: 7,
    network: 'solana',
    pool: '',
    timeframe: 'hour',
    indicator: 'SMA',
    period: 14,
    compare: '',
    display: 'Price'
  },
  portfolio: {
    coins: 'solana,bitcoin,ethereum',
    quantities: '10,0.1,1',
    days: 30
  }
}
const capabilities = {
  market: ['/coins/markets', '/coins/{id}/market_chart'],
  portfolio: ['/coins/markets', '/coins/{id}/market_chart'],
  candles: ['/coins/{id}/ohlc', '/onchain/networks/{network}/pools/{pool_address}/ohlcv/{timeframe}'],
  wallet: ['/onchain/wallets/{address}/balances', '/onchain/wallets/{address}/pnl', '/onchain/networks/{network}/wallets/{address}/transfers', '/onchain/networks/{network}/wallets/{address}/trades'],
  token: ['/onchain/networks/{network}/tokens/{address}', '/onchain/networks/{network}/tokens/{address}/info', '/onchain/networks/{network}/tokens/{address}/pools', '/onchain/networks/{network}/tokens/{address}/top_holders'],
  search: ['/search', '/onchain/search/pools'],
  profile: ['/coins/{id}'],
  news: ['/news', '/coins/{id}/market_chart'],
  movers: ['/coins/top_gainers_losers'],
  stocks: ['/coins/markets', '/coins/{id}/market_chart'],
  rwa: ['/rwas/markets', '/rwas/{id}', '/rwas/{id}/market_chart']
}
const discovery = {
  memes: 'trending_pools',
  pump: 'dexes/pump-fun/pools',
  dex: 'tokens/{address}/pools'
}
export const watchTypes = {
  market: ['Price below', 'Price above', 'Price drop %', 'Volume spike %'],
  candles: ['Price drop %', 'Price below', 'Price above'],
  portfolio: ['Portfolio below'],
  wallet: ['Balance change %'],
  token: ['Graduation'],
  pools: ['New pool']
}
const widgets = catalog.filter(x => x.id).map(w => {
  const defaults = { ...shared[w.executor], ...w.defaults }
  const required = Object.keys(defaults).filter(k => !['compare', 'start', 'end', 'pool'].includes(k))
  const watches = w.id === 'peg'
    ? ['Depeg %']
    : ['activity', 'memes', 'dex', 'pump', 'arc', 'checks'].includes(w.id)
        ? []
        : watchTypes[w.executor] || []
  return {
    ...w,
    defaults,
    required,
    optional: Object.keys(defaults).filter(k => !required.includes(k)),
    networks: defaults.network
      ? ['pump', 'launches'].includes(w.id)
          ? ['solana']
          : options.network
      : [],
    capabilities: capabilities[w.executor] || ['/onchain/networks/{network}/' + (discovery[w.id] || 'new_pools')],
    renderer: 'dashboard',
    watches,
    actions: [
      'refresh',
      'export',
      'configure',
      ...(watches.length ? ['watch'] : [])
    ]
  }
})
export default widgets

const numberWord = { one: 1, seven: 7, fourteen: 14, thirty: 30, ninety: 90 }

export function resolve (text, last) {
  const query = text.trim().toLowerCase().replace(/^open |^show me |^run /, '')
  const match = widgets.find(w => [w.name.toLowerCase(), 'widget ' + w.id, w.id].includes(query))
  if (match) return { workflow: match.id, params: {} }
  const chart = query.match(/^([\p{L}\p{N}][\p{L}\p{N}-]*) (ohlc|chart)(?: (1|7|14|30|90|180|365) days?)?$/u)
  if (chart) {
    return {
      workflow: chart[2] === 'ohlc' ? 'candles' : 'tracker',
      params: {
        [chart[2] === 'ohlc' ? 'coin' : 'coins']: chart[1],
        days: Number(chart[3] || 7),
        ...(chart[2] === 'ohlc' ? { mode: 'Coin', indicator: 'SMA' } : {})
      }
    }
  }
  if (!last?.workflow) return
  const previous = last.params || {}
  const coin = query.match(/(?:same chart for|chart for|switch to|compare (?:it )?with) (\w[\w-]*)/)
  const days = query.match(/(?:timeframe to |last |^)(one|seven|fourteen|thirty|ninety|\d+) days?/)
  const indicator = options.indicator.find(s => query === 'add ' + s.toLowerCase() || query === s.toLowerCase())
  const drop = query.match(/^alert me if (?:the )?price drops by ([\d.]+)%/)
  if (drop) return { rule: 'Price drop %', threshold: Number(drop[1]), target: last.workflow, params: previous }
  const compare = query.match(/^compare (?:it )?with ([\w-]+)/)
  if (coin && ('coin' in previous || 'coins' in previous)) {
    return {
      workflow: last.workflow,
      params: {
        ...previous,
        ['coin' in previous ? 'coin' : 'coins']: coin[1],
        ...('mode' in previous ? { mode: 'Coin' } : {})
      }
    }
  }
  if (days && 'days' in previous) {
    return {
      workflow: last.workflow,
      params: { ...previous, days: numberWord[days[1]] || Number(days[1]) }
    }
  }
  if (indicator && 'indicator' in previous) {
    return { workflow: last.workflow, params: { ...previous, indicator } }
  }
  if (compare && 'compare' in previous) {
    return {
      workflow: last.workflow,
      params: { ...previous, compare: compare[1], display: 'Percent' }
    }
  }
  if (query === 'refresh') return { workflow: last.workflow, params: previous, action: 'refresh' }
}
