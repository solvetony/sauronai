import widgets from '../app/widgets.js'
import { Notice } from './market.js'

export function ruleKey (result, rule, threshold) {
  const w = widgets.find(x => x.id === result?.workflow)
  if (!w?.watches.includes(rule) || result.components.some(c => c.type === 'form') || !Number.isFinite(threshold) || threshold <= 0 || (rule === 'Price drop %' && threshold > 100)) throw new Notice('Choose an available watch and a positive threshold.')
  const p = result.params
  const coins = p.coins?.split(',')
  const pool = p.mode === 'Pool' ? p.pool : undefined
  return JSON.stringify({
    rule,
    network: p.network,
    wallet: p.wallet,
    address: p.address,
    pool,
    currency: p.currency || 'usd',
    coin: pool ? undefined : p.coin || coins?.[0],
    coins: p.quantities ? coins : undefined,
    quantities: p.quantities
  })
}
export async function reading (spec, get) {
  const { rule, network, wallet, address, pool, currency, coin, coins, quantities } = spec
  const net = '/onchain/networks/' + network
  let value
  if (wallet) value = (await get('/onchain/wallets/' + wallet + '/balances?networks=' + network)).data.attributes.total_value_usd
  else if (address) value = (await get(net + '/tokens/' + address)).data.attributes.launchpad_details?.graduation_percentage
  else if (pool) value = (await get(net + '/pools/' + pool)).data.attributes.base_token_price_usd
  else if (rule === 'New pool') {
    const list = (await get(net + '/new_pools')).data
    value = Math.max(...list.map(r => Date.parse(r.attributes.pool_created_at)).filter(Number.isFinite))
  } else {
    const quotes = await get('/coins/markets?vs_currency=' + currency + '&ids=' + (coins || [coin]).join(','))
    const byId = id => quotes.find(c => c.id === id)
    if (coins) value = coins.reduce((sum, id, i) => sum + (byId(id)?.current_price ?? NaN) * quantities.split(',')[i], 0)
    else value = rule === 'Volume spike %' ? byId(coin)?.total_volume : byId(coin)?.current_price
  }
  if (value == null || value === '' || !Number.isFinite(+value) || +value < 0) throw new Notice('CoinGecko has no observation for this rule.')
  return { name: (coins?.join(', ') || coin || pool || address || wallet || network) + ' · ' + rule, value: +value }
}
export function crossed (row, value) {
  const { threshold, baseline, current } = row
  const rule = row.pool.startsWith('{') && JSON.parse(row.pool).rule
  if (rule === 'New pool') return value > current
  function triggered (n) {
    switch (rule) {
      case 'Price above': return n >= threshold
      case 'Price below':
      case 'Portfolio below': return n <= threshold
      case 'Graduation': return n >= 100
      case 'Depeg %': return Math.abs(n - 1) >= threshold / 100
      case 'Balance change %': return Math.abs(n - baseline) >= baseline * threshold / 100
      case 'Volume spike %': return n >= baseline * (100 + threshold) / 100
      default: return n <= baseline * (100 - threshold) / 100
    }
  }
  return !triggered(current) && triggered(value)
}
