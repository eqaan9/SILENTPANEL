import { useEffect, useId, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  Eye,
  EyeOff,
  Pencil,
  SearchX,
  Server as ServerIcon,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { EmptyState, SearchInput } from '@/components/ui/helpers'
import { Field, Input, Select } from '@/components/ui/input'
import { Modal } from '@/components/ui/modal'
import { StatusBadge } from '@/components/ui/badges'
import { Avatar, Chip } from '@/components/ui/badges-reexport'
import { useAuth } from '@/store/AuthProvider'
import { useData } from '@/store/DataProvider'
import { useToast } from '@/store/ToastProvider'
import { emailIsValid, formatDate, round, timeAgo } from '@/lib/utils'
import type { Role, User } from '@/types'

type RoleFilter = 'all' | Role

interface EditForm {
  username: string
  email: string
  role: Role
}

interface CreateForm {
  username: string
  email: string
  password: string
  role: Role
}

export function UsersPage() {
  const { data, api } = useData()
  const { user: currentUser } = useAuth()
  const toast = useToast()

  const createFormId = useId()
  const editFormId = useId()
  const createUsernameId = useId()
  const createEmailId = useId()
  const createPasswordId = useId()
  const createRoleId = useId()
  const editUsernameId = useId()
  const editEmailId = useId()
  const editRoleId = useId()
  const reassignId = useId()

  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all')

  const [createOpen, setCreateOpen] = useState(false)
  const [createForm, setCreateForm] = useState<CreateForm>({ username: '', email: '', password: '', role: 'user' })
  const [createErrors, setCreateErrors] = useState<{ username?: string; email?: string; password?: string; form?: string }>({})
  const [showPassword, setShowPassword] = useState(false)
  const [creating, setCreating] = useState(false)

  const [detailId, setDetailId] = useState<string | null>(null)
  const [editForm, setEditForm] = useState<EditForm>({ username: '', email: '', role: 'user' })
  const [editErrors, setEditErrors] = useState<{ username?: string; email?: string; role?: string; form?: string }>({})
  const [savingEdit, setSavingEdit] = useState(false)

  const [deleteTarget, setDeleteTarget] = useState<User | null>(null)
  const [reassignTo, setReassignTo] = useState('')

  useEffect(() => {
    const timer = window.setTimeout(() => setLoading(false), 420)
    return () => window.clearTimeout(timer)
  }, [])

  const detailUser = detailId ? data.users.find((item) => item.id === detailId) ?? null : null

  useEffect(() => {
    if (!detailId) return
    const found = data.users.find((item) => item.id === detailId)
    if (!found) setDetailId(null)
  }, [data.users, detailId])

  const serversByOwner = useMemo(() => {
    const map = new Map<string, typeof data.servers>()
    for (const server of data.servers) {
      const list = map.get(server.ownerId) ?? []
      list.push(server)
      map.set(server.ownerId, list)
    }
    return map
  }, [data.servers])

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    return data.users
      .filter((user) => {
        if (roleFilter !== 'all' && user.role !== roleFilter) return false
        if (!normalized) return true
        return `${user.username} ${user.email}`.toLowerCase().includes(normalized)
      })
      .sort((a, b) => {
        if (a.role !== b.role) return a.role === 'admin' ? -1 : 1
        return a.username.localeCompare(b.username)
      })
  }, [data.users, query, roleFilter])

  const adminCount = data.users.filter((user) => user.role === 'admin').length
  const memberCount = data.users.length - adminCount
  const filtersActive = query.trim().length > 0 || roleFilter !== 'all'
  const clearFilters = () => {
    setQuery('')
    setRoleFilter('all')
  }

  /* ------------------------------------------------------------- create */

  const openCreate = () => {
    setCreateForm({ username: '', email: '', password: '', role: 'user' })
    setCreateErrors({})
    setShowPassword(false)
    setCreateOpen(true)
  }

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (creating) return
    const next: typeof createErrors = {}
    const username = createForm.username.trim()
    const email = createForm.email.trim().toLowerCase()
    if (username.length < 3 || username.length > 20) next.username = 'Username must be 3–20 characters.'
    else if (!/^[a-zA-Z0-9_]+$/.test(username)) next.username = 'Use letters, numbers and underscores only.'
    if (!emailIsValid(email)) next.email = 'Enter a valid email address.'
    if (createForm.password.length < 8) next.password = 'Use at least 8 characters.'
    else if (!/[A-Za-z]/.test(createForm.password) || !/\d/.test(createForm.password)) {
      next.password = 'Include at least one letter and one number.'
    }
    setCreateErrors(next)
    if (Object.keys(next).length > 0) return
    setCreating(true)
    try {
      const created = await api.createUser({
        username,
        email,
        password: createForm.password,
        role: createForm.role,
      })
      toast.success('User created', `${created.username} can now sign in with the password you set.`)
      setCreateOpen(false)
    } catch (cause) {
      setCreateErrors({ form: cause instanceof Error ? cause.message : 'The user could not be created.' })
    } finally {
      setCreating(false)
    }
  }

  /* ------------------------------------------------------------- detail */

  const openDetail = (user: User) => {
    setDetailId(user.id)
    setEditForm({ username: user.username, email: user.email, role: user.role })
    setEditErrors({})
  }

  const editDirty = detailUser
    ? editForm.username.trim() !== detailUser.username ||
      editForm.email.trim().toLowerCase() !== detailUser.email ||
      editForm.role !== detailUser.role
    : false
  const isEditingSelf = detailUser?.id === currentUser?.id
  const otherAdmins = detailUser
    ? data.users.filter((user) => user.id !== detailUser.id && user.role === 'admin').length
    : 0
  const lastAdmin = detailUser?.role === 'admin' && otherAdmins === 0

  const handleEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!detailUser || savingEdit) return
    const next: typeof editErrors = {}
    const username = editForm.username.trim()
    const email = editForm.email.trim().toLowerCase()
    if (username.length < 3 || username.length > 20) next.username = 'Username must be 3–20 characters.'
    else if (!/^[a-zA-Z0-9_]+$/.test(username)) next.username = 'Use letters, numbers and underscores only.'
    if (!emailIsValid(email)) next.email = 'Enter a valid email address.'
    if (isEditingSelf && editForm.role !== detailUser.role) next.role = 'You cannot change your own role.'
    if (lastAdmin && editForm.role !== 'admin') next.role = 'The last administrator cannot be demoted.'
    setEditErrors(next)
    if (Object.keys(next).length > 0) return
    setSavingEdit(true)
    try {
      const updated = await api.updateUser(detailUser.id, {
        username,
        email,
        role: editForm.role,
      })
      toast.success('User updated', `${updated.username}’s profile was saved.`)
      setEditForm({ username: updated.username, email: updated.email, role: updated.role })
      setDetailId(null)
    } catch (cause) {
      setEditErrors({ form: cause instanceof Error ? cause.message : 'The user could not be updated.' })
    } finally {
      setSavingEdit(false)
    }
  }

  /* ------------------------------------------------------------- delete */

  const requestDelete = (user: User) => {
    const owned = serversByOwner.get(user.id) ?? []
    const candidates = data.users.filter((item) => item.id !== user.id)
    const preferred =
      candidates.find((item) => item.id === currentUser?.id) ??
      candidates.find((item) => item.role === 'admin') ??
      candidates[0]
    setReassignTo(owned.length > 0 ? preferred?.id ?? '' : '')
    setDeleteTarget(user)
  }

  const deleteOwned = deleteTarget ? serversByOwner.get(deleteTarget.id) ?? [] : []
  const deleteOtherAdmins = deleteTarget
    ? data.users.filter((item) => item.id !== deleteTarget.id && item.role === 'admin').length
    : 0
  const deleteIsLastAdmin = deleteTarget?.role === 'admin' && deleteOtherAdmins === 0
  const deleteIsSelf = deleteTarget?.id === currentUser?.id
  const canReassign = Boolean(reassignTo)
  const deleteBlocked = deleteIsLastAdmin || deleteIsSelf || (deleteOwned.length > 0 && !canReassign)

  const handleDelete = async () => {
    if (!deleteTarget) return
    const target = deleteTarget
    const hasServers = deleteOwned.length > 0
    await api.deleteUser(target.id, hasServers ? reassignTo : undefined)
    const newOwner = data.users.find((item) => item.id === reassignTo)
    toast.success(
      'User deleted',
      hasServers
        ? `${target.username} was removed and ${deleteOwned.length} server${deleteOwned.length === 1 ? '' : 's'} now belong to ${newOwner?.username ?? 'the new owner'}.`
        : `${target.username} was removed from the workspace.`,
    )
    setDeleteTarget(null)
  }

  const reassignOptions = deleteTarget
    ? data.users.filter((item) => item.id !== deleteTarget.id)
    : []

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow text-warning">Access control</p>
          <h1 className="mt-2 text-[1.65rem] font-semibold leading-tight tracking-[-0.035em] text-foreground sm:text-[2rem]">
            Users
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Everyone with an account on this panel. Edit profiles and roles, inspect owned servers, and
            remove accounts with dependency checks.
          </p>
        </div>
        <Button variant="primary" onClick={openCreate}>
          <UserPlus className="size-4" aria-hidden="true" />
          Create user
        </Button>
      </div>

      <div className="panel flex flex-col gap-3 p-3.5 sm:p-4 lg:flex-row lg:items-center">
        <div className="min-w-0 flex-1">
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search by username or email…"
            ariaLabel="Search users"
          />
        </div>
        <Select
          aria-label="Filter users by role"
          value={roleFilter}
          onChange={(event) => setRoleFilter(event.target.value as RoleFilter)}
          className="min-w-[190px] lg:w-auto"
        >
          <option value="all">All roles ({data.users.length})</option>
          <option value="admin">Administrators ({adminCount})</option>
          <option value="user">Members ({memberCount})</option>
        </Select>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <p aria-live="polite">
          {loading
            ? 'Loading users…'
            : `Showing ${filtered.length} of ${data.users.length} user${data.users.length === 1 ? '' : 's'} · ${adminCount} administrator${adminCount === 1 ? '' : 's'}, ${memberCount} member${memberCount === 1 ? '' : 's'}`}
        </p>
        {filtersActive && !loading ? (
          <button
            type="button"
            onClick={clearFilters}
            className="rounded-md px-2 py-1 font-medium text-primary transition-colors hover:bg-primary/10"
          >
            Clear filters
          </button>
        ) : null}
      </div>

      <div className="panel overflow-hidden">
        {loading ? (
          <div role="status" aria-label="Loading users" className="divide-y divide-border">
            {Array.from({ length: 5 }).map((_, index) => (
              <div key={index} className="flex items-center gap-4 px-4 py-4">
                <div className="skeleton size-9 rounded-xl" />
                <div className="flex-1 space-y-2">
                  <div className="skeleton h-3.5 w-32" />
                  <div className="skeleton h-2.5 w-44" />
                </div>
                <div className="skeleton h-5 w-20 rounded-full" />
                <div className="skeleton h-3.5 w-16" />
                <div className="skeleton h-8 w-20" />
              </div>
            ))}
            <span className="sr-only">Loading users…</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-5">
            {data.users.length === 0 ? (
              <EmptyState
                icon={<Users />}
                title="No users yet"
                description="Create the first account so someone can sign in and manage servers."
                action={
                  <Button variant="primary" onClick={openCreate}>
                    <UserPlus className="size-4" aria-hidden="true" />
                    Create user
                  </Button>
                }
                className="border-0 bg-transparent py-8"
              />
            ) : (
              <EmptyState
                icon={<SearchX />}
                title="No users match those filters"
                description="Try a different search term or switch the role filter to see more accounts."
                action={
                  <Button variant="secondary" onClick={clearFilters}>
                    Clear filters
                  </Button>
                }
                className="border-0 bg-transparent py-8"
              />
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table-shell min-w-[880px]">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Role</th>
                  <th>Servers owned</th>
                  <th>Joined</th>
                  <th>Last sign-in</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((user) => {
                  const owned = serversByOwner.get(user.id) ?? []
                  const isSelf = user.id === currentUser?.id
                  return (
                    <tr key={user.id}>
                      <td>
                        <div className="flex items-center gap-3">
                          <Avatar
                            name={user.username}
                            tone={user.role === 'admin' ? 'warning' : 'primary'}
                            className="size-9 text-xs"
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => openDetail(user)}
                                className="max-w-[180px] truncate text-[13px] font-medium text-foreground transition-colors hover:text-primary"
                              >
                                {user.username}
                              </button>
                              {isSelf ? <Chip tone="primary" className="h-4 px-1.5 text-[8px]">You</Chip> : null}
                            </div>
                            <p className="mt-0.5 max-w-[220px] truncate text-[11.5px] text-muted-foreground">{user.email}</p>
                          </div>
                        </div>
                      </td>
                      <td>
                        <Chip tone={user.role === 'admin' ? 'warm' : 'default'} icon={user.role === 'admin' ? <ShieldCheck /> : undefined}>
                          {user.role === 'admin' ? 'Administrator' : 'Member'}
                        </Chip>
                      </td>
                      <td>
                        <span className="font-mono text-[12px] text-foreground">{owned.length}</span>
                        {owned.length > 0 ? (
                          <p className="mt-0.5 max-w-[180px] truncate text-[10.5px] text-muted-foreground">
                            {owned.map((server) => server.name).join(', ')}
                          </p>
                        ) : null}
                      </td>
                      <td>
                        <span className="text-[11.5px] text-muted-foreground">{formatDate(user.createdAt)}</span>
                      </td>
                      <td>
                        <span className="text-[11.5px] text-muted-foreground">
                          {user.lastLoginAt ? timeAgo(user.lastLoginAt) : 'Never'}
                        </span>
                      </td>
                      <td>
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openDetail(user)}
                            className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                            aria-label={`View and edit ${user.username}`}
                            title="View & edit"
                          >
                            <Pencil className="size-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => requestDelete(user)}
                            disabled={isSelf}
                            className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-danger/10 hover:text-danger disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-muted-foreground"
                            aria-label={`Delete ${user.username}`}
                            title={isSelf ? 'You cannot delete your own account' : 'Delete user'}
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create user */}
      <Modal
        open={createOpen}
        onClose={() => {
          if (!creating) setCreateOpen(false)
        }}
        title="Create a user"
        description="Add an account to this panel. The new user can sign in immediately with the password you set."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)} disabled={creating}>
              Cancel
            </Button>
            <Button type="submit" form={createFormId} variant="primary" loading={creating}>
              {creating ? 'Creating…' : 'Create user'}
            </Button>
          </>
        }
      >
        <form id={createFormId} onSubmit={handleCreate} noValidate className="space-y-4">
          {createErrors.form ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-danger/30 bg-danger/10 px-3.5 py-3 text-[13px] leading-relaxed text-danger"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{createErrors.form}</span>
            </div>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Username" htmlFor={createUsernameId} error={createErrors.username} required>
              <Input
                id={createUsernameId}
                value={createForm.username}
                onChange={(event) => {
                  setCreateForm((current) => ({ ...current, username: event.target.value }))
                  setCreateErrors((current) => ({ ...current, username: undefined, form: undefined }))
                }}
                placeholder="e.g. Rowan"
                maxLength={20}
                autoFocus
                autoComplete="off"
                spellCheck={false}
                invalid={Boolean(createErrors.username)}
                disabled={creating}
              />
            </Field>
            <Field label="Email" htmlFor={createEmailId} error={createErrors.email} required>
              <Input
                id={createEmailId}
                type="email"
                value={createForm.email}
                onChange={(event) => {
                  setCreateForm((current) => ({ ...current, email: event.target.value }))
                  setCreateErrors((current) => ({ ...current, email: undefined, form: undefined }))
                }}
                placeholder="rowan@example.com"
                autoComplete="off"
                spellCheck={false}
                autoCapitalize="none"
                invalid={Boolean(createErrors.email)}
                disabled={creating}
              />
            </Field>
          </div>
          <Field
            label="Temporary password"
            htmlFor={createPasswordId}
            error={createErrors.password}
            hint="At least 8 characters, with a letter and a number. Stored as a bcrypt hash on the backend."
            required
          >
            <Input
              id={createPasswordId}
              type={showPassword ? 'text' : 'password'}
              value={createForm.password}
              onChange={(event) => {
                setCreateForm((current) => ({ ...current, password: event.target.value }))
                setCreateErrors((current) => ({ ...current, password: undefined, form: undefined }))
              }}
              placeholder="Create a password"
              autoComplete="new-password"
              invalid={Boolean(createErrors.password)}
              disabled={creating}
              trailing={
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
                </button>
              }
            />
          </Field>
          <Field
            label="Role"
            htmlFor={createRoleId}
            hint={
              createForm.role === 'admin'
                ? 'Administrators can verify into the admin workspace and manage nodes, users and panel settings.'
                : 'Members can sign in and manage their own servers from the user dashboard.'
            }
          >
            <Select
              id={createRoleId}
              value={createForm.role}
              onChange={(event) => setCreateForm((current) => ({ ...current, role: event.target.value as Role }))}
              disabled={creating}
            >
              <option value="user">Member — user dashboard only</option>
              <option value="admin">Administrator — full admin workspace</option>
            </Select>
          </Field>
        </form>
      </Modal>

      {/* User details / edit */}
      <Modal
        open={Boolean(detailUser)}
        onClose={() => {
          if (!savingEdit) setDetailId(null)
        }}
        title={detailUser ? detailUser.username : 'User'}
        description={detailUser ? `Account details and owned servers · joined ${formatDate(detailUser.createdAt)}` : undefined}
        size="lg"
        footer={
          detailUser ? (
            <>
              <Button variant="secondary" onClick={() => setDetailId(null)} disabled={savingEdit}>
                Cancel
              </Button>
              <Button type="submit" form={editFormId} variant="primary" loading={savingEdit} disabled={!editDirty}>
                {savingEdit ? 'Saving…' : 'Save changes'}
              </Button>
            </>
          ) : null
        }
      >
        {detailUser ? (
          <form id={editFormId} onSubmit={handleEdit} noValidate className="space-y-4">
            {editErrors.form ? (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-danger/30 bg-danger/10 px-3.5 py-3 text-[13px] leading-relaxed text-danger"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{editErrors.form}</span>
              </div>
            ) : null}

            <div className="flex items-center gap-3 rounded-[var(--radius-control)] border border-border bg-secondary/30 px-3.5 py-3">
              <Avatar
                name={detailUser.username}
                tone={detailUser.role === 'admin' ? 'warning' : 'primary'}
                className="size-10 rounded-xl"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground">{detailUser.username}</p>
                <p className="truncate text-xs text-muted-foreground">{detailUser.email}</p>
              </div>
              {detailUser.id === currentUser?.id ? <Chip tone="primary">You</Chip> : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Username" htmlFor={editUsernameId} error={editErrors.username} required>
                <Input
                  id={editUsernameId}
                  value={editForm.username}
                  onChange={(event) => {
                    setEditForm((current) => ({ ...current, username: event.target.value }))
                    setEditErrors((current) => ({ ...current, username: undefined, form: undefined }))
                  }}
                  maxLength={20}
                  spellCheck={false}
                  invalid={Boolean(editErrors.username)}
                  disabled={savingEdit}
                />
              </Field>
              <Field label="Email" htmlFor={editEmailId} error={editErrors.email} required>
                <Input
                  id={editEmailId}
                  type="email"
                  value={editForm.email}
                  onChange={(event) => {
                    setEditForm((current) => ({ ...current, email: event.target.value }))
                    setEditErrors((current) => ({ ...current, email: undefined, form: undefined }))
                  }}
                  spellCheck={false}
                  autoCapitalize="none"
                  invalid={Boolean(editErrors.email)}
                  disabled={savingEdit}
                />
              </Field>
            </div>

            <Field
              label="Role"
              htmlFor={editRoleId}
              error={editErrors.role}
              hint={
                isEditingSelf
                  ? 'You cannot change your own role while signed in.'
                  : lastAdmin
                    ? 'This is the last administrator — the role must stay Administrator.'
                    : editForm.role === 'admin'
                      ? 'Administrators can verify into the admin workspace and manage infrastructure.'
                      : 'Members can only access their own servers in the user dashboard.'
              }
            >
              <Select
                id={editRoleId}
                value={editForm.role}
                onChange={(event) => {
                  setEditForm((current) => ({ ...current, role: event.target.value as Role }))
                  setEditErrors((current) => ({ ...current, role: undefined, form: undefined }))
                }}
                invalid={Boolean(editErrors.role)}
                disabled={savingEdit || isEditingSelf || lastAdmin}
              >
                <option value="user">Member — user dashboard only</option>
                <option value="admin">Administrator — full admin workspace</option>
              </Select>
            </Field>

            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="field-label mb-0">
                  Associated servers ({serversByOwner.get(detailUser.id)?.length ?? 0})
                </p>
                <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">Read-only here</span>
              </div>
              <div className="mt-2 overflow-hidden rounded-[var(--radius-control)] border border-border">
                {(serversByOwner.get(detailUser.id) ?? []).length === 0 ? (
                  <p className="px-3.5 py-4 text-center text-xs text-muted-foreground">
                    {detailUser.username} does not own any servers yet.
                  </p>
                ) : (
                  <ul className="divide-y divide-border">
                    {(serversByOwner.get(detailUser.id) ?? []).map((server) => (
                      <li key={server.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                        <Link
                          to={`/admin/servers/${server.id}`}
                          onClick={() => setDetailId(null)}
                          className="flex min-w-0 items-center gap-2.5"
                        >
                          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-border bg-secondary/50 text-primary">
                            <ServerIcon className="size-3.5" aria-hidden="true" />
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-[12.5px] font-medium text-foreground">{server.name}</span>
                            <span className="block truncate font-mono text-[10px] text-muted-foreground">
                              {server.software} {server.version} · {server.id}
                            </span>
                          </span>
                        </Link>
                        <StatusBadge status={server.status} className="h-5 shrink-0 text-[9.5px]" />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted-foreground">
                Servers can be moved to another node or reassigned from the server’s own edit page.
              </p>
            </div>
          </form>
        ) : null}
      </Modal>

      {/* Delete user */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title={deleteTarget ? `Delete ${deleteTarget.username}?` : 'Delete user'}
        description={
          deleteTarget
            ? deleteOwned.length > 0
              ? `${deleteTarget.username} owns ${deleteOwned.length} server${deleteOwned.length === 1 ? '' : 's'}. Choose a new owner below to transfer them before the account is removed.`
              : `${deleteTarget.username} will lose access immediately. This cannot be undone.`
            : undefined
        }
        confirmLabel={
          deleteOwned.length > 0 ? `Transfer & delete user` : 'Delete user'
        }
        busyLabel={deleteOwned.length > 0 ? 'Transferring & deleting…' : 'Deleting user…'}
        confirmDisabled={deleteBlocked}
      >
        {deleteTarget ? (
          <div className="space-y-3">
            {deleteIsLastAdmin ? (
              <div className="rounded-[var(--radius-control)] border border-danger/30 bg-danger/10 px-3.5 py-3 text-xs leading-relaxed text-danger">
                <span className="font-semibold">Blocked:</span> {deleteTarget.username} is the last
                administrator. Create or promote another administrator before deleting this account.
              </div>
            ) : null}
            <div className="flex items-center gap-3 rounded-[var(--radius-control)] border border-border bg-secondary/35 px-3.5 py-3">
              <Avatar name={deleteTarget.username} tone={deleteTarget.role === 'admin' ? 'warning' : 'primary'} className="size-9" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium text-foreground">{deleteTarget.username}</p>
                <p className="truncate text-[11.5px] text-muted-foreground">{deleteTarget.email}</p>
              </div>
              <Chip tone={deleteTarget.role === 'admin' ? 'warm' : 'default'} className="h-5 shrink-0">
                {deleteTarget.role === 'admin' ? 'Administrator' : 'Member'}
              </Chip>
            </div>

            {deleteOwned.length > 0 ? (
              <div className="rounded-[var(--radius-control)] border border-warning/30 bg-warning/8 px-3.5 py-3 text-xs leading-relaxed">
                <p className="font-medium text-foreground">
                  Dependency: {deleteOwned.length} server{deleteOwned.length === 1 ? '' : 's'} owned by this user
                </p>
                <ul className="mt-2 space-y-1.5">
                  {deleteOwned.map((server) => (
                    <li key={server.id} className="flex items-center justify-between gap-3">
                      <span className="truncate font-medium text-foreground">{server.name}</span>
                      <span className="shrink-0 font-mono text-[10.5px] text-muted-foreground">
                        {server.software} {server.version}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="mt-3 border-t border-warning/20 pt-3">
                  <label htmlFor={reassignId} className="block text-[11.5px] font-medium text-foreground">
                    New owner for these servers
                  </label>
                  <div className="mt-1.5">
                    <Select
                      id={reassignId}
                      value={reassignTo}
                      onChange={(event) => setReassignTo(event.target.value)}
                      disabled={reassignOptions.length === 0}
                    >
                      {reassignOptions.length === 0 ? (
                        <option value="">No other users available</option>
                      ) : (
                        reassignOptions.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.username} — {item.email} · {item.role === 'admin' ? 'Administrator' : 'Member'}
                          </option>
                        ))
                      )}
                    </Select>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
                    Files, backups and subusers stay with each server. Only the owner changes.
                  </p>
                </div>
              </div>
            ) : (
              <div className="rounded-[var(--radius-control)] border border-border bg-secondary/35 px-3.5 py-3 text-xs leading-relaxed text-muted-foreground">
                <p className="font-medium text-foreground">No owned servers</p>
                <p className="mt-1">
                  No servers depend on this account. The profile and login credentials are deleted.
                </p>
              </div>
            )}

            {deleteTarget.id === currentUser?.id ? (
              <p className="text-[11.5px] leading-relaxed text-danger">
                You cannot delete the account you are currently signed in with.
              </p>
            ) : null}
          </div>
        ) : null}
      </ConfirmDialog>
    </div>
  )
}
