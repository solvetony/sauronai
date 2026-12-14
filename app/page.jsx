'use client'

import { useEffect, useRef, useState } from 'react'
import { useAgent } from './hooks/useAgent'
import { useVoiceInput } from './hooks/useVoiceInput'
import widgets, { options, networkLabel } from './widgets'
import Dashboard from './result'
import VoiceInput, { VoicePanel } from './components/voice/VoiceInput'

const groups = {
  Solana: ['Trending pools on Solana', 'New pools on Solana', 'Top pools on Solana', 'SOL price', 'Inspect BONK', 'SOL chart 7 days', 'SOL OHLC 30 days', 'If I invested $100 in SOL on 2024-01-01'],
  'Solana addresses': ['Inspect [mint]', 'Pool [pool]', 'Top holders [mint]', 'Top traders [mint]', 'Liquidity events [pool]', 'Pool trades [pool]', 'Token trades [mint]', 'Transfers [wallet]', 'Wallet trades [wallet]', 'Balances [wallet]', 'PnL [wallet]'],
  Markets: ['Top coins', 'Trending coins', 'Bitcoin ATH', 'Top 5 NFTs', 'Gainers and losers', 'New listings', 'Categories', 'DeFi', 'Global', 'Funding rates', 'Exchange rates', 'Exchanges', 'Treasuries', 'Real world assets', 'News', 'Bitcoin history 2024-01-01'],
  Tools: ['Watch [pool] for a 10% drop', 'List watches', 'Check last watch', 'Stop watch #[number]', 'Help']
}
const solanaGroups = ['Solana', 'Solana addresses']
const otherGroups = ['Markets', 'Tools']
const solanaHint = /solana|pump\.?fun|memecoin|launch|dex|pool|mint|on-chain|onchain|bonding/i
const categoryRank = { Discovery: 0, Charts: 1, Markets: 2, Portfolios: 3, Tokenized: 4, Wallets: 5, Tools: 6, Strategies: 7 }
const categories = [...new Set(widgets.map(w => w.category))].sort((a, b) => (categoryRank[a] ?? 9) - (categoryRank[b] ?? 9))
const sortedWidgets = [...widgets].sort((a, b) => {
  const sa = solanaHint.test(a.name + ' ' + a.description + ' ' + JSON.stringify(a.defaults)) ? 0 : 1
  const sb = solanaHint.test(b.name + ' ' + b.description + ' ' + JSON.stringify(b.defaults)) ? 0 : 1
  return sa - sb || (categoryRank[a.category] ?? 9) - (categoryRank[b.category] ?? 9) || a.name.localeCompare(b.name)
})

function Credit ({ chain = false }) {
  return (
    <a className='credit' href={chain ? 'https://www.geckoterminal.com/' : 'https://www.coingecko.com/'} target='_blank' rel='noreferrer'>
      {chain
        ? <>On-chain data powered by <img src='/GT.svg' alt='GeckoTerminal' height='21' /></>
        : <img src='/coingecko-credit.png' alt='Data powered by Coingecko' width='225' />}
    </a>
  )
}
const time = at => new Date(at).toLocaleString()
const usd = n => n == null || Number.isNaN(Number(n)) ? 'Unavailable' : Number(n).toLocaleString('en-US', { style: 'currency', currency: 'USD' })
function Icon ({ path }) {
  return <svg aria-hidden='true' width='19' height='19' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round'><path d={path} /></svg>
}
function Address ({ value, href }) {
  const [status, setStatus] = useState('')
  const text = useRef(null)
  useEffect(() => {
    if (!status) return
    const timer = setTimeout(() => setStatus(''), 3000)
    return () => clearTimeout(timer)
  }, [status])
  async function copy () {
    try {
      await navigator.clipboard.writeText(value)
      setStatus('Copied')
    } catch {
      window.getSelection()?.selectAllChildren(text.current)
      setStatus('Use your device’s Copy command')
    }
  }
  return (
    <span className='address'>
      <span ref={text}>{href ? <a href={href} target='_blank' rel='noreferrer'>{value}</a> : value}</span>
      <button aria-label={'Copy address ' + value} title='Copy address' onClick={copy}>
        <Icon path='M9 9h12v12H9Z M5 15H3V3h12v2' />
      </button>
      <span role='status'>{status}</span>
    </span>
  )
}
function Result ({ result, send, busy }) {
  return (
    <article>
      <h3>
        {typeof result.image === 'string' && /^https:\/\/(?:coin-images|assets)\.coingecko\.com\//.test(result.image) &&
          <img src={result.image} alt='' width='28' height='28' referrerPolicy='no-referrer' onError={e => { e.currentTarget.hidden = true }} />}
        {result.title}
      </h3>
      {result.fields && <dl>{Object.entries(result.fields).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{label === 'Mint' && value ? <Address value={value} /> : value ?? 'Unavailable'}</dd></div>)}</dl>}
      {result.json && <pre>{result.json}</pre>}
      {result.routes && <section className='directory'>{Object.entries(result.routes).map(([path, note]) => <div key={path} title={typeof note === 'string' ? note : undefined}>{path}</div>)}</section>}
      {result.pool && <><Address value={result.pool} /><button disabled={busy} onClick={() => send('Watch ' + result.pool + ' for a 10% drop')}>Watch 10% drop</button></>}
    </article>
  )
}
function Watch ({ card: c, send, busy }) {
  return (
    <article>
      <small>#{c.id} / Solana / {c.threshold}% drop</small>
      <h3>{c.name}</h3>
      <strong>{usd(c.current)}</strong>
      <p className={c.change <= -c.threshold ? 'error' : ''}>{c.change?.toFixed(3)}% from {usd(c.baseline)}</p>
      <small>Started {time(c.started)}<br />Checked {time(c.checked)}</small>
      <Address value={c.pool} href={'https://www.geckoterminal.com/solana/pools/' + c.pool} />
      {(c.failed || Date.now() > c.due + 60000) ? <p className='error'>Stale data. Check again.</p> : null}
      {c.alerts.map(a => <p className='error' key={a.at}>Threshold crossed at {usd(a.value)}<br />{time(a.at)}</p>)}
      <button disabled={busy} onClick={() => send('Check watch #' + c.id)}>Check now</button>
      <button disabled={busy} onClick={() => send('Stop watch #' + c.id)}>Stop</button>
    </article>
  )
}

function WidgetTags ({ busy, send }) {
  const [category, setCategory] = useState('All')
  const shown = category === 'All' ? sortedWidgets : sortedWidgets.filter(w => w.category === category)
  const groups = [...new Set(shown.map(w => w.category))]
  return (
    <section className='widgets'>
      <h2>Widgets ({widgets.length})</h2>
      <p>Select a tag to launch an interactive app in chat.</p>
      <div className='filters'>
        <button type='button' className={category === 'All' ? 'active' : ''} onClick={() => setCategory('All')}>All</button>
        {categories.map(c => (
          <button type='button' key={c} className={category === c ? 'active' : ''} onClick={() => setCategory(c)}>{c}</button>
        ))}
      </div>
      {groups.map(group => (
        <section key={group}>
          <h2>{group}</h2>
          <div className='widget-grid'>
            {shown.filter(w => w.category === group).map(w => (
              <button
                key={w.id}
                type='button'
                className='widget-card'
                disabled={busy}
                onClick={() => send(w.name)}
              >
                <strong>{w.name}</strong>
                <span>{w.description}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
      <details>
        <summary>Parameter options</summary>
        <pre>{JSON.stringify({ ...options, network: options.network.map(networkLabel) }, null, 2)}</pre>
      </details>
    </section>
  )
}

export default function Home () {
  const [input, setInput] = useState('')
  const { messages, sendMessage, runAction, clearChat, isThinking, ready, cards, startupError } = useAgent()
  const [limit, setLimit] = useState(null)
  const visible = messages.slice(0, limit ?? messages.length)
  function send (query) {
    setLimit(null)
    sendMessage(query)
  }
  const field = useRef(null)
  const voice = useVoiceInput({
    value: input,
    onChange: setInput,
    inputRef: field
  })
  function choose (query) {
    const slot = query.match(/\[\w+\]/)
    if (!slot) return send(query)
    setInput(query)
    field.current.focus()
    requestAnimationFrame(() => field.current.setSelectionRange(slot.index, slot.index + slot[0].length))
  }
  const end = useRef(null)
  const conversation = useRef(null)
  const busy = isThinking || !ready
  useEffect(() => {
    if (!visible.length) {
      conversation.current?.scrollTo({ top: 0 })
      return
    }
    end.current?.scrollIntoView({ block: 'nearest' })
  }, [visible.length, isThinking])
  function clear () {
    setLimit(null)
    conversation.current?.scrollTo({ top: 0 })
    clearChat()
  }
  return (
    <main>
      <header>
        <Credit />
      </header>
      <section className='chat'>
        {messages.length > 0 && (
          <nav aria-label='Chat'>
            <button aria-label='Back' title='Back' disabled={isThinking} onClick={() => setLimit(visible.length ? visible.length - 2 : null)}><Icon path='M20 12H4m7-7-7 7 7 7' /></button>
            <button aria-label='Home' title='Home' disabled={!visible.length || isThinking} onClick={() => setLimit(0)}><Icon path='M3 10l9-8 9 8v11h-6v-7H9v7H3Z' /></button>
            <button
              aria-label='Scroll to top'
              title='Scroll to top'
              disabled={!visible.length || isThinking}
              onClick={() => conversation.current?.scrollTo({ top: 0, behavior: 'smooth' })}
            ><Icon path='M12 19V5m-7 7 7-7 7 7' />
            </button>
            <button
              aria-label='Scroll to bottom'
              title='Scroll to bottom'
              disabled={!visible.length || isThinking}
              onClick={() => {
                const el = conversation.current
                if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
              }}
            ><Icon path='M12 5v14m7-7-7 7-7-7' />
            </button>
            <button className='nav-clear' aria-label='Clear chat' title='Clear chat' disabled={isThinking} onClick={clear}><Icon path='M3 6h18M8 6V4h8v2M19 6l-1 15H6L5 6M10 11v6M14 11v6' /></button>
          </nav>
        )}
        <div ref={conversation} className='conversation' aria-live='polite'>
          {!visible.length && (
            <div className='welcome'>
              <h1>SauronAI<br /><span>intelligence.</span></h1>
              {solanaGroups.map(group => (
                <section key={group} className='solana-prompts'>
                  <h2>{group}</h2>
                  {groups[group].map(p => <button disabled={busy} key={p} onClick={() => choose(p)}>{p}</button>)}
                </section>
              ))}
              <WidgetTags busy={busy} send={send} />
              {otherGroups.map(group => (
                <section key={group}>
                  <h2>{group}</h2>
                  {groups[group].map(p => <button disabled={busy} key={p} onClick={() => choose(p)}>{p}</button>)}
                </section>
              ))}
            </div>
          )}
          {visible.map(m => (
            <div key={m.id} className={m.sender}>
              <p ref={m.id === visible.at(-1).id ? end : null} className={m.error ? 'error' : ''}>{m.text}</p>
              {m.dashboard && (
                <Dashboard
                  result={m.dashboard}
                  busy={busy}
                  onAction={(payload) => runAction(payload.action, {
                    ...payload,
                    workflow: m.dashboard.workflow,
                    resultId: m.dashboard.id,
                    result: m.dashboard,
                    label: payload.action + ' · ' + m.dashboard.title
                  })}
                />
              )}
              {m.results?.filter(r => r && r.type !== 'dashboard').map((result, i) => <Result key={i} result={result} send={send} busy={busy} />)}
              {m.sources?.some(s => !s.path.startsWith('/onchain/')) && <Credit />}
              {m.sources?.some(s => s.path.startsWith('/onchain/')) && <Credit chain />}
              {m.sources?.length > 0 && <small>Retrieved {time(m.sources.at(-1).at)}</small>}
            </div>
          ))}
          {isThinking && <p>Checking…</p>}
          {startupError && <p role='alert'>{startupError}</p>}
        </div>
        <form onSubmit={e => { e.preventDefault(); if (!busy && input.trim()) { send(input); setInput('') } }}>
          <input ref={field} aria-label='Ask SauronAI' placeholder='Ask about a coin or pick a widget' maxLength={1500} value={input} onChange={e => setInput(e.target.value)} />
          <VoiceInput voice={voice} disabled={busy} />
          <button disabled={busy || !input.trim()}>Send</button>
        </form>
        <VoicePanel voice={voice} />
      </section>
      <aside>
        <h2>Liquidity watches ({cards.length})</h2>
        {!cards.length && <p>Choose a pool in chat. Checks run every 5 minutes, even when you close this tab.</p>}
        <Credit chain />
        {cards.map(card => <Watch key={card.id} card={card} send={send} busy={busy} />)}
      </aside>
    </main>
  )
}
