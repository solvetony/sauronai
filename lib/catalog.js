export default [
  {
    name: 'Uniswap prices',
    path: 'algorithmic-trading-python-execute-trades',
    tutorial: 'https://www.coingecko.com/learn/algorithmic-trading-python-execute-trades',
    reason: 'Execution depends on Web3 RPC and Uniswap transactions. Pool research is covered by DEX aggregation.'
  },
  {
    name: 'Anthropic pre-IPO',
    path: 'anthropic-pre-ipo-data-api-guide',
    tutorial: 'https://www.coingecko.com/learn/anthropic-pre-ipo-data-api-guide',
    id: 'preipo',
    executor: 'rwa',
    category: 'Tokenized',
    minimum: 'Demo',
    description: 'Compare Anthropic wrappers, issuer and price history',
    defaults: {
      asset: 'anthropic-pre-ipo',
      days: 30
    },
    omission: 'Remove exchange comparison and external feeds'
  },
  {
    name: 'Arc token lookup',
    path: 'arc-chain-price-market-data-api-guide',
    tutorial: null,
    id: 'arc',
    executor: 'token',
    category: 'Discovery',
    minimum: 'Demo',
    description: 'Look up an Arc contract and its trading pools',
    defaults: {
      network: 'arc',
      address: '0x171a4217b86a807a64eb94757db6849fb4bdbaa0'
    }
  },
  {
    name: 'Strategy backtesting',
    path: 'backtesting-crypto-trading-strategies-python',
    tutorial: 'https://www.coingecko.com/learn/backtesting-crypto-trading-strategies-python',
    reason: 'Strategy fills are modeled locally; no live order book or exchange data.'
  },
  {
    name: 'Prediction markets',
    path: 'build-a-crypto-prediction-market-app',
    tutorial: 'https://www.coingecko.com/learn/build-a-crypto-prediction-market-app',
    reason: 'The Svelte demo uses local sample odds. CoinGecko does not supply these event outcomes.'
  },
  {
    name: 'Solana Agent Kit',
    path: 'build-ai-agent-using-solana-agent-kit',
    tutorial: 'https://www.coingecko.com/learn/build-ai-agent-using-solana-agent-kit',
    reason: 'Solana Agent Kit needs an LLM and Solana execution.'
  },
  {
    name: 'AI trading signals',
    path: 'build-ai-crypto-trading-bot',
    tutorial: 'https://www.coingecko.com/learn/build-ai-crypto-trading-bot',
    reason: 'The strategy delegates trading decisions to an external model. See Trading indicators for deterministic signals.'
  },
  {
    name: 'Portfolio P&L',
    path: 'build-crypto-ai-assistant-track-profit-loss',
    tutorial: 'https://www.coingecko.com/learn/build-crypto-ai-assistant-track-profit-loss',
    id: 'profit',
    executor: 'portfolio',
    category: 'Portfolios',
    minimum: 'Demo',
    description: 'Compare current holdings with their entry costs',
    defaults: {
      costs: '100,50000,2000'
    },
    omission: 'Manual entry replaces OpenAI extraction'
  },
  {
    name: 'Dollar-cost averaging',
    path: 'build-crypto-dollar-cost-averaging-dca-bot-in-python',
    tutorial: 'https://www.coingecko.com/learn/build-crypto-dollar-cost-averaging-dca-bot-in-python',
    reason: 'DCA fills are modeled locally; no live order book or exchange data.'
  },
  {
    name: 'Token search',
    path: 'build-crypto-token-search-engine',
    tutorial: 'https://www.coingecko.com/learn/build-crypto-token-search-engine',
    id: 'search',
    executor: 'search',
    category: 'Discovery',
    minimum: 'Demo',
    description: 'Find listed coins and on-chain pools by name',
    defaults: {
      query: 'bonk',
      network: 'solana'
    }
  },
  {
    name: 'Wallet balances',
    path: 'build-crypto-wallet-python',
    tutorial: 'https://www.coingecko.com/learn/build-crypto-wallet-python',
    reason: 'Requires a public wallet address before any balances can load.'
  },
  {
    name: 'Copy trading',
    path: 'build-high-frequency-crypto-copy-trading-bot',
    tutorial: 'https://www.coingecko.com/learn/build-high-frequency-crypto-copy-trading-bot',
    reason: 'Live copy execution and trustworthy replication fills require exchange or blockchain connectivity.'
  },
  {
    name: 'Token checks',
    path: 'build-honeypot-checker',
    tutorial: 'https://www.coingecko.com/learn/build-honeypot-checker',
    id: 'checks',
    executor: 'token',
    category: 'Discovery',
    minimum: 'Demo',
    description: 'Inspect liquidity, sell activity and holder concentration',
    defaults: {
      network: 'solana',
      address: 'So11111111111111111111111111111111111111112'
    },
    omission: 'Evidence only, no contract safety verdict'
  },
  {
    name: 'News signals',
    path: 'build-news-based-ai-crypto-trading-bot',
    tutorial: 'https://www.coingecko.com/learn/build-news-based-crypto-trading-bot',
    id: 'news',
    executor: 'news',
    category: 'Markets',
    minimum: 'Analyst',
    description: 'Read recent headlines alongside coin moves',
    defaults: {
      coin: 'solana',
      page: 1
    },
    omission: 'No LLM sentiment or orders'
  },
  {
    name: 'Memecoin scanner',
    path: 'coingecko-grokbot-memecoin-scanner',
    tutorial: null,
    id: 'memes',
    executor: 'pools',
    category: 'Discovery',
    minimum: 'Demo',
    description: 'Rank trending pools by flow and depth',
    defaults: {
      network: 'solana',
      minimum: 10000,
      page: 1
    },
    omission: 'No Grok, social or Telegram data'
  },
  {
    name: 'JEV',
    path: 'coingecko-jev',
    tutorial: null,
    reason: 'Jev verdicts and wallet labels require TypeSafe AI.'
  },
  {
    name: 'Backtesting',
    path: 'crypto-backtesting-python',
    tutorial: 'https://www.coingecko.com/learn/crypto-backtesting-python',
    reason: 'Dip-entry fills are modeled locally; no live order book or exchange data.'
  },
  {
    name: 'GOAT SDK',
    path: 'crypto-data-goatsdk',
    tutorial: 'https://www.coingecko.com/learn/crypto-data-goatsdk',
    reason: 'GOAT SDK needs external wallet tools and agent execution.'
  },
  {
    name: 'Paper trading',
    path: 'crypto-paper-trading-bot-python',
    tutorial: 'https://www.coingecko.com/learn/crypto-paper-trading-bot-python',
    reason: 'Paper fills are modeled locally; no live exchange connectivity.'
  },
  {
    name: 'Portfolio dashboard',
    path: 'crypto-portfolio-dashboard-python',
    tutorial: 'https://www.coingecko.com/learn/crypto-portfolio-dashboard-python',
    id: 'portfolio',
    executor: 'portfolio',
    category: 'Portfolios',
    minimum: 'Demo',
    description: 'Compare fixed holdings, weights and price performance',
    defaults: {
      days: 30
    }
  },
  {
    name: 'Price tracker',
    path: 'crypto-price-tracker-react',
    tutorial: 'https://www.coingecko.com/learn/crypto-price-tracker-react',
    id: 'tracker',
    executor: 'market',
    category: 'Markets',
    minimum: 'Demo',
    description: 'Track prices, daily change and market capitalization',
    defaults: {
      coins: 'solana,bitcoin,ethereum',
      currency: 'usd',
      days: 7
    }
  },
  {
    name: 'Gainers and losers',
    path: 'crypto-top-gainers-losers-python-bot',
    tutorial: 'https://www.coingecko.com/learn/crypto-top-gainers-losers-python-bot',
    id: 'movers',
    executor: 'movers',
    category: 'Markets',
    minimum: 'Analyst',
    description: 'Rank gainers and losers by percentage move',
    defaults: {
      duration: '24h'
    }
  },
  {
    name: 'Trading indicators',
    path: 'crypto-trading-signals-tradingview-indicators',
    tutorial: 'https://www.coingecko.com/learn/crypto-trading-signals-tradingview-indicators',
    id: 'indicators',
    executor: 'candles',
    category: 'Charts',
    minimum: 'Demo',
    description: 'Study momentum and moving averages',
    defaults: {
      indicator: 'MACD'
    },
    omission: 'Local indicators replace TradingView and OS notifications'
  },
  {
    name: 'OHLCV download',
    path: 'download-crypto-ohlcv-data',
    tutorial: 'https://www.coingecko.com/learn/download-crypto-ohlcv-data',
    id: 'download',
    executor: 'candles',
    category: 'Charts',
    minimum: 'Demo',
    description: 'Preview and export DEX pool candles with volume',
    defaults: {
      mode: 'Pool',
      pool: 'Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE',
      timeframe: 'hour'
    }
  },
  {
    name: 'Bonding curves',
    path: 'get-bonding-curve-data-from-memecoin-launchpads-using-python',
    tutorial: 'https://www.coingecko.com/learn/get-bonding-curve-data-from-memecoin-launchpads-using-python',
    reason: 'Requires a token address before bonding-curve data can load.'
  },
  {
    name: 'Long-tail builder kit',
    path: 'hackathon-kits',
    tutorial: null,
    reason: 'Directory-only listing with no market or on-chain series.'
  },
  {
    name: 'Solana launches',
    path: 'how-to-build-a-solana-sniper-bot-in-python',
    tutorial: 'https://www.coingecko.com/learn/how-to-build-a-solana-sniper-bot-in-python',
    id: 'launches',
    executor: 'pools',
    category: 'Discovery',
    minimum: 'Demo',
    description: 'Review new Solana pools with a liquidity floor',
    defaults: {
      network: 'solana',
      page: 1,
      minimum: 1000
    },
    omission: 'No sniper trades'
  },
  {
    name: 'DEX aggregation',
    path: 'how-to-build-dex-aggregator',
    tutorial: 'https://www.coingecko.com/learn/how-to-build-dex-aggregator',
    id: 'dex',
    executor: 'pools',
    category: 'Discovery',
    minimum: 'Demo',
    description: 'Compare spot quotes for a base token across pools',
    defaults: {
      network: 'solana',
      address: 'So11111111111111111111111111111111111111112',
      amount: 1,
      page: 1
    },
    omission: 'Indicative rates only, no routing or swaps'
  },
  {
    name: 'Pump.fun launches',
    path: 'how-to-build-pump-fun-sniper-bot-in-python',
    tutorial: 'https://www.coingecko.com/learn/how-to-build-pump-fun-sniper-bot-in-python',
    id: 'pump',
    executor: 'pools',
    category: 'Discovery',
    minimum: 'Demo',
    description: 'Examine Pump.fun pools and graduation progress',
    defaults: {
      network: 'solana',
      page: 1
    },
    omission: 'No automated purchases'
  },
  {
    name: 'Logos and metadata',
    path: 'how-to-fetch-crypto-logos-and-metadata-with-python',
    tutorial: 'https://www.coingecko.com/learn/how-to-fetch-crypto-logos-and-metadata-with-python',
    id: 'profile',
    executor: 'profile',
    category: 'Discovery',
    minimum: 'Demo',
    description: 'Explore coin identity, platform contracts and logos',
    defaults: {
      coin: 'solana'
    }
  },
  {
    name: 'Price alerts',
    path: 'how-to-get-real-time-crypto-updates-via-webhook',
    tutorial: 'https://www.coingecko.com/learn/how-to-get-real-time-crypto-updates-via-webhook',
    id: 'alerts',
    executor: 'market',
    category: 'Markets',
    minimum: 'Demo',
    description: 'Set persistent thresholds against a price chart',
    defaults: {
      coins: 'solana',
      days: 7
    },
    omission: 'Internal alerts replace webhook delivery'
  },
  {
    name: 'New tokens',
    path: 'how-to-track-new-tokens-onchain',
    tutorial: null,
    id: 'new',
    executor: 'pools',
    category: 'Discovery',
    minimum: 'Demo',
    description: 'Explore the latest pools on a selected network',
    defaults: {
      network: 'solana',
      page: 1,
      minimum: 0
    }
  },
  {
    name: 'Candlesticks',
    path: 'ohlcv-candlestick-chart-python-streamlit',
    tutorial: 'https://www.coingecko.com/learn/ohlcv-candlestick-chart-python-streamlit',
    id: 'candles',
    executor: 'candles',
    category: 'Charts',
    minimum: 'Demo',
    description: 'Zoom through aggregate OHLC or DEX OHLCV',
    defaults: {
      indicator: 'SMA'
    }
  },
  {
    name: 'OpenClaw',
    path: 'openclaw-crypto-trading-bot',
    tutorial: 'https://www.coingecko.com/learn/openclaw-crypto-trading-bot',
    reason: 'OpenClaw requires an external agent runtime and model.'
  },
  {
    name: 'Trading automation',
    path: 'python-trading-bot-automate-trades',
    tutorial: 'https://www.coingecko.com/learn/python-trading-bot-automate-trades',
    reason: 'Moving-average fills are modeled locally; no live exchange connectivity.'
  },
  {
    name: 'Stablecoin depegs',
    path: 'stablecoin-depeg-risk-detection',
    tutorial: 'https://www.coingecko.com/learn/stablecoin-depeg-risk-detection',
    id: 'peg',
    executor: 'market',
    category: 'Markets',
    minimum: 'Demo',
    description: 'Measure deviation from one US dollar',
    defaults: {
      coins: 'tether,usd-coin,dai',
      days: 30,
      threshold: 1
    }
  },
  {
    name: 'Streaming prices',
    path: 'stream-real-time-crypto-prices-python',
    tutorial: 'https://www.coingecko.com/learn/stream-real-time-crypto-prices-python',
    id: 'stream',
    executor: 'market',
    category: 'Markets',
    minimum: 'Demo',
    description: 'Follow the latest quotes as they update',
    defaults: {
      coins: 'solana,bitcoin',
      days: 1
    }
  },
  {
    name: 'Tokenized assets',
    path: 'tokenized-rwa-data-api-guide',
    tutorial: 'https://www.coingecko.com/learn/tokenized-rwa-data-api-guide',
    id: 'rwa',
    executor: 'rwa',
    category: 'Tokenized',
    minimum: 'Demo',
    description: 'Screen tokenized assets by type and inspect issuers',
    defaults: {
      category: 'commodity',
      asset: 'gold',
      days: 30,
      page: 1
    }
  },
  {
    name: 'Wallet activity',
    path: 'track-crypto-wallet-transactions-balances-pnl',
    tutorial: 'https://www.coingecko.com/learn/track-crypto-wallet-transactions-balances-pnl',
    reason: 'Requires a public wallet address before any activity can load.'
  },
  {
    name: 'Tokenized stocks',
    path: 'track-tokenized-stocks-rwa-data',
    tutorial: 'https://www.coingecko.com/learn/track-tokenized-stocks-rwa-data',
    id: 'stocks',
    executor: 'stocks',
    category: 'Tokenized',
    minimum: 'Demo',
    description: 'Compare tokenized stock markets and volume',
    defaults: {
      category: 'xstocks-ecosystem',
      page: 1,
      days: 7
    }
  },
  {
    name: 'Weekend gold',
    path: 'track-weekend-gold-price-tokenized-commodities',
    tutorial: 'https://www.coingecko.com/learn/track-weekend-gold-price-tokenized-commodities',
    id: 'gold',
    executor: 'market',
    category: 'Tokenized',
    minimum: 'Demo',
    description: 'Compare tokenized gold returns across UTC weekends',
    defaults: {
      coins: 'pax-gold,tether-gold',
      days: 30
    }
  },
  {
    name: 'x402 pricing',
    path: 'x402-pay-per-use-crypto-api',
    tutorial: 'https://www.coingecko.com/learn/x402-pay-per-use-crypto-api',
    reason: 'This widget requires x402 settlement and a funded signing wallet.'
  }
]
