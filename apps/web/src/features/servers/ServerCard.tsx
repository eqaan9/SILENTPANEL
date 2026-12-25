import { Link } from 'react-router-dom'
import { ArrowUpRight, Cpu, Globe, MemoryStick, Server as ServerIcon, Users } from 'lucide-react'
import { StatusBadge } from '@/components/ui/badges'
import { CopyButton } from '@/components/ui/helpers'
import { Progress, usageTone } from '@/components/ui/progress'
import { ServerPowerControls } from '@/features/servers/PowerControls'
import { serverSnapshot } from '@/features/servers/server-utils'
import { cn, formatMemory, formatUptime } from '@/lib/utils'
import type { Server } from '@/types'

export function ServerCard({
  server,
  nodeName,
  className,
}: {
  server: Server
  nodeName?: string
  className?: string
}) {
  const snap = serverSnapshot(server)
  const memGb = server.memoryMb / 1024
  const running = server.status === 'running'

  return (
    <article className={cn('panel server-card panel-interactive group flex flex-col', className)}>
      <Link
        to={`/servers/${server.id}`}
        className="absolute inset-0 z-[1] rounded-[inherit] focus-visible:outline-offset-4"
        aria-label={`Open ${server.name}`}
      />

      <div className="relative h-[116px] shrink-0 overflow-hidden">
        {server.cover ? (
          <img
            src={server.cover}
            alt=""
            className="server-cover"
            loading="lazy"
            width={768}
            height={432}
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-primary/20 via-secondary/70 to-card">
            <div
              className="absolute inset-0 opacity-45"
              style={{
                backgroundImage:
                  'linear-gradient(to right, color-mix(in srgb, var(--foreground) 7%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in srgb, var(--foreground) 7%, transparent) 1px, transparent 1px)',
                backgroundSize: '22px 22px',
              }}
              aria-hidden="true"
            />
            <ServerIcon
              className="absolute -bottom-5 right-4 size-28 text-primary/12"
              strokeWidth={1.2}
              aria-hidden="true"
            />
          </div>
        )}
        <div className="cover-scrim" aria-hidden="true" />
        <div className="absolute left-4 top-4 z-[2]">
          <StatusBadge
            status={server.status}
            className="border-white/10 bg-[#070b0e]/65 text-white backdrop-blur-md [&[class*='chip-success']]:text-[#6df0b1] [&[class*='chip-warning']]:text-[#ffc56b] [&[class*='chip-danger']]:text-[#ff8a93]"
          />
        </div>
        <div className="absolute right-4 top-4 z-[2]">
          <span className="inline-flex h-[26px] items-center rounded-full border border-white/10 bg-[#070b0e]/65 px-2.5 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-white/85 backdrop-blur-md">
            {server.software} {server.version}
          </span>
        </div>
      </div>

      <div className="pointer-events-none relative z-[2] flex flex-1 flex-col p-4 pt-3.5 sm:p-5 sm:pt-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="truncate text-[15px] font-semibold tracking-tight text-foreground transition-colors group-hover:text-primary">
              {server.name}
            </h3>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {nodeName ? `${nodeName} · ` : ''}
              {formatMemory(server.memoryMb)} RAM · {server.cpuCores} vCPU
            </p>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/35 py-1.5 pl-2.5 pr-1.5">
          <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
            <Globe className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate font-mono text-[11px] text-foreground/90">{server.joinAddress}</span>
          </span>
          <CopyButton
            value={server.joinAddress}
            label="Copy join address"
            className="pointer-events-auto relative z-[3] size-7 !h-7 !w-7"
            variant="ghost"
          />
        </div>

        <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3">
          <div>
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <Cpu className="size-3.5" aria-hidden="true" />
                CPU
              </span>
              <span className="font-mono font-medium text-foreground">
                {running ? `${snap.cpuPercent}%` : server.status === 'starting' ? 'booting' : '—'}
              </span>
            </div>
            <Progress
              value={running ? snap.cpuPercent : 0}
              tone={usageTone(snap.cpuPercent)}
              className="mt-1.5 h-1.5"
              label={`${server.name} CPU usage`}
            />
          </div>
          <div>
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <MemoryStick className="size-3.5" aria-hidden="true" />
                RAM
              </span>
              <span className="font-mono font-medium text-foreground">
                {running ? `${snap.ramUsedGb.toFixed(1)} / ${memGb} GB` : `0 / ${memGb} GB`}
              </span>
            </div>
            <Progress
              value={running ? snap.ramPercent : 0}
              tone={usageTone(snap.ramPercent)}
              className="mt-1.5 h-1.5"
              label={`${server.name} memory usage`}
            />
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <Users className="size-3.5" aria-hidden="true" />
            {running ? `${server.players.online} / ${server.players.max} players` : 'No players online'}
          </span>
          <span className="font-mono text-[10.5px] uppercase tracking-[0.06em]">
            {running ? `Up ${formatUptime(server.startedAt)}` : server.status === 'starting' ? 'Starting' : 'Offline'}
          </span>
        </div>

        <div className="mt-4 flex items-center gap-2 border-t border-border pt-4">
          <span className="btn btn-outline btn-sm pointer-events-none relative z-[3] flex-1">
            Open server
            <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </span>
          <ServerPowerControls server={server} size="sm" showLabels={false} className="pointer-events-auto relative z-[3]" />
        </div>
      </div>
    </article>
  )
}
