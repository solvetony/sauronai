import test from 'node:test'
import assert from 'node:assert/strict'
import { coinHints, normalizeText, tokenizeWords, transliterate, tokenKey } from '../lib/coinQuery.js'

const aliases = new Map(Object.entries({ btc: 'bitcoin', sol: 'solana', eth: 'ethereum', doge: 'dogecoin' }))

test('tokenizes Latin and Cyrillic words', () => {
  assert.deepEqual(tokenizeWords('Solana price 7 days'), ['solana', 'price', '7', 'days'])
  assert.deepEqual(tokenizeWords('Цена Солана'), ['цена', 'солана'])
  assert.deepEqual(tokenizeWords('preço do bitcoin'), ['preço', 'do', 'bitcoin'])
})

test('transliterates Cyrillic without phrase lists', () => {
  assert.equal(transliterate('солана'), 'solana')
  assert.equal(transliterate('биткоин'), 'bitkoin')
  assert.equal(transliterate('Solana'), '')
  assert.equal(tokenKey('Солана'), 'solana')
  assert.equal(normalizeText('  Solana   PRICE '), 'solana price')
})

test('coinHints finds Solana from English and Russian phrasing', () => {
  const en = coinHints('Solana price', aliases)
  assert.equal(en[0], 'solana')
  const ru = coinHints('Цена Солана', aliases)
  assert.ok(ru.includes('solana'), 'expected solana in ' + JSON.stringify(ru))
  assert.equal(ru[0], 'solana')
  // Ticker still works
  assert.equal(coinHints('SOL chart', aliases)[0], 'solana')
})
