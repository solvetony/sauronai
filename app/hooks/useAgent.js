'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

async function request (path, body) {
  const response = await fetch(path, body && {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Sauron-Request': '1' },
    body: JSON.stringify(body)
  })
  return response.json()
}

function normalizeMessages (rows = []) {
  return rows.map((row, index) => ({
    id: row.id || String(index + 1),
    text: row.text ?? row.response ?? '',
    sender: row.sender || (row.role === 'user' ? 'user' : 'agent'),
    results: row.results,
    dashboard: row.dashboard || row.results?.find(r => r?.type === 'dashboard'),
    sources: row.sources,
    error: row.error
  }))
}

export function useAgent () {
  const [messages, setMessages] = useState([])
  const [isThinking, setIsThinking] = useState(false)
  const thinking = useRef(false)
  const [ready, setReady] = useState(false)
  const [startupError, setStartupError] = useState('')
  const [cards, setCards] = useState([])
  const [credits, setCredits] = useState(null)
  const [aiModels, setAiModels] = useState([])
  const snapshot = useRef(0)
  const messageId = useRef(0)
  const lastSync = useRef(0)

  const apply = useCallback((data) => {
    if (data.cards && data.snapshot && data.snapshot >= snapshot.current) {
      snapshot.current = data.snapshot
      setCards(data.cards)
    }
    if (Array.isArray(data.messages) && data.snapshot && data.snapshot > lastSync.current) {
      lastSync.current = data.snapshot
      setMessages(normalizeMessages(data.messages))
    }
  }, [])

  const cleanupCredits = useRef(null)
  const loadCredits = useCallback(async () => {
    try {
      let data = await request('/api/agent', { action: 'credits_snapshot' })
      if (data?.error) {
        // Session cookie missing — start one, then retry.
        await request('/api/agent')
        data = await request('/api/agent', { action: 'credits_snapshot' })
      }
      if (data?.credits) setCredits(data.credits)
    } catch {}
  }, [])

  const loadModels = useCallback(async () => {
    try {
      let data = await request('/api/agent', { action: 'models_snapshot' })
      if (data?.error) {
        await request('/api/agent')
        data = await request('/api/agent', { action: 'models_snapshot' })
      }
      if (data?.models?.models?.length) setAiModels(data.models.models)
    } catch {}
  }, [])

  useEffect(() => {
    let active = true
    const refresh = () => request('/api/agent').then(data => {
      if (!active) return
      if (data.error) throw new Error()
      apply(data)
      setStartupError('')
      setReady(true)
    }).catch(() => {
      if (active) setStartupError('Session unavailable. Reload the page.')
    })
    // Session cookie is set by GET — only then may we POST (credits).
    refresh().then(() => {
      if (!active) return
      loadCredits()
      loadModels()
      const creditTimer = setInterval(() => { if (active) loadCredits() }, 30000)
      cleanupCredits.current = () => clearInterval(creditTimer)
    })
    const timer = setInterval(refresh, 20000)
    return () => {
      active = false
      clearInterval(timer)
      cleanupCredits.current?.()
    }
  }, [apply, loadCredits, loadModels])

  const send = async (payload, label) => {
    if (!ready || thinking.current) return
    thinking.current = true
    setIsThinking(true)
    const userText = label || payload.userMessage || 'Update'
    setMessages(previous => [...previous, {
      id: String(++messageId.current),
      text: userText,
      sender: 'user'
    }])
    const data = await request('/api/agent', payload).catch(() => ({
      error: 'Connection failed.'
    }))
    if (Array.isArray(data.messages) && data.messages.length) {
      lastSync.current = data.snapshot || Date.now()
      setMessages(normalizeMessages(data.messages))
    } else {
      setMessages(previous => [...previous, {
        id: String(++messageId.current),
        text: data.error ?? data.response ?? 'Try a different query.',
        sender: 'agent',
        results: data.results,
        dashboard: data.dashboard || data.results?.find(r => r?.type === 'dashboard'),
        sources: data.sources,
        error: Boolean(data.error)
      }])
    }
    try {
      apply(data)
      if (data?.credits) setCredits(data.credits)
      else loadCredits()
    } finally {
      thinking.current = false
      setIsThinking(false)
    }
  }

  const sendMessage = (input) => {
    const text = String(input || '').trim()
    if (!text) return
    return send({ userMessage: text }, text)
  }

  const runAction = (action, extras = {}) => send({ action, ...extras }, extras.label || 'Update result')

  const clearChat = async () => {
    if (!ready || thinking.current) return
    thinking.current = true
    setIsThinking(true)
    const data = await request('/api/agent', { action: 'clear' }).catch(() => ({ error: 'Connection failed.' }))
    if (data.error) {
      setMessages(previous => [...previous, {
        id: String(++messageId.current),
        text: data.error,
        sender: 'agent',
        error: true
      }])
    } else {
      lastSync.current = data.snapshot || Date.now()
      snapshot.current = data.snapshot || Date.now()
      setMessages(normalizeMessages(data.messages))
    }
    apply(data)
    thinking.current = false
    setIsThinking(false)
  }

  return {
    messages,
    sendMessage,
    runAction,
    clearChat,
    isThinking,
    ready,
    cards,
    credits,
    aiModels,
    refreshCredits: loadCredits,
    startupError
  }
}
