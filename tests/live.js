import test from 'node:test'
import assert from 'node:assert/strict'
import { runAgent } from '../lib/agent.js'
import { open, cards, tick } from '../lib/watch.js'

test('CoinGecko Pro through MCP and real worker cycle', async t => {
  const db = open(':memory:')
  t.after(() => db.close())
  db.exec("INSERT INTO sessions VALUES('a',NULL,unixepoch()+300)")
  const ask = text => runAgent(db, 'a', text)
  const mint = 'So11111111111111111111111111111111111111112'
  const result = await ask('Inspect ' + mint)
  assert.equal(result.results[0].fields.Mint, mint)
  assert.ok(result.results[1].pool)
  await ask('Watch it for a 10% drop')
  assert.equal(cards(db, 'a')[0].pool, result.results[1].pool)
  const check = await ask('Check last watch')
  assert.equal(check.sources.length, 1)
  const before = cards(db, 'a')[0].checked
  db.exec('UPDATE watches SET due=0')
  await tick(db)
  assert.ok(cards(db, 'a')[0].checked > before)
  await ask('Stop watch #1')
  assert.equal(cards(db, 'a').length, 0)
  for (const prompt of ['Trending pools on Solana', 'Top 5 NFTs', 'Bitcoin ATH', 'If I invested $100 in SOL on 2024-01-01', '/global']) {
    await t.test(prompt, async () => {
      const answer = await ask(prompt)
      assert.ok(answer.results.length && answer.sources.length)
      if (prompt.includes('invested')) assert.ok(Object.keys(answer.results[0].fields).some(k => k.includes('excluding fees')))
      assert.ok(!JSON.stringify(answer).includes(process.env.COINGECKO_PRO_API_KEY))
    })
  }
})
