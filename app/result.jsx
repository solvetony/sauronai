'use client'

import { useState } from 'react'
import { getLang, makeT } from './i18n'

function fmt (v) {
  if (v == null || v === '') return '—'
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  if (typeof v === 'string' && /https?:\/\//.test(v)) {
    return <a href={v} target='_blank' rel='noreferrer'>{v}</a>
  }
  return String(v)
}

function Metrics ({ component }) {
  const row = component.rows?.[0] || {}
  return (
    <section className='metrics'>
      <h4>{component.title}</h4>
      <dl>
        {Object.entries(row).map(([k, v]) => (
          <div key={k}><dt>{k}</dt><dd>{fmt(v)}</dd></div>
        ))}
      </dl>
    </section>
  )
}

function Table ({ component }) {
  const cols = component.columns || (component.rows?.[0] ? Object.keys(component.rows[0]) : [])
  return (
    <section className='table-wrap'>
      <h4>{component.title}</h4>
      <div className='table-scroll'>
        <table>
          <thead>
            <tr>{cols.map(c => <th key={c}>{c}</th>)}</tr>
          </thead>
          <tbody>
            {(component.rows || []).map((row, i) => (
              <tr key={i}>
                {cols.map(c => <td key={c}>{fmt(row[c])}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function MarkdownBlock ({ component }) {
  return (
    <section className='md-block'>
      <h4>{component.title}</h4>
      <pre className='ai-reply'>{component.text || ''}</pre>
    </section>
  )
}

function CategoryChips ({ component, onAction }) {
  const rows = component.rows || []
  return (
    <section className='category-wrap'>
      <h4>{component.title}</h4>
      <div className='category-chips'>
        {rows.map(c => (
          <button
            key={c.slug}
            type='button'
            className={'category-chip' + (c.active ? ' active' : '')}
            onClick={() => onAction({ action: 'send', text: 'shop ' + c.slug })}
          >{c.label}
          </button>
        ))}
      </div>
    </section>
  )
}

function ProductGrid ({ component, onAction, busy }) {
  const t = makeT(getLang())
  const [selected, setSelected] = useState(null)
  const [qty, setQty] = useState(1)
  const rows = component.rows || []
  return (
    <section className='product-grid-wrap'>
      <h4>{component.title}</h4>
      <div className='product-grid'>
        {rows.map((p, i) => {
          const key = p.asin || p.listingId || p.url || String(i)
          const active = selected === key
          const desc = String(p.description || p.tagline || '').replace(/\s+/g, ' ').trim()
          return (
            <article
              key={key + i}
              className={'product-card' + (active ? ' selected' : '')}
              onClick={() => setSelected(key)}
            >
              <div className='product-media'>
                {p.image
                  ? (
                      <img
                        src={String(p.image).replaceAll('&amp;', '&')}
                        alt=''
                        referrerPolicy='no-referrer'
                        loading={i < 6 ? 'eager' : 'lazy'}
                        onError={e => {
                          e.currentTarget.style.display = 'none'
                          e.currentTarget.parentElement?.classList.add('empty')
                        }}
                      />
                    )
                  : null}
                <div className='product-media-fallback'>{(p.title || '?').slice(0, 1)}</div>
              </div>
              <div className='product-body'>
                {p.badge && <span className='product-badge'>{p.badge}</span>}
                <strong className='product-title'>{p.title}</strong>
                {desc && <p className='product-desc'>{desc}</p>}
                <div className='product-meta'>
                  <span className='product-price'>{p.price != null ? String(p.price) : 'Price on quote'}</span>
                  {p.asin && <small className='product-asin'>{p.asin}</small>}
                </div>
                {p.category && <small className='product-category'>{p.category}</small>}
                <div className='product-actions' onClick={e => e.stopPropagation()}>
                  {(p.asin || (p.url && /amazon\./i.test(p.url))) && (
                    <button
                      type='button'
                      className='product-cta'
                      disabled={busy}
                      onClick={() => onAction({ action: 'buy', asin: p.asin, link: p.url, quantity: active ? qty : 1 })}
                    >{p.cta || t('buyQuote')}
                    </button>
                  )}
                  {p.cartUrl && (
                    <a className='product-cta ghost' href={p.cartUrl} target='_blank' rel='noreferrer'>{p.cta || t('shopCart')}</a>
                  )}
                  {p.url && (
                    <a className='linkish' href={p.url} target='_blank' rel='noreferrer'>{t('details')}</a>
                  )}
                </div>
              </div>
            </article>
          )
        })}
      </div>
      {selected && (
        <div className='product-select-bar'>
          <span>Selected item · qty</span>
          <input
            type='number'
            min={1}
            max={100}
            value={qty}
            onChange={e => setQty(Math.max(1, Math.min(100, Number(e.target.value) || 1)))}
            aria-label={t('qty')}
          />
          <button
            type='button'
            className='product-cta'
            disabled={busy}
            onClick={() => {
              const p = rows.find((r, i) => (r.asin || r.listingId || r.url || String(i)) === selected)
              if (!p) return
              if (p.asin || (p.url && /amazon\./i.test(p.url))) {
                onAction({ action: 'buy', asin: p.asin, link: p.url, quantity: qty })
              } else if (p.cartUrl) {
                window.open(p.cartUrl, '_blank', 'noreferrer')
              }
            }}
          >{t('buySelected')}
          </button>
        </div>
      )}
    </section>
  )
}

function Pager ({ result, onAction, busy }) {
  const t = makeT(getLang())
  const p = result.params || {}
  if (!p.page && result.workflow !== 'shop') return null
  const page = Number(p.page || 1)
  const hasPrev = page > 1
  const hasNext = p.hasMore !== false && (p.hasMore || (result.workflow === 'shop'))
  const go = (n) => {
    const q = (p.q || '').trim()
    const cat = (p.category || '').trim()
    const scope = [cat || q, 'page ' + n].filter(Boolean).join(' ').trim()
    onAction({ action: 'send', text: 'shop ' + scope })
  }
  return (
    <div className='pager'>
      <button type='button' disabled={busy || !hasPrev} onClick={() => go(page - 1)}>{t('previous')}</button>
      <span className='pager-page'>{t('page')} {page}</span>
      <button type='button' disabled={busy || !hasNext} onClick={() => go(page + 1)}>{t('next')}</button>
    </div>
  )
}

function QuoteCheckout ({ result, onAction, busy }) {
  const t = makeT(getLang())
  const [address, setAddress] = useState({
    first_name: '',
    last_name: '',
    address_line1: '',
    address_line2: '',
    city: '',
    state: '',
    zip_code: '',
    phone: ''
  })
  const [error, setError] = useState('')
  const p = result.params || {}
  const set = k => e => setAddress(a => ({ ...a, [k]: e.target.value }))
  if (!p.orderId || !p.quoted) return null
  return (
    <form
      className='param-form'
      onSubmit={e => {
        e.preventDefault()
        if (!address.first_name || !address.last_name || !address.address_line1 || !address.city || !address.state || !address.zip_code) {
          setError(t('addrRequired'))
          return
        }
        setError('')
        onAction({ action: 'checkout', orderId: p.orderId, address })
      }}
    >
      <h4>{t('shipTitle')}</h4>
      <div className='address-grid'>
        <input placeholder={t('firstName')} value={address.first_name} onChange={set('first_name')} required />
        <input placeholder={t('lastName')} value={address.last_name} onChange={set('last_name')} required />
        <input placeholder={t('addr1')} value={address.address_line1} onChange={set('address_line1')} required />
        <input placeholder={t('addr2')} value={address.address_line2} onChange={set('address_line2')} />
        <input placeholder={t('city')} value={address.city} onChange={set('city')} required />
        <input placeholder={t('state')} maxLength={2} value={address.state} onChange={set('state')} required />
        <input placeholder={t('zip')} value={address.zip_code} onChange={set('zip_code')} required />
        <input placeholder={t('phone')} value={address.phone} onChange={set('phone')} />
      </div>
      {error && <p className='error'>{error}</p>}
      <div className='dashboard-actions'>
        <button type='submit' disabled={busy}>{t('acceptPay')}</button>
        <button type='button' disabled={busy} onClick={() => onAction({ action: 'decline', orderId: p.orderId })}>{t('decline')}</button>
      </div>
    </form>
  )
}

function CodeFiles ({ component }) {
  const files = component.rows || []
  function download (f) {
    const blob = new Blob([f.body], { type: 'text/plain;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = f.name || 'snippet.txt'
    a.click()
    URL.revokeObjectURL(a.href)
  }
  return (
    <section className='code-files'>
      <h4>{component.title}</h4>
      {files.map((f, i) => (
        <div key={i} className='code-file'>
          <div className='code-file-head'>
            <code>{f.name}</code>
            <div>
              <button type='button' className='linkish' onClick={() => navigator.clipboard?.writeText(f.body)}>Copy</button>
              <button type='button' className='linkish' onClick={() => download(f)}>Download</button>
            </div>
          </div>
          <pre className='ai-reply'>{f.body}</pre>
        </div>
      ))}
    </section>
  )
}

function ComponentView ({ component, onAction, busy }) {
  switch (component.type) {
    case 'metrics': return <Metrics component={component} />
    case 'table': return <Table component={component} />
    case 'products': return <ProductGrid component={component} onAction={onAction} busy={busy} />
    case 'categories': return <CategoryChips component={component} onAction={onAction} />
    case 'markdown': return <MarkdownBlock component={component} />
    case 'code': return <CodeFiles component={component} />
    case 'form': return null
    default:
      return component.rows
        ? <Table component={component} />
        : component.text
          ? <MarkdownBlock component={component} />
          : null
  }
}

export default function Dashboard ({ result, onAction, busy }) {
  const t = makeT(getLang())
  const [showJson, setShowJson] = useState(false)
  const components = (result.components || []).filter(Boolean)
  const orderId = result.params?.orderId
  const canPoll = orderId && ['refresh', 'poll'].some(a => (result.actions || []).includes(a))

  return (
    <article className='dashboard'>
      <header>
        <div>
          <small>{result.workflow} · {result.source} · {new Date(result.at).toLocaleString()}</small>
          <h3>{result.title}</h3>
          <p>{result.description}</p>
        </div>
        <div className='dashboard-actions'>
          <button
            type='button'
            disabled={busy}
            onClick={() => onAction(orderId ? { action: 'poll_order', orderId } : { action: 'refresh', workflow: result.workflow, intent: result.workflow })}
          >
            {canPoll ? t('refresh') : t('refresh')}
          </button>
          {orderId && result.workflow === 'amazon-quote' && (
            <button
              type='button'
              disabled={busy}
              onClick={() => onAction({ action: 'decline', orderId })}
            >{t('decline')}
            </button>
          )}
          {result.params?.cartUrl && (
            <a className='linkish' href={result.params.cartUrl} target='_blank' rel='noreferrer'>Open cart</a>
          )}
          {result.params?.paymentUri && (
            <button type='button' className='linkish' onClick={() => navigator.clipboard?.writeText(result.params.paymentUri)}>Copy payment URI</button>
          )}
          {result.params?.loginUrl && (
            <a className='linkish' href={result.params.loginUrl} target='_blank' rel='noreferrer'>Open Overpay</a>
          )}
        </div>
      </header>

      <QuoteCheckout result={result} onAction={onAction} busy={busy} />

      {components.map((component, i) => (
        <div className='component' key={component.title + i}>
          <ComponentView component={component} onAction={onAction} busy={busy} />
        </div>
      ))}

      <Pager result={result} onAction={onAction} busy={busy} />
      {(result.notes || []).filter(Boolean).length > 0 && (
        <ul className='notes'>
          {result.notes.filter(Boolean).map((note, i) => <li key={i}>{note}</li>)}
        </ul>
      )}

      <footer>
        <span>Overpay · {new Date(result.at).toLocaleString()}</span>
        <button type='button' className='linkish' onClick={() => setShowJson(v => !v)}>Raw JSON</button>
        {showJson && (
          <pre className='debug-json'>{JSON.stringify({ ...result, components: components.map(c => ({ ...c, rows: c.rows?.slice(0, 3), text: c.text?.slice(0, 400) })) }, null, 2)}</pre>
        )}
      </footer>
    </article>
  )
}
