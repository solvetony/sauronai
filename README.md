# SauronAI · Buy with Zcash (Overpay)

**Your personal buyer — shop and pay with Zcash.**

[![Live](https://img.shields.io/badge/Live-overpay.hda.me-2346bd?style=flat-square)](https://overpay.hda.me)
[![Overpay](https://img.shields.io/badge/Powered%20by-Overpay-1a1a2e?style=flat-square)](https://overpay.com)
[![License](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)

Chat product that finds items and **buys them on Amazon with Zcash** (via [Overpay](https://overpay.com)), and links into the Overpay Shop. Built for the [Open for Business](https://buildz.cash/challenge/overpay) challenge.

## 1. Team
- Name: Eugene
- Role: Solo Founder

## 2. Project Description

**What problem does your project solve?**  
Paying for everyday online shopping without a bank card: you paste an Amazon link (or search), see one **delivered price** (item + shipping + tax + fee), and pay from **Zcash-funded Overpay credits**. Order status stays in the chat.

**Who is it for?**  
Zcash users and anyone who wants a simple, auditable way to spend ZEC on real goods.

**How does it work?**  
1. `search <query>` — Amazon product cards (Overpay Amazon Search when available) + Overpay catalog / Shop links.  
2. `buy <amazon-url|ASIN>` — Overpay quotes a **final delivered price**.  
3. You enter a **US address** and explicitly **Accept & pay** (merchant credits).  
4. Track `orders`, check `credits`, optional `ai <prompt>` (Overpay AI Inference).  

## 3. Zcash Integration

**How does your project use or contribute to Zcash?**  
Users load **Overpay merchant credits with ZEC**. Every purchase and AI call is paid from those credits (`POST /api/v1/merchant_credits/core/redeem`). No cards or banks in the loop.

**Which Zcash tools, libraries or protocols does it use?**  
- **Overpay REST API** (Zcash payment rail: credits load, redeem, orders)  
- ZEC → credits on [overpay.com/credits/load](https://overpay.com/credits/load) (or the account’s standing Zcash address)

**What information remains private?**  
- `OVERPAY_API_KEY` stays **server-side** only.  
- Shipping address is sent **only to Overpay checkout** and not stored in our database after accept.  
- Chat history keeps order ids/status, not addresses.  
- No seed phrases, wallet keys, or card numbers are requested. Voice audio never leaves the browser.

**Who can access this information?**  
The user (their session), our app server (in memory / API), and Overpay (payment + fulfillment). No ad/analytics third parties.

## 4. Installation

**Prerequisites**
- Node.js 24+
- **pnpm** (see below)
- Overpay account + credits (ZEC) and a **Developer API key** ([overpay.com/account/api_keys](https://overpay.com/account/api_keys))

**Install pnpm (once, globally)**

```bash
# npm
npm install -g pnpm

# or corepack (ships with Node)
corepack enable pnpm

# Homebrew (macOS/Linux)
brew install pnpm
```

Check: `pnpm --version` (this repo is tested with **pnpm 12**).

**Install this project**

```bash
git clone <repository-url>
cd sauronai
pnpm i
cp .env.example .env
# set OVERPAY_API_KEY=… in .env
```

`pnpm i` installs from `pnpm-lock.yaml` and runs approved build scripts (`esbuild`, `protobufjs` in `pnpm-workspace.yaml`).

## Localization

UI languages: **English (default)**, **Қазақша (kk)**, **Русский (ru)**

## 5. Running the Project

**Configuration**
| Variable | Purpose |
|---|---|
| `OVERPAY_API_KEY` | Overpay Bearer token (required) |
| `APP_ORIGIN` | Public origin if behind a proxy |

**Commands**
```bash
pnpm dev          # development
pnpm build && pnpm start   # production
pnpm test             # unit tests
pnpm lint
```

## 6. Testing

**Steps**
```bash
pnpm test
pnpm lint
pnpm build
```

Manual (needs credits):
1. Open the app → `help`  
2. `search wireless mouse` → product / shop cards  
3. `buy <ASIN>` → wait for **delivered quote** → fill US address → **Accept & pay**  
4. `orders` and `credits`  
5. Optional: `ai Write a haiku` (metered AI)  

**Expected results**  
Quote shows one final USD price; after pay, order status advances (`placed` → `shipping` → `delivered`). Decline/expiry errors are clear and charge nothing.

## 7. Project Limitations

**Incomplete features**
- US shipping addresses only; no gift/prepaid cards  
- Overpay Shop checkout is a **human click** on overpay.com (no auto-pay for carts)  
- Amazon search costs $0.03/search and can be unavailable (catalog fallback)  

**Known issues**
- Quote wait is async (seconds to a minute); long ASIN waits may time out  
- Requires Overpay credits; `insufficient_credits` must be topped up in ZEC  
- Language commands are English-first (voice dictation helps)  
- AI is metered per token (Overpay), not unlimited

## License

SauronAI is open-source software released under the [MIT License](LICENSE).

Overpay, Amazon, and third-party product names and marks remain subject to their respective owners’ terms.
