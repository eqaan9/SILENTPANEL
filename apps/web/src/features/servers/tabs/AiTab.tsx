import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  KeyRound,
  Loader2,
  MessageSquarePlus,
  PlugZap,
  RefreshCw,
  Save,
  Send,
  Settings2,
  ShieldAlert,
  Square,
  Trash2,
  User,
  X,
} from 'lucide-react'
import { api } from '@/lib/api'
import { useData } from '@/store/DataProvider'
import { useToast } from '@/store/ToastProvider'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/badges-reexport'
import { Field, Input, Select, Textarea } from '@/components/ui/input'
import { Modal } from '@/components/ui/modal'
import { cn } from '@/lib/utils'
import type { Server } from '@/types'

type ChatMessage = { id?: string; role: string; content: string; metadata?: any; createdAt?: string }
type ChatAction = {
  id: string
  conversationId?: string | null
  toolName: string
  args?: any
  summary: string
  status: 'pending' | 'approved' | 'rejected' | 'completed' | 'failed' | string
  result?: any
  error?: string | null
  createdAt?: string
  decidedAt?: string | null
  completedAt?: string | null
}
type Conversation = { id: string; title: string; preview?: string; updatedAt?: string }
type ProgressStep = { tool: string; status: 'running' | 'done' | 'error'; error?: string }

const PROVIDER_DEFAULTS: Record<string, { name: string; baseUrl: string; model: string }> = {
  openai: { name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  'openai-compatible': { name: 'OpenAI-compatible', baseUrl: '', model: '' },
  gemini: { name: 'Google Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-2.0-flash' },
  openrouter: { name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini' },
  ollama: { name: 'Ollama (local)', baseUrl: 'http://127.0.0.1:11434/v1', model: 'llama3.1' },
}

const TOOL_LABELS: Record<string, string> = {
  get_server_info: 'Reading server info',
  get_server_logs: 'Reading server logs',
  list_installed_plugins: 'Listing plugins and mods',
  get_server_config: 'Reading server configuration',
  read_server_file: 'Reading a config file',
  get_network_info: 'Reading network status',
  set_server_motd: 'Preparing MOTD change',
  update_server_settings: 'Preparing settings change',
  install_plugin: 'Checking plugin/mod compatibility',
  uninstall_plugin: 'Preparing plugin/mod removal',
  write_plugin_config: 'Preparing config file change',
  player_action: 'Preparing player action',
  send_command: 'Preparing console command',
  create_backup: 'Preparing backup',
  change_minecraft_version: 'Checking Minecraft version compatibility',
  change_java_version: 'Checking Java compatibility',
  reinstall_server: 'Preparing reinstall/reset',
  set_connection_method: 'Preparing connection method change',
  associate_playit_tunnel: 'Preparing Playit tunnel association',
}

const SUGGESTIONS = [
  'Set up a survival server.',
  'Change my server MOTD.',
  'Explain why my server is crashing.',
  'Create a backup.',
  'Change my Minecraft version.',
  'Install this plugin.',
]

function actionTone(status: string): 'warning' | 'success' | 'danger' | 'default' {
  if (status === 'pending') return 'warning'
  if (status === 'completed' || status === 'approved') return 'success'
  if (status === 'rejected' || status === 'failed') return 'danger'
  return 'default'
}

function pretty(value: any): string {
  if (value === undefined || value === null || value === '') return ''
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

export function AiTab({ server }: { server: Server }) {
  const toast = useToast()
  const { refreshServerDetail } = useData()

  const [configLoading, setConfigLoading] = useState(true)
  const [config, setConfig] = useState<any>(null)
  const [providerName, setProviderName] = useState('OpenAI')
  const [provider, setProvider] = useState('openai')
  const [baseUrl, setBaseUrl] = useState('https://api.openai.com/v1')
  const [apiKey, setApiKey] = useState('')
  const [model, setModel] = useState('gpt-4o-mini')
  const [safetyMode, setSafetyMode] = useState('tools')
  const [temperature, setTemperature] = useState('')
  const [maxTokens, setMaxTokens] = useState('')
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null)
  const [configError, setConfigError] = useState<string | null>(null)
  const [mobileConfigOpen, setMobileConfigOpen] = useState(false)

  const [conversations, setConversations] = useState<Conversation[]>([])
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [actions, setActions] = useState<ChatAction[]>([])
  const [historyActions, setHistoryActions] = useState<ChatAction[]>([])
  const [messagesLoading, setMessagesLoading] = useState(false)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [chatError, setChatError] = useState<string | null>(null)
  const [progressSteps, setProgressSteps] = useState<ProgressStep[]>([])
  const [actionBusy, setActionBusy] = useState<string | null>(null)
  const [actionResultOpen, setActionResultOpen] = useState<Record<string, boolean>>({})
  const [deleteTarget, setDeleteTarget] = useState<Conversation | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)

  const abortRef = useRef<AbortController | null>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const lastConversationRef = useRef<string | null>(null)

  const applyConfig = useCallback((res: any) => {
    setConfig(res)
    const prov = String(res?.provider ?? 'openai')
    const defaults = PROVIDER_DEFAULTS[prov] ?? PROVIDER_DEFAULTS.openai
    setProvider(prov)
    setProviderName(String(res?.providerName || defaults.name))
    setBaseUrl(String(res?.baseUrl || ''))
    setModel(String(res?.model || ''))
    setSafetyMode(String(res?.safetyMode || 'tools'))
    setTemperature(res?.params?.temperature !== undefined && res?.params?.temperature !== null ? String(res.params.temperature) : '')
    setMaxTokens(res?.params?.maxTokens !== undefined && res?.params?.maxTokens !== null ? String(res.params.maxTokens) : '')
    setApiKey('')
  }, [])

  const loadConfig = useCallback(async () => {
    setConfigLoading(true)
    setConfigError(null)
    try {
      const res: any = await api(`/servers/${server.id}/ai/config`)
      applyConfig(res)
    } catch (cause) {
      setConfigError(cause instanceof Error ? cause.message : 'Could not load AI configuration.')
    } finally {
      setConfigLoading(false)
    }
  }, [server.id, applyConfig])

  const loadHistoryActions = useCallback(async () => {
    try {
      const res: any = await api(`/servers/${server.id}/ai/actions`)
      setHistoryActions(Array.isArray(res) ? res : [])
    } catch {
      // Non-critical: the main chat still works if history fails to load.
    }
  }, [server.id])

  const loadConversations = useCallback(async () => {
    try {
      const res: any = await api(`/servers/${server.id}/ai/conversations`)
      setConversations(Array.isArray(res) ? res : [])
      return Array.isArray(res) ? (res as Conversation[]) : []
    } catch {
      return []
    }
  }, [server.id])

  const loadConversation = useCallback(async (id: string) => {
    setMessagesLoading(true)
    setChatError(null)
    try {
      const res: any = await api(`/servers/${server.id}/ai/conversations/${id}/messages`)
      setConversationId(id)
      lastConversationRef.current = id
      setMessages(Array.isArray(res?.messages) ? res.messages : [])
      setActions(Array.isArray(res?.actions) ? res.actions : [])
      setProgressSteps([])
    } catch (cause) {
      toast.error('Could not load conversation', cause instanceof Error ? cause.message : 'Please try again.')
    } finally {
      setMessagesLoading(false)
    }
  }, [server.id, toast])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      await loadConfig()
      const [list] = await Promise.all([loadConversations(), loadHistoryActions()])
      if (cancelled) return
      if (list.length > 0) void loadConversation(list[0].id)
    })()
    return () => { cancelled = true }
  }, [server.id, loadConfig, loadConversations, loadHistoryActions, loadConversation])

  useEffect(() => {
    return () => { abortRef.current?.abort() }
  }, [])

  useEffect(() => {
    // Scroll only the chat message container, never the window.
    const el = messagesEndRef.current
    if (el?.parentElement) el.parentElement.scrollTop = el.parentElement.scrollHeight
  }, [messages, progressSteps])

  const newConversation = () => {
    abortRef.current?.abort()
    setConversationId(null)
    lastConversationRef.current = null
    setMessages([])
    setActions([])
    setProgressSteps([])
    setChatError(null)
    setInput('')
    textareaRef.current?.focus()
  }

  const deleteConversation = async () => {
    if (!deleteTarget) return
    setActionBusy('delete-conversation')
    try {
      await api(`/servers/${server.id}/ai/conversations/${deleteTarget.id}`, { method: 'DELETE' })
      toast.success('Conversation deleted', 'The conversation was removed from your history.')
      const wasCurrent = conversationId === deleteTarget.id
      setDeleteTarget(null)
      const list = await loadConversations()
      await loadHistoryActions()
      if (wasCurrent) {
        if (list.length > 0) await loadConversation(list[0].id)
        else newConversation()
      }
    } catch (cause) {
      toast.error('Could not delete conversation', cause instanceof Error ? cause.message : 'Please try again.')
    } finally {
      setActionBusy(null)
    }
  }

  const configPayload = () => ({
    providerName: providerName.trim() || provider,
    provider,
    baseUrl: baseUrl.trim(),
    model: model.trim(),
    apiKey: apiKey.trim() || undefined,
    safetyMode,
    temperature: temperature.trim() === '' ? undefined : Number(temperature),
    maxTokens: maxTokens.trim() === '' ? undefined : Number(maxTokens),
  })

  const saveConfig = async (event: FormEvent) => {
    event.preventDefault()
    if (saving) return
    setConfigError(null)
    setTestResult(null)
    if (provider === 'openai-compatible' && !baseUrl.trim()) {
      setConfigError('Enter the API base URL for the OpenAI-compatible provider.')
      return
    }
    if (temperature.trim() !== '' && (Number.isNaN(Number(temperature)) || Number(temperature) < 0 || Number(temperature) > 2)) {
      setConfigError('Temperature must be a number between 0 and 2.')
      return
    }
    if (maxTokens.trim() !== '' && (!Number.isInteger(Number(maxTokens)) || Number(maxTokens) < 1)) {
      setConfigError('Max tokens must be a positive integer.')
      return
    }
    setSaving(true)
    try {
      await api(`/servers/${server.id}/ai/config`, { method: 'POST', body: configPayload() })
      const fresh: any = await api(`/servers/${server.id}/ai/config`)
      applyConfig(fresh)
      toast.success('AI configuration saved', 'Your provider credentials are stored encrypted and the key is not shown again.')
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Could not save AI configuration.'
      setConfigError(message)
      toast.error('Could not save configuration', message)
    } finally {
      setSaving(false)
    }
  }

  const testConnection = async () => {
    if (testing) return
    setTesting(true)
    setConfigError(null)
    setTestResult(null)
    try {
      const res: any = await api(`/servers/${server.id}/ai/config/test`, { method: 'POST', body: configPayload() })
      const message = res?.message ? `${res.message}${res.models ? ` (${res.models} models available)` : ''}` : 'Connection successful.'
      setTestResult({ ok: true, message })
      toast.success('Connection successful', message)
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Connection test failed.'
      setTestResult({ ok: false, message })
      toast.error('Connection test failed', message)
    } finally {
      setTesting(false)
    }
  }

  const removeConfig = async () => {
    setSaving(true)
    setConfigError(null)
    try {
      await api(`/servers/${server.id}/ai/config`, { method: 'DELETE' })
      await loadConfig()
      toast.success('AI configuration removed', 'The saved provider settings for this server were deleted.')
    } catch (cause) {
      toast.error('Could not remove configuration', cause instanceof Error ? cause.message : 'Please try again.')
    } finally {
      setSaving(false)
    }
  }

  const updateLastAssistant = (updater: (content: string) => string) => {
    setMessages((current) => {
      const copy = [...current]
      for (let i = copy.length - 1; i >= 0; i -= 1) {
        if (copy[i].role === 'assistant') {
          copy[i] = { ...copy[i], content: updater(copy[i].content) }
          break
        }
      }
      return copy
    })
  }

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim()
    if (!text || busy) return
    if (text.length > 4000) {
      setChatError('Message is too long. Keep it under 4000 characters.')
      return
    }
    if (!config?.configured) {
      setChatError('Configure and save your AI provider first in the AI configuration panel.')
      setMobileConfigOpen(true)
      return
    }
    setInput('')
    setChatError(null)
    setProgressSteps([])
    setMessages((current) => [
      ...current,
      { role: 'user', content: text },
      { role: 'assistant', content: '' },
    ])
    setBusy(true)
    const ctrl = new AbortController()
    abortRef.current = ctrl
    const token = localStorage.getItem('sp_token')
    try {
      const res = await fetch(`/api/v1/servers/${server.id}/ai/chat/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ message: text, conversationId: conversationId ?? undefined }),
        signal: ctrl.signal,
      })
      if (!res.ok || !res.body) {
        const raw = await res.text().catch(() => '')
        let message = `AI request failed (${res.status})`
        try {
          const parsed = JSON.parse(raw)
          if (parsed?.message) message = Array.isArray(parsed.message) ? parsed.message.join(', ') : String(parsed.message)
        } catch {
          if (raw) message = raw.slice(0, 300)
        }
        throw new Error(message)
      }
      const reader = res.body.getReader()
      const dec = new TextDecoder()
      let buf = ''
      const handleEvent = (event: any) => {
        if (!event || typeof event !== 'object') return
        switch (event.type) {
          case 'conversation':
            if (event.conversationId) {
              setConversationId(event.conversationId)
              lastConversationRef.current = event.conversationId
            }
            break
          case 'user_message':
            setMessages((current) => {
              const copy = [...current]
              for (let i = copy.length - 1; i >= 0; i -= 1) {
                if (copy[i].role === 'user' && !copy[i].id) {
                  copy[i] = { ...copy[i], id: event.id }
                  break
                }
              }
              return copy
            })
            break
          case 'text':
            if (typeof event.text === 'string' && event.text) updateLastAssistant((content) => content + event.text)
            break
          case 'tool_started':
            setProgressSteps((current) => [...current, { tool: event.tool, status: 'running' }])
            break
          case 'tool_result':
            setProgressSteps((current) => {
              const copy = [...current]
              for (let i = copy.length - 1; i >= 0; i -= 1) {
                if (copy[i].tool === event.tool && copy[i].status === 'running') {
                  copy[i] = { ...copy[i], status: event.ok ? 'done' : 'error', error: event.error }
                  break
                }
              }
              return copy
            })
            break
          case 'action':
            if (event.action?.id) {
              setActions((current) => (current.some((a) => a.id === event.action.id) ? current : [...current, event.action]))
              setHistoryActions((current) => (current.some((a) => a.id === event.action.id) ? current : [event.action, ...current]))
            }
            break
          case 'error':
            setChatError(String(event.error || 'The AI provider returned an error.'))
            updateLastAssistant((content) => (content ? `${content}\n\n(Provider error: ${event.error})` : `(Provider error: ${event.error})`))
            break
          case 'done':
            if (event.stopped) updateLastAssistant((content) => content || '(stopped)')
            break
          default:
            break
        }
      }
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buf += dec.decode(value, { stream: true })
        const blocks = buf.split('\n\n')
        buf = blocks.pop() ?? ''
        for (const block of blocks) {
          const dataLines = block
            .split('\n')
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).trim())
          if (dataLines.length === 0) continue
          const payload = dataLines.join('\n')
          if (!payload || payload === '[DONE]') continue
          try {
            handleEvent(JSON.parse(payload))
          } catch {
            // Ignore malformed keep-alive chunks.
          }
        }
      }
    } catch (cause) {
      if ((cause as any)?.name === 'AbortError') {
        updateLastAssistant((content) => content || '(stopped)')
        toast.info('Generation stopped', 'The response was stopped. Partial content was saved.')
      } else {
        const message = cause instanceof Error ? cause.message : 'AI request failed.'
        setChatError(message)
        updateLastAssistant((content) => (content ? content : `(Request failed: ${message})`))
        toast.error('AI error', message)
      }
    } finally {
      setBusy(false)
      abortRef.current = null
      void loadConversations()
      void loadHistoryActions()
    }
  }

  const stopGeneration = () => {
    abortRef.current?.abort()
  }

  const submitForm = (event: FormEvent) => {
    event.preventDefault()
    void sendMessage()
  }

  const approveAction = async (action: ChatAction) => {
    setActionBusy(action.id)
    try {
      const res: any = await api(`/servers/${server.id}/ai/actions/${action.id}/approve`, { method: 'POST' })
      const updated: ChatAction = res?.action ?? res?.data ?? { ...action, status: 'completed', result: res }
      const apply = (current: ChatAction[]) => current.map((item) => (item.id === action.id ? { ...item, ...updated } : item))
      setActions(apply)
      setHistoryActions(apply)
      setActionResultOpen((current) => ({ ...current, [action.id]: true }))
      await refreshServerDetail(server.id)
      await loadHistoryActions()
      if (updated.status === 'failed' || updated.error) {
        toast.error('Action failed', updated.error ?? 'The action did not complete.')
      } else {
        toast.success('Action approved', `${action.summary} completed.`)
      }
    } catch (cause) {
      toast.error('Could not approve action', cause instanceof Error ? cause.message : 'Please try again.')
    } finally {
      setActionBusy(null)
    }
  }

  const rejectAction = async (action: ChatAction) => {
    setActionBusy(action.id)
    try {
      const res: any = await api(`/servers/${server.id}/ai/actions/${action.id}/reject`, { method: 'POST' })
      const updated: ChatAction = res?.action ?? res?.data ?? { ...action, status: 'rejected' }
      const apply = (current: ChatAction[]) => current.map((item) => (item.id === action.id ? { ...item, ...updated } : item))
      setActions(apply)
      setHistoryActions(apply)
      await loadHistoryActions()
      toast.info('Action rejected', 'The proposed change was not applied.')
    } catch (cause) {
      toast.error('Could not reject action', cause instanceof Error ? cause.message : 'Please try again.')
    } finally {
      setActionBusy(null)
    }
  }

  const changeProvider = (next: string) => {
    setProvider(next)
    const defaults = PROVIDER_DEFAULTS[next] ?? PROVIDER_DEFAULTS.openai
    if (!providerName || providerName === PROVIDER_DEFAULTS[provider]?.name) setProviderName(defaults.name)
    if (!baseUrl || baseUrl === PROVIDER_DEFAULTS[provider]?.baseUrl) setBaseUrl(defaults.baseUrl)
    if (!model || model === PROVIDER_DEFAULTS[provider]?.model) setModel(defaults.model)
  }

  const recentHistory = useMemo(() => historyActions.slice(0, 12), [historyActions])
  const activeConversation = conversations.find((item) => item.id === conversationId)
  const providers: string[] = config?.supportedProviders ?? ['openai', 'openai-compatible', 'gemini', 'openrouter', 'ollama']
  const contextSummary = `${server.software} ${server.version} · Java ${server.javaVersion ?? '?'} · ${server.state}`

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_360px]" role="tabpanel" id="panel-ai" aria-labelledby="tab-ai">
      {/* Main chat column */}
      <section className="panel flex min-h-[600px] flex-col overflow-hidden">
        <header className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-primary/30 bg-primary/10 text-primary"><Bot className="size-4" aria-hidden="true" /></span>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold text-foreground">Server AI Assistant</h2>
              <p className="truncate text-[11px] text-muted-foreground">Context: {contextSummary}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button variant="secondary" size="sm" onClick={newConversation} disabled={busy}>
              <MessageSquarePlus className="size-3.5" aria-hidden="true" /> New conversation
            </Button>
            <Button variant="ghost" size="sm" className="lg:hidden" onClick={() => setMobileConfigOpen((open) => !open)} aria-expanded={mobileConfigOpen}>
              <Settings2 className="size-3.5" aria-hidden="true" /> AI config {mobileConfigOpen ? <ChevronUp className="size-3.5" aria-hidden="true" /> : <ChevronDown className="size-3.5" aria-hidden="true" />}
            </Button>
          </div>
        </header>

        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-secondary/15 px-4 py-2.5">
          <LabelText>Conversation</LabelText>
          <Select
            aria-label="Conversation history"
            className="h-8 min-w-[200px] max-w-full flex-1 text-xs sm:max-w-[340px]"
            value={conversationId ?? ''}
            onChange={(event) => {
              const next = event.target.value
              if (!next) newConversation()
              else if (next !== conversationId) void loadConversation(next)
            }}
            disabled={busy || messagesLoading}
          >
            <option value="">New conversation</option>
            {conversations.map((item) => (
              <option key={item.id} value={item.id}>{item.title || 'Untitled conversation'}</option>
            ))}
          </Select>
          {activeConversation ? (
            <Button variant="ghost" size="sm" onClick={() => setDeleteTarget(activeConversation)} disabled={busy || actionBusy !== null} aria-label="Delete current conversation">
              <Trash2 className="size-3.5" aria-hidden="true" />
            </Button>
          ) : null}
          {!configLoading && config ? (
            <Chip tone={config.configured ? 'success' : 'warning'} className="ml-auto">
              {config.configured ? `${providerName || provider} · ${model || 'default model'}` : 'Provider not configured'}
            </Chip>
          ) : null}
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4" aria-live="polite">
          {messagesLoading ? (
            <div className="flex h-full min-h-[240px] items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" /> Loading conversation…
            </div>
          ) : messages.length === 0 ? (
            <div className="mx-auto flex max-w-xl flex-col items-center justify-center py-10 text-center">
              <span className="flex size-12 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 text-primary"><Bot className="size-6" aria-hidden="true" /></span>
              <h3 className="mt-3 text-base font-semibold text-foreground">Ask about {server.name}</h3>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-muted-foreground">
                The assistant sees this server's software, version, runtime, logs, configuration and installed plugins. It can read server data and propose real management actions, which you approve before they run.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                {SUGGESTIONS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => { setInput(suggestion); textareaRef.current?.focus() }}
                    disabled={busy}
                    className="rounded-full border border-border bg-secondary/30 px-3 py-1.5 text-[11px] text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground disabled:opacity-50"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {messages.map((message, index) => {
                const isUser = message.role === 'user'
                return (
                  <div key={message.id ?? `${message.role}-${index}`} className={cn('flex gap-2.5', isUser ? 'justify-end' : 'justify-start')}>
                    {!isUser ? (
                      <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border border-primary/25 bg-primary/10 text-primary"><Bot className="size-3.5" aria-hidden="true" /></span>
                    ) : null}
                    <div className={cn('max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed', isUser ? 'rounded-br-md bg-primary text-primary-foreground' : 'rounded-bl-md border border-border bg-secondary/30 text-foreground')}>
                      {message.content ? (
                        <p className="whitespace-pre-wrap break-words">{message.content}</p>
                      ) : (
                        <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> Thinking…</p>
                      )}
                      {message.metadata?.stopped ? <p className="mt-1.5 text-[10.5px] italic opacity-70">Generation stopped</p> : null}
                      {message.metadata?.error && !message.content ? <p className="text-xs text-danger">{message.metadata.error}</p> : null}
                    </div>
                    {isUser ? (
                      <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border border-border bg-secondary/50 text-muted-foreground"><User className="size-3.5" aria-hidden="true" /></span>
                    ) : null}
                  </div>
                )
              })}
              {progressSteps.length > 0 ? (
                <div className="ml-9 max-w-[85%] space-y-1.5 rounded-[var(--radius-control)] border border-border bg-card/60 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Action progress</p>
                  {progressSteps.map((step, index) => (
                    <div key={`${step.tool}-${index}`} className="flex items-start gap-2 text-xs">
                      {step.status === 'running' ? <Loader2 className="mt-0.5 size-3.5 shrink-0 animate-spin text-primary" aria-hidden="true" /> : step.status === 'done' ? <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden="true" /> : <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-danger" aria-hidden="true" />}
                      <span className={cn(step.status === 'error' ? 'text-danger' : 'text-muted-foreground')}>
                        {TOOL_LABELS[step.tool] ?? `Running ${step.tool}`}
                        {step.error ? ` — ${step.error}` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}
              {actions.length > 0 ? (
                <div className="space-y-2.5">
                  {actions.map((action) => (
                    <ActionCard
                      key={action.id}
                      action={action}
                      busy={actionBusy === action.id || (busy && actionBusy !== null)}
                      resultOpen={Boolean(actionResultOpen[action.id])}
                      onToggleResult={() => setActionResultOpen((current) => ({ ...current, [action.id]: !current[action.id] }))}
                      onApprove={() => void approveAction(action)}
                      onReject={() => void rejectAction(action)}
                    />
                  ))}
                </div>
              ) : null}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        <div className="border-t border-border px-4 py-3">
          {chatError ? (
            <div className="mb-2.5 flex items-start justify-between gap-2 rounded-[var(--radius-control)] border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger" role="alert">
              <span className="flex items-start gap-1.5"><AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" /> {chatError}</span>
              <button type="button" onClick={() => setChatError(null)} className="shrink-0 opacity-75 hover:opacity-100" aria-label="Dismiss error"><X className="size-3.5" /></button>
            </div>
          ) : null}
          {!configLoading && config && !config.configured ? (
            <div className="mb-2.5 flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
              <span className="flex items-start gap-1.5"><KeyRound className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" /> Save your AI provider configuration before sending a message.</span>
              <button type="button" onClick={() => { setMobileConfigOpen(true); if (window.innerWidth >= 1024) document.getElementById('ai-config-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }} className="shrink-0 font-semibold underline underline-offset-2 lg:hidden">Open config</button>
            </div>
          ) : null}
          <form onSubmit={submitForm} className="flex items-end gap-2">
            <Textarea
              ref={textareaRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault()
                  void sendMessage()
                }
              }}
              rows={2}
              placeholder={config?.configured ? `Ask about ${server.name} or request a server change…` : 'Configure your AI provider to start chatting…'}
              disabled={busy}
              className="min-h-[58px] flex-1 resize-y text-sm"
              aria-label="Message the AI assistant"
            />
            {busy ? (
              <Button type="button" variant="danger" onClick={stopGeneration} className="shrink-0">
                <Square className="size-3.5" aria-hidden="true" /> Stop
              </Button>
            ) : (
              <Button type="submit" variant="primary" disabled={!input.trim() || !config?.configured} className="shrink-0">
                <Send className="size-4" aria-hidden="true" /> Send
              </Button>
            )}
          </form>
          <p className="mt-1.5 text-[10.5px] text-muted-foreground">
            Enter sends · Shift+Enter adds a new line. The assistant never gets host shell access; important and destructive actions need your approval.
          </p>
        </div>
      </section>

      {/* Config + history sidebar */}
      <aside id="ai-config-panel" className={cn('space-y-4', mobileConfigOpen ? 'block' : 'hidden lg:block')}>
        <section className="panel p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="section-title flex items-center gap-2"><PlugZap className="size-4 text-primary" aria-hidden="true" /> AI configuration</h2>
            <Chip tone={config?.configured ? 'success' : 'default'}>{config?.configured ? 'Configured' : 'Not saved'}</Chip>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
            Bring your own key (BYOK). Works with any supported or OpenAI-compatible provider. The saved API key is encrypted and is never returned to the browser.
          </p>

          {configLoading ? (
            <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> Loading configuration…</p>
          ) : (
            <form onSubmit={saveConfig} className="mt-4 space-y-3">
              <Field label="Provider type">
                <Select value={provider} onChange={(event) => changeProvider(event.target.value)} disabled={saving || testing}>
                  {providers.map((item) => (
                    <option key={item} value={item}>{PROVIDER_DEFAULTS[item]?.name ?? item}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Provider name" hint="A label for your own reference.">
                <Input value={providerName} onChange={(event) => setProviderName(event.target.value)} placeholder="My OpenAI account" disabled={saving || testing} />
              </Field>
              <Field label="API base URL">
                <Input value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} placeholder={PROVIDER_DEFAULTS[provider]?.baseUrl || 'https://api.example.com/v1'} disabled={saving || testing} />
              </Field>
              <Field label="API key" hint={config?.apiKeySet ? 'A saved key exists. Leave blank to keep it; enter a new key to replace it.' : 'Stored encrypted on the backend and never shown again.'}>
                <Input
                  type="password"
                  autoComplete="new-password"
                  value={apiKey}
                  onChange={(event) => setApiKey(event.target.value)}
                  placeholder={config?.apiKeySet ? '•••••••• saved — leave blank to keep' : 'Enter your provider API key'}
                  disabled={saving || testing}
                />
              </Field>
              <Field label="Model name">
                <Input value={model} onChange={(event) => setModel(event.target.value)} placeholder={PROVIDER_DEFAULTS[provider]?.model || 'model-id'} disabled={saving || testing} />
              </Field>
              <div className="grid grid-cols-2 gap-2.5">
                <Field label="Temperature" hint="Optional, 0–2">
                  <Input value={temperature} onChange={(event) => setTemperature(event.target.value)} placeholder="0.7" inputMode="decimal" disabled={saving || testing} />
                </Field>
                <Field label="Max tokens" hint="Optional">
                  <Input value={maxTokens} onChange={(event) => setMaxTokens(event.target.value)} placeholder="2048" inputMode="numeric" disabled={saving || testing} />
                </Field>
              </div>
              <Field label="Assistant behaviour">
                <Select value={safetyMode} onChange={(event) => setSafetyMode(event.target.value)} disabled={saving || testing}>
                  <option value="tools">Server tools with approval for changes</option>
                  <option value="read-only">Read-only answers (no server changes)</option>
                </Select>
              </Field>

              {configError ? (
                <p className="flex items-start gap-1.5 rounded-[var(--radius-control)] border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger" role="alert">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" /> {configError}
                </p>
              ) : null}
              {testResult ? (
                <p className={cn('flex items-start gap-1.5 rounded-[var(--radius-control)] border px-3 py-2 text-xs', testResult.ok ? 'border-success/30 bg-success/10 text-success' : 'border-danger/30 bg-danger/10 text-danger')} role="status">
                  {testResult.ok ? <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" /> : <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />}
                  {testResult.message}
                </p>
              ) : null}

              <div className="flex flex-wrap gap-2">
                <Button type="submit" variant="primary" loading={saving} disabled={saving || testing}>
                  {!saving ? <Save className="size-4" aria-hidden="true" /> : null} Save configuration
                </Button>
                <Button type="button" variant="secondary" loading={testing} onClick={() => void testConnection()} disabled={saving || testing}>
                  {!testing ? <RefreshCw className="size-3.5" aria-hidden="true" /> : null} Test connection
                </Button>
              </div>
              {config?.configured ? (
                <Button type="button" variant="ghost" size="sm" onClick={() => void removeConfig()} disabled={saving || testing} className="text-danger">
                  <Trash2 className="size-3.5" aria-hidden="true" /> Remove saved configuration
                </Button>
              ) : null}
            </form>
          )}
        </section>

        <section className="panel p-4">
          <button type="button" className="flex w-full items-center justify-between gap-2 text-left" onClick={() => setHistoryOpen((open) => !open)} aria-expanded={historyOpen}>
            <span className="section-title flex items-center gap-2"><Clock className="size-4 text-primary" aria-hidden="true" /> Action history</span>
            <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">{recentHistory.length} {historyOpen ? <ChevronUp className="size-3.5" aria-hidden="true" /> : <ChevronDown className="size-3.5" aria-hidden="true" />}</span>
          </button>
          {historyOpen ? (
            recentHistory.length === 0 ? (
              <p className="mt-3 text-xs text-muted-foreground">No AI actions yet. Proposed changes appear here and in the chat for approval.</p>
            ) : (
              <div className="mt-3 space-y-2">
                {recentHistory.map((action) => (
                  <div key={action.id} className="rounded-[var(--radius-control)] border border-border bg-secondary/20 p-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-1.5">
                      <p className="min-w-0 flex-1 text-[11px] font-medium text-foreground">{action.summary}</p>
                      <Chip tone={actionTone(action.status)} className="h-5">{action.status}</Chip>
                    </div>
                    <p className="mt-1 text-[10.5px] text-muted-foreground">
                      {action.createdAt ? new Date(action.createdAt).toLocaleString() : ''} · {action.toolName}
                    </p>
                    {action.error ? <p className="mt-1 text-[10.5px] text-danger">{action.error}</p> : null}
                  </div>
                ))}
              </div>
            )
          ) : (
            <p className="mt-2 text-[11px] text-muted-foreground">Recent AI-proposed changes and their results. Expand to view history.</p>
          )}
        </section>
      </aside>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => (!actionBusy ? setDeleteTarget(null) : undefined)}
        title="Delete conversation"
        description="This removes the conversation and its pending proposals from your history. This cannot be undone."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteTarget(null)} disabled={actionBusy === 'delete-conversation'}>Cancel</Button>
            <Button variant="danger" onClick={() => void deleteConversation()} loading={actionBusy === 'delete-conversation'}>Delete conversation</Button>
          </>
        }
      >
        <p className="text-sm text-muted-foreground">{deleteTarget?.title || 'This conversation'} will be deleted for your account on this server.</p>
      </Modal>
    </div>
  )
}

function LabelText({ children }: { children: string }) {
  return <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">{children}</span>
}

function ActionCard({
  action,
  busy,
  resultOpen,
  onToggleResult,
  onApprove,
  onReject,
}: {
  action: ChatAction
  busy: boolean
  resultOpen: boolean
  onToggleResult: () => void
  onApprove: () => void
  onReject: () => void
}) {
  const pending = action.status === 'pending'
  const hasResult = action.result !== undefined && action.result !== null && action.result !== ''
  const prettyResult = pretty(action.result)
  return (
    <article className="rounded-[var(--radius-card)] border border-border bg-card/75 p-3.5 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2">
          <span className={cn('mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full', pending ? 'bg-warning/15 text-warning' : action.status === 'failed' || action.status === 'rejected' ? 'bg-danger/15 text-danger' : 'bg-success/15 text-success')}>
            {pending ? <ShieldAlert className="size-3.5" aria-hidden="true" /> : action.status === 'rejected' || action.status === 'failed' ? <X className="size-3.5" aria-hidden="true" /> : <Check className="size-3.5" aria-hidden="true" />}
          </span>
          <div className="min-w-0">
            <p className="font-semibold text-foreground">{TOOL_LABELS[action.toolName] ?? action.toolName}</p>
            <p className="mt-0.5 break-words text-muted-foreground">{action.summary}</p>
          </div>
        </div>
        <Chip tone={actionTone(action.status)}>{action.status === 'completed' ? 'Completed' : action.status === 'pending' ? 'Needs approval' : action.status === 'approved' ? 'Approved' : action.status}</Chip>
      </div>

      {pending ? (
        <>
          <div className="mt-3 rounded-lg border border-border bg-secondary/25 p-2.5 font-mono text-[10.5px] leading-relaxed text-muted-foreground">
            <p className="mb-1 font-sans text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Proposed changes</p>
            <pre className="max-h-36 overflow-auto whitespace-pre-wrap break-words">{pretty(action.args)}</pre>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="primary" size="sm" onClick={onApprove} loading={busy} disabled={busy}>
              {busy ? null : <Check className="size-3.5" aria-hidden="true" />} Approve &amp; run
            </Button>
            <Button variant="secondary" size="sm" onClick={onReject} disabled={busy}>
              <X className="size-3.5" aria-hidden="true" /> Reject
            </Button>
          </div>
        </>
      ) : null}

      {action.error ? (
        <p className="mt-3 flex items-start gap-1.5 rounded-lg border border-danger/30 bg-danger/10 px-2.5 py-2 text-[11px] text-danger">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" /> {action.error}
        </p>
      ) : null}

      {hasResult ? (
        <div className="mt-3">
          <button type="button" onClick={onToggleResult} className="flex items-center gap-1.5 text-[11px] font-medium text-primary hover:underline" aria-expanded={resultOpen}>
            {resultOpen ? <ChevronUp className="size-3.5" aria-hidden="true" /> : <ChevronDown className="size-3.5" aria-hidden="true" />}
            {resultOpen ? 'Hide result' : 'View result'}
          </button>
          {resultOpen ? (
            <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-secondary/25 p-2.5 font-mono text-[10.5px] leading-relaxed text-muted-foreground">{prettyResult || 'Completed with no return data.'}</pre>
          ) : action.status === 'completed' ? (
            <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-success"><CheckCircle2 className="size-3.5" aria-hidden="true" /> Applied successfully. The server data was refreshed.</p>
          ) : null}
        </div>
      ) : null}
    </article>
  )
}
