/**
 * Multilingual coin-name index from CoinGecko.
 *
 * Uses `/coins/list` (id, symbol, name) plus `/coins/{id}` `localization`
 * titles (ko/ja/zh/…) so recognition in any supported language can resolve
 * to a CoinGecko id. Names are stored normalized; no phrase lists.
 */
import { normalizeText, transliterate } from './coinQuery.js'

const LOCALIZATION_LIMIT = 40

function ensureTable (db) {
  db.exec(`CREATE TABLE IF NOT EXISTS coin_names(
    key TEXT NOT NULL,
    coin_id TEXT NOT NULL,
    PRIMARY KEY(key, coin_id));
    CREATE INDEX IF NOT EXISTS coin_names_id ON coin_names(coin_id);`)
}

function foldKey (key) {
  return normalizeText(key)
    .replace(/й/g, 'и')
    .replace(/ё/g, 'е')
}

function save (db, key, coinId) {
  const k = foldKey(key)
  if (!k || !coinId) return
  try {
    db.prepare('INSERT OR IGNORE INTO coin_names(key, coin_id) VALUES(?,?)').run(k, coinId)
  } catch {}
}

function load (db, key) {
  try {
    return db.prepare('SELECT coin_id FROM coin_names WHERE key=?').all(key).map(r => r.coin_id)
  } catch {
    return []
  }
}

/** Index every localized title, including “Solana (ソラナ)” variants. */
export function indexLocalizedNames (db, coinId, names) {
  ensureTable(db)
  for (const name of names || []) {
    if (!name || typeof name !== 'string') continue
    const parts = name.split(/[（(]/).map(s => s.replace(/[)）].*$/, '').trim())
    for (const part of parts) {
      if (part.length < 2) continue
      save(db, part, coinId)
      const latin = transliterate(part)
      if (latin && latin !== part) save(db, latin, coinId)
    }
  }
}

export async function ensureCoinNameIndex (db, get, options = {}) {
  ensureTable(db)
  const ready = db.prepare('SELECT count(*) AS n FROM coin_names').get().n
  if (ready > 50 && !options.force) return ready

  const list = await get('/coins/list')
  for (const row of list || []) {
    if (!row?.id) continue
    save(db, row.id, row.id)
    if (row.symbol) save(db, row.symbol, row.id)
    if (row.name) {
      save(db, row.name, row.id)
      indexLocalizedNames(db, row.id, [row.name])
    }
  }

  // Enrich popular assets with official localized titles.
  let top = []
  try {
    top = await get('/coins/markets?vs_currency=usd&per_page=' + LOCALIZATION_LIMIT + '&page=1')
  } catch {
    top = []
  }
  const ids = [...new Set([
    ...(top || []).map(c => c.id).filter(Boolean),
    ...(options.seedIds || [])
  ])].slice(0, LOCALIZATION_LIMIT)

  for (const id of ids) {
    try {
      const detail = await get('/coins/' + id + '?localization=true&tickers=false&market_data=false&community_data=false&developer_data=false')
      const loc = detail?.localization
      const titles = Object.values(loc || {}).filter(Boolean)
      if (detail?.name) titles.push(detail.name)
      indexLocalizedNames(db, id, titles)
    } catch {
      // keep going: partial index still helps
    }
  }
  return db.prepare('SELECT count(*) AS n FROM coin_names').get().n
}

/**
 * Resolve a free-text token to CoinGecko ids using the multilingual index.
 * Tries raw, normalized and transliterated forms.
 */
export function lookupCoinIds (db, token) {
  ensureTable(db)
  const candidates = new Set()
  const raw = foldKey(token)
  if (raw) candidates.add(raw)
  const latin = transliterate(token)
  if (latin) candidates.add(latin)
  if (latin) candidates.add(latin.replace(/y/g, 'i'))
  const ids = []
  for (const key of candidates) {
    for (const id of load(db, key)) {
      if (!ids.includes(id)) ids.push(id)
    }
  }
  return ids
}

export async function resolveCoinName (db, get, token) {
  const norm = normalizeText(token)
  const hits = lookupCoinIds(db, token)
  if (hits.length === 1) return hits[0]
  if (hits.length > 1) {
    const exact = hits.find(id => id === norm) || hits.find(id => normalizeText(id) === norm)
    return exact || hits[0]
  }
  try {
    const data = await get('/search?query=' + encodeURIComponent(token))
    const coins = data?.coins || []
    const hit = coins.find(c =>
      normalizeText(c.id) === norm ||
      normalizeText(c.name || '') === norm ||
      normalizeText(c.symbol || '') === norm
    ) || (coins.length === 1 ? coins[0] : null)
    if (hit?.id) {
      indexLocalizedNames(db, hit.id, [hit.name, hit.symbol].filter(Boolean))
      return hit.id
    }
  } catch {}
  return null
}
