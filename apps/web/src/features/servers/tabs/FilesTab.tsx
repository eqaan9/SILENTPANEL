import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import {
  ChevronRight,
  Download,
  File as FileIcon,
  FileText,
  Folder,
  FolderPlus,
  Pencil,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Modal } from '@/components/ui/modal'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Field, Input, Textarea } from '@/components/ui/input'
import { EmptyState, SearchInput } from '@/components/ui/helpers'
import { API_BASE, api, downloadFile, getAdminToken, getToken } from '@/lib/api'
import { useData } from '@/store/DataProvider'
import { useToast } from '@/store/ToastProvider'
import { formatDateTime, formatSizeKb } from '@/lib/utils'
import type { Server } from '@/types'

interface FileEntry {
  name: string
  path: string
  size: number
  modified: number
  isDir: boolean
}

const BINARY_EXTENSIONS = [
  '.jar', '.zip', '.gz', '.tar', '.mca', '.dat', '.bin', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.class', '.lock', '.pdf', '.mp3', '.ogg',
]

function isProbablyBinary(name: string) {
  const lower = name.toLowerCase()
  return BINARY_EXTENSIONS.some((ext) => lower.endsWith(ext))
}

function parentPath(path: string) {
  if (path === '/' || !path) return '/'
  const idx = path.lastIndexOf('/')
  return idx <= 0 ? '/' : path.slice(0, idx)
}

function joinPath(dir: string, name: string) {
  return `${dir === '/' ? '' : dir}/${name}`.replace(/\/+/g, '/')
}

export function FilesTab({ server }: { server: Server }) {
  const { refresh } = useData()
  const toast = useToast()
  const [path, setPath] = useState('/')
  const [entries, setEntries] = useState<FileEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [uploads, setUploads] = useState<Array<{ id: string; name: string; relativePath: string; size: number; status: 'queued' | 'uploading' | 'done' | 'error' | 'cancelled'; loaded: number; total: number; speed: number; error?: string; abort?: AbortController; uploadId: string; targetPath: string; overwrite?: boolean }>>([])
  const [overwriteQueue, setOverwriteQueue] = useState<string[]>([])
  const [pendingOverwrite, setPendingOverwrite] = useState<string | null>(null)
  const [dragActive, setDragActive] = useState(false)

  useEffect(() => {
    if (!pendingOverwrite && overwriteQueue.length) setPendingOverwrite(overwriteQueue[0])
  }, [overwriteQueue, pendingOverwrite])
  const [editor, setEditor] = useState<{ path: string; name: string; content: string; original: string } | null>(null)
  const [editorLoading, setEditorLoading] = useState(false)
  const [savingFile, setSavingFile] = useState(false)
  const [newFileOpen, setNewFileOpen] = useState(false)
  const [newFileName, setNewFileName] = useState('')
  const [newFolderOpen, setNewFolderOpen] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')
  const [createError, setCreateError] = useState<string | undefined>()
  const [creating, setCreating] = useState(false)
  const [renameTarget, setRenameTarget] = useState<FileEntry | null>(null)
  const [renameName, setRenameName] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<FileEntry | null>(null)
  const [busy, setBusy] = useState(false)
  const uploadRef = useRef<HTMLInputElement>(null)
  const folderRef = useRef<HTMLInputElement>(null)
  const filesRef = useRef<Record<string, File>>({})

  const active = server.backendState !== 'installing' && Boolean(server.nodeName) && server.status !== 'offline'

  const load = useCallback(async (target = path) => {
    setLoading(true)
    try {
      const res = await api<any[]>(`/servers/${server.id}/files?path=${encodeURIComponent(target)}`)
      const list = (Array.isArray(res) ? res : []).map((item: any) => ({
        name: String(item.name ?? ''),
        path: String(item.path ?? joinPath(target, item.name ?? '')),
        size: Number(item.size) || 0,
        modified: Number(item.modified) || 0,
        isDir: Boolean(item.isDir),
      }))
      setEntries(list)
      setError(null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not read the server directory.')
    } finally {
      setLoading(false)
    }
  }, [path, server.id])

  useEffect(() => {
    void load(path)
  }, [load, path])

  const sorted = useMemo(() => {
    const filtered = entries.filter((entry) => entry.name.toLowerCase().includes(search.trim().toLowerCase()))
    return filtered.sort((a, b) => Number(b.isDir) - Number(a.isDir) || a.name.localeCompare(b.name))
  }, [entries, search])

  const crumbs = useMemo(() => {
    const parts = path.split('/').filter(Boolean)
    const list = [{ label: 'Root', path: '/' }]
    let acc = ''
    for (const part of parts) {
      acc += `/${part}`
      list.push({ label: part, path: acc })
    }
    return list
  }, [path])

  const openEntry = async (entry: FileEntry) => {
    if (entry.isDir) {
      setSearch('')
      setPath(entry.path)
      return
    }
    if (isProbablyBinary(entry.name)) {
      try {
        await downloadFile(`/servers/${server.id}/files/download?path=${encodeURIComponent(entry.path)}`, entry.name)
      } catch (cause) {
        toast.error('Download failed', cause instanceof Error ? cause.message : 'Could not download the file.')
      }
      return
    }
    setEditorLoading(true)
    try {
      const res = await api<any>(`/servers/${server.id}/files/content?path=${encodeURIComponent(entry.path)}`)
      const content = typeof res === 'string' ? res : String(res?.content ?? '')
      setEditor({ path: entry.path, name: entry.name, content, original: content })
    } catch (cause) {
      toast.error('Could not open file', cause instanceof Error ? cause.message : 'The node agent did not return the file.')
    } finally {
      setEditorLoading(false)
    }
  }

  const saveFile = async () => {
    if (!editor || savingFile) return
    setSavingFile(true)
    try {
      await api(`/servers/${server.id}/files/content?path=${encodeURIComponent(editor.path)}`, {
        method: 'PUT',
        body: { content: editor.content },
      })
      setEditor({ ...editor, original: editor.content })
      toast.success('File saved', `${editor.name} was written to the server.`)
      await load(path)
      await refresh()
    } catch (cause) {
      toast.error('Save failed', cause instanceof Error ? cause.message : 'Could not save the file.')
    } finally {
      setSavingFile(false)
    }
  }

  const handleDownload = async (entry: FileEntry) => {
    try {
      await downloadFile(`/servers/${server.id}/files/download?path=${encodeURIComponent(entry.path)}`, entry.name)
    } catch (cause) {
      toast.error('Download failed', cause instanceof Error ? cause.message : 'Could not download the file.')
    }
  }

  const handleCreateFile = async () => {
    const name = newFileName.trim()
    if (!name) {
      setCreateError('Enter a file name.')
      return
    }
    if (name.includes('/') || name.includes('..')) {
      setCreateError('Use a simple file name without slashes.')
      return
    }
    setCreating(true)
    try {
      await api(`/servers/${server.id}/files/content?path=${encodeURIComponent(joinPath(path, name))}`, {
        method: 'PUT',
        body: { content: '' },
      })
      toast.success('File created', `${name} was created.`)
      setNewFileOpen(false)
      setNewFileName('')
      await load(path)
    } catch (cause) {
      setCreateError(cause instanceof Error ? cause.message : 'Could not create the file.')
    } finally {
      setCreating(false)
    }
  }

  const handleCreateFolder = async () => {
    const name = newFolderName.trim()
    if (!name) {
      setCreateError('Enter a folder name.')
      return
    }
    if (name.includes('/') || name.includes('..')) {
      setCreateError('Use a simple folder name without slashes.')
      return
    }
    setCreating(true)
    try {
      await api(`/servers/${server.id}/files/mkdir`, { method: 'POST', body: { path: joinPath(path, name) } })
      toast.success('Folder created', `${name} was created.`)
      setNewFolderOpen(false)
      setNewFolderName('')
      await load(path)
    } catch (cause) {
      setCreateError(cause instanceof Error ? cause.message : 'Could not create the folder.')
    } finally {
      setCreating(false)
    }
  }

  const handleRename = async () => {
    if (!renameTarget || busy) return
    const name = renameName.trim()
    if (!name || name.includes('/') || name.includes('..')) {
      toast.error('Invalid name', 'Use a simple name without slashes.')
      return
    }
    setBusy(true)
    try {
      await api(`/servers/${server.id}/files/rename`, {
        method: 'POST',
        body: { from: renameTarget.path, to: joinPath(parentPath(renameTarget.path), name) },
      })
      toast.success('Renamed', `${renameTarget.name} is now ${name}.`)
      setRenameTarget(null)
      await load(path)
    } catch (cause) {
      toast.error('Rename failed', cause instanceof Error ? cause.message : 'Could not rename the entry.')
    } finally {
      setBusy(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget || busy) return
    const target = deleteTarget
    setBusy(true)
    try {
      await api(`/servers/${server.id}/files?path=${encodeURIComponent(target.path)}`, { method: 'DELETE' })
      toast.success('Deleted', `${target.name} was removed.`)
      setDeleteTarget(null)
      await load(path)
    } catch (cause) {
      toast.error('Delete failed', cause instanceof Error ? cause.message : 'Could not delete the entry.')
    } finally {
      setBusy(false)
    }
  }

  const genId = () => (crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`)

  const uploadFiles = (fileList: File[]) => {
    if (!fileList.length) return
    const tasks = fileList.map((file) => {
      const relativePath = (file as any).webkitRelativePath || file.name
      const targetPath = joinPath(path, relativePath)
      return {
        id: genId(),
        name: file.name,
        relativePath,
        size: file.size,
        status: 'queued' as const,
        loaded: 0,
        total: file.size,
        speed: 0,
        uploadId: `u${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
        targetPath,
        file,
      }
    })
    setUploads((prev) => [...prev, ...tasks.map(({ file, ...rest }) => rest) as any])
    filesRef.current = { ...filesRef.current, ...Object.fromEntries(tasks.map((t) => [t.id, t.file])) }
    void runUploadQueue(tasks.map((t) => t.id))
  }

  const runUploadQueue = async (ids: string[]) => {
    const CHUNK_SIZE = 4 * 1024 * 1024
    for (const id of ids) {
      const file = filesRef.current[id]
      if (!file) continue
      const task = uploads.find((u) => u.id === id) || (null as any)
      // read latest task from state via functional update not possible here; fetch from uploads closure may be stale.
    }
    // Process sequentially using state updates
    for (const id of ids) {
      const file = filesRef.current[id]
      if (!file) continue
      const uploadId = id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20) || genId().replace(/-/g, '')
      // ensure uploadId valid: use a clean id
      const cleanUploadId = `upl${Date.now().toString(36)}`
      let targetPath = ''
      setUploads((prev) => {
        const t = prev.find((u) => u.id === id)
        if (t) targetPath = t.targetPath
        return prev.map((u) => (u.id === id ? { ...u, status: 'uploading', uploadId: cleanUploadId } : u))
      })
      if (!targetPath) continue
      const abort = new AbortController()
      setUploads((prev) => prev.map((u) => (u.id === id ? { ...u, abort } : u)))
      const totalChunks = Math.ceil(file.size / CHUNK_SIZE) || 1
      let loaded = 0
      let failed = false
      let needsOverwrite = false
      const startedAt = Date.now()
      try {
        for (let i = 0; i < totalChunks; i++) {
          if (abort.signal.aborted) throw new Error('Cancelled')
          const start = i * CHUNK_SIZE
          const end = Math.min(file.size, start + CHUNK_SIZE)
          const chunk = file.slice(start, end)
          const buf = await chunk.arrayBuffer()
          const form = new FormData()
          form.append('chunk', new Blob([buf]))
          const xhr = new XMLHttpRequest()
          const url = `${API_BASE}/servers/${server.id}/files/upload/chunk?path=${encodeURIComponent(targetPath)}&uploadId=${encodeURIComponent(cleanUploadId)}&index=${i}`
          await new Promise<void>((resolve, reject) => {
            xhr.open('POST', url)
            const token = getToken()
            if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`)
            const adminToken = getAdminToken()
            if (adminToken) xhr.setRequestHeader('x-admin-token', adminToken)
            xhr.upload.onprogress = (pe) => {
              if (pe.lengthComputable) {
                const chunkLoaded = pe.loaded
                const totalLoaded = start + chunkLoaded
                const elapsed = (Date.now() - startedAt) / 1000
                const speed = elapsed > 0 ? totalLoaded / elapsed : 0
                setUploads((prev) => prev.map((u) => (u.id === id ? { ...u, loaded: totalLoaded, speed } : u)))
              }
            }
            xhr.onload = () => {
              if (xhr.status >= 200 && xhr.status < 300) resolve(); else reject(new Error(`Chunk ${i} failed (${xhr.status})`))
            }
            xhr.onerror = () => reject(new Error('Network error'))
            abort.signal.addEventListener('abort', () => xhr.abort())
            xhr.send(form)
          })
          loaded = end
        }
        // complete
        let overwrite = false
        while (true) {
          try {
            await api(`/servers/${server.id}/files/upload/complete?path=${encodeURIComponent(targetPath)}&uploadId=${encodeURIComponent(cleanUploadId)}${overwrite ? '&overwrite=true' : ''}`, { method: 'POST' })
            break
          } catch (e: any) {
            const msg = e?.message ?? String(e)
            if (!overwrite && /already exists/i.test(msg)) {
              needsOverwrite = true
              // wait for user decision
              await new Promise<void>((resolve, reject) => {
                setOverwriteQueue((q) => [...q, id])
                const check = setInterval(() => {
                  setUploads((prev) => {
                    const t = prev.find((u) => u.id === id)
                    if (t?.overwrite) {
                      overwrite = true
                      clearInterval(check)
                      resolve()
                    }
                    if (t?.status === 'cancelled') {
                      clearInterval(check)
                      reject(new Error('Overwrite declined'))
                    }
                    return prev
                  })
                }, 200)
                setTimeout(() => { clearInterval(check); reject(new Error('Overwrite declined')) }, 5 * 60 * 1000)
              })
              if (!overwrite) throw new Error('Overwrite declined')
              continue
            }
            throw e
          }
        }
        setUploads((prev) => prev.map((u) => (u.id === id ? { ...u, status: 'done', loaded: file.size } : u)))
        toast.success('Upload complete', `${file.name} was written to ${path}.`)
      } catch (e: any) {
        if (abort.signal.aborted) {
          setUploads((prev) => prev.map((u) => (u.id === id ? { ...u, status: 'cancelled' } : u)))
          void api(`/servers/${server.id}/files/upload?uploadId=${encodeURIComponent(cleanUploadId)}`, { method: 'DELETE' }).catch(() => {})
        } else {
          setUploads((prev) => prev.map((u) => (u.id === id ? { ...u, status: 'error', error: e?.message ?? 'Upload failed' } : u)))
          toast.error('Upload failed', e?.message ?? 'Upload failed')
        }
      }
    }
    await load(path)
    await refresh()
  }

  const handleUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ''
    if (!files.length) return
    uploadFiles(files)
  }

  const handleDrop = (event: React.DragEvent) => {
    event.preventDefault()
    setDragActive(false)
    const items = event.dataTransfer.items
    if (items && items.length) {
      const collected: File[] = []
      const traverse = (entry: any, prefix: string): Promise<void> => new Promise((resolve) => {
        if (entry.isFile) {
          entry.file((f: File) => {
            // attach relative path
            Object.defineProperty(f, 'webkitRelativePath', { value: prefix + f.name })
            collected.push(f)
            resolve()
          })
        } else if (entry.isDirectory) {
          const reader = entry.createReader()
          reader.readEntries(async (entries: any[]) => {
            for (const e of entries) await traverse(e, `${prefix}${entry.name}/`)
            resolve()
          })
        } else resolve()
      })
      const promises = Array.from(items).map((item) => {
        const entry = (item as any).webkitGetAsEntry?.()
        return entry ? traverse(entry, '') : Promise.resolve()
      })
      void Promise.all(promises).then(() => uploadFiles(collected))
    } else {
      uploadFiles(Array.from(event.dataTransfer.files))
    }
  }

  const cancelUpload = (id: string) => {
    setUploads((prev) => {
      const t = prev.find((u) => u.id === id)
      t?.abort?.abort()
      return prev.map((u) => (u.id === id ? { ...u, status: 'cancelled' } : u))
    })
  }

  const retryUpload = (id: string) => {
    setUploads((prev) => prev.map((u) => (u.id === id ? { ...u, status: 'queued', loaded: 0, error: undefined } : u)))
    void runUploadQueue([id])
  }

  return (
    <div className="space-y-4" role="tabpanel" id="panel-files" aria-labelledby="tab-files">
      <section
        className={`panel overflow-hidden ${dragActive ? 'ring-2 ring-primary' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setDragActive(true) }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-foreground">Server files</h2>
            <div className="mt-1 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
              {crumbs.map((crumb, index) => (
                <span key={crumb.path} className="flex items-center gap-1">
                  {index > 0 ? <ChevronRight className="size-3" aria-hidden="true" /> : null}
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('')
                      setPath(crumb.path)
                    }}
                    className={index === crumbs.length - 1 ? 'font-medium text-foreground' : 'hover:text-foreground'}
                  >
                    {crumb.label}
                  </button>
                </span>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button variant="ghost" size="sm" onClick={() => void load(path)} loading={loading}>
              {!loading ? <RefreshCw className="size-3.5" aria-hidden="true" /> : null}
              Refresh
            </Button>
            <Button variant="secondary" size="sm" onClick={() => { setNewFolderName(''); setCreateError(undefined); setNewFolderOpen(true) }}>
              <FolderPlus className="size-3.5" aria-hidden="true" />
              New folder
            </Button>
            <Button variant="secondary" size="sm" onClick={() => { setNewFileName(''); setCreateError(undefined); setNewFileOpen(true) }}>
              <FileText className="size-3.5" aria-hidden="true" />
              New file
            </Button>
            <Button variant="primary" size="sm" onClick={() => uploadRef.current?.click()}>
              <Upload className="size-3.5" aria-hidden="true" />
              Upload files
            </Button>
            <Button variant="secondary" size="sm" onClick={() => folderRef.current?.click()}>
              <Folder className="size-3.5" aria-hidden="true" />
              Upload folder
            </Button>
            <input ref={uploadRef} type="file" multiple className="hidden" onChange={handleUpload} aria-hidden="true" tabIndex={-1} />
            <input ref={folderRef} type="file" multiple webkitdirectory="" className="hidden" onChange={handleUpload} aria-hidden="true" tabIndex={-1} />
          </div>
        </div>

        {uploads.length ? (
          <div className="space-y-2 border-b border-border px-4 py-2.5 sm:px-5">
            {uploads.map((u) => {
              const pct = u.total ? Math.min(100, Math.round((u.loaded / u.total) * 100)) : 0
              return (
                <div key={u.id} className="rounded-lg border border-border/60 px-3 py-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate text-foreground">{u.relativePath}</span>
                    <span className="shrink-0 text-muted-foreground">
                      {u.status === 'done' ? 'Done' : u.status === 'error' ? 'Failed' : u.status === 'cancelled' ? 'Cancelled' : `${pct}%`}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-secondary">
                    <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${u.status === 'done' ? 100 : pct}%` }} />
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span>
                      {formatSizeKb(u.loaded)} / {formatSizeKb(u.total)}
                      {u.status === 'uploading' && u.speed ? ` · ${formatSizeKb(u.speed)}/s` : ''}
                    </span>
                    <span className="flex items-center gap-1">
                      {u.status === 'uploading' || u.status === 'queued' ? (
                        <Button variant="ghost" size="sm" onClick={() => cancelUpload(u.id)}>Cancel</Button>
                      ) : null}
                      {u.status === 'error' || u.status === 'cancelled' ? (
                        <Button variant="ghost" size="sm" onClick={() => retryUpload(u.id)}>Retry</Button>
                      ) : null}
                      {u.status === 'done' || u.status === 'error' || u.status === 'cancelled' ? (
                        <Button variant="ghost" size="sm" onClick={() => setUploads((prev) => prev.filter((x) => x.id !== u.id))}>Dismiss</Button>
                      ) : null}
                    </span>
                  </div>
                  {u.error ? <p className="mt-1 text-[11px] text-danger">{u.error}</p> : null}
                </div>
              )
            })}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3 sm:px-5">
          <SearchInput value={search} onChange={setSearch} placeholder="Filter files in this folder…" ariaLabel="Filter files" className="max-w-xs" />
          <span className="text-[11.5px] text-muted-foreground">
            {entries.length} item{entries.length === 1 ? '' : 's'} · served by the node agent
          </span>
        </div>

        {error ? (
          <div className="m-4 flex flex-col items-start gap-2 rounded-[var(--radius-control)] border border-danger/30 bg-danger/10 px-4 py-3 text-xs text-danger">
            <span>{error}</span>
            <Button variant="secondary" size="sm" onClick={() => void load(path)}>Retry</Button>
          </div>
        ) : loading ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2, 3].map((row) => (
              <div key={row} className="h-10 animate-pulse rounded-lg bg-secondary/50" />
            ))}
          </div>
        ) : sorted.length === 0 ? (
          <EmptyState
            icon={<Folder />}
            title={search ? 'No files match the filter' : 'This folder is empty'}
            description={search ? 'Clear the search to see every file in this folder.' : 'Upload a file or create a folder to get started.'}
            className="m-4 border-0 bg-transparent py-8"
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium sm:px-5">Name</th>
                  <th className="hidden px-3 py-2.5 font-medium sm:table-cell">Size</th>
                  <th className="hidden px-3 py-2.5 font-medium md:table-cell">Modified</th>
                  <th className="px-4 py-2.5 text-right font-medium sm:px-5">Actions</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((entry) => (
                  <tr key={entry.path} className="border-b border-border/60 last:border-0 hover:bg-secondary/25">
                    <td className="max-w-[280px] px-4 py-2.5 sm:px-5">
                      <button type="button" onClick={() => void openEntry(entry)} className="flex min-w-0 items-center gap-2 text-left">
                        {entry.isDir ? (
                          <Folder className="size-4 shrink-0 text-primary" aria-hidden="true" />
                        ) : (
                          <FileIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                        )}
                        <span className="truncate font-medium text-foreground hover:text-primary">{entry.name}</span>
                      </button>
                    </td>
                    <td className="hidden px-3 py-2.5 text-muted-foreground sm:table-cell">
                      {entry.isDir ? '—' : formatSizeKb(entry.size)}
                    </td>
                    <td className="hidden px-3 py-2.5 text-muted-foreground md:table-cell">
                      {entry.modified ? formatDateTime(entry.modified) : '—'}
                    </td>
                    <td className="px-4 py-2.5 sm:px-5">
                      <div className="flex items-center justify-end gap-1">
                        {!entry.isDir ? (
                          <Button variant="ghost" size="sm" onClick={() => void handleDownload(entry)} aria-label={`Download ${entry.name}`}>
                            <Download className="size-3.5" aria-hidden="true" />
                          </Button>
                        ) : null}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setRenameTarget(entry)
                            setRenameName(entry.name)
                          }}
                          aria-label={`Rename ${entry.name}`}
                        >
                          <Pencil className="size-3.5" aria-hidden="true" />
                        </Button>
                        <Button variant="danger-ghost" size="sm" onClick={() => setDeleteTarget(entry)} aria-label={`Delete ${entry.name}`}>
                          <Trash2 className="size-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {!active ? (
        <p className="text-[11.5px] text-muted-foreground">Files are read from the node agent. If the node is offline, operations fail with an error.</p>
      ) : null}

      <Modal
        open={Boolean(editor)}
        onClose={() => (!savingFile ? setEditor(null) : undefined)}
        title={editor ? `Edit ${editor.name}` : 'Edit file'}
        description={editor?.path}
        size="xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditor(null)} disabled={savingFile}>Close</Button>
            <Button variant="primary" onClick={() => void saveFile()} loading={savingFile} disabled={!editor || editor.content === editor.original}>
              Save file
            </Button>
          </>
        }
      >
        {editor ? (
          <Textarea
            value={editor.content}
            onChange={(event) => setEditor({ ...editor, content: event.target.value })}
            className="min-h-[420px] font-mono text-xs"
            spellCheck={false}
            aria-label={`Content of ${editor.name}`}
          />
        ) : null}
        {editorLoading ? <p className="text-xs text-muted-foreground">Loading file…</p> : null}
      </Modal>

      <Modal
        open={newFileOpen}
        onClose={() => (!creating ? setNewFileOpen(false) : undefined)}
        title="Create a file"
        description={`Create an empty file inside ${path}.`}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setNewFileOpen(false)} disabled={creating}>Cancel</Button>
            <Button variant="primary" onClick={() => void handleCreateFile()} loading={creating}>Create file</Button>
          </>
        }
      >
        <Field label="File name" htmlFor="new-file-name" error={createError} required>
          <Input id="new-file-name" value={newFileName} onChange={(event) => { setNewFileName(event.target.value); setCreateError(undefined) }} placeholder="config.yml" autoFocus />
        </Field>
      </Modal>

      <Modal
        open={newFolderOpen}
        onClose={() => (!creating ? setNewFolderOpen(false) : undefined)}
        title="Create a folder"
        description={`Create a folder inside ${path}.`}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setNewFolderOpen(false)} disabled={creating}>Cancel</Button>
            <Button variant="primary" onClick={() => void handleCreateFolder()} loading={creating}>Create folder</Button>
          </>
        }
      >
        <Field label="Folder name" htmlFor="new-folder-name" error={createError} required>
          <Input id="new-folder-name" value={newFolderName} onChange={(event) => { setNewFolderName(event.target.value); setCreateError(undefined) }} placeholder="plugins" autoFocus />
        </Field>
      </Modal>

      <Modal
        open={Boolean(renameTarget)}
        onClose={() => (!busy ? setRenameTarget(null) : undefined)}
        title="Rename entry"
        description={renameTarget?.path}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setRenameTarget(null)} disabled={busy}>Cancel</Button>
            <Button variant="primary" onClick={() => void handleRename()} loading={busy}>Rename</Button>
          </>
        }
      >
        <Field label="New name" htmlFor="rename-name" required>
          <Input id="rename-name" value={renameName} onChange={(event) => setRenameName(event.target.value)} autoFocus />
        </Field>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => (!busy ? setDeleteTarget(null) : undefined)}
        onConfirm={() => void handleDelete()}
        title={`Delete ${deleteTarget?.isDir ? 'folder' : 'file'}?`}
        description={`${deleteTarget?.path ?? ''} will be removed from the server. This cannot be undone.`}
        confirmLabel={busy ? 'Deleting…' : 'Delete'}
        tone="danger"
      >
        {deleteTarget?.isDir ? <p>Every file inside this folder is deleted recursively.</p> : <p>The file is removed from the server directory.</p>}
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(pendingOverwrite)}
        onClose={() => {
          if (pendingOverwrite) {
            setUploads((prev) => prev.map((u) => (u.id === pendingOverwrite ? { ...u, status: 'cancelled' } : u)))
            setPendingOverwrite(null)
            setOverwriteQueue((q) => q.filter((x) => x !== pendingOverwrite))
          }
        }}
        onConfirm={() => {
          if (pendingOverwrite) {
            setUploads((prev) => prev.map((u) => (u.id === pendingOverwrite ? { ...u, overwrite: true } : u)))
            setPendingOverwrite(null)
            setOverwriteQueue((q) => q.filter((x) => x !== pendingOverwrite))
          }
        }}
        title="Overwrite existing file?"
        description="A file with this name already exists. Replace it?"
        confirmLabel="Overwrite"
        tone="danger"
      />
    </div>
  )
}
