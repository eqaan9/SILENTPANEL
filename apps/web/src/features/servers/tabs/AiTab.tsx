import { useState, useRef, type FormEvent } from 'react'
import { api } from '@/lib/api'
import { useToast } from '@/store/ToastProvider'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { Server } from '@/types'

export function AiTab({ server }: { server: Server }) {
  const toast = useToast()
  const [messages, setMessages] = useState<{ role: string; text: string }[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  const send = async (e: FormEvent) => {
    e.preventDefault()
    const msg = input.trim()
    if (!msg || busy) return
    setInput('')
    setError(null)
    setMessages((m) => [...m, { role: 'user', text: msg }, { role: 'assistant', text: '' }])
    setBusy(true)
    const ctrl = new AbortController()
    abortRef.current = ctrl
    try {
      const token = localStorage.getItem('sp_token')
      const res = await fetch('/api/v1/ai/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ message: msg, serverId: server.id }),
        signal: ctrl.signal,
      })
      if (!res.ok || !res.body) throw new Error('Stream failed')
      const reader = res.body.getReader()
      const dec = new TextDecoder()
      let buf = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buf += dec.decode(value, { stream: true })
        const lines = buf.split('\n')
        buf = lines.pop() ?? ''
        for (const line of lines) {
          if (!line.startsWith('data:')) continue
          try {
            const json = JSON.parse(line.slice(5).trim())
            if (json.error) throw new Error(json.error)
            if (json.text) {
              setMessages((m) => {
                const copy = [...m]
                const last = copy[copy.length - 1]
                if (last && last.role === 'assistant') last.text += json.text
                return copy
              })
            }
          } catch (err) {
            if (err instanceof Error && err.message !== 'Stream failed') {
              // ignore parse errors
            }
          }
        }
      }
    } catch (cause) {
      if ((cause as any)?.name === 'AbortError') {
        setMessages((m) => {
          const copy = [...m]
          const last = copy[copy.length - 1]
          if (last && last.role === 'assistant' && !last.text) last.text = '(stopped)'
          return copy
        })
      } else {
        const message = cause instanceof Error ? cause.message : 'Failed'
        setError(message)
        toast.error('AI error', message)
      }
    } finally {
      setBusy(false)
      abortRef.current = null
    }
  }

  return (
    <div className="space-y-4" role="tabpanel" id="panel-ai" aria-labelledby="tab-ai">
      <p className="text-sm text-muted-foreground">
        Ask the assistant about this server. Configure your own provider in Settings.
      </p>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <div className="panel p-4 space-y-3 max-h-[50vh] overflow-y-auto">
        {messages.map((m, i) => (
          <div key={i} className={m.role === 'user' ? 'text-right' : 'text-left'}>
            <span className="inline-block rounded-lg bg-secondary px-3 py-2 text-sm whitespace-pre-wrap">
              {m.text || (m.role === 'assistant' && busy ? '…' : '')}
            </span>
          </div>
        ))}
      </div>
      <form onSubmit={send} className="flex gap-2">
        <Input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask about this server…" disabled={busy} />
        <Button type="submit" disabled={busy || !input.trim()}>Send</Button>
        {busy ? (
          <Button type="button" variant="secondary" onClick={() => abortRef.current?.abort()}>Stop</Button>
        ) : null}
      </form>
    </div>
  )
}
