import { useState } from 'react';
import { Plus, Trash2, Search } from 'lucide-react';
import { AllocationRecord, PanelNode } from '../../types/panel';
import { Button, ConfirmDialog, Input, Modal, SectionHeader, Select, StatusLabel } from '../ui/Primitives';

interface AllocationsViewProps {
  allocations: AllocationRecord[];
  nodes: PanelNode[];
  onAddAllocations: (items: AllocationRecord[]) => void;
  onDeleteUnused: (ids: string[]) => void;
  onNotify: (title: string, description?: string, variant?: 'success' | 'info' | 'warning' | 'error') => void;
}

export function AllocationsView({
  allocations,
  nodes,
  onAddAllocations,
  onDeleteUnused,
  onNotify,
}: AllocationsViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'available' | 'in-use' | 'reserved'>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const [nodeId, setNodeId] = useState(nodes[0]?.id ?? '');
  const [ip, setIp] = useState('194.163.142.18');
  const [portSpec, setPortSpec] = useState('25590-25592');
  const [alias, setAlias] = useState('');

  const filtered = allocations.filter((a) => {
    const q = search.trim().toLowerCase();
    const matchQ =
      !q ||
      a.ip.includes(q) ||
      String(a.port).includes(q) ||
      (a.alias ?? '').toLowerCase().includes(q) ||
      (a.assignedServerName ?? '').toLowerCase().includes(q);
    const matchStatus = statusFilter === 'all' || a.status === statusFilter;
    return matchQ && matchStatus;
  });

  const handleBulkCreate = () => {
    const node = nodes.find((n) => n.id === nodeId) ?? nodes[0];
    if (!node) return;
    const ports: number[] = [];
    if (portSpec.includes('-')) {
      const [startStr, endStr] = portSpec.split('-');
      const start = Number(startStr.trim());
      const end = Number(endStr.trim());
      if (!Number.isFinite(start) || !Number.isFinite(end) || end < start || end - start > 50) {
        onNotify('Invalid port range', 'Use format like 25590-25595 (max 50 ports at once).', 'warning');
        return;
      }
      for (let p = start; p <= end; p++) ports.push(p);
    } else {
      const single = Number(portSpec.trim());
      if (!Number.isFinite(single) || single < 1024 || single > 65535) {
        onNotify('Invalid port', 'Enter a valid port between 1024 and 65535.', 'warning');
        return;
      }
      ports.push(single);
    }

    const existing = new Set(allocations.map((a) => `${a.nodeId}:${a.ip}:${a.port}`));
    const created: AllocationRecord[] = [];
    let skipped = 0;
    for (const p of ports) {
      const key = `${node.id}:${ip.trim()}:${p}`;
      if (existing.has(key)) {
        skipped++;
        continue;
      }
      created.push({
        id: `alc-${Date.now()}-${p}`,
        nodeId: node.id,
        nodeName: node.name,
        ip: ip.trim(),
        ipVersion: ip.includes(':') ? 'IPv6' : 'IPv4',
        port: p,
        alias: alias.trim() || undefined,
        isPrimary: false,
        status: 'available',
      });
    }

    if (created.length > 0) {
      onAddAllocations(created);
      onNotify(
        `Created ${created.length} allocation${created.length > 1 ? 's' : ''}`,
        skipped > 0 ? `${skipped} duplicate port(s) skipped to prevent conflicts.` : `Added on ${node.name}.`,
        'success'
      );
    } else {
      onNotify('Conflict detected', 'All requested IP:Port pairs already exist on this node.', 'error');
    }
    setModalOpen(false);
  };

  const toggleSelect = (id: string, canDelete: boolean) => {
    if (!canDelete) return;
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <div className="flex flex-col gap-6 sp-enter">
      <SectionHeader
        title="Allocations & Port Ranges"
        description="Manage IPv4 and IPv6 addresses, prevent port conflicts, assign aliases, and safely prune unused ports."
        actions={
          <>
            {selectedIds.length > 0 && (
              <Button variant="danger" size="sm" onClick={() => setConfirmDeleteOpen(true)}>
                <Trash2 className="w-3.5 h-3.5" /> Delete {selectedIds.length} unused
              </Button>
            )}
            <Button variant="primary" size="sm" onClick={() => setModalOpen(true)}>
              <Plus className="w-3.5 h-3.5" /> Create Allocation
            </Button>
          </>
        }
      />

      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--sp-text-subtle)' }} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter IP, port, alias, or server..."
            className="w-full rounded-lg border pl-9 pr-3 py-2 text-[13px] focus:outline-none focus:border-[var(--sp-accent)]"
            style={{ backgroundColor: 'var(--sp-surface)', borderColor: 'var(--sp-border)', color: 'var(--sp-text)' }}
          />
        </div>
        <div className="flex items-center gap-1 p-1 rounded-lg" style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}>
          {(['all', 'available', 'in-use', 'reserved'] as const).map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className="px-3 py-1 text-xs font-medium rounded-md capitalize whitespace-nowrap"
              style={{
                backgroundColor: statusFilter === st ? 'var(--sp-surface-active)' : 'transparent',
                color: statusFilter === st ? 'var(--sp-text)' : 'var(--sp-text-muted)',
              }}
            >
              {st === 'all' ? 'All' : st}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-xl overflow-hidden" style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="border-b text-[11px] font-medium" style={{ borderColor: 'var(--sp-border)', color: 'var(--sp-text-subtle)' }}>
                <th className="py-3 px-4 w-10"></th>
                <th className="py-3 px-3">IP Address</th>
                <th className="py-3 px-3">Port</th>
                <th className="py-3 px-3">Node</th>
                <th className="py-3 px-3">Alias</th>
                <th className="py-3 px-3">Assigned To</th>
                <th className="py-3 px-5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--sp-border)' }}>
              {filtered.map((a) => {
                const deletable = a.status === 'available';
                const checked = selectedIds.includes(a.id);
                return (
                  <tr key={a.id} className="hover:bg-[var(--sp-surface-hover)] transition-colors">
                    <td className="py-3 px-4">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={!deletable}
                        onChange={() => toggleSelect(a.id, deletable)}
                        title={deletable ? 'Select unused allocation' : 'Cannot delete in-use or reserved allocation'}
                        className="accent-[var(--sp-accent)] disabled:opacity-30"
                      />
                    </td>
                    <td className="py-3 px-3 font-mono whitespace-nowrap" style={{ color: 'var(--sp-text)' }}>
                      {a.ip}{' '}
                      <span className="text-[10px]" style={{ color: 'var(--sp-text-subtle)' }}>
                        {a.ipVersion}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums" style={{ color: 'var(--sp-text)' }}>{a.port}</td>
                    <td className="py-3 px-3 whitespace-nowrap" style={{ color: 'var(--sp-text-muted)' }}>{a.nodeName}</td>
                    <td className="py-3 px-3 font-mono text-xs" style={{ color: 'var(--sp-text-muted)' }}>{a.alias || '—'}</td>
                    <td className="py-3 px-3 whitespace-nowrap" style={{ color: a.assignedServerName ? 'var(--sp-text)' : 'var(--sp-text-subtle)' }}>
                      {a.assignedServerName ? `${a.assignedServerName}${a.isPrimary ? ' (Primary)' : ''}` : 'Unassigned'}
                    </td>
                    <td className="py-3 px-5 whitespace-nowrap">
                      <StatusLabel
                        tone={a.status === 'in-use' ? 'accent' : a.status === 'reserved' ? 'warning' : 'success'}
                        text={a.status === 'in-use' ? 'In use' : a.status === 'reserved' ? 'Reserved' : 'Available'}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Create IP & Port Allocations"
        subtitle="Add a single port or a contiguous range (conflict checking enabled)."
        maxWidth="max-w-lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleBulkCreate}>Create Allocations</Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Select label="Target Node" value={nodeId} onChange={(e) => setNodeId(e.target.value)}>
            {nodes.map((n) => (
              <option key={n.id} value={n.id}>{n.name} ({n.locationName})</option>
            ))}
          </Select>
          <Input label="IPv4 / IPv6 Address" value={ip} onChange={(e) => setIp(e.target.value)} className="font-mono" />
          <Input label="Port or Range" value={portSpec} onChange={(e) => setPortSpec(e.target.value)} hint="Single port (e.g. 25590) or range (e.g. 25590-25595)." className="font-mono" />
          <Input label="Optional Alias" value={alias} onChange={(e) => setAlias(e.target.value)} placeholder="e.g. play.mydomain.com" />
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmDeleteOpen}
        onClose={() => setConfirmDeleteOpen(false)}
        onConfirm={() => {
          onDeleteUnused(selectedIds);
          setSelectedIds([]);
          onNotify('Unused allocations removed', 'Assigned ports remain protected.', 'info');
        }}
        title="Delete selected unused allocations?"
        message={`This will remove ${selectedIds.length} unassigned port allocation(s). Running or assigned server ports cannot be deleted here.`}
        confirmText="Delete Unused"
        danger
      />
    </div>
  );
}
