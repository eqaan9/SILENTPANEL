import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Send,
  Search,
  Copy,
  Download,
  Pause,
  Play,
  Trash2,
  ChevronRight,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  YAxis,
  Tooltip,
} from 'recharts';
import { ConsoleLine, ServerInstance } from '../../types/panel';
import { MC_COMMAND_SUGGESTIONS, TELEMETRY_SERIES } from '../../data/seedData';
import { ResourceBar } from '../ui/Primitives';

interface ServerConsoleTabProps {
  server: ServerInstance;
  logs: ConsoleLine[];
  onSendCommand: (cmd: string) => void;
  onClearLogs: () => void;
  onNotify: (title: string, description?: string, variant?: 'success' | 'info' | 'warning' | 'error') => void;
}

export function ServerConsoleTab({
  server,
  logs,
  onSendCommand,
  onClearLogs,
  onNotify,
}: ServerConsoleTabProps) {
  const [command, setCommand] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const [autoScroll, setAutoScroll] = useState(true);
  const [showTimestamps, setShowTimestamps] = useState(true);
  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState<'ALL' | 'INFO' | 'WARN' | 'ERROR'>('ALL');
  const endRef = useRef<HTMLDivElement>(null);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      const matchLevel = levelFilter === 'ALL' || l.level === levelFilter || (levelFilter === 'INFO' && (l.level === 'SYSTEM' || l.level === 'CMD'));
      const matchQ = !q || l.message.toLowerCase().includes(q) || l.source.toLowerCase().includes(q);
      return matchLevel && matchQ;
    });
  }, [logs, search, levelFilter]);

  useEffect(() => {
    if (autoScroll) {
      endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [filteredLogs.length, autoScroll]);

  const suggestions = useMemo(() => {
    const q = command.trim().toLowerCase();
    if (!q) return [];
    return MC_COMMAND_SUGGESTIONS.filter((s) => s.toLowerCase().startsWith(q) && s.toLowerCase() !== q).slice(0, 4);
  }, [command]);

  const submitCommand = (raw?: string) => {
    const value = (raw ?? command).trim();
    if (!value) return;
    onSendCommand(value);
    setHistory((prev) => [value, ...prev.slice(0, 29)]);
    setHistoryIdx(-1);
    setCommand('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submitCommand();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (history.length > 0) {
        const next = Math.min(historyIdx + 1, history.length - 1);
        setHistoryIdx(next);
        setCommand(history[next]);
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyIdx > 0) {
        const next = historyIdx - 1;
        setHistoryIdx(next);
        setCommand(history[next]);
      } else {
        setHistoryIdx(-1);
        setCommand('');
      }
    } else if (e.key === 'Tab' && suggestions.length > 0) {
      e.preventDefault();
      setCommand(suggestions[0]);
    }
  };

  const copyAll = () => {
    const text = logs.map((l) => `[${l.timestamp} ${l.level}] [${l.source}]: ${l.message}`).join('\n');
    navigator.clipboard?.writeText(text).catch(() => {});
    onNotify('Console copied', `${logs.length} log lines copied to clipboard.`, 'info');
  };

  const downloadLog = () => {
    const text = logs.map((l) => `[${l.timestamp} ${l.level}] [${l.source}]: ${l.message}`).join('\n');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${server.identifier}-latest.log`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Log downloaded', `Saved as ${server.identifier}-latest.log`, 'success');
  };

  const levelColor = (level: ConsoleLine['level']) => {
    if (level === 'ERROR') return '#f87171';
    if (level === 'WARN') return '#fbbf24';
    if (level === 'SYSTEM') return '#34d399';
    if (level === 'CMD') return '#60a5fa';
    return '#cbd5e1';
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch sp-enter">
      {/* Live Console Column */}
      <div
        className="xl:col-span-8 rounded-xl overflow-hidden flex flex-col min-h-[520px] sp-glass"
      >
        {/* Console Toolbar */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b"
          style={{ borderColor: 'var(--sp-border)', backgroundColor: 'color-mix(in srgb, var(--sp-console-bg) 88%, transparent)' }}
        >
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center p-0.5 rounded-md" style={{ backgroundColor: 'rgba(255,255,255,0.05)' }}>
              {(['ALL', 'INFO', 'WARN', 'ERROR'] as const).map((lvl) => (
                <button
                  key={lvl}
                  onClick={() => setLevelFilter(lvl)}
                  className="px-2 py-1 text-[11px] font-mono rounded transition-colors"
                  style={{
                    backgroundColor: levelFilter === lvl ? 'rgba(255,255,255,0.12)' : 'transparent',
                    color: levelFilter === lvl ? '#f8fafc' : '#94a3b8',
                  }}
                >
                  {lvl}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter output..."
                className="rounded-md pl-8 pr-2.5 py-1 text-[11px] font-mono bg-white/5 border border-white/10 text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-[var(--sp-accent)] w-36 sm:w-44"
              />
            </div>
          </div>

          <div className="flex items-center gap-1 text-slate-400">
            <button
              onClick={() => setShowTimestamps(!showTimestamps)}
              className="px-2 py-1 text-[11px] font-mono rounded hover:bg-white/10 transition-colors"
              style={{ color: showTimestamps ? 'var(--sp-accent)' : undefined }}
              title="Toggle timestamps"
            >
              Time
            </button>
            <button
              onClick={() => setAutoScroll(!autoScroll)}
              className="p-1.5 rounded hover:bg-white/10 transition-colors"
              title={autoScroll ? 'Pause auto-scroll' : 'Resume auto-scroll'}
            >
              {autoScroll ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 text-emerald-400" />}
            </button>
            <button onClick={copyAll} className="p-1.5 rounded hover:bg-white/10 transition-colors" title="Copy logs">
              <Copy className="w-3.5 h-3.5" />
            </button>
            <button onClick={downloadLog} className="p-1.5 rounded hover:bg-white/10 transition-colors" title="Download log">
              <Download className="w-3.5 h-3.5" />
            </button>
            <button onClick={onClearLogs} className="p-1.5 rounded hover:bg-white/10 transition-colors" title="Clear screen">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Terminal Stream */}
        <div
          className="flex-1 overflow-y-auto px-4 py-3 font-mono text-[12px] leading-[1.65] max-h-[420px]"
          style={{ backgroundColor: 'var(--sp-console-bg)' }}
        >
          {filteredLogs.length === 0 ? (
            <div className="py-12 text-center text-slate-500 text-xs">
              {server.state === 'offline' ? 'Server is currently offline. Press Start to view boot output.' : 'No console lines match the current filter.'}
            </div>
          ) : (
            filteredLogs.map((line) => (
              <div key={line.id} className="flex items-start gap-2 hover:bg-white/[0.03] px-1 rounded">
                {showTimestamps && (
                  <span className="text-slate-500 shrink-0 tabular-nums">[{line.timestamp}]</span>
                )}
                <span className="shrink-0 font-semibold w-[52px]" style={{ color: levelColor(line.level) }}>
                  {line.level}
                </span>
                <span className="text-slate-400 shrink-0 hidden sm:inline">[{line.source}]</span>
                <span className="break-all" style={{ color: line.level === 'CMD' ? '#93c5fd' : '#e2e8f0' }}>
                  {line.message}
                </span>
              </div>
            ))
          )}
          <div ref={endRef} />
        </div>

        {/* Autocomplete Hints */}
        {suggestions.length > 0 && (
          <div className="flex items-center gap-1.5 px-4 py-1.5 overflow-x-auto border-t" style={{ backgroundColor: '#0c1017', borderColor: 'rgba(255,255,255,0.06)' }}>
            {suggestions.map((s) => (
              <button
                key={s}
                onClick={() => submitCommand(s)}
                className="text-[11px] font-mono px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-emerald-300 whitespace-nowrap"
              >
                {s}
              </button>
            ))}
          </div>
        )}

        {/* Command Input Bar */}
        <div
          className="flex items-center gap-2 px-4 py-3 border-t"
          style={{ backgroundColor: '#0a0d12', borderColor: 'rgba(255,255,255,0.08)' }}
        >
          <ChevronRight className="w-4 h-4 shrink-0" style={{ color: 'var(--sp-accent)' }} />
          <input
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              server.state === 'offline'
                ? 'Server offline — start server to accept commands'
                : 'Type a Minecraft command (e.g. list, tps, say Hello)...'
            }
            disabled={server.state === 'offline'}
            className="flex-1 bg-transparent text-[13px] font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none disabled:opacity-40"
          />
          <button
            onClick={() => submitCommand()}
            disabled={server.state === 'offline' || !command.trim()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors disabled:opacity-35"
            style={{ backgroundColor: 'var(--sp-accent)', color: 'var(--sp-accent-fg)' }}
          >
            <Send className="w-3.5 h-3.5" /> Send
          </button>
        </div>
      </div>

      {/* Right Live Telemetry Dock */}
      <div className="xl:col-span-4 flex flex-col gap-4">
        <div className="rounded-xl p-5 sp-glass flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold" style={{ color: 'var(--sp-text)' }}>
              Resource Telemetry
            </h3>
            <span className="text-[11px] font-mono" style={{ color: 'var(--sp-text-subtle)' }}>
              Preview
            </span>
          </div>

          <div className="flex flex-col gap-3.5">
            <ResourceBar
              value={server.cpuUsagePct}
              max={server.cpuLimitPct}
              label="CPU Usage"
              sublabel={`${server.cpuUsagePct}% / ${server.cpuLimitPct}%`}
            />
            <ResourceBar
              value={server.ramUsageMb}
              max={server.ramLimitMb}
              tone="secondary"
              label="Memory"
              sublabel={`${(server.ramUsageMb / 1024).toFixed(2)} / ${(server.ramLimitMb / 1024).toFixed(0)} GB`}
            />
            <ResourceBar
              value={server.diskUsageGb}
              max={server.diskLimitGb}
              label="NVMe Disk"
              sublabel={`${server.diskUsageGb.toFixed(1)} / ${server.diskLimitGb} GB`}
            />
          </div>
        </div>

        <div className="rounded-xl p-5 sp-glass flex flex-col gap-3 flex-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium" style={{ color: 'var(--sp-text-muted)' }}>
              CPU & TPS Trend (1h)
            </span>
            <span className="font-mono text-xs font-semibold tabular-nums" style={{ color: 'var(--sp-accent)' }}>
              {server.tps !== null ? `${server.tps.toFixed(1)} TPS` : 'N/A'}
            </span>
          </div>
          <div className="h-[140px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={TELEMETRY_SERIES['1h']} margin={{ top: 4, right: 4, left: -28, bottom: 0 }}>
                <defs>
                  <linearGradient id="spCpuDock" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--sp-accent)" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="var(--sp-accent)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <YAxis fontSize={10} stroke="var(--sp-text-subtle)" tickLine={false} axisLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--sp-bg-elevated)',
                    border: '1px solid var(--sp-border-strong)',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Area type="monotone" dataKey="cpu" stroke="var(--sp-accent)" strokeWidth={2} fill="url(#spCpuDock)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-2 gap-3 pt-2 border-t text-xs" style={{ borderColor: 'var(--sp-border)' }}>
            <div>
              <span style={{ color: 'var(--sp-text-subtle)' }}>MSPT</span>
              <div className="font-mono mt-0.5 tabular-nums" style={{ color: 'var(--sp-text)' }}>
                {server.mspt !== null ? `${server.mspt} ms` : 'N/A'}
              </div>
            </div>
            <div>
              <span style={{ color: 'var(--sp-text-subtle)' }}>Uptime</span>
              <div className="font-mono mt-0.5 tabular-nums" style={{ color: 'var(--sp-text)' }}>
                {server.uptime}
              </div>
            </div>
          </div>
        </div>

        {/* Quick Commands */}
        <div className="rounded-xl p-4 sp-glass flex flex-col gap-2.5">
          <span className="text-xs font-medium" style={{ color: 'var(--sp-text-muted)' }}>
            Quick commands
          </span>
          <div className="flex flex-wrap gap-1.5">
            {['tps', 'list', 'save-all flush', 'whitelist on', 'time set day'].map((cmd) => (
              <button
                key={cmd}
                disabled={server.state === 'offline'}
                onClick={() => submitCommand(cmd)}
                className="px-2.5 py-1 rounded-md text-[11px] font-mono transition-colors hover:brightness-125 disabled:opacity-40"
                style={{
                  backgroundColor: 'var(--sp-bg-elevated)',
                  border: '1px solid var(--sp-border)',
                  color: 'var(--sp-text-muted)',
                }}
              >
                {cmd}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
