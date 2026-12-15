# SauronAI

**Your always-on crypto market intelligence agent.**

[![Live](https://img.shields.io/badge/Live-sauronai.solanaindex.top-2346bd?style=flat-square)](https://sauronai.solanaindex.top)
[![Demo](https://img.shields.io/badge/Demo-YouTube-FF0000?style=flat-square)](https://youtu.be/XhUfviS-6Ww)
[![CoinGecko](https://img.shields.io/badge/Data-CoinGecko-8DC63F?style=flat-square)](https://www.coingecko.com/)
[![License](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)

*Click the image to watch the demo on YouTube.*

SauronAI is a conversational market research and autonomous monitoring agent powered by CoinGecko and GeckoTerminal data, with a focus on the Solana ecosystem.

Research tokens, discover liquidity pools, analyze market movements, inspect public wallets and configure persistent market monitoring through a single conversational interface.

Unlike traditional market dashboards, SauronAI continues monitoring configured liquidity pools even after the user closes the application. Its background agent independently retrieves market data, evaluates user-defined conditions and records alerts when significant changes occur.

Every market observation is grounded in actual API data. SauronAI does not require an external LLM provider, wallet connection or access to private keys.

## Features

- **Conversational market research** — explore cryptocurrency prices, historical performance, market trends and on-chain activity using natural-language commands.
- **Autonomous liquidity monitoring** — continuously monitor Solana liquidity pools and detect significant changes in USD liquidity.
- **Persistent market watches** — monitoring continues independently of the browser and survives application restarts.
- **Token intelligence** — discover tokens, inspect metadata, liquidity, trading volume, holder distribution and available market indicators.
- **Wallet intelligence** — explore public wallet balances, trades, transfers and available profit-and-loss data.
- **Historical market analysis** — retrieve historical prices, OHLC and OHLCV data, compare assets and evaluate hypothetical investment performance.
- **Market discovery** — identify trending tokens, newly created pools, market gainers and losers, tokenized assets and emerging market opportunities.
- **MCP-powered data access** — standardized access to market and on-chain intelligence through the Model Context Protocol.
- **Data-grounded results** — deterministic processing of actual market data without fabricated prices, balances or market observations.
- **Read-only by design** — no transaction signing, private keys, wallet custody or unauthorized trading.

## Autonomous market monitoring

SauronAI enables users to delegate recurring market monitoring tasks to a persistent background agent.

A user can discover a Solana liquidity pool and configure a monitoring condition directly through the conversation:

> Trending pools on Solana

> Watch it for a 7.5% drop

The agent establishes a liquidity baseline and independently monitors the selected pool.

When the configured threshold is reached, SauronAI records an alert containing the observed liquidity change and its retrieval timestamp.

The monitoring agent continues operating even when the user is offline or the browser is closed.

Monitoring capabilities include:

- User-defined liquidity drop thresholds.
- Persistent monitoring configuration.
- Automatic market data retrieval.
- Deterministic condition evaluation.
- Alert deduplication.
- Historical alert records.
- Manual status checks.
- Recovery after application restarts.

No additional monitoring service or external notification provider is required.

## How CoinGecko API is used

CoinGecko is the core market intelligence provider behind SauronAI.

The application uses CoinGecko's cryptocurrency market data and GeckoTerminal's on-chain intelligence to support research, monitoring and market analysis.

| Capability | CoinGecko data |
|---|---|
| Market research | Prices, market capitalization, volume and market statistics |
| Historical analysis | Historical prices, OHLC and OHLCV |
| Token discovery | Trending tokens, new listings and market categories |
| Liquidity intelligence | DEX pools, USD reserves, trading volume and pool activity |
| Token intelligence | Token metadata, holder information and available security data |
| Wallet intelligence | Public wallet balances, trades, transfers and P&L |
| Market monitoring | Repeated liquidity observations and threshold evaluation |
| Asset research | Stablecoins, tokenized stocks, commodities and real-world assets |

SauronAI implements a dedicated read-only MCP server using the official Model Context Protocol SDK.

The agent accesses CoinGecko through registered MCP tools and a validated endpoint registry covering approximately 100 API endpoint templates.

Market data is retrieved through server-side HTTPS requests. API credentials remain on the server and are never exposed to the browser.

CoinGecko data directly drives the agent's research results, monitoring decisions and alert generation.

API coverage depends on the configured CoinGecko subscription.

## How Solana is used

Solana is the primary on-chain ecosystem for SauronAI's liquidity monitoring and token discovery capabilities.

Using CoinGecko's on-chain API, SauronAI can:

- Discover trending Solana tokens and liquidity pools.
- Explore recently created Solana pools.
- Resolve tokens by their Solana mint addresses.
- Retrieve token metadata and market information.
- Analyze decentralized exchange liquidity and trading activity.
- Inspect available token holder information.
- Explore public Solana wallet activity.
- Monitor individual Solana liquidity pools.
- Detect significant changes in pool liquidity.

Users can interact with Solana market data using public mint, pool and wallet addresses without connecting a wallet or signing transactions.

SauronAI focuses on market research and autonomous monitoring rather than transaction execution.

## Architecture

SauronAI uses a lightweight architecture that does not require external databases, hosted AI models or dedicated inference infrastructure.

```mermaid
flowchart TD
    A[User] --> B[Conversational Interface]
    B --> C[Agent Engine]
    C --> D[MCP Client]
    D --> E[Read-only MCP Server]
    E --> F[CoinGecko API]
    F --> G[Market and On-chain Data]
    G --> C
    C --> B

    C --> H[(SQLite)]
    I[Background Monitoring Worker] --> H
    I --> E
    I --> J[Condition Evaluation]
    J --> H
    H --> B
```

The application consists of five principal components:

### Conversational interface

A responsive web interface for market research, token discovery, wallet intelligence and monitoring configuration.

### Agent engine

Processes supported natural-language commands, resolves market entities, selects appropriate data operations and evaluates monitoring conditions.

The agent uses deterministic workflows rather than relying on an external LLM to generate market observations.

### MCP data layer

An in-process MCP server provides standardized, read-only access to CoinGecko market and on-chain data.

### Autonomous monitoring worker

A persistent background process independently retrieves market observations, evaluates configured thresholds and records alerts.

### Persistent storage

SQLite stores anonymous sessions, monitoring configurations, observations and alert history.

## Technology stack

| Component | Technology |
|---|---|
| Runtime | Node.js 24+ |
| Language | JavaScript |
| Web framework | Next.js |
| User interface | React |
| Agent protocol | Model Context Protocol |
| Market intelligence | CoinGecko API |
| On-chain intelligence | GeckoTerminal |
| Persistent storage | SQLite |
| Background execution | Node.js worker |
| Validation | Zod |
| Local voice typing | WebSLM Whisper (WebGPU / WASM) |
| Code conventions | StandardJS via neostandard |

## Getting started

### Requirements

- Node.js 24 or newer.
- npm.
- CoinGecko Pro API key with access to the required endpoints.

No OpenAI API key, external AI provider, wallet connection or external database is required.

### Installation

```bash
git clone <repository-url>
cd sauronai
npm ci
```

### Environment configuration

Copy the environment template:

```bash
cp .env.example .env
```

Configure your CoinGecko API key:

```dotenv
COINGECKO_PRO_API_KEY=your_api_key
```

When deploying behind a reverse proxy, configure the application's exact public origin without a trailing slash:

```dotenv
APP_ORIGIN=https://your-domain.com
```

Never commit actual API credentials to the repository.

### Development

Start the web application:

```bash
npm run dev
```

Start the autonomous monitoring worker in a separate terminal:

```bash
npm run worker
```

Open:

http://localhost:3000

The monitoring worker must remain running for autonomous background monitoring.

### Production

A public deployment runs at **[https://sauronai.solanaindex.top](https://sauronai.solanaindex.top)**.


Build and start the application:

```bash
npm run build
npm start
```

Run the monitoring worker as a separate supervised process:

```bash
npm run worker
```

Both processes must share the same persistent working directory with write access to the SQLite database.

Run one web process and one monitoring worker.

## Using SauronAI

Start a conversation using supported market research commands:

```text
Trending pools on Solana

New pools on Solana

Bitcoin ATH

SOL OHLC 30 days

ETH chart 90 days

Gainers and losers

Real world assets

If I invested $100 in SOL on 2024-01-01
```

Explore a Solana token using its public mint address:

```text
So11111111111111111111111111111111111111112
```

Configure autonomous monitoring:

```text
Watch it for a 7.5% drop
```

Inspect an active watch:

```text
Check last watch

Check watch #1
```

Remove a watch:

```text
Stop watch #1
```

Use `Help` to discover additional supported market research operations.

Advanced users can also submit supported CoinGecko endpoint paths directly through the conversation.

### Voice typing

Click the microphone next to **Send** to dictate a query. **Everything runs in the user's browser** — the Node server and API never see audio and never run Whisper.

```text
(show me the Solana price chart for the last seven days and add RSI)
```

| Step | Where it runs |
|---|---|
| Microphone capture | User browser |
| Model download | User browser (memory + OPFS cache) |
| Speech → text (WebSLM Whisper) | User browser (WebGPU or WASM) |
| Static weight files | HTTP download only — no inference on the server |
| Chat / CoinGecko | Only after the user presses **Send** |

Multilingual model; auto language (including English and Russian); transcribe mode (no translation). Text is inserted at the caret for review.

### Model loading in the browser

By default the **user's browser downloads weights from Hugging Face** (webslm caches them in OPFS). The app server does not serve the model.

| Source | When |
| --- | --- |
| **Hugging Face (default)** | `openai/whisper-small` and Parakeet TDT via hub loaders |
| Optional same-origin files | Only with `npm run voice:models` + explicit self-host preference |

Default checkpoint is **`openai/whisper-small`** (multilingual, Q8). If it cannot initialize (memory / GPU), voice is disabled — no silent switch. First run downloads ~967 MB raw weights; webslm keeps a quantized copy in the browser cache.

```bash
# Optional: stage weights on our origin instead of calling Hugging Face
npm run voice:models
```


## Monitoring behavior

The background agent checks for due monitoring tasks every 15 seconds, with a default market sampling interval of five minutes.

Each liquidity watch establishes a fixed baseline when created.

Liquidity change is calculated as:

```text
Change (%) = (Current liquidity - Baseline liquidity)
             / Baseline liquidity × 100
```

When the observed change reaches the configured threshold, an alert is recorded.

Repeated alerts for the same threshold condition are suppressed until the observed liquidity recovers above the threshold.

Monitoring configurations and alerts persist across application restarts.

Open browser sessions refresh their monitoring state every 20 seconds.

USD-denominated liquidity can change because of asset price movements as well as liquidity withdrawals. An observed liquidity decrease does not necessarily indicate that liquidity has been removed from a pool.

Periodic monitoring may also miss short-lived market events between observations.

## Security and privacy

SauronAI follows a read-only security model.

- API credentials remain server-side.
- Market data requests are restricted to registered CoinGecko endpoints.
- The agent does not execute arbitrary user-provided code.
- No private keys or wallet credentials are required.
- No blockchain transactions are signed or submitted.
- No external LLM provider receives user conversations.
- Monitoring configurations are isolated by anonymous browser sessions.
- No external database is required.

Users should never submit private keys, recovery phrases or other sensitive credentials.

## Resource management

To prevent excessive API consumption, SauronAI applies monitoring limits and controlled polling intervals.

Default limits:

| Setting | Value |
|---|---|
| Market sampling interval | 5 minutes |
| Worker scheduling interval | 15 seconds |
| Browser monitoring refresh | 20 seconds |
| Maximum watches per session | 5 |
| Maximum total watches | 50 |
| Anonymous session lifetime | 30 days |

One continuously active watch requires approximately 288 scheduled market data requests per day, excluding initial setup, manual checks and other research operations.

Actual API consumption depends on usage and monitoring activity.

## Testing

Run linting:

```bash
npm run lint
```

Run automated unit tests:

```bash
npm test
```

Run live CoinGecko integration tests:

```bash
npm run test:live
```

Live integration tests require a valid CoinGecko API key and consume API credits.

Verify the production build:

```bash
npm run build
```

The test suite covers market data handling, monitoring conditions, concurrent checks, persistence and recovery after restarts.

## Current limitations

- Conversational requests are processed using supported deterministic language patterns rather than unrestricted LLM reasoning.
- Available market and wallet data depends on CoinGecko API coverage and subscription permissions.
- Monitoring uses periodic market observations rather than continuous blockchain event processing.
- Alerts are available within the application.
- Anonymous session access depends on the browser's session cookie.
- SauronAI does not execute trades or manage user funds.

## Screenshots

### Market Intelligence

![SauronAI market research interface with Solana intelligence, voice typing and autonomous monitoring](screens/01.png)

Explore the Solana ecosystem through natural-language queries, public blockchain addresses and 24 interactive analytical widgets covering token discovery, historical charts, market analysis, portfolios and tokenized assets. The interface also supports private, browser-based voice typing with automatic language detection.

### Autonomous Liquidity Monitoring

![Solana liquidity pool discovery and persistent autonomous monitoring](screens/02.png)

Discover Solana liquidity pools, compare liquidity and trading volume, and delegate monitoring tasks to the autonomous agent with a single click. The agent independently tracks selected pools and detects significant liquidity changes, even when the user is offline.

### Interactive On-Chain Market Analysis

![Interactive Solana liquidity and trading volume analysis powered by CoinGecko](screens/03.png)

Transform on-chain market data into interactive visualizations directly within the conversation. Compare liquidity against trading volume, explore token price movements, filter market data and export analytical results for further research.

### Early-Stage Token and Memecoin Discovery

![Solana and Pump.fun token discovery with liquidity and trading activity analysis](screens/04.png)

Explore emerging Solana markets and Pump.fun liquidity pools. Analyze liquidity, trading volume, price movements and buying activity to identify emerging market trends and potential liquidity risks while autonomous monitoring continues in the background.

## Hackathon

SauronAI is submitted to the Long Tail hackathon organized by CoinGecko and Superteam.

**Track:** AI Agents with CoinGecko Data

The project focuses on data-grounded market research and autonomous monitoring within the Solana ecosystem, using CoinGecko as its core intelligence provider.

https://superteam.fun/earn/listing/long-tail-ai-agents-with-coingecko-data

## Data attribution

Market data provided by [CoinGecko](https://www.coingecko.com/).

On-chain market intelligence provided by [GeckoTerminal](https://www.geckoterminal.com/).

## License

SauronAI is open-source software released under the [MIT License](LICENSE).

CoinGecko and GeckoTerminal logos, market data and associated assets remain subject to their respective owners' terms.