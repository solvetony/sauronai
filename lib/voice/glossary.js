/**
 * Crypto vocabulary correction for Whisper output.
 *
 * Multilingual Whisper base/tiny often mangles brand names and tickers
 * ("Solana" → "selena" / "so lana"). webslm's transcribe API has no
 * initial_prompt / hotwords, so we normalize after decoding.
 */

const CANONICAL = {
  solana: 'Solana',
  ethereum: 'Ethereum',
  bitcoin: 'Bitcoin',
  zcash: 'Zcash',
  coinbase: 'Coinbase',
  coingecko: 'CoinGecko',
  geckoterminal: 'GeckoTerminal',
  jupiter: 'Jupiter',
  raydium: 'Raydium',
  orca: 'Orca',
  uniswap: 'Uniswap',
  pancakeswap: 'PancakeSwap',
  tether: 'Tether',
  usdc: 'USDC',
  usdt: 'USDT',
  binance: 'Binance',
  cardano: 'Cardano',
  polkadot: 'Polkadot',
  avalanche: 'Avalanche',
  polygon: 'Polygon',
  arbitrum: 'Arbitrum',
  optimism: 'Optimism',
  chainlink: 'Chainlink',
  litecoin: 'Litecoin',
  dogecoin: 'Dogecoin',
  bonk: 'BONK',
  pumpfun: 'Pump.fun',
  stablecoin: 'Stablecoin',
  ohlcv: 'OHLCV',
  rsi: 'RSI',
  macd: 'MACD',
  sma: 'SMA',
  ema: 'EMA',
  ath: 'ATH',
  fdv: 'FDV',
  defi: 'DeFi',
  nft: 'NFT',
  nfts: 'NFTs',
  dex: 'DEX',
  cex: 'CEX',
  // From app options / widgets (brands, tickers, technical terms only —
  // avoid rewriting ordinary English such as "hold" or "dip").
  dca: 'DCA',
  bollinger: 'Bollinger',
  usd: 'USD',
  eur: 'EUR',
  gbp: 'GBP',
  sol: 'SOL',
  btc: 'BTC',
  zec: 'ZEC',
  eth: 'ETH',
  jup: 'JUP',
  pnl: 'PnL',
  bsc: 'BNB Chain',
  'bnb chain': 'BNB Chain',
  'polygon pos': 'Polygon'
}

/** Whisper mis-hearings → canonical key (matched case-insensitively). */
const ALIASES = {
  selena: 'solana',
  selina: 'solana',
  salina: 'solana',
  salana: 'solana',
  solano: 'solana',
  solina: 'solana',
  'so lana': 'solana',
  'so-lana': 'solana',
  'the lana': 'solana',
  saulana: 'solana',
  'saul anna': 'solana',
  siolana: 'solana',
  etherium: 'ethereum',
  etherum: 'ethereum',
  thereum: 'ethereum',
  aetherium: 'ethereum',
  'bit coin': 'bitcoin',
  'z cash': 'zcash',
  'z-cash': 'zcash',
  zcach: 'zcash',
  'zee cash': 'zcash',
  zcash: 'zcash',
  bitcon: 'bitcoin',
  'coin gecko': 'coingecko',
  'coin-gecko': 'coingecko',
  'coin geco': 'coingecko',
  'u s d c': 'usdc',
  'usd c': 'usdc',
  'u s d t': 'usdt',
  'ohlc v': 'ohlcv',
  'o h l c v': 'ohlcv',
  'r s i': 'rsi',
  'm a c d': 'macd',
  radiatum: 'raydium',
  jupitar: 'jupiter',
  'market cup': 'market cap',
  'market capital': 'market cap',
  'all time hi': 'ath',
  'all-time hi': 'ath',
  'p and l': 'pnl',
  'p & l': 'pnl',
  bollenger: 'bollinger',
  bolinger: 'bollinger',
  'b n b': 'bsc',
  'bnb chain': 'bsc',
  'binance smart chain': 'bsc',
  'poly gone': 'polygon',
  'poly-gon': 'polygon',
  arbitrum: 'arbitrum',
  arbitum: 'arbitrum',
  'golden cross': 'golden',
  'd c a': 'dca',
  'g b p': 'gbp',
  'e u r': 'eur'
}

function escapeRegExp (s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function formatTerm (key) {
  return CANONICAL[key] || key
}

function applyCase (match, display) {
  if (match.length > 1 && match === match.toUpperCase()) return display.toUpperCase()
  return display
}

/**
 * Rewrite common crypto mis-hearings in Whisper output.
 * Keeps sentence punctuation; brands and tickers get canonical spelling.
 */
export function applyCryptoGlossary (text) {
  if (!text) return ''
  let out = ' ' + String(text).replace(/\s+/g, ' ').trim() + ' '

  const phrases = Object.keys(ALIASES).sort((a, b) => b.length - a.length)
  for (const alias of phrases) {
    const display = formatTerm(ALIASES[alias])
    const re = new RegExp('(?<![a-z0-9])' + escapeRegExp(alias) + '(?![a-z0-9])', 'gi')
    out = out.replace(re, match => applyCase(match, display))
  }

  for (const [key, display] of Object.entries(CANONICAL)) {
    const re = new RegExp('(?<![a-z0-9])' + escapeRegExp(key) + '(?![a-z0-9])', 'gi')
    out = out.replace(re, match => applyCase(match, display))
  }

  return out.trim()
}

export { CANONICAL as CRYPTO_TERMS, ALIASES as CRYPTO_ALIASES }
