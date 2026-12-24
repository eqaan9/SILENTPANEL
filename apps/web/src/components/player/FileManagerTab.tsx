import { useState } from 'react';
import {
  Folder,
  FileCode2,
  FileText,
  Upload,
  Plus,
  Search,
  Trash2,
  Save,
  ArrowLeft,
  Columns2,
} from 'lucide-react';
import { FileEntry } from '../../types/panel';
import { Button, Input, Modal, formatBytes } from '../ui/Primitives';

interface FileManagerTabProps {
  files: FileEntry[];
  onSaveFile: (id: string, content: string) => void;
  onCreateFile: (entry: FileEntry) => void;
  onDeleteFiles: (ids: string[]) => void;
  onNotify: (title: string, description?: string, variant?: 'success' | 'info' | 'warning' | 'error') => void;
}

export function FileManagerTab({
  files,
  onSaveFile,
  onCreateFile,
  onDeleteFiles,
  onNotify,
}: FileManagerTabProps) {
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftContent, setDraftContent] = useState('');
  const [splitPreview, setSplitPreview] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<'file' | 'folder'>('file');

  const editingFile = files.find((f) => f.id === editingId) ?? null;

  const filtered = files.filter((f) => {
    const q = search.trim().toLowerCase();
    return !q || f.name.toLowerCase().includes(q) || f.path.toLowerCase().includes(q);
  });

  const openEditor = (f: FileEntry) => {
    if (f.type === 'folder') {
      onNotify(`Opened /${f.name}`, 'Folder preview browsing is interactive in the full agent setup.', 'info');
      return;
    }
    setEditingId(f.id);
    setDraftContent(f.content ?? '');
  };

  const handleSave = () => {
    if (!editingFile) return;
    onSaveFile(editingFile.id, draftContent);
    onNotify('File saved', `${editingFile.name} updated in browser preview.`, 'success');
  };

  const handleCreate = () => {
    if (!newName.trim()) return;
    const clean = newName.trim();
    const ext = clean.split('.').pop();
    const lang: FileEntry['language'] =
      ext === 'json'
        ? 'json'
        : ext === 'yml' || ext === 'yaml'
          ? 'yaml'
          : ext === 'properties'
            ? 'properties'
            : ext === 'sh'
              ? 'shell'
              : ext === 'md'
                ? 'markdown'
                : undefined;

    onCreateFile({
      id: `f-${Date.now()}`,
      name: clean,
      path: `/${clean}`,
      type: newType,
      sizeBytes: newType === 'folder' ? 0 : 0,
      modified: 'Just now',
      language: lang,
      content: newType === 'file' ? `# ${clean}\n` : undefined,
    });
    setNewName('');
    setCreateOpen(false);
    onNotify(`${newType === 'folder' ? 'Folder' : 'File'} created`, clean, 'success');
  };

  if (editingFile) {
    const lines = draftContent.split('\n');
    return (
      <div className="rounded-xl overflow-hidden sp-glass flex flex-col sp-enter">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-b" style={{ borderColor: 'var(--sp-border)' }}>
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setEditingId(null)}
              className="inline-flex items-center gap-1.5 text-xs font-medium hover:underline shrink-0"
              style={{ color: 'var(--sp-text-muted)' }}
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Files
            </button>
            <span style={{ color: 'var(--sp-text-subtle)' }}>/</span>
            <span className="font-mono text-[13px] font-semibold truncate" style={{ color: 'var(--sp-text)' }}>
              {editingFile.path.replace(/^\//, '')}
            </span>
            <span className="text-[11px] font-mono hidden sm:inline" style={{ color: 'var(--sp-text-subtle)' }}>
              {editingFile.language?.toUpperCase() ?? 'TEXT'} · {lines.length} lines
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button variant="secondary" size="sm" onClick={() => setSplitPreview(!splitPreview)}>
              <Columns2 className="w-3.5 h-3.5" /> {splitPreview ? 'Hide Preview' : 'Split View'}
            </Button>
            <Button variant="primary" size="sm" onClick={handleSave}>
              <Save className="w-3.5 h-3.5" /> Save Changes
            </Button>
          </div>
        </div>

        <div className={`grid ${splitPreview ? 'grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x' : 'grid-cols-1'}`} style={{ borderColor: 'var(--sp-border)' }}>
          <textarea
            value={draftContent}
            onChange={(e) => setDraftContent(e.target.value)}
            spellCheck={false}
            className="w-full min-h-[420px] p-5 font-mono text-[13px] leading-relaxed resize-y focus:outline-none"
            style={{ backgroundColor: 'var(--sp-console-bg)', color: '#e2e8f0' }}
          />
          {splitPreview && (
            <div className="p-5 overflow-auto max-h-[520px]" style={{ backgroundColor: 'var(--sp-bg-elevated)' }}>
              <div className="text-[11px] font-mono mb-3" style={{ color: 'var(--sp-text-subtle)' }}>
                Structured preview ({editingFile.language ?? 'text'})
              </div>
              <div className="font-mono text-xs flex flex-col gap-1">
                {lines.map((line, i) => {
                  const isComment = line.trim().startsWith('#');
                  const isKeyVal = !isComment && (line.includes('=') || line.includes(':'));
                  return (
                    <div key={i} className="flex gap-3">
                      <span className="w-7 text-right select-none shrink-0" style={{ color: 'var(--sp-text-subtle)' }}>
                        {i + 1}
                      </span>
                      <span
                        className="break-all"
                        style={{
                          color: isComment ? '#64748b' : isKeyVal ? '#6ee7b7' : 'var(--sp-text)',
                        }}
                      >
                        {line || ' '}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 sp-enter">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl sp-glass">
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <span className="text-xs font-mono whitespace-nowrap" style={{ color: 'var(--sp-text-muted)' }}>
            /home/container
          </span>
          <div className="relative flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--sp-text-subtle)' }} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search files..."
              className="w-full rounded-lg border pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:border-[var(--sp-accent)]"
              style={{ backgroundColor: 'var(--sp-bg-elevated)', borderColor: 'var(--sp-border)', color: 'var(--sp-text)' }}
            />
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {selectedIds.length > 0 && (
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                onDeleteFiles(selectedIds);
                setSelectedIds([]);
                onNotify('Items deleted', 'Removed selected entries from preview.', 'info');
              }}
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete ({selectedIds.length})
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onNotify('Upload ready', 'Connect a live node daemon to transfer files via SFTP/HTTP.', 'info')}
          >
            <Upload className="w-3.5 h-3.5" /> Upload
          </Button>
          <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="w-3.5 h-3.5" /> New File / Folder
          </Button>
        </div>
      </div>

      {/* File Table */}
      <div className="rounded-xl overflow-hidden sp-glass">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="border-b text-[11px]" style={{ borderColor: 'var(--sp-border)', color: 'var(--sp-text-subtle)' }}>
                <th className="py-2.5 px-4 w-10"></th>
                <th className="py-2.5 px-3">Name</th>
                <th className="py-2.5 px-3">Type</th>
                <th className="py-2.5 px-3 text-right">Size</th>
                <th className="py-2.5 px-5 text-right">Modified</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--sp-border)' }}>
              {filtered.map((f) => {
                const checked = selectedIds.includes(f.id);
                return (
                  <tr
                    key={f.id}
                    className="hover:bg-[var(--sp-surface-hover)] transition-colors cursor-pointer"
                    onClick={() => openEditor(f)}
                  >
                    <td className="py-3 px-4" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedIds((prev) =>
                            prev.includes(f.id) ? prev.filter((x) => x !== f.id) : [...prev, f.id]
                          )
                        }
                        className="accent-[var(--sp-accent)]"
                      />
                    </td>
                    <td className="py-3 px-3">
                      <span className="inline-flex items-center gap-2.5 font-medium" style={{ color: 'var(--sp-text)' }}>
                        {f.type === 'folder' ? (
                          <Folder className="w-4 h-4 shrink-0" style={{ color: 'var(--sp-warning)' }} />
                        ) : f.language === 'properties' || f.language === 'yaml' || f.language === 'json' || f.language === 'shell' ? (
                          <FileCode2 className="w-4 h-4 shrink-0" style={{ color: 'var(--sp-accent)' }} />
                        ) : (
                          <FileText className="w-4 h-4 shrink-0" style={{ color: 'var(--sp-text-muted)' }} />
                        )}
                        <span className="font-mono text-[12.5px]">{f.name}</span>
                      </span>
                    </td>
                    <td className="py-3 px-3 text-xs capitalize" style={{ color: 'var(--sp-text-subtle)' }}>
                      {f.type === 'folder' ? 'Directory' : f.language ?? 'File'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-xs" style={{ color: 'var(--sp-text-muted)' }}>
                      {f.type === 'folder' ? '—' : formatBytes(f.sizeBytes)}
                    </td>
                    <td className="py-3 px-5 text-right font-mono text-xs whitespace-nowrap" style={{ color: 'var(--sp-text-subtle)' }}>
                      {f.modified}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create New File or Folder"
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleCreate}>Create</Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg" style={{ backgroundColor: 'var(--sp-bg-elevated)', border: '1px solid var(--sp-border)' }}>
            {(['file', 'folder'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setNewType(t)}
                className="py-1.5 text-xs font-medium rounded-md capitalize"
                style={{
                  backgroundColor: newType === t ? 'var(--sp-surface-active)' : 'transparent',
                  color: newType === t ? 'var(--sp-text)' : 'var(--sp-text-muted)',
                }}
              >
                {t}
              </button>
            ))}
          </div>
          <Input
            label={newType === 'folder' ? 'Folder name' : 'File name'}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={newType === 'folder' ? 'schematics' : 'whitelist.json'}
            className="font-mono"
          />
        </div>
      </Modal>
    </div>
  );
}
