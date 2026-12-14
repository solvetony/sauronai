import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import {
  ensureCoinNameIndex,
  indexLocalizedNames,
  lookupCoinIds,
  resolveCoinName
} from '../lib/coinNames.js'

function mockGet () {
  const calls = []
  const get = async (path) => {
    calls.push(path)
    if (path === '/coins/list') {
      return [
        { id: 'solana', symbol: 'sol', name: 'Solana' },
        { id: 'bitcoin', symbol: 'btc', name: 'Bitcoin' }
      ]
    }
    if (path.startsWith('/coins/markets')) return [{ id: 'solana' }, { id: 'bitcoin' }]
    if (path.startsWith('/coins/solana')) {
      return {
        name: 'Solana',
        localization: {
          en: 'Solana',
          ru: 'Solana',
          ko: '솔라나',
          ja: 'Solana (ソラナ)',
          zh: ''
        }
      }
    }
    if (path.startsWith('/coins/bitcoin')) {
      return { name: 'Bitcoin', localization: { en: 'Bitcoin', ru: 'Биткойн', ja: 'ビットコイン' } }
    }
    if (path.startsWith('/search?query=')) {
      return { coins: [] }
    }
    return {}
  }
  return { get, calls }
}

test('indexes CoinGecko localized titles for recognition languages', async () => {
  const db = new DatabaseSync(':memory:')
  const { get } = mockGet()
  await ensureCoinNameIndex(db, get)
  assert.deepEqual(lookupCoinIds(db, 'solana'), ['solana'])
  assert.deepEqual(lookupCoinIds(db, '솔라나'), ['solana'])
  assert.deepEqual(lookupCoinIds(db, 'ソラナ'), ['solana'])
  assert.deepEqual(lookupCoinIds(db, 'Биткойн'), ['bitcoin'])
  assert.deepEqual(lookupCoinIds(db, 'биткоин'), ['bitcoin'])
  db.close()
})

test('resolveCoinName uses index then search', async () => {
  const db = new DatabaseSync(':memory:')
  const { get } = mockGet()
  indexLocalizedNames(db, 'ethereum', ['Ethereum', 'イーサリアム'])
  assert.equal(await resolveCoinName(db, get, 'イーサリアム'), 'ethereum')
  assert.equal(await resolveCoinName(db, get, 'ethereum'), 'ethereum')
  db.close()
})

test('parenthetical titles are indexed separately', () => {
  const db = new DatabaseSync(':memory:')
  indexLocalizedNames(db, 'solana', ['Solana (ソラナ)'])
  assert.deepEqual(lookupCoinIds(db, 'solana'), ['solana'])
  assert.deepEqual(lookupCoinIds(db, 'ソラナ'), ['solana'])
  db.close()
})
