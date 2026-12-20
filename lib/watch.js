import { DatabaseSync } from 'node:sqlite'

export function open (file = 'sauron.sqlite') {
  const db = new DatabaseSync(file)
  db.exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS history(id TEXT PRIMARY KEY, owner TEXT, question TEXT, response TEXT, updated INTEGER);
    CREATE INDEX IF NOT EXISTS history_owner ON history(owner,updated);
    CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, context TEXT, expires INTEGER);`)
  return db
}
