import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import {
  AlertTriangle, Bold, Eraser, Image as ImageIcon, Italic, Palette, RotateCcw, Save,
  Settings2, Strikethrough, Terminal, Trash2, Underline, Upload,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Field, Input, Textarea } from '@/components/ui/input'
import { Chip } from '@/components/ui/badges-reexport'
import { api } from '@/lib/api'
import { useData } from '@/store/DataProvider'
import { useToast } from '@/store/ToastProvider'
import { formatMemory } from '@/lib/utils'
import { JOIN_INPUT_HINT, isValidHostAddress } from '@/lib/address'
import type { Server } from '@/types'

const MOTD_COLORS = [
  ['0', 'Black', '#000000'], ['1', 'Dark blue', '#0000aa'], ['2', 'Dark green', '#00aa00'], ['3', 'Dark aqua', '#00aaaa'],
  ['4', 'Dark red', '#aa0000'], ['5', 'Dark purple', '#aa00aa'], ['6', 'Gold', '#ffaa00'], ['7', 'Gray', '#aaaaaa'],
  ['8', 'Dark gray', '#555555'], ['9', 'Blue', '#5555ff'], ['a', 'Green', '#55ff55'], ['b', 'Aqua', '#55ffff'],
  ['c', 'Red', '#ff5555'], ['d', 'Light purple', '#ff55ff'], ['e', 'Yellow', '#ffff55'], ['f', 'White', '#ffffff'],
] as const

const CODE_HEX: Record<string, string> = Object.fromEntries(MOTD_COLORS.map(([code, , hex]) => [code, hex]))

const MOTD_PRESETS = [
  { label: 'Calm teal', value: '§bSILENTPANEL§r §7Survival\n§fA calm place to build' },
  { label: 'Warm welcome', value: '§6§lWelcome to §e§lSILENTPANEL\n§7Vanilla survival · §aSeason 1' },
  { label: 'Minimal', value: '§fSILENTPANEL §8· §7survival\n§7Build, explore, belong' },
]

function visibleLength(line: string) {
  return line.replace(/§./g, '').length
}

function renderMotdLine(line: string, prefix: string): ReactNode[] {
  const parts: ReactNode[] = []
  let color = '#ffffff'
  let bold = false, italic = false, underline = false, strike = false
  let buffer = '', key = 0
  const flush = () => {
    if (!buffer) return
    parts.push(
      <span key={`${prefix}-${key++}`} style={{ color, fontWeight: bold ? 700 : 400, fontStyle: italic ? 'italic' : 'normal', textDecoration: [underline ? 'underline' : '', strike ? 'line-through' : ''].filter(Boolean).join(' ') || 'none' }}>
        {buffer}
      </span>,
    )
    buffer = ''
  }
  for (let i = 0; i < line.length; i += 1) {
    if (line[i] === '§' && i + 1 < line.length) {
      flush()
      const code = line[i + 1].toLowerCase()
      i += 1
      if (CODE_HEX[code]) { color = CODE_HEX[code]; bold = italic = underline = strike = false }
      else if (code === 'l') bold = true
      else if (code === 'o') italic = true
      else if (code === 'n') underline = true
      else if (code === 'm') strike = true
      else if (code === 'r') { color = '#ffffff'; bold = italic = underline = strike = false }
      continue
    }
    buffer += line[i]
  }
  flush()
  return parts.length ? parts : [<span key={`${prefix}-empty`}>&nbsp;</span>]
}

function formFrom(server: Server) {
  const props = server.properties ?? {}
  return {
    name: server.name,
    description: server.description ?? '',
    joinAddress: server.joinAddress,
    motd: String(props.motd ?? 'A SILENTPANEL Minecraft Server'),
    onlineMode: props.onlineMode !== false,
    javaFlags: server.startup.javaFlags,
    autoRestart: server.startup.autoRestart,
  }
}

export function SettingsTab({ server }: { server: Server }) {
  const { api: dataApi, refreshServer } = useData()
  const toast = useToast()
  const nameId = useId(), descId = useId(), joinId = useId(), motdId = useId(), javaId = useId()
  const iconInputRef = useRef<HTMLInputElement>(null)
  const coverInputRef = useRef<HTMLInputElement>(null)
  const motdRef = useRef<HTMLTextAreaElement>(null)
  const [form, setForm] = useState(() => formFrom(server))
  const [baseline, setBaseline] = useState(() => formFrom(server))
  const [errors, setErrors] = useState<Record<string, string | undefined>>({})
  const [saving, setSaving] = useState(false)
  const [iconBusy, setIconBusy] = useState(false)
  const [iconUrl, setIconUrl] = useState<string | null>(server.iconUrl ?? null)
  const [coverBusy, setCoverBusy] = useState(false)
  const [coverUrl, setCoverUrl] = useState<string | null>(server.coverUrl ?? null)
  const [restartRequired, setRestartRequired] = useState(false)

  useEffect(() => {
    const next = formFrom(server)
    setForm(next)
    setBaseline(next)
    setIconUrl(server.iconUrl ?? null)
    setCoverUrl(server.coverUrl ?? null)
  }, [server.id])

  const dirty = JSON.stringify(form) !== JSON.stringify(baseline)
  const motdLines = form.motd.split('\n').slice(0, 2)
  const usage = useMemo(() => form.motd.split('\n').map((line) => visibleLength(line)), [form.motd])

  const update = (key: keyof typeof form, value: string | boolean) => {
    setForm((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
  }

  const insertCode = (code: string) => {
    const start = motdRef.current?.selectionStart ?? form.motd.length
    const end = motdRef.current?.selectionEnd ?? start
    const next = `${form.motd.slice(0, start)}§${code}${form.motd.slice(end)}`
    const lines = next.split('\n')
    if (lines.length > 2) return toast.error('Two lines maximum', 'The MOTD can have at most two lines.')
    if (lines.some((line) => visibleLength(line) > 59)) return toast.error('Line too long', 'Keep each MOTD line to 59 visible characters.')
    update('motd', next)
    requestAnimationFrame(() => {
      motdRef.current?.focus()
      motdRef.current?.setSelectionRange(start + 2, start + 2)
    })
  }

  const resizeIcon = (file: File): Promise<File> =>
    new Promise((resolve, reject) => {
      if (!file.type.startsWith('image/')) return reject(new Error('Choose an image file (PNG, JPG or WebP).'))
      if (file.size > 4 * 1024 * 1024) return reject(new Error('Image must be 4 MB or smaller.'))
      const url = URL.createObjectURL(file)
      const img = new Image()
      img.onload = () => {
        URL.revokeObjectURL(url)
        const canvas = document.createElement('canvas')
        canvas.width = 64
        canvas.height = 64
        const ctx = canvas.getContext('2d')
        if (!ctx) return reject(new Error('Your browser could not resize the image.'))
        const side = Math.min(img.width, img.height)
        ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 64, 64)
        canvas.toBlob((blob) => {
          if (!blob) return reject(new Error('Could not create the 64x64 icon.'))
          resolve(new File([blob], 'server-icon.png', { type: 'image/png' }))
        }, 'image/png')
      }
      img.onerror = () => {
        URL.revokeObjectURL(url)
        reject(new Error('The image could not be read.'))
      }
      img.src = url
    })

  const handleIconSelect = async (event: ChangeEvent<HTMLInputElement>) => {
    const original = event.target.files?.[0]
    event.target.value = ''
    if (!original) return
    setIconBusy(true)
    try {
      const resized = await resizeIcon(original)
      const body = new FormData()
      body.append('file', resized, 'server-icon.png')
      const res: any = await api(`/servers/${server.id}/icon`, { method: 'POST', body })
      setIconUrl(res?.iconUrl ?? null)
      setRestartRequired(Boolean(res?.restartRequired))
      toast.success('Server icon updated', 'The 64x64 icon was written to server-icon.png. Restart the server to apply it.')
      await refreshServer(server.id)
    } catch (cause) {
      toast.error('Icon upload failed', cause instanceof Error ? cause.message : 'Could not upload the icon.')
    } finally {
      setIconBusy(false)
    }
  }

  const handleRemoveIcon = async () => {
    setIconBusy(true)
    try {
      await api(`/servers/${server.id}/icon`, { method: 'DELETE' })
      setIconUrl(null)
      setRestartRequired(true)
      toast.success('Server icon removed', 'The icon was removed from the server.')
      await refreshServer(server.id)
    } catch (cause) {
      toast.error('Could not remove icon', cause instanceof Error ? cause.message : 'Please try again.')
    } finally {
      setIconBusy(false)
    }
  }

  const resizeCover = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      if (!file.type.startsWith('image/')) return reject(new Error('Choose an image file (PNG, JPG or WebP).'))
      if (file.size > 8 * 1024 * 1024) return reject(new Error('Image must be 8 MB or smaller.'))
      const url = URL.createObjectURL(file)
      const img = new Image()
      img.onload = () => {
        URL.revokeObjectURL(url)
        const maxW = 960
        const maxH = 540
        const scale = Math.min(1, maxW / img.width, maxH / img.height)
        const width = Math.max(1, Math.round(img.width * scale))
        const height = Math.max(1, Math.round(img.height * scale))
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) return reject(new Error('Your browser could not resize the image.'))
        ctx.drawImage(img, 0, 0, width, height)
        let quality = 0.85
        let dataUrl = canvas.toDataURL('image/jpeg', quality)
        while (dataUrl.length > 1_400_000 && quality > 0.4) {
          quality -= 0.1
          dataUrl = canvas.toDataURL('image/jpeg', quality)
        }
        resolve(dataUrl)
      }
      img.onerror = () => {
        URL.revokeObjectURL(url)
        reject(new Error('The image could not be read.'))
      }
      img.src = url
    })

  const handleCoverSelect = async (event: ChangeEvent<HTMLInputElement>) => {
    const original = event.target.files?.[0]
    event.target.value = ''
    if (!original) return
    setCoverBusy(true)
    try {
      const dataUrl = await resizeCover(original)
      await dataApi.updateServer(server.id, { cover: dataUrl })
      setCoverUrl(dataUrl)
      toast.success('Server logo updated', 'The new logo now appears on your server card and server header.')
      await refreshServer(server.id)
    } catch (cause) {
      toast.error('Logo upload failed', cause instanceof Error ? cause.message : 'Could not upload the logo.')
    } finally {
      setCoverBusy(false)
    }
  }

  const handleRemoveCover = async () => {
    setCoverBusy(true)
    try {
      await dataApi.updateServer(server.id, { cover: null })
      setCoverUrl(null)
      toast.success('Server logo removed', 'The default cover is shown again.')
      await refreshServer(server.id)
    } catch (cause) {
      toast.error('Could not remove logo', cause instanceof Error ? cause.message : 'Please try again.')
    } finally {
      setCoverBusy(false)
    }
  }

  const validate = () => {
    const next: Record<string, string | undefined> = {}
    const name = form.name.trim()
    if (name.length < 2 || name.length > 48) next.name = 'Server name must be 2–48 characters.'
    const address = form.joinAddress.trim().toLowerCase()
    if (!address) next.joinAddress = 'Enter a join address.'
    else if (!isValidHostAddress(address)) next.joinAddress = JOIN_INPUT_HINT
    const lines = form.motd.split('\n')
    if (lines.length > 2) next.motd = 'The MOTD can have at most two lines.'
    else if (lines.some((line) => visibleLength(line) > 59)) next.motd = 'Keep each MOTD line to 59 visible characters.'
    if (form.description.length > 300) next.description = 'Description must be 300 characters or fewer.'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving || !validate()) return
    setSaving(true)
    try {
      const updated = await dataApi.updateServer(server.id, {
        name: form.name.trim(),
        description: form.description.trim(),
        joinAddress: form.joinAddress.trim().toLowerCase(),
        startup: { javaFlags: form.javaFlags.trim(), autoRestart: form.autoRestart, startupCommand: server.startup.startupCommand },
        properties: { ...(server.properties ?? {}), motd: form.motd, onlineMode: form.onlineMode },
      })
      const next = formFrom(updated)
      setForm(next)
      setBaseline(next)
      setRestartRequired(true)
      toast.success('Settings saved', 'Changes are written to the server configuration. Restart the server to apply them.')
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Settings could not be saved.'
      toast.error('Could not save settings', message)
      setErrors((current) => ({ ...current, form: message }))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate role="tabpanel" id="panel-settings" aria-labelledby="tab-settings" className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-5">
        <section className="panel p-5 sm:p-6" aria-labelledby="identity-heading">
          <div className="flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-secondary/50 text-primary"><Settings2 className="size-4" aria-hidden="true" /></span>
            <div>
              <h2 id="identity-heading" className="section-title">Server identity</h2>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">Name, description and join address shown in the panel and on your server card.</p>
            </div>
          </div>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Field label="Server name" htmlFor={nameId} error={errors.name} required>
              <Input id={nameId} value={form.name} onChange={(event) => update('name', event.target.value)} invalid={Boolean(errors.name)} disabled={saving} />
            </Field>
            <Field label="Join address" htmlFor={joinId} error={errors.joinAddress} hint={`${JOIN_INPUT_HINT} Keep the port if your allocation is not 25565.`} required>
              <Input id={joinId} value={form.joinAddress} onChange={(event) => update('joinAddress', event.target.value)} invalid={Boolean(errors.joinAddress)} disabled={saving} autoCapitalize="none" spellCheck={false} />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Description" htmlFor={descId} error={errors.description} hint="Shown on the server card in your dashboard.">
                <Textarea id={descId} value={form.description} onChange={(event) => update('description', event.target.value)} invalid={Boolean(errors.description)} disabled={saving} className="min-h-[74px]" placeholder="A short description of your server" />
              </Field>
            </div>
          </div>
        </section>

        <section className="panel p-5 sm:p-6" aria-labelledby="appearance-heading">
          <div className="flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-secondary/50 text-primary"><ImageIcon className="size-4" aria-hidden="true" /></span>
            <div>
              <h2 id="appearance-heading" className="section-title">Server appearance</h2>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">The icon and MOTD are real Minecraft server settings. You can also upload your own logo for the server card and header.</p>
            </div>
          </div>
          <div className="mt-5 grid gap-5 lg:grid-cols-[210px_minmax(0,1fr)]">
            <div className="rounded-[var(--radius-card)] border border-border bg-secondary/25 p-4">
              <p className="text-xs font-semibold text-foreground">Server icon</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">PNG, 64 × 64 pixels. Images are cropped and resized in your browser before upload.</p>
              <div className="mt-3 flex items-center gap-3">
                <span className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-card">
                  {iconUrl ? <img src={iconUrl} alt="Server icon" className="size-16 object-cover [image-rendering:pixelated]" /> : <ImageIcon className="size-6 text-muted-foreground" aria-hidden="true" />}
                </span>
                <div className="flex flex-col gap-1.5">
                  <Button type="button" variant="secondary" size="sm" onClick={() => iconInputRef.current?.click()} loading={iconBusy}>
                    {!iconBusy ? <Upload className="size-3.5" aria-hidden="true" /> : null}
                    {iconUrl ? 'Replace' : 'Upload'}
                  </Button>
                  {iconUrl ? (
                    <Button type="button" variant="danger-ghost" size="sm" onClick={() => void handleRemoveIcon()} disabled={iconBusy}>
                      <Trash2 className="size-3.5" aria-hidden="true" /> Remove
                    </Button>
                  ) : null}
                </div>
              </div>
              <input ref={iconInputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(event) => void handleIconSelect(event)} aria-hidden="true" tabIndex={-1} />
              <p className={`mt-2 text-[11px] ${iconUrl ? 'text-success' : 'text-muted-foreground'}`}>{iconUrl ? 'Written to /server-icon.png on the node.' : 'No custom icon is set.'}</p>
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-foreground">Message of the day (MOTD)</p>
                <Chip tone="default" className="h-5 gap-1"><Palette className="size-3" aria-hidden="true" />Legacy § formatting</Chip>
              </div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">Two lines maximum. Works with Vanilla, Paper, Purpur, Fabric and Forge. Old color codes are supported by the Minecraft server list.</p>
              <div className="mt-3 flex flex-wrap items-center gap-1">
                {MOTD_COLORS.map(([code, name, hex]) => (
                  <button key={code} type="button" title={`${name} (§${code})`} aria-label={`Insert ${name} color`} onClick={() => insertCode(code)} className="size-6 rounded-md border border-white/15 transition-transform hover:scale-110" style={{ backgroundColor: hex }} />
                ))}
                <span className="mx-1 h-5 w-px bg-border" aria-hidden="true" />
                <Button type="button" variant="ghost" size="sm" onClick={() => insertCode('l')} title="Bold"><Bold className="size-3.5" aria-hidden="true" /></Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => insertCode('o')} title="Italic"><Italic className="size-3.5" aria-hidden="true" /></Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => insertCode('n')} title="Underline"><Underline className="size-3.5" aria-hidden="true" /></Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => insertCode('m')} title="Strikethrough"><Strikethrough className="size-3.5" aria-hidden="true" /></Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => insertCode('r')} title="Reset formatting"><Eraser className="size-3.5" aria-hidden="true" /> Reset</Button>
              </div>
              <div className="mt-2">
                <Field label="MOTD text" htmlFor={motdId} error={errors.motd}>
                  <Textarea ref={motdRef} id={motdId} value={form.motd} onChange={(event) => update('motd', event.target.value)} invalid={Boolean(errors.motd)} disabled={saving} rows={2} spellCheck={false} className="min-h-[64px] font-mono text-xs" />
                </Field>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                <div className="flex flex-wrap gap-2">
                  {usage.map((length, index) => <span key={index} className={length > 59 ? 'text-danger' : ''}>Line {index + 1}: {length}/59</span>)}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {MOTD_PRESETS.map((preset) => (
                    <button key={preset.label} type="button" onClick={() => update('motd', preset.value)} className="rounded-md border border-border bg-secondary/40 px-2 py-1 text-[11px] hover:border-primary/40 hover:text-foreground">{preset.label}</button>
                  ))}
                </div>
              </div>
              <div className="mt-4">
                <p className="text-[11px] font-medium text-muted-foreground">Minecraft server list preview</p>
                <div className="mt-1.5 flex items-center gap-3 rounded-[var(--radius-control)] border border-black/50 bg-[#111214] p-3 font-mono text-[13px] leading-tight text-white shadow-inner">
                  <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded bg-black/40">
                    {iconUrl ? <img src={iconUrl} alt="" className="size-12 object-cover [image-rendering:pixelated]" /> : <span className="text-lg font-bold text-white/30">?</span>}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold tracking-tight">{server.name}</span>
                    <span className="mt-0.5 block whitespace-pre-wrap break-words font-normal">{motdLines.map((line, index) => <span key={index} className="block">{renderMotdLine(line, `motd-${index}`)}</span>)}</span>
                  </span>
                  <span className="hidden shrink-0 flex-col items-end text-right text-[11px] font-normal text-[#aaaaaa] sm:flex">
                    <span className="text-[#55ff55]">{server.players.online} / {server.players.max}</span>
                    <span>Minecraft server</span>
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-5 rounded-[var(--radius-card)] border border-border bg-secondary/25 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-foreground">Server logo</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">Shown on your server card and server header. Any PNG, JPG or WebP image works. The image is resized in your browser before upload.</p>
              </div>
              <div className="flex items-center gap-1.5">
                <Button type="button" variant="secondary" size="sm" onClick={() => coverInputRef.current?.click()} loading={coverBusy}>
                  {!coverBusy ? <Upload className="size-3.5" aria-hidden="true" /> : null}
                  {coverUrl ? 'Replace logo' : 'Upload logo'}
                </Button>
                {coverUrl ? (
                  <Button type="button" variant="danger-ghost" size="sm" onClick={() => void handleRemoveCover()} disabled={coverBusy}>
                    <Trash2 className="size-3.5" aria-hidden="true" /> Remove
                  </Button>
                ) : null}
              </div>
            </div>
            <div className="mt-3 h-24 overflow-hidden rounded-xl border border-border bg-card sm:h-28">
              {coverUrl || server.cover ? (
                <img src={coverUrl || server.cover || ''} alt="Server logo preview" className="size-full object-cover" />
              ) : (
                <span className="flex size-full items-center justify-center text-muted-foreground"><ImageIcon className="size-6" aria-hidden="true" /></span>
              )}
            </div>
            <input ref={coverInputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(event) => void handleCoverSelect(event)} aria-hidden="true" tabIndex={-1} />
          </div>
        </section>

        <section className="panel p-5 sm:p-6" aria-labelledby="startup-heading">
          <div className="flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-secondary/50 text-primary"><Terminal className="size-4" aria-hidden="true" /></span>
            <div>
              <h2 id="startup-heading" className="section-title">Startup settings</h2>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">Runtime flags for the Java process. They apply when the server next starts.</p>
            </div>
          </div>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Field label="Java flags" htmlFor={javaId} hint="Passed to the Java runtime before -jar.">
              <Input id={javaId} value={form.javaFlags} onChange={(event) => update('javaFlags', event.target.value)} disabled={saving} spellCheck={false} className="font-mono text-xs" />
            </Field>
            <div>
              <p className="text-[13px] font-medium text-foreground">Automatic restart</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">Restart the process if it exits unexpectedly while the node is online.</p>
              <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-xs text-foreground">
                <input type="checkbox" checked={form.autoRestart} onChange={(event) => update('autoRestart', event.target.checked)} disabled={saving} className="size-4 accent-[var(--primary)]" />
                Enable automatic restart
              </label>
            </div>
          </div>
        </section>

        <section className="panel p-5 sm:p-6" aria-labelledby="advanced-heading">
          <div className="flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-secondary/50 text-primary"><AlertTriangle className="size-4" aria-hidden="true" /></span>
            <div>
              <h2 id="advanced-heading" className="section-title">Player authentication (advanced)</h2>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">Controls Minecraft’s online-mode setting in server.properties.</p>
            </div>
          </div>
          <div className="mt-4 rounded-[var(--radius-control)] border border-warning/30 bg-warning/8 p-3.5">
            <label className="flex cursor-pointer items-start gap-2.5 text-xs">
              <input type="checkbox" checked={!form.onlineMode} onChange={(event) => update('onlineMode', !event.target.checked)} disabled={saving} className="mt-0.5 size-4 accent-[var(--warning)]" />
              <span>
                <span className="block font-semibold text-foreground">Allow offline mode (cracked players)</span>
                <span className="mt-1 block leading-relaxed text-muted-foreground">
                  Offline mode turns off Mojang session verification. Player names are no longer verified, so anyone can use any name, including the names of operators and staff. Do not enable this on a public server without an authentication plugin or a properly configured proxy. It is off by default. For proxy setups, set online-mode on the proxy and enable BungeeCord/Velocity forwarding on this backend server instead.
                </span>
              </span>
            </label>
          </div>
        </section>
      </div>

      <aside className="space-y-4">
        <section className="panel p-5">
          <h3 className="text-sm font-semibold text-foreground">Save changes</h3>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{dirty ? 'You have unsaved changes.' : 'All changes are saved.'}</p>
          {errors.form ? <p className="mt-3 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">{errors.form}</p> : null}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button type="submit" variant="primary" loading={saving} disabled={!dirty}>
              {!saving ? <Save className="size-4" aria-hidden="true" /> : null} Save changes
            </Button>
            <Button type="button" variant="secondary" onClick={() => { setForm(baseline); setErrors({}) }} disabled={!dirty || saving}>
              <RotateCcw className="size-4" aria-hidden="true" /> Cancel
            </Button>
          </div>
          {restartRequired ? (
            <p className="mt-3 flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/8 px-3 py-2 text-[11.5px] leading-relaxed text-warning">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              Restart the server to apply the icon, MOTD, online-mode or startup changes.
            </p>
          ) : null}
        </section>
        <section className="panel p-5 text-xs">
          <h3 className="text-sm font-semibold text-foreground">Allocated resources</h3>
          <dl className="mt-3 space-y-2">
            <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Memory</dt><dd className="font-medium text-foreground">{formatMemory(server.memoryMb)}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-muted-foreground">CPU</dt><dd className="font-medium text-foreground">{server.cpuCores} vCPU</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Disk</dt><dd className="font-medium text-foreground">{server.diskGb} GB</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Software</dt><dd className="font-medium text-foreground">{server.software} {server.version}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Port</dt><dd className="font-medium text-foreground">{server.port}</dd></div>
          </dl>
          <p className="mt-3 leading-relaxed text-muted-foreground">Resource limits, node moves and ownership changes are managed from the admin workspace.</p>
        </section>
      </aside>
    </form>
  )
}
