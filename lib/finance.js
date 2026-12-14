const mean = values => values.reduce((s, n) => s + n, 0) / values.length
export const percent = (value, base) => base > 0 && Number.isFinite(value) ? (value / base - 1) * 100 : null
export const sma = (values, n) => values.map((_, i) => i + 1 < n ? null : mean(values.slice(i + 1 - n, i + 1)))
function ema (values, n, alpha = 2 / (n + 1)) {
  let previous
  return values.map((v, i) => {
    if (i < n - 1) return null
    previous = previous == null ? mean(values.slice(0, n)) : alpha * v + (1 - alpha) * previous
    return previous
  })
}
export function indicators (values, name, period) {
  if (name === 'None') return {}
  if (name === 'EMA') return { EMA: ema(values, period) }
  if (name === 'RSI') {
    const diff = values.slice(1).map((v, i) => v - values[i])
    const up = ema(diff.map(v => Math.max(v, 0)), period, 1 / period)
    const down = ema(diff.map(v => Math.max(-v, 0)), period, 1 / period)
    return { RSI: [null, ...up.map((v, i) => v == null ? null : v + down[i] ? 100 * v / (v + down[i]) : 50)] }
  }
  if (name === 'MACD') {
    const slow = ema(values, 26)
    const macd = ema(values, 12).map((v, i) => slow[i] == null ? null : v - slow[i])
    const signal = ema(macd.slice(25), 9)
    return { MACD: macd, Signal: macd.map((_, i) => signal[i - 25] ?? null) }
  }
  const avg = sma(values, period)
  if (name === 'Bollinger') {
    const spread = avg.map((m, i) => m == null ? null : 2 * Math.sqrt(mean(values.slice(i + 1 - period, i + 1).map(v => (v - m) ** 2))))
    const band = sign => avg.map((m, i) => m == null ? null : m + sign * spread[i])
    return { SMA: avg, Upper: band(1), Lower: band(-1) }
  }
  return { SMA: avg }
}

export function simulate (points, p) {
  const prices = points.map(x => x[1])
  const { strategy, capital, fee, slippage } = p
  const fast = sma(prices, strategy === 'Golden' ? 50 : p.fast)
  const slow = sma(prices, strategy === 'Golden' ? 200 : p.slow)
  const { RSI, MACD, Signal } = indicators(prices, strategy, 14)
  const trades = []
  let cash = capital
  let units = 0
  let basis = 0
  let peak = capital
  let drawdown = 0
  let realized = 0
  let wins = 0
  let exits = 0
  let costs = 0
  const curve = points.map(([time, price], i) => {
    const j = i - 1
    const prev = prices[j]
    let order = 0
    if (j >= 0) {
      const move = percent(prev, basis / units)
      if (strategy === 'DCA') order = j % p.every === 0 ? Math.min(cash, p.installment) : 0
      else if (strategy === 'Hold') order = j === 0 ? cash : 0
      else if (strategy === 'Rebalance') order = j % p.every === 0 ? (cash + units * prev) * p.weight / 100 - units * prev : 0
      else if (units && ((p.stop && move <= -p.stop) || (p.take && move >= p.take))) order = -units * prev
      else if (strategy === 'Dip') {
        if (j && percent(prev, prices[j - 1]) <= -p.dip) order = cash * 0.1
      } else if (strategy === 'RSI') {
        if (RSI[j] != null) order = RSI[j] < 30 ? cash : RSI[j] > 70 ? -units * prev : 0
      } else {
        const [a, b] = strategy === 'MACD' ? [MACD, Signal] : [fast, slow]
        if (b[j - 1] != null) {
          if (a[j] > b[j] && a[j - 1] <= b[j - 1]) order = cash
          if (a[j] < b[j] && a[j - 1] >= b[j - 1]) order = -units * prev
        }
      }
    }
    if (Math.abs(order) > 1e-8) {
      const buy = order > 0
      const fill = price * (1 + (buy ? 1 : -1) * slippage / 100)
      const quantity = buy ? Math.min(order, cash) / (fill * (1 + fee / 100)) : Math.min(units, -order / prev)
      const commission = quantity * fill * fee / 100
      const value = quantity * fill * (buy ? 1 : -1) + commission
      if (buy) basis += value
      else {
        const sold = basis * quantity / units
        const profit = -value - sold
        realized += profit
        basis -= sold
        exits++
        if (profit > 0) wins++
      }
      cash -= value
      units += buy ? quantity : -quantity
      costs += commission + quantity * Math.abs(fill - price)
      trades.push({ time, Side: buy ? 'Buy' : 'Sell', Quantity: quantity, Fill: fill, Fee: commission })
    }
    const Equity = cash + units * price
    peak = Math.max(peak, Equity)
    const Drawdown = percent(Equity, peak)
    drawdown = Math.min(drawdown, Drawdown)
    return { time, Price: price, Equity, Hold: i ? capital * price / prices[1] : capital, 'Drawdown %': Drawdown }
  })
  const final = curve.at(-1).Equity
  return {
    curve,
    trades,
    stats: { Capital: capital, Final: final, 'Return %': percent(final, capital), 'Max drawdown %': drawdown, Realized: realized, Unrealized: units * prices.at(-1) - basis, Trades: trades.length, 'Win %': exits ? wins * 100 / exits : null, 'Fees + slippage': costs }
  }
}
