import { useState } from 'react'
import { api } from '@/lib/api'
import { useData } from '@/store/DataProvider'
import { useToast } from '@/store/ToastProvider'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { CopyButton } from '@/components/ui/helpers'
import type { Server } from '@/types'

export function NetworkTab({ server }: { server: Server }) {
  const { data } = useData()
  const toast = useToast()
  const [hostname, setHostname] = useState('')
  const [content, setContent] = useState(server.joinAddress)
  const [busy, setBusy] = useState(false)
  const node = data.nodes.find((n) => n.id === server.nodeId)

  const syncDns = async () => {
    if (!hostname.trim()) {
      toast.error('Missing hostname', 'Enter a domain to sync')
      return
    }
    setBusy(true)
    try {
      const res = await api('/integrations/cloudflare/dns/sync', {
        method: 'POST',
        body: { hostname: hostname.trim(), content: content.trim() || server.joinAddress, type: 'A' },
      })
      toast.success('DNS synced', `Record for ${hostname} created/updated`)
      console.log(res)
    } catch (cause) {
      toast.error('DNS sync failed', cause instanceof Error ? cause.message : 'Failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5" role="tabpanel" id="panel-network" aria-labelledby="tab-network">
      <section className="panel p-5 space-y-3">
        <h3 className="section-title">Join address</h3>
        <div className="flex items-center gap-2">
          <code className="flex-1 rounded bg-secondary px-3 py-2 font-mono text-sm">{server.joinAddress}</code>
          <CopyButton value={server.joinAddress} label="Copy join address" />
        </div>
        <p className="text-xs text-muted-foreground">
          Share this address with players. Node: {node?.name ?? 'Unknown'}.
        </p>
      </section>

      <section className="panel p-5 space-y-3">
        <h3 className="section-title">Cloudflare DNS sync</h3>
        <p className="text-xs text-muted-foreground">
          Create an A record pointing your domain to this server's address. Configure Cloudflare in admin settings first.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input placeholder="play.example.com" value={hostname} onChange={(e) => setHostname(e.target.value)} />
          <Input placeholder={server.joinAddress} value={content} onChange={(e) => setContent(e.target.value)} />
        </div>
        <Button onClick={syncDns} disabled={busy}>{busy ? 'Syncing…' : 'Sync DNS'}</Button>
      </section>

      <section className="panel p-5 space-y-3">
        <h3 className="section-title">Playit tunnel</h3>
        <p className="text-xs text-muted-foreground">
          Playit tunnel status is shown on the node detail page. Use the join address above to connect.
        </p>
      </section>
    </div>
  )
}
