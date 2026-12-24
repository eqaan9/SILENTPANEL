import { useState } from 'react';
import { Plus, Check, Minus, ShieldCheck } from 'lucide-react';
import { ActivityEvent, PanelUser } from '../../types/panel';
import { ROLE_MATRIX } from '../../data/seedData';
import { Button, Input, Modal, SectionHeader, Select, StatusLabel } from '../ui/Primitives';

interface UsersAndAccessViewProps {
  mode: 'users' | 'roles' | 'subusers' | 'invitations' | 'audit';
  users: PanelUser[];
  activity: ActivityEvent[];
  onAddUser: (user: PanelUser) => void;
  onNotify: (title: string, description?: string, variant?: 'success' | 'info' | 'warning' | 'error') => void;
}

const PERM_KEYS = ['servers', 'console', 'files', 'marketplace', 'backups', 'nodes', 'allocations', 'users', 'domains'];

export function UsersAndAccessView({
  mode,
  users,
  activity,
  onAddUser,
  onNotify,
}: UsersAndAccessViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<PanelUser['role']>('Server Owner');

  const handleInvite = () => {
    if (!username.trim() || !email.trim()) {
      onNotify('Missing information', 'Provide both username and email address.', 'warning');
      return;
    }
    onAddUser({
      id: `u-${Date.now()}`,
      username: username.trim(),
      email: email.trim(),
      role,
      twoFactorEnabled: false,
      serversOwned: 0,
      status: 'invited',
      lastLogin: 'Pending invite',
    });
    setUsername('');
    setEmail('');
    setModalOpen(false);
    onNotify('Invitation created', `Pending invite added for ${email}.`, 'success');
  };

  if (mode === 'roles') {
    return (
      <div className="flex flex-col gap-6 sp-enter">
        <SectionHeader
          title="Roles & Granular Permissions"
          description="Control access across infrastructure, server power actions, file operations, marketplace installs, and domains."
          actions={
            <Button variant="secondary" size="sm" onClick={() => onNotify('Policy snapshot verified', 'RBAC matrix displayed in preview mode.', 'info')}>
              <ShieldCheck className="w-3.5 h-3.5" /> Validate Matrix
            </Button>
          }
        />

        <div className="rounded-xl overflow-hidden" style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b text-[11px] font-medium" style={{ borderColor: 'var(--sp-border)', color: 'var(--sp-text-subtle)' }}>
                  <th className="py-3 px-5 min-w-[200px]">Role</th>
                  {PERM_KEYS.map((k) => (
                    <th key={k} className="py-3 px-3 text-center capitalize whitespace-nowrap">{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--sp-border)' }}>
                {ROLE_MATRIX.map((r) => (
                  <tr key={r.role} className="hover:bg-[var(--sp-surface-hover)]">
                    <td className="py-3.5 px-5">
                      <div className="font-semibold" style={{ color: 'var(--sp-text)' }}>{r.role}</div>
                      <div className="text-[11px] mt-0.5 max-w-[260px]" style={{ color: 'var(--sp-text-subtle)' }}>{r.description}</div>
                    </td>
                    {PERM_KEYS.map((k) => (
                      <td key={k} className="py-3.5 px-3 text-center">
                        {r.permissions[k] ? (
                          <Check className="w-4 h-4 mx-auto" style={{ color: 'var(--sp-accent)' }} />
                        ) : (
                          <Minus className="w-4 h-4 mx-auto opacity-30" style={{ color: 'var(--sp-text-subtle)' }} />
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'audit') {
    return (
      <div className="flex flex-col gap-6 sp-enter">
        <SectionHeader
          title="Audit Logs"
          description="Chronological record of administrative changes, authentication events, and security actions."
        />
        <div className="rounded-xl overflow-hidden" style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b text-[11px]" style={{ borderColor: 'var(--sp-border)', color: 'var(--sp-text-subtle)' }}>
                  <th className="py-3 px-5">Actor</th>
                  <th className="py-3 px-3">Action</th>
                  <th className="py-3 px-3">Target</th>
                  <th className="py-3 px-3">Severity</th>
                  <th className="py-3 px-5 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--sp-border)' }}>
                {activity.map((ev) => (
                  <tr key={ev.id} className="hover:bg-[var(--sp-surface-hover)]">
                    <td className="py-3 px-5 font-medium" style={{ color: 'var(--sp-text)' }}>{ev.actor}</td>
                    <td className="py-3 px-3" style={{ color: 'var(--sp-text-muted)' }}>{ev.action}</td>
                    <td className="py-3 px-3 font-mono text-xs" style={{ color: 'var(--sp-text-muted)' }}>{ev.target}</td>
                    <td className="py-3 px-3">
                      <StatusLabel
                        tone={ev.severity === 'error' ? 'danger' : ev.severity === 'warning' ? 'warning' : 'success'}
                        text={ev.severity.charAt(0).toUpperCase() + ev.severity.slice(1)}
                      />
                    </td>
                    <td className="py-3 px-5 text-right font-mono text-xs" style={{ color: 'var(--sp-text-subtle)' }}>{ev.timestamp}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  const displayed = mode === 'invitations' ? users.filter((u) => u.status === 'invited') : users;

  return (
    <div className="flex flex-col gap-6 sp-enter">
      <SectionHeader
        title={mode === 'subusers' ? 'Subusers' : mode === 'invitations' ? 'Pending Invitations' : 'Users'}
        description="Manage accounts, two-factor enforcement, server ownership, and access invites."
        actions={
          <Button variant="primary" size="sm" onClick={() => setModalOpen(true)}>
            <Plus className="w-3.5 h-3.5" /> Invite User
          </Button>
        }
      />

      <div className="rounded-xl overflow-hidden" style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="border-b text-[11px]" style={{ borderColor: 'var(--sp-border)', color: 'var(--sp-text-subtle)' }}>
                <th className="py-3 px-5">Account</th>
                <th className="py-3 px-3">Role</th>
                <th className="py-3 px-3">2FA</th>
                <th className="py-3 px-3 text-right">Servers</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-5 text-right">Last Login</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--sp-border)' }}>
              {displayed.map((u) => (
                <tr key={u.id} className="hover:bg-[var(--sp-surface-hover)]">
                  <td className="py-3 px-5">
                    <div className="font-medium" style={{ color: 'var(--sp-text)' }}>{u.username}</div>
                    <div className="text-[11px] font-mono" style={{ color: 'var(--sp-text-subtle)' }}>{u.email}</div>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap" style={{ color: 'var(--sp-text-muted)' }}>{u.role}</td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <StatusLabel tone={u.twoFactorEnabled ? 'success' : 'warning'} text={u.twoFactorEnabled ? 'Enabled' : 'Not set'} />
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums" style={{ color: 'var(--sp-text)' }}>{u.serversOwned}</td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <StatusLabel tone={u.status === 'active' ? 'success' : u.status === 'invited' ? 'accent' : 'danger'} text={u.status} />
                  </td>
                  <td className="py-3 px-5 text-right font-mono text-xs whitespace-nowrap" style={{ color: 'var(--sp-text-subtle)' }}>{u.lastLogin}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Invite User"
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleInvite}>Send Invite</Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Input label="Username" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="AlexMC" />
          <Input label="Email address" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="alex@domain.com" />
          <Select label="Role" value={role} onChange={(e) => setRole(e.target.value as PanelUser['role'])}>
            {ROLE_MATRIX.map((r) => (
              <option key={r.role} value={r.role}>{r.role}</option>
            ))}
          </Select>
        </div>
      </Modal>
    </div>
  );
}
