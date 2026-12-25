import { useId, useMemo, useState, type FormEvent } from 'react'
import {
  AlertCircle,
  Check,
  Pencil,
  ShieldCheck,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Button } from '@/components/ui/button'
import { Field, Input, Select } from '@/components/ui/input'
import { EmptyState } from '@/components/ui/helpers'
import { Avatar, Chip } from '@/components/ui/badges-reexport'
import { useData } from '@/store/DataProvider'
import { useToast } from '@/store/ToastProvider'
import { cn, emailIsValid, timeAgo } from '@/lib/utils'
import {
  PERMISSION_OPTIONS,
  type PermissionId,
  type Server,
  type Subuser,
} from '@/types'

const ROLE_OPTIONS = ['Manager', 'Moderator', 'Builder', 'Viewer', 'Custom'] as const

const ROLE_PRESETS: Record<string, PermissionId[]> = {
  Manager: ['console', 'files', 'backups', 'power', 'settings', 'subusers'],
  Moderator: ['console', 'power', 'files'],
  Builder: ['files', 'backups'],
  Viewer: ['console'],
  Custom: [],
}

const PERMISSION_LABEL: Record<PermissionId, string> = PERMISSION_OPTIONS.reduce(
  (accumulator, option) => {
    accumulator[option.id] = option.label
    return accumulator
  },
  {} as Record<PermissionId, string>,
)

interface SubuserForm {
  username: string
  email: string
  roleLabel: string
  permissions: PermissionId[]
}

const EMPTY_FORM: SubuserForm = {
  username: '',
  email: '',
  roleLabel: 'Moderator',
  permissions: ROLE_PRESETS.Moderator,
}

export function SubusersTab({ server }: { server: Server }) {
  const { api } = useData()
  const toast = useToast()
  const formId = useId()
  const usernameId = useId()
  const emailId = useId()
  const roleId = useId()

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Subuser | null>(null)
  const [form, setForm] = useState<SubuserForm>(EMPTY_FORM)
  const [errors, setErrors] = useState<{ username?: string; email?: string; permissions?: string; form?: string }>({})
  const [saving, setSaving] = useState(false)
  const [removeTarget, setRemoveTarget] = useState<Subuser | null>(null)

  const subusers = useMemo(
    () => [...server.subusers].sort((a, b) => b.addedAt - a.addedAt),
    [server.subusers],
  )
  const grantedCount = subusers.reduce((sum, subuser) => sum + subuser.permissions.length, 0)

  const openAdd = () => {
    setEditing(null)
    setForm({ ...EMPTY_FORM })
    setErrors({})
    setModalOpen(true)
  }

  const openEdit = (subuser: Subuser) => {
    setEditing(subuser)
    setForm({
      username: subuser.username,
      email: subuser.email,
      roleLabel: ROLE_OPTIONS.includes(subuser.roleLabel as (typeof ROLE_OPTIONS)[number])
        ? subuser.roleLabel
        : 'Custom',
      permissions: [...subuser.permissions],
    })
    setErrors({})
    setModalOpen(true)
  }

  const handleRoleChange = (roleLabel: string) => {
    setForm((current) => ({
      ...current,
      roleLabel,
      permissions:
        roleLabel === 'Custom' ? current.permissions : [...(ROLE_PRESETS[roleLabel] ?? current.permissions)],
    }))
    setErrors((current) => ({ ...current, permissions: undefined, form: undefined }))
  }

  const togglePermission = (permission: PermissionId) => {
    setForm((current) => ({
      ...current,
      permissions: current.permissions.includes(permission)
        ? current.permissions.filter((item) => item !== permission)
        : [...current.permissions, permission],
    }))
    setErrors((current) => ({ ...current, permissions: undefined, form: undefined }))
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving) return
    const nextErrors: typeof errors = {}
    if (!editing) {
      if (form.username.trim().length < 2) nextErrors.username = 'Enter their name or username.'
      if (!emailIsValid(form.email)) nextErrors.email = 'Enter a valid email address.'
    }
    if (form.permissions.length === 0) nextErrors.permissions = 'Choose at least one permission.'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setSaving(true)
    try {
      if (editing) {
        await api.updateSubuser(server.id, editing.id, {
          permissions: form.permissions,
        })
        toast.success('Permissions updated', `${editing.username}’s access to ${server.name} was updated.`)
      } else {
        await api.addSubuser(server.id, {
          username: form.username.trim(),
          email: form.email.trim().toLowerCase(),
          roleLabel: form.roleLabel,
          permissions: form.permissions,
        })
        toast.success('Subuser invited', `${form.username.trim()} can now access ${server.name}.`)
      }
      setModalOpen(false)
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'The change could not be saved.'
      setErrors({ form: message })
    } finally {
      setSaving(false)
    }
  }

  const handleRemove = async () => {
    if (!removeTarget) return
    const target = removeTarget
    await api.removeSubuser(server.id, target.id)
    toast.success('Subuser removed', `${target.username} no longer has access to ${server.name}.`)
    setRemoveTarget(null)
  }

  return (
    <div className="space-y-5" role="tabpanel" id="panel-subusers" aria-labelledby="tab-subusers">
      <div className="panel flex flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3.5">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 text-primary">
            <Users className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="section-title">Subusers &amp; permissions</h2>
            <p className="mt-0.5 max-w-xl text-xs leading-relaxed text-muted-foreground">
              Invite people to help run {server.name}. Each person only gets the tools you grant
              them, and removing access never touches the server itself.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <Users className="size-3" aria-hidden="true" />
                {subusers.length} subuser{subusers.length === 1 ? '' : 's'}
              </span>
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="size-3" aria-hidden="true" />
                {grantedCount} permission{grantedCount === 1 ? '' : 's'} granted
              </span>
            </div>
          </div>
        </div>
        <Button variant="primary" onClick={openAdd} className="shrink-0">
          <UserPlus className="size-4" aria-hidden="true" />
          Add subuser
        </Button>
      </div>

      {subusers.length === 0 ? (
        <EmptyState
          icon={<UserPlus />}
          title="No subusers yet"
          description={`Invite a friend or moderator to help run ${server.name}. You decide whether they can use the console, edit files, manage backups or control power.`}
          action={
            <Button variant="primary" onClick={openAdd}>
              <UserPlus className="size-4" aria-hidden="true" />
              Add subuser
            </Button>
          }
        />
      ) : (
        <ul className="space-y-3">
          {subusers.map((subuser) => (
            <li key={subuser.id} className="panel p-4 sm:p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex min-w-0 items-start gap-3.5">
                  <Avatar name={subuser.username} className="size-10 rounded-xl" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-[15px] font-semibold tracking-tight text-foreground">
                        {subuser.username}
                      </p>
                      <Chip tone={subuser.roleLabel === 'Manager' ? 'primary' : 'default'} className="h-5">
                        {subuser.roleLabel}
                      </Chip>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">{subuser.email}</p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      {subuser.permissions.map((permission) => (
                        <span
                          key={permission}
                          className="inline-flex items-center gap-1 rounded-md border border-border bg-secondary/45 px-2 py-0.5 text-[11px] text-foreground/85"
                        >
                          <Check className="size-3 text-primary" strokeWidth={2.6} aria-hidden="true" />
                          {PERMISSION_LABEL[permission]}
                        </span>
                      ))}
                    </div>
                    <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground/75">
                      Added {timeAgo(subuser.addedAt)}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2 lg:justify-end">
                  <Button variant="secondary" size="sm" onClick={() => openEdit(subuser)}>
                    <Pencil className="size-3.5" aria-hidden="true" />
                    Edit permissions
                  </Button>
                  <Button
                    variant="danger-ghost"
                    size="sm"
                    onClick={() => setRemoveTarget(subuser)}
                    aria-label={`Remove ${subuser.username}’s access`}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    Remove
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <p className="flex items-start gap-2 text-[11.5px] leading-relaxed text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        Removing a subuser only revokes their access to this server — the
        server, its files, backups and owner all stay unchanged.
      </p>

      <Modal
        open={modalOpen}
        onClose={() => {
          if (!saving) setModalOpen(false)
        }}
        title={editing ? `Edit ${editing.username}’s access` : 'Add a subuser'}
        description={
          editing
            ? `Choose exactly what ${editing.username} can do on ${server.name}.`
            : `Invite someone to help manage ${server.name}. They will use their own account to sign in.`
        }
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form={formId} variant="primary" loading={saving}>
              {saving ? (editing ? 'Saving…' : 'Inviting…') : editing ? 'Save permissions' : 'Add subuser'}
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

          {editing ? (
            <div className="flex items-center gap-3 rounded-[var(--radius-control)] border border-border bg-secondary/35 px-3.5 py-3">
              <Avatar name={editing.username} />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">{editing.username}</p>
                <p className="truncate text-xs text-muted-foreground">{editing.email}</p>
              </div>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Name or username" htmlFor={usernameId} error={errors.username} required>
                <Input
                  id={usernameId}
                  value={form.username}
                  onChange={(event) => {
                    setForm((current) => ({ ...current, username: event.target.value }))
                    setErrors((current) => ({ ...current, username: undefined, form: undefined }))
                  }}
                  placeholder="e.g. Mika"
                  autoFocus
                  autoComplete="off"
                  disabled={saving}
                />
              </Field>
              <Field label="Email" htmlFor={emailId} error={errors.email} required>
                <Input
                  id={emailId}
                  type="email"
                  value={form.email}
                  onChange={(event) => {
                    setForm((current) => ({ ...current, email: event.target.value }))
                    setErrors((current) => ({ ...current, email: undefined, form: undefined }))
                  }}
                  placeholder="teammate@example.com"
                  autoComplete="off"
                  spellCheck={false}
                  autoCapitalize="none"
                  disabled={saving}
                />
              </Field>
            </div>
          )}

          <Field
            label="Role preset"
            htmlFor={roleId}
            hint="Picking a preset fills in a sensible set of permissions. You can fine-tune them below."
          >
            <Select
              id={roleId}
              value={form.roleLabel}
              onChange={(event) => handleRoleChange(event.target.value)}
              disabled={saving}
            >
              {ROLE_OPTIONS.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </Select>
          </Field>

          <fieldset>
            <legend className="field-label">Permissions</legend>
            <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
              {PERMISSION_OPTIONS.map((option) => {
                const checked = form.permissions.includes(option.id)
                return (
                  <label
                    key={option.id}
                    className={cn(
                      'flex cursor-pointer items-start gap-3 rounded-[var(--radius-control)] border p-3 transition-colors',
                      checked
                        ? 'border-primary/35 bg-primary/8'
                        : 'border-border bg-secondary/25 hover:border-border-strong',
                      saving && 'cursor-not-allowed opacity-60',
                    )}
                  >
                    <input
                      type="checkbox"
                      className="peer sr-only"
                      checked={checked}
                      onChange={() => togglePermission(option.id)}
                      disabled={saving}
                    />
                    <span
                      aria-hidden="true"
                      className={cn(
                        'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background',
                        checked
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border-strong bg-card text-transparent',
                      )}
                    >
                      <Check className="size-3" strokeWidth={3} />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[13px] font-medium text-foreground">{option.label}</span>
                      <span className="mt-0.5 block text-[11.5px] leading-relaxed text-muted-foreground">
                        {option.description}
                      </span>
                    </span>
                  </label>
                )
              })}
            </div>
            {errors.permissions ? (
              <p className="field-error" role="alert">
                {errors.permissions}
              </p>
            ) : null}
          </fieldset>

          <p className="text-[11.5px] leading-relaxed text-muted-foreground">
            Subusers can only act on {server.name}. They cannot see other servers, change resource
            allocation or delete the server.
          </p>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(removeTarget)}
        onClose={() => setRemoveTarget(null)}
        onConfirm={handleRemove}
        tone="danger"
        icon={<UserMinus className="size-5" aria-hidden="true" />}
        title={removeTarget ? `Remove ${removeTarget.username}’s access?` : 'Remove subuser'}
        description={
          removeTarget
            ? `${removeTarget.username} will immediately lose access to ${server.name} and all of its tools.`
            : undefined
        }
        confirmLabel="Remove access"
        busyLabel="Removing access…"
      >
        {removeTarget ? (
          <div className="rounded-[var(--radius-control)] border border-border bg-secondary/35 px-3.5 py-3 text-xs leading-relaxed text-muted-foreground">
            <p className="font-medium text-foreground">What stays untouched</p>
            <p className="mt-1">
              The server keeps running, files and backups remain in place, and {removeTarget.username}’s
              SILENTPANEL account is not deleted. Only this server’s access is revoked.
            </p>
          </div>
        ) : null}
      </ConfirmDialog>
    </div>
  )
}
