import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { useToast } from '@/store/ToastProvider'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/badges-reexport'
import { cn } from '@/lib/utils'

type ThemeRow = {
  id: string
  name: string
  slug: string
  author?: string | null
  version: string
  previewUrl?: string | null
  featured: boolean
  manifest?: any
}

export function AdminThemesPage() {
  const toast = useToast()
  const [themes, setThemes] = useState<ThemeRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | undefined>()
  const [form, setForm] = useState({ name: '', slug: '', version: '1.0.0', author: '', previewUrl: '', featured: false, manifest: '{}' })
  const [saving, setSaving] = useState(false)

  async function load() {
    setLoading(true)
    setError(undefined)
    try {
      const list = await api<ThemeRow[]>('/themes')
      setThemes(list)
    } catch (e: any) {
      setError(e?.message || 'Failed to load themes')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    try {
      let manifest: any = {}
      try { manifest = form.manifest.trim() ? JSON.parse(form.manifest) : {} } catch { throw new Error('Manifest must be valid JSON') }
      await api('/themes', {
        method: 'POST',
        body: {
          name: form.name.trim(),
          slug: form.slug.trim(),
          version: form.version.trim(),
          author: form.author.trim() || undefined,
          previewUrl: form.previewUrl.trim() || undefined,
          featured: form.featured,
          manifest,
        },
      })
      toast.success('Theme created', form.name)
      setForm({ name: '', slug: '', version: '1.0.0', author: '', previewUrl: '', featured: false, manifest: '{}' })
      await load()
    } catch (e: any) {
      toast.error('Create failed', e?.message || 'Unknown error')
    } finally {
      setSaving(false)
    }
  }

  async function toggleFeatured(t: ThemeRow) {
    try {
      await api(`/themes/${t.id}`, { method: 'PATCH', body: { featured: !t.featured } })
      await load()
    } catch (e: any) {
      toast.error('Update failed', e?.message || 'Unknown error')
    }
  }

  async function handleDelete(t: ThemeRow) {
    if (!confirm(`Delete theme "${t.name}"?`)) return
    try {
      await api(`/themes/${t.id}`, { method: 'DELETE' })
      toast.success('Theme deleted', t.name)
      await load()
    } catch (e: any) {
      toast.error('Delete failed', e?.message || 'Unknown error')
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="section-title">Theme marketplace</h1>
        <p className="mt-1 text-xs text-muted-foreground">Create and manage themes available to users.</p>
      </div>

      <form onSubmit={handleCreate} className="panel space-y-4 p-5">
        <h2 className="section-title">New theme</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <input className="field-input" placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <input className="field-input" placeholder="Slug" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} required />
          <input className="field-input" placeholder="Version" value={form.version} onChange={(e) => setForm({ ...form, version: e.target.value })} required />
          <input className="field-input" placeholder="Author" value={form.author} onChange={(e) => setForm({ ...form, author: e.target.value })} />
          <input className="field-input md:col-span-2" placeholder="Preview URL" value={form.previewUrl} onChange={(e) => setForm({ ...form, previewUrl: e.target.value })} />
          <textarea className="field-input md:col-span-2" rows={4} placeholder='Manifest JSON' value={form.manifest} onChange={(e) => setForm({ ...form, manifest: e.target.value })} />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={form.featured} onChange={(e) => setForm({ ...form, featured: e.target.checked })} />
          Featured
        </label>
        <Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Create theme'}</Button>
      </form>

      {error && <p className="text-sm text-destructive">{error}</p>}
      {loading ? <p className="text-sm text-muted-foreground">Loading…</p> : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {themes.map((t) => (
            <div key={t.id} className="panel p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-foreground">{t.name}</p>
                  <p className="text-xs text-muted-foreground">{t.slug} · v{t.version}</p>
                  {t.author && <p className="text-xs text-muted-foreground">by {t.author}</p>}
                </div>
                {t.featured && <Chip tone="primary">Featured</Chip>}
              </div>
              {t.previewUrl && <img src={t.previewUrl} alt="" className="mt-3 h-24 w-full rounded object-cover" />}
              <div className="mt-3 flex gap-2">
                <Button variant="outline" size="sm" onClick={() => toggleFeatured(t)}>{t.featured ? 'Unfeature' : 'Feature'}</Button>
                <Button variant="danger" size="sm" onClick={() => handleDelete(t)}>Delete</Button>
              </div>
            </div>
          ))}
          {themes.length === 0 && <p className="text-sm text-muted-foreground">No themes yet.</p>}
        </div>
      )}
    </div>
  )
}