'use client'

import { useMemo, useState } from 'react'
import EChart, {
  barOption,
  candleOption,
  donutOption,
  heatmapOption,
  lineOption,
  scatterOption,
  treemapOption
} from './echart'
import { networkLabel, options } from './widgets'

const num = v => v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v)
const fmt = (v, key = '') => {
  if (v == null || v === '') return '—'
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  const n = num(v)
  if (n == null) return String(v)
  if (/time|date|created|updated|started|checked|at$/i.test(key) && Math.abs(n) > 1e11) return new Date(n).toLocaleString()
  if (/%$/i.test(key) || / %$/.test(key)) return n.toFixed(3).replace(/\.?0+$/, '') + '%'
  if (/usd|price|value|cap|volume|liquidity|pnl|equity|cash|final|capital|cost|fee|hold|realized|unrealized|spot|floor|reserve/i.test(key)) {
    return n.toLocaleString('en-US', { maximumFractionDigits: 6 })
  }
  return n.toLocaleString('en-US', { maximumFractionDigits: 6 })
}
const seriesOf = (component, fallback) => {
  if (component.columns?.length) return component.columns.filter(c => c !== 'time' && c !== 'Time')
  const row = component.rows?.[0] || {}
  return Object.keys(row).filter(k => k !== 'time' && k !== 'Time' && num(row[k]) != null)
}

function Metrics ({ component }) {
  const values = component.rows?.[0] || {}
  return (
    <section className='metrics'>
      <h4>{component.title}</h4>
      <div>
        {Object.entries(values).map(([key, value]) => (
          <div className='metric' key={key}>
            <small>{key}</small>
            <strong>{fmt(value, key)}</strong>
          </div>
        ))}
      </div>
    </section>
  )
}

function Table ({ component }) {
  const [sort, setSort] = useState(null)
  const [query, setQuery] = useState('')
  const columns = component.columns?.length
    ? component.columns
    : Object.keys(component.rows?.[0] || {})
  const rows = useMemo(() => {
    let list = component.rows || []
    if (query) {
      const needle = query.toLowerCase()
      list = list.filter(row => columns.some(c => String(row[c] ?? '').toLowerCase().includes(needle)))
    }
    if (sort) {
      list = [...list].sort((a, b) => {
        const av = num(a[sort.key])
        const bv = num(b[sort.key])
        if (av != null && bv != null) return (av - bv) * (sort.dir || 1)
        return String(a[sort.key] ?? '').localeCompare(String(b[sort.key] ?? '')) * (sort.dir || 1)
      })
    }
    return list.slice(0, 200)
  }, [component.rows, columns, query, sort])
  return (
    <section className='table-wrap'>
      <header>
        <h4>{component.title}</h4>
        <input aria-label={'Filter ' + component.title} placeholder='Filter rows' value={query} onChange={e => setQuery(e.target.value)} />
      </header>
      <div className='table-scroll'>
        <table>
          <thead>
            <tr>
              {columns.map(c => (
                <th key={c}>
                  <button
                    type='button'
                    onClick={() => setSort(s => ({ key: c, dir: s?.key === c ? -(s.dir || 1) : 1 }))}
                  >{c}{sort?.key === c ? (sort.dir > 0 ? ' ↑' : ' ↓') : ''}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                {columns.map(c => <td key={c}>{fmt(row[c], c)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {(component.rows?.length || 0) > 200 && <small>Showing 200 of {component.rows.length} rows.</small>}
    </section>
  )
}

function TokenCard ({ component }) {
  const row = component.rows?.[0] || {}
  return (
    <section className='token-card'>
      <h4>{component.title}</h4>
      <div>
        {row.Image && /^https:\/\//.test(String(row.Image)) && <img src={row.Image} alt='' width='42' height='42' referrerPolicy='no-referrer' />}
        <dl>
          {Object.entries(row).filter(([k]) => k !== 'Image').map(([k, v]) => (
            <div key={k}><dt>{k}</dt><dd>{fmt(v, k)}</dd></div>
          ))}
        </dl>
      </div>
    </section>
  )
}

function ChartBox ({ component }) {
  const rows = component.rows || []
  const type = component.type
  const option = useMemo(() => {
    if (!rows.length) return null
    const series = seriesOf(component)
    if (type === 'candlestick') return candleOption(rows, series.filter(s => !['Open', 'High', 'Low', 'Close', 'Volume'].includes(s)))
    if (type === 'bar') return barOption(rows, component.columns?.length ? component.columns : [Object.keys(rows[0])[0], Object.keys(rows[0])[1]])
    if (type === 'donut') return donutOption(rows, component.columns?.length ? component.columns : [Object.keys(rows[0])[0], Object.keys(rows[0])[1]])
    if (type === 'heatmap') return heatmapOption(rows, component.columns?.length ? component.columns : [Object.keys(rows[0])[0], Object.keys(rows[0])[1]])
    if (type === 'treemap') return treemapOption(rows, component.columns?.length ? component.columns : [Object.keys(rows[0])[0], Object.keys(rows[0])[1]])
    if (type === 'scatter') return scatterOption(rows, component.columns?.length ? component.columns : [Object.keys(rows[0])[0], Object.keys(rows[0])[1], Object.keys(rows[0])[2]])
    return lineOption(rows, series, { area: type === 'line' })
  }, [component, type])
  const [expanded, setExpanded] = useState(false)
  return (
    <section className={'chart-box' + (expanded ? ' expanded' : '')}>
      <header>
        <h4>{component.title}</h4>
        <button type='button' onClick={() => setExpanded(v => !v)}>{expanded ? 'Collapse' : 'Expand'}</button>
      </header>
      {option ? <EChart option={option} height={expanded ? 420 : type === 'candlestick' ? 360 : 260} /> : <p>No series data.</p>}
    </section>
  )
}

function ProgressBox ({ component }) {
  const row = component.rows?.[0] || {}
  const value = num(row.Progress) ?? num(row['Graduation %']) ?? 0
  return (
    <section className='progress-box'>
      <h4>{component.title}</h4>
      <div className='progress-track' aria-label={'Progress ' + value + '%'}>
        <div style={{ width: Math.min(100, Math.max(0, value)) + '%' }} />
      </div>
      <p>
        {fmt(value, '%')} complete
        {row.Destination ? <> · destination {String(row.Destination).slice(0, 8)}…</> : null}
        {row.At ? <> · {fmt(row.At, 'at')}</> : null}
      </p>
    </section>
  )
}

function Timeline ({ component }) {
  return (
    <section className='timeline'>
      <h4>{component.title}</h4>
      <ol>
        {(component.rows || []).slice(0, 50).map((row, i) => (
          <li key={i}>
            <strong>{fmt(row.time, 'time') || fmt(row.Time, 'Time')}</strong>
            <div>{Object.entries(row).filter(([k]) => !['time', 'Time'].includes(k)).map(([k, v]) => (
              <span key={k}><em>{k}</em> {fmt(v, k)}</span>
            ))}
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}

function Directory ({ component }) {
  return (
    <section className='directory'>
      <h4>{component.title}</h4>
      <div>
        {(component.rows || []).map((row, i) => (
          <details key={i}>
            <summary>{row.Workflow || row.name || 'Item'}</summary>
            <p>{row.Capability || row.description}</p>
            <small>{row.Category} · {row.Plan}</small>
          </details>
        ))}
      </div>
    </section>
  )
}

function ParamForm ({ params, onChange, onRun, busy }) {
  const entries = Object.entries(params || {})
  return (
    <section className='param-form'>
      <h4>Parameters</h4>
      <form onSubmit={e => { e.preventDefault(); onRun() }}>
        {entries.map(([key, value]) => {
          const enumKey = {
            strategy: 'strategy',
            network: 'network',
            indicator: 'indicator',
            mode: 'mode',
            timeframe: 'timeframe',
            currency: 'currency',
            duration: 'duration',
            view: 'view',
            display: 'display',
            category: 'category'
          }[key]
          const choices = enumKey === 'category'
            ? ['commodity', 'stock', 'etf']
            : enumKey && optionsList[enumKey]
          return (
            <label key={key}>
              <span>{key === 'network' ? 'Chain' : key}</span>
              {choices
                ? (
                    <select value={value ?? ''} onChange={e => onChange(key, e.target.value)}>
                      {choices.map(c => <option key={c} value={c}>{enumKey === 'network' ? networkLabel(c) : c}</option>)}
                    </select>
                  )
                : (
                    <input
                      value={value ?? ''}
                      onChange={e => onChange(key, ['days', 'capital', 'fast', 'slow', 'dip', 'stop', 'take', 'fee', 'slippage', 'every', 'installment', 'weight', 'period', 'page', 'size', 'threshold', 'amount', 'minimum'].includes(key) ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value)}
                    />
                  )}
            </label>
          )
        })}
        <button disabled={busy}>Run</button>
      </form>
    </section>
  )
}

const optionsList = {
  strategy: options.strategy,
  network: options.network,
  indicator: options.indicator,
  mode: options.mode,
  timeframe: options.timeframe,
  currency: options.currency,
  duration: options.duration,
  view: options.view,
  display: options.display
}

function exportCsv (component) {
  const rows = component.rows || []
  if (!rows.length) return
  const columns = component.columns?.length ? component.columns : Object.keys(rows[0])
  const csv = [
    columns.join(','),
    ...rows.map(row => columns.map(c => {
      const v = row[c]
      const s = v == null ? '' : String(v)
      return /[",\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s
    }).join(','))
  ].join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = component.title.replace(/[^\w.-]+/g, '_').toLowerCase() + '.csv'
  a.click()
  URL.revokeObjectURL(url)
}

function ComponentView ({ component }) {
  switch (component.type) {
    case 'metrics': return <Metrics component={component} />
    case 'table': return <Table component={component} />
    case 'token': return <TokenCard component={component} />
    case 'line':
    case 'bar':
    case 'candlestick':
    case 'donut':
    case 'heatmap':
    case 'treemap':
    case 'scatter': return <ChartBox component={component} />
    case 'progress': return <ProgressBox component={component} />
    case 'timeline': return <Timeline component={component} />
    case 'directory': return <Directory component={component} />
    case 'form': return null
    case 'simulation':
    case 'monitor': return <ChartBox component={{ ...component, type: 'line' }} />
    default: return <pre className='debug-json'>{JSON.stringify(component, null, 2)}</pre>
  }
}

export default function Dashboard ({ result, onAction, busy }) {
  const [showForm, setShowForm] = useState(result.components?.some(c => c.type === 'form'))
  const [draft, setDraft] = useState(result.params || {})
  const tableExport = result.components?.find(c => c.type === 'table' || c.type === 'candlestick')

  return (
    <article className='dashboard'>
      <header>
        <div>
          <small>{result.workflow} · {result.source} · {new Date(result.at).toLocaleString()}</small>
          <h3>{result.title}</h3>
          <p>{result.description}</p>
        </div>
        <div className='dashboard-actions'>
          <button type='button' disabled={busy} onClick={() => onAction({ action: 'refresh' })}>Refresh</button>
          {result.actions?.includes('configure') && (
            <button type='button' disabled={busy} onClick={() => setShowForm(v => !v)}>{showForm ? 'Hide form' : 'Configure'}</button>
          )}
          {result.actions?.includes('export') && tableExport && (
            <button type='button' disabled={busy} onClick={() => exportCsv(tableExport)}>Export CSV</button>
          )}
          {result.actions?.includes('watch') && result.watches?.length && (
            <WatchButton result={result} onAction={onAction} busy={busy} />
          )}
        </div>
      </header>

      {(showForm || result.components?.some(c => c.type === 'form')) && (
        <ParamForm
          params={draft}
          busy={busy}
          onChange={(key, value) => setDraft(d => ({ ...d, [key]: value }))}
          onRun={() => onAction({ action: 'refresh', params: draft })}
        />
      )}

      {(result.components || []).filter(c => c.type !== 'form').map((component, i) => (
        <div className='component' key={component.title + i}>
          <ComponentView component={component} />
          {['table', 'candlestick', 'line', 'bar', 'donut', 'heatmap', 'treemap', 'scatter'].includes(component.type) && (
            <button type='button' className='linkish' onClick={() => exportCsv(component)}>Export</button>
          )}
        </div>
      ))}

      {(result.notes || []).length > 0 && (
        <ul className='notes'>
          {result.notes.map((note, i) => <li key={i}>{note}</li>)}
        </ul>
      )}

      <footer>
        <span>Data source: {result.source} · updated {new Date(result.at).toLocaleString()}</span>
        <details>
          <summary>Raw JSON</summary>
          <pre className='debug-json'>{JSON.stringify({ ...result, components: result.components?.map(c => ({ ...c, rows: c.rows?.slice(0, 5) })) }, null, 2)}</pre>
        </details>
      </footer>
    </article>
  )
}

function WatchButton ({ result, onAction, busy }) {
  const [rule, setRule] = useState(result.watches[0])
  const [threshold, setThreshold] = useState(10)
  return (
    <form
      className='watch-form'
      onSubmit={e => {
        e.preventDefault()
        onAction({ action: 'watch', rule, threshold })
      }}
    >
      <select value={rule} onChange={e => setRule(e.target.value)} aria-label='Watch rule'>
        {result.watches.map(r => <option key={r}>{r}</option>)}
      </select>
      <input type='number' min='0.1' step='0.1' value={threshold} onChange={e => setThreshold(Number(e.target.value))} aria-label='Watch threshold' />
      <button disabled={busy}>Watch</button>
    </form>
  )
}
