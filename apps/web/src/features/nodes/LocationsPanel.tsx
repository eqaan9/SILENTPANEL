import { useId, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  MapPin,
  Network,
  Pencil,
  Plus,
  Server as ServerIcon,
  Trash2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/badges-reexport'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { EmptyState } from '@/components/ui/helpers'
import { Field, Input } from '@/components/ui/input'
import { Modal } from '@/components/ui/modal'
import { useData } from '@/store/DataProvider'
import { useToast } from '@/store/ToastProvider'
import { formatDate } from '@/lib/utils'
import type { Location } from '@/types'

interface LocationForm {
  name: string
  code: string
  country: string
}

const EMPTY_FORM: LocationForm = { name: '', code: '', country: '' }

export function LocationsPanel() {
  const { data, api } = useData()
  const toast = useToast()
  const formId = useId()
  const nameId = useId()
  const codeId = useId()
  const countryId = useId()

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Location | null>(null)
  const [form, setForm] = useState<LocationForm>(EMPTY_FORM)
  const [errors, setErrors] = useState<{ name?: string; code?: string; country?: string; form?: string }>({})
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Location | null>(null)

  const nodesByLocation = useMemo(() => {
    const map = new Map<string, typeof data.nodes>()
    for (const node of data.nodes) {
      const current = map.get(node.locationId) ?? []
      current.push(node)
      map.set(node.locationId, current)
    }
    return map
  }, [data.nodes])

  const serversByNode = useMemo(() => {
    const map = new Map<string, number>()
    for (const server of data.servers) map.set(server.nodeId, (map.get(server.nodeId) ?? 0) + 1)
    return map
  }, [data.servers])

  const placedNodes = data.nodes.length

  const openAdd = () => {
    setEditing(null)
    setForm(EMPTY_FORM)
    setErrors({})
    setFormOpen(true)
  }

  const openEdit = (location: Location) => {
    setEditing(location)
    setForm({ name: location.name, code: location.code, country: location.country })
    setErrors({})
    setFormOpen(true)
  }

  const update = (key: keyof LocationForm, value: string) => {
    setForm((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined, form: undefined }))
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving) return
    const nextErrors: typeof errors = {}
    const name = form.name.trim()
    const code = form.code.trim().toLowerCase()
    const country = form.country.trim()
    if (name.length < 2) nextErrors.name = 'Enter a location name, for example “Amsterdam”.'
    if (!/^[a-z0-9-]{2,12}$/.test(code)) {
      nextErrors.code = 'Use 2–12 lowercase letters, numbers or dashes, for example “ams-1”.'
    } else if (data.locations.some((item) => item.id !== editing?.id && item.code === code)) {
      nextErrors.code = 'That location code is already in use.'
    } else if (data.locations.some((item) => item.id !== editing?.id && item.name.toLowerCase() === name.toLowerCase())) {
      nextErrors.name = 'A location with that name already exists.'
    }
    if (country.length < 2) nextErrors.country = 'Enter the country this location sits in.'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setSaving(true)
    try {
      if (editing) {
        await api.updateLocation(editing.id, { name, code, country })
        toast.success('Location updated', `${name} (${code}) was saved.`)
      } else {
        await api.createLocation({ name, code, country })
        toast.success('Location created', `${name} (${code}) is now available for new nodes.`)
      }
      setFormOpen(false)
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'The location could not be saved.'
      setErrors({ form: message })
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    const target = deleteTarget
    await api.deleteLocation(target.id)
    toast.success('Location deleted', `${target.name} (${target.code}) was removed.`)
    setDeleteTarget(null)
  }

  const deleteNodes = deleteTarget ? nodesByLocation.get(deleteTarget.id) ?? [] : []
  const deleteServers = deleteNodes.reduce((sum, node) => sum + (serversByNode.get(node.id) ?? 0), 0)

  return (
    <div className="space-y-5">
      <div className="panel flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-secondary/50 text-primary">
            <MapPin className="size-4" aria-hidden="true" />
          </span>
          <div>
            <p className="text-[13px] font-medium text-foreground">
              {data.locations.length} location{data.locations.length === 1 ? '' : 's'} · {placedNodes} node
              {placedNodes === 1 ? '' : 's'} placed
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
              Locations group nodes by region. Every node belongs to one location, and every server
              inherits the location of the node that hosts it.
            </p>
          </div>
        </div>
        <Button variant="primary" onClick={openAdd} className="shrink-0">
          <Plus className="size-4" aria-hidden="true" />
          Add location
        </Button>
      </div>

      {data.locations.length === 0 ? (
        <EmptyState
          icon={<MapPin />}
          title="No locations yet"
          description="Create a location for each region where you run machines — for example Frankfurt, New York or Singapore. You can then place nodes inside it."
          action={
            <Button variant="primary" onClick={openAdd}>
              <Plus className="size-4" aria-hidden="true" />
              Add location
            </Button>
          }
        />
      ) : (
        <div className="stagger grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {data.locations.map((location) => {
            const nodes = nodesByLocation.get(location.id) ?? []
            const serverCount = nodes.reduce((sum, node) => sum + (serversByNode.get(node.id) ?? 0), 0)
            return (
              <article key={location.id} className="panel panel-interactive flex flex-col p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-primary">
                      <MapPin className="size-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="truncate text-[15px] font-semibold tracking-tight text-foreground">{location.name}</h2>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">{location.country}</p>
                    </div>
                  </div>
                  <Chip tone="default" className="shrink-0">
                    {location.code}
                  </Chip>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2">
                  <div className="rounded-[var(--radius-control)] border border-border bg-secondary/25 px-3 py-2.5">
                    <p className="flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">
                      <Network className="size-3" aria-hidden="true" />
                      Nodes
                    </p>
                    <p className="mt-1 text-lg font-semibold leading-none tracking-tight text-foreground">{nodes.length}</p>
                  </div>
                  <div className="rounded-[var(--radius-control)] border border-border bg-secondary/25 px-3 py-2.5">
                    <p className="flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">
                      <ServerIcon className="size-3" aria-hidden="true" />
                      Servers
                    </p>
                    <p className="mt-1 text-lg font-semibold leading-none tracking-tight text-foreground">{serverCount}</p>
                  </div>
                </div>

                <div className="mt-3.5 min-h-[30px]">
                  {nodes.length === 0 ? (
                    <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                      No nodes are placed here yet. Pick this location when adding or editing a node.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {nodes.map((node) => (
                        <Link
                          key={node.id}
                          to={`/admin/nodes/${node.id}`}
                          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-secondary/35 px-2 py-1 text-[11px] text-foreground/85 transition-colors hover:border-primary/35 hover:text-primary"
                        >
                          <span
                            className={
                              node.status === 'online'
                                ? 'size-1.5 rounded-full bg-success'
                                : node.status === 'offline'
                                  ? 'size-1.5 rounded-full bg-danger'
                                  : 'size-1.5 rounded-full bg-warning'
                            }
                            aria-hidden="true"
                          />
                          {node.name}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>

                <div className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-4">
                  <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
                    Added {formatDate(location.createdAt)}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button variant="secondary" size="sm" onClick={() => openEdit(location)}>
                      <Pencil className="size-3.5" aria-hidden="true" />
                      Edit
                    </Button>
                    <Button
                      variant="danger-ghost"
                      size="sm"
                      iconOnly
                      onClick={() => setDeleteTarget(location)}
                      aria-label={`Delete ${location.name}`}
                      title="Delete location"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => {
          if (!saving) setFormOpen(false)
        }}
        title={editing ? `Edit ${editing.name}` : 'Add a location'}
        description={
          editing
            ? 'Update the display name, code or country for this location.'
            : 'A location is a region where nodes can be placed, such as a city or data centre region.'
        }
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form={formId} variant="primary" loading={saving}>
              {saving ? 'Saving…' : editing ? 'Save location' : 'Create location'}
            </Button>
          </>
        }
      >
        <form id={formId} onSubmit={handleSubmit} noValidate className="space-y-4">
          {errors.form ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-danger/30 bg-danger/10 px-3.5 py-3 text-[13px] leading-relaxed text-danger"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{errors.form}</span>
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Location name" htmlFor={nameId} error={errors.name} required>
              <Input
                id={nameId}
                value={form.name}
                onChange={(event) => update('name', event.target.value)}
                placeholder="e.g. Amsterdam"
                maxLength={40}
                invalid={Boolean(errors.name)}
                autoFocus
                disabled={saving}
              />
            </Field>
            <Field
              label="Short code"
              htmlFor={codeId}
              error={errors.code}
              hint="Lowercase letters, numbers and dashes. Used in hostnames."
              required
            >
              <Input
                id={codeId}
                value={form.code}
                onChange={(event) => update('code', event.target.value.toLowerCase())}
                placeholder="e.g. ams-1"
                maxLength={12}
                invalid={Boolean(errors.code)}
                disabled={saving}
                spellCheck={false}
                autoCapitalize="none"
                className="font-mono text-[13px]"
              />
            </Field>
          </div>

          <Field label="Country" htmlFor={countryId} error={errors.country} required>
            <Input
              id={countryId}
              value={form.country}
              onChange={(event) => update('country', event.target.value)}
              placeholder="e.g. Netherlands"
              maxLength={40}
              invalid={Boolean(errors.country)}
              disabled={saving}
            />
          </Field>

          <p className="rounded-[var(--radius-control)] border border-border bg-secondary/25 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-muted-foreground">
            Changing a location’s code affects how it is labelled across the admin workspace. Existing
            node hostnames and player join addresses are not rewritten automatically.
          </p>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title={deleteTarget ? `Delete location “${deleteTarget.name}”?` : 'Delete location'}
        description={
          deleteTarget
            ? deleteNodes.length > 0
              ? `${deleteTarget.name} still contains ${deleteNodes.length} node${deleteNodes.length === 1 ? '' : 's'}${deleteServers > 0 ? ` hosting ${deleteServers} server${deleteServers === 1 ? '' : 's'}` : ''}. Deletion is blocked until those nodes are moved or removed.`
              : `This permanently removes the ${deleteTarget.code} location from the panel. No nodes or servers are affected.`
            : undefined
        }
        confirmLabel="Delete location"
        busyLabel="Deleting location…"
        confirmDisabled={deleteNodes.length > 0}
      >
        {deleteTarget ? (
          deleteNodes.length > 0 ? (
            <div className="space-y-2.5">
              <div className="rounded-[var(--radius-control)] border border-warning/30 bg-warning/8 px-3.5 py-3 text-xs leading-relaxed">
                <p className="font-medium text-foreground">
                  Dependency: {deleteNodes.length} node{deleteNodes.length === 1 ? '' : 's'} in this location
                </p>
                <ul className="mt-2 space-y-1.5">
                  {deleteNodes.map((node) => (
                    <li key={node.id} className="flex items-center justify-between gap-3">
                      <Link
                        to={`/admin/nodes/${node.id}`}
                        onClick={() => setDeleteTarget(null)}
                        className="font-medium text-primary underline-offset-4 hover:underline"
                      >
                        {node.name}
                      </Link>
                      <span className="font-mono text-[10.5px] text-muted-foreground">
                        {serversByNode.get(node.id) ?? 0} server{(serversByNode.get(node.id) ?? 0) === 1 ? '' : 's'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                Edit each node and choose another location, or delete the nodes, before removing{' '}
                {deleteTarget.name}. Deleting a location never silently moves or deletes its nodes.
              </p>
            </div>
          ) : (
            <div className="rounded-[var(--radius-control)] border border-border bg-secondary/35 px-3.5 py-3 text-xs leading-relaxed text-muted-foreground">
              <p className="font-medium text-foreground">No dependencies</p>
              <p className="mt-1">
                No nodes are placed in {deleteTarget.name}. Deleting this location will only remove it
                from the location picker for future nodes.
              </p>
            </div>
          )
        ) : null}
      </ConfirmDialog>
    </div>
  )
}
