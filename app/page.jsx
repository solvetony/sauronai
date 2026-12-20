'use client'

import { useEffect, useRef, useState } from 'react'
import { useAgent } from './hooks/useAgent'
import { useVoiceInput } from './hooks/useVoiceInput'
import Dashboard from './result'
import VoiceInput, { VoicePanel } from './components/voice/VoiceInput'

const AI_MODELS = [
  { id: '~openai/gpt-mini-latest', label: 'GPT Mini', tag: 'fast' },
  { id: '~anthropic/claude-haiku-latest', label: 'Claude Haiku', tag: 'fast' },
  { id: '~deepseek/deepseek-flash-latest', label: 'DeepSeek', tag: 'cheap' },
  { id: '~openai/gpt-sol-latest', label: 'GPT Sol', tag: 'pro' },
  { id: 'openai/gpt-5-mini', label: 'GPT-5 Mini', tag: 'smart' },
  { id: 'meta-llama/llama-3.3-70b-instruct', label: 'Llama 70B', tag: 'oss' }
]

const prompts = [
  { label: 'Overpay Shop', cmd: 'shop' },
  { label: 'Search Amazon', cmd: 'search wireless mouse' },
  {
    label: 'Buy from an Amazon link',
    fill: 'buy https://www.amazon.com/dp/',
    hint: 'Paste the product id after /dp/ (for example B08N5WRWNW).'
  },
  { label: 'My orders', cmd: 'orders' },
  { label: 'Credits', cmd: 'credits' },
  { label: 'Load $10 with ZEC', cmd: 'load 10' },
  { label: 'Account', cmd: 'account' },
  { label: 'Help', cmd: 'help' }
]

function Icon ({ path }) {
  return (
    <svg aria-hidden='true' width='19' height='19' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round'>
      <path d={path} />
    </svg>
  )
}

export default function Home () {
  const [input, setInput] = useState('')
  const [aiModel, setAiModel] = useState('')
  const { messages, sendMessage, runAction, clearChat, isThinking, ready, startupError, credits, refreshCredits } = useAgent()
  const [limit, setLimit] = useState(null)
  const visible = messages.slice(0, limit ?? messages.length)
  function send (query) {
    setLimit(null)
    sendMessage(query)
  }
  const field = useRef(null)
  const voice = useVoiceInput({ value: input, onChange: setInput, inputRef: field })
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

  // Auto-loaded Overpay credits (refreshes every 30s)
  const creditLabel = credits?.formatted || credits?.error || 'Credits…'

  return (
    <main>
      <header>
        <b>SauronAI</b>
        <div className='header-actions'>
          <span className='credits-pill' title={credits?.error || 'Overpay merchant credits'}>
            {creditLabel}
          </span>
          <button type='button' className='linkish' onClick={() => refreshCredits()}>Refresh</button>
        </div>
      </header>

      <section className='chat'>
        {messages.length > 0 && (
          <nav aria-label='Chat'>
            <button aria-label='Back' title='Back' disabled={isThinking} onClick={() => setLimit(visible.length ? visible.length - 2 : null)}><Icon path='M20 12H4m7-7-7 7 7 7' /></button>
            <button aria-label='Home' title='Home' disabled={!visible.length || isThinking} onClick={() => setLimit(0)}><Icon path='M3 10l9-8 9 8v11h-6v-7H9v7H3Z' /></button>
            <button aria-label='Scroll to top' title='Scroll to top' disabled={!visible.length || isThinking} onClick={() => conversation.current?.scrollTo({ top: 0, behavior: 'smooth' })}><Icon path='M12 19V5m-7 7 7-7 7 7' /></button>
            <button aria-label='Scroll to bottom' title='Scroll to bottom' disabled={!visible.length || isThinking} onClick={() => { const el = conversation.current; if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }) }}><Icon path='M12 5v14m7-7-7 7-7-7' /></button>
            <button className='nav-clear' aria-label='Clear chat' title='Clear chat' disabled={isThinking} onClick={clear}><Icon path='M3 6h18M8 6V4h8v2M19 6l-1 15H6L5 6M10 11v6M14 11v6' /></button>
          </nav>
        )}

        <div ref={conversation} className='conversation' aria-live='polite'>
          {!visible.length && (
            <div className='welcome'>
              <h1>Buy with<br /><span>Zcash.</span></h1>
              <section>
                <h2>Start</h2>
                {prompts.map(p => (
                  <button
                    type='button'
                    disabled={busy}
                    key={p.label}
                    title={p.hint}
                    onClick={() => {
                      if (p.fill) {
                        setInput(p.fill)
                        requestAnimationFrame(() => {
                          field.current?.focus()
                          field.current?.setSelectionRange(p.fill.length, p.fill.length)
                        })
                        return
                      }
                      send(p.cmd)
                    }}
                  >{p.label}
                  </button>
                ))}
              </section>
            </div>
          )}

          {visible.map(m => (
            <div key={m.id} className={m.sender}>
              <p ref={m.id === visible.at(-1).id ? end : null} className={m.error ? 'error' : ''}>{m.text}</p>
              {m.dashboard && (
                <Dashboard
                  result={m.dashboard}
                  busy={busy}
                  onAction={(payload) => {
                    if (payload.action === 'send' && payload.text) {
                      send(payload.text)
                      return
                    }
                    runAction(payload.action, {
                      ...payload,
                      workflow: m.dashboard.workflow,
                      resultId: m.dashboard.id,
                      result: m.dashboard,
                      label: payload.action + ' · ' + m.dashboard.title
                    }).then?.(() => refreshCredits())
                  }}
                />
              )}
            </div>
          ))}
          {isThinking && <p className='thinking'>Working…</p>}
          {startupError && <p role='alert' className='error'>{startupError}</p>}
        </div>

        <div className='mode-chips' role='tablist' aria-label='Chat or AI model'>
          <button
            type='button'
            role='tab'
            aria-selected={!aiModel}
            className={'mode-chip' + (!aiModel ? ' active' : '')}
            onClick={() => setAiModel('')}
          >Chat
          </button>
          {AI_MODELS.map(m => (
            <button
              key={m.id}
              type='button'
              role='tab'
              aria-selected={aiModel === m.id}
              className={'mode-chip' + (aiModel === m.id ? ' active' : '')}
              title={'Ask ' + m.label}
              onClick={() => setAiModel(aiModel === m.id ? '' : m.id)}
            >
              {m.label}
              {m.tag && <small>{m.tag}</small>}
            </button>
          ))}
        </div>
        <form onSubmit={e => {
          e.preventDefault()
          if (!busy && input.trim()) {
            const text = aiModel ? 'ai ' + aiModel + ' ' + input.trim() : input.trim()
            send(text)
            setInput('')
          }
        }}
        >
          <input
            ref={field}
            aria-label='Message'
            placeholder={aiModel ? 'Ask the selected model…' : 'shop, search, buy <amazon link>, credits…'}
            maxLength={4000}
            value={input}
            onChange={e => setInput(e.target.value)}
          />
          <VoiceInput voice={voice} disabled={busy} />
          <button disabled={busy || !input.trim()}>{aiModel ? 'Ask AI' : 'Send'}</button>
        </form>
        <VoicePanel voice={voice} />
      </section>

      <aside>
        <h2>Wallet</h2>
        <p className='muted'>Zcash-funded Overpay credits <strong>{creditLabel}</strong>. Nothing is charged until you accept a quote.</p>
        <div className='aside-actions'>
          <button type='button' onClick={() => send('credits')}>Balance & ledger</button>
          <button type='button' onClick={() => send('load 10')}>Load $10 (ZEC)</button>
          <button type='button' onClick={() => send('orders')}>Orders</button>
        </div>
        <h2>How it works</h2>
        <ol className='howto'>
          <li>Buy using Overpay</li>
          <li>Wait for a <strong>delivered quote</strong></li>
          <li>Enter US address and <strong>pay with credits</strong></li>
          <li>Track the order here</li>
        </ol>
      </aside>
    </main>
  )
}
