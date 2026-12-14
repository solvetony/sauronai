import { crossed, reading, ruleKey } from './monitor.js'
import { DatabaseSync } from 'node:sqlite'
import { market, Notice } from './market.js'

export const network = '/onchain/networks/solana'
export const address = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
export function open (file = 'sauron.sqlite') {
  const db = new DatabaseSync(file)
  db.exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS watches(
    id INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT, pool TEXT, name TEXT, threshold REAL,
    baseline REAL, started INTEGER, current REAL, checked INTEGER, due INTEGER,
    lease INTEGER DEFAULT 0, failed INTEGER DEFAULT 0, UNIQUE(owner,pool));
    CREATE TABLE IF NOT EXISTS alerts(watch INTEGER, at INTEGER, value REAL);
    CREATE TABLE IF NOT EXISTS history(id TEXT PRIMARY KEY, owner TEXT, question TEXT, response TEXT, updated INTEGER);
    CREATE INDEX IF NOT EXISTS history_owner ON history(owner,updated);
    CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, context TEXT, expires INTEGER);`)
  return db
}
export function cards (db, owner) {
  return db.prepare('SELECT id,pool,name,threshold,baseline,started,current,checked,failed,due FROM watches WHERE owner=? ORDER BY id DESC').all(owner).map(row => ({
    ...row,
    paused: row.due === 0,
    spec: row.pool.startsWith('{') ? JSON.parse(row.pool) : null,
    change: row.baseline ? (row.current - row.baseline) / row.baseline * 100 : null,
    alerts: db.prepare('SELECT at,value FROM alerts WHERE watch=? ORDER BY at DESC LIMIT 10').all(row.id)
  }))
}
async function sample (pool, get) {
  if (pool.startsWith('{')) return reading(JSON.parse(pool), get)
  if (!address.test(pool)) throw new Notice('Provide a Solana pool address.')
  const { data } = await get(network + '/pools/' + pool)
  const a = data?.attributes
  const value = Number(a?.reserve_in_usd)
  if (a?.address !== pool || typeof a.name !== 'string' || !/^\d+(\.\d+)?$/.test(String(a.reserve_in_usd)) || !Number.isFinite(value)) throw new Notice('No verified USD reserve for this pool.')
  return { name: a.name, value }
}
export async function watchPool (db, owner, pool, threshold, get = market) {
  if (!(threshold > 0 && threshold <= 100)) throw new Notice('Choose a liquidity drop above 0% and up to 100%.')
  if (!address.test(pool)) throw new Notice('Provide a Solana pool address.')
  return create(db, owner, pool, threshold, get)
}
export function watchResult (db, owner, result, rule, threshold, get = market) {
  return create(db, owner, ruleKey(result, rule, threshold), threshold, get)
}
async function create (db, owner, pool, threshold, get) {
  const { name, value } = await sample(pool, get)
  if (!value && (!pool.startsWith('{') || JSON.parse(pool).rule.endsWith('%'))) throw new Notice('Cannot start from zero liquidity.')
  const now = Date.now()
  const result = db.prepare(`INSERT OR IGNORE INTO watches(owner,pool,name,threshold,baseline,started,current,checked,due)
    SELECT ?,?,?,?,?,?,?,?,? WHERE (SELECT count(*) FROM watches WHERE owner=?) < 5 AND (SELECT count(*) FROM watches)<50`).run(owner, pool, name, threshold, value, now, value, now, now + 300000, owner)
  if (!result.changes) throw new Notice('Already watching this pool or watch limit reached. Stop an existing watch first.')
  return result.lastInsertRowid
}
export async function checkWatch (db, owner, id, get = market) {
  const row = db.prepare('SELECT * FROM watches WHERE id=? AND owner=?').get(id, owner)
  if (row?.due === 0) throw new Notice('Resume this watch first.')
  if (!row) throw new Notice('No such watch in this session.')
  const lease = Date.now() + 30000
  if (!db.prepare('UPDATE watches SET lease=? WHERE id=? AND lease<=?').run(lease, id, Date.now()).changes) throw new Notice('Check in progress.')
  try {
    const { value } = await sample(row.pool, get)
    const now = Date.now()
    db.exec('BEGIN IMMEDIATE')
    try {
      const updated = db.prepare('UPDATE watches SET current=?, checked=?,due=?,failed=0,lease=0 WHERE id=? AND lease=?').run(value, now, now + 300000, id, lease)
      if (!updated.changes) throw new Notice('Watch changed during check.')
      if (crossed(row, value)) db.prepare('INSERT INTO alerts VALUES(?,?,?)').run(id, now, value)
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
    return row.baseline ? (value - row.baseline) / row.baseline * 100 : null
  } catch (e) {
    db.prepare('UPDATE watches SET failed=1,due=?,lease=0 WHERE id=? AND lease=?').run(Date.now() + 300000, id, lease)
    throw e
  }
}
export async function tick (db, get = market) {
  db.exec('DELETE FROM sessions WHERE expires<unixepoch(); DELETE FROM history WHERE owner NOT IN (SELECT id FROM sessions); DELETE FROM watches WHERE owner NOT IN (SELECT id FROM sessions); DELETE FROM alerts WHERE watch NOT IN (SELECT id FROM watches)')
  for (const { id, owner } of db.prepare('SELECT id,owner FROM watches WHERE due>0 AND due<=?').all(Date.now())) {
    await checkWatch(db, owner, id, get).catch(() => console.warn('Watch check failed', id))
  }
}
