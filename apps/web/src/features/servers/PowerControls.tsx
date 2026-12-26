import { useState } from 'react'
import { Loader2, Play, RotateCw, Square, WifiOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useData } from '@/store/DataProvider'
import { useToast } from '@/store/ToastProvider'
import { cn } from '@/lib/utils'
import type { Server } from '@/types'

type PowerAction = 'start' | 'stop' | 'restart'

interface ServerPowerControlsProps {
  server: Server
  size?: 'sm' | 'md'
  showLabels?: boolean
  className?: string
}

export function ServerPowerControls({ server, size = 'sm', showLabels = true, className }: ServerPowerControlsProps) {
  const { api, data } = useData()
  const toast = useToast()
  const [busy, setBusy] = useState<PowerAction | null>(null)
  // Use the live node status from the polled node list, not the server state.
  const node = data.nodes.find((item) => item.id === server.nodeId)
  const nodeOffline = Boolean(node && (node.status === 'offline' || node.status === 'reconnecting'))

  const run = async (action: PowerAction) => {
    if (busy) return
    setBusy(action)
    try {
      if (action === 'start') {
        await api.setServerStatus(server.id, 'running')
        toast.success(`Start requested for ${server.name}`, 'The node is starting the server process. The status updates when it is confirmed running.')
      } else if (action === 'stop') {
        await api.setServerStatus(server.id, 'stopped')
        toast.success(`Stop requested for ${server.name}`, 'The node is stopping the server process.')
      } else {
        await api.restartServer(server.id)
        toast.info(`Restart requested for ${server.name}`, 'The node is restarting the process. Watch the console or status for the result.')
      }
    } catch (cause) {
      toast.error('Power action failed', cause instanceof Error ? cause.message : 'The node did not accept the command.')
    } finally {
      setBusy(null)
    }
  }

  if (nodeOffline) {
    return (
      <Button
        variant="secondary"
        size={size}
        iconOnly={!showLabels}
        disabled
        className={className}
        title="The node hosting this server is unreachable"
        aria-label="Server offline — node unreachable"
      >
        <WifiOff className="size-3.5" aria-hidden="true" />
        {showLabels ? 'Node offline' : null}
      </Button>
    )
  }

  if (server.status === 'starting') {
    return (
      <Button
        variant="secondary"
        size={size}
        iconOnly={!showLabels}
        disabled
        className={className}
        title="Server is starting"
        aria-label="Server is starting"
      >
        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
        {showLabels ? 'Starting…' : null}
      </Button>
    )
  }

  if (server.status === 'stopped' || server.status === 'offline') {
    return (
      <Button
        variant="primary"
        size={size}
        iconOnly={!showLabels}
        loading={busy === 'start'}
        onClick={() => void run('start')}
        className={className}
        title="Start server"
        aria-label={`Start ${server.name}`}
      >
        {busy !== 'start' ? <Play className="size-3.5" aria-hidden="true" /> : null}
        {showLabels ? (busy === 'start' ? 'Starting…' : 'Start server') : null}
      </Button>
    )
  }

  return (
    <div className={cn('flex items-center gap-1.5', className)}>
      <Button
        variant="secondary"
        size={size}
        iconOnly={!showLabels}
        loading={busy === 'restart'}
        onClick={() => void run('restart')}
        disabled={Boolean(busy)}
        title="Restart server"
        aria-label={`Restart ${server.name}`}
      >
        {busy !== 'restart' ? <RotateCw className="size-3.5" aria-hidden="true" /> : null}
        {showLabels ? 'Restart' : null}
      </Button>
      <Button
        variant="outline"
        size={size}
        iconOnly={!showLabels}
        loading={busy === 'stop'}
        onClick={() => void run('stop')}
        disabled={Boolean(busy)}
        className="hover:border-danger/40 hover:bg-danger/10 hover:text-danger"
        title="Stop server"
        aria-label={`Stop ${server.name}`}
      >
        {busy !== 'stop' ? <Square className="size-3" aria-hidden="true" /> : null}
        {showLabels ? 'Stop' : null}
      </Button>
    </div>
  )
}
