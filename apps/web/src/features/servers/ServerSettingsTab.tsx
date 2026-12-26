import { lazy, Suspense } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Cloud, Cpu, Globe, Loader2, RefreshCw, RotateCcw, Settings, SlidersHorizontal } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Server } from '@/types'

const GeneralSettingsTab = lazy(() => import('@/features/servers/tabs/SettingsTab').then((m) => ({ default: m.SettingsTab })))
const SoftwareVersionSection = lazy(() => import('@/features/servers/settings/SoftwareVersionSection').then((m) => ({ default: m.SoftwareVersionSection })))
const JavaRuntimeSection = lazy(() => import('@/features/servers/settings/JavaRuntimeSection').then((m) => ({ default: m.JavaRuntimeSection })))
const ReinstallSection = lazy(() => import('@/features/servers/settings/ReinstallSection').then((m) => ({ default: m.ReinstallSection })))
const ConnectivityPlayitSection = lazy(() => import('@/features/servers/settings/ConnectivityPlayitSection').then((m) => ({ default: m.ConnectivityPlayitSection })))
const CloudflareDomainSection = lazy(() => import('@/features/servers/settings/CloudflareDomainSection').then((m) => ({ default: m.CloudflareDomainSection })))

const SECTIONS = [
  { id: 'general', label: 'General', description: 'Identity, MOTD, startup and access', icon: Settings },
  { id: 'software', label: 'Software & Minecraft Version', description: 'Server software, release and build', icon: SlidersHorizontal },
  { id: 'java', label: 'Java Runtime', description: 'Java image and compatibility', icon: Cpu },
  { id: 'reinstall', label: 'Reinstall', description: 'Reinstall software, config or world', icon: RotateCcw },
  { id: 'connectivity', label: 'Connectivity & Playit', description: 'Local endpoint, tunnel and public address', icon: Globe },
  { id: 'cloudflare', label: 'Cloudflare Custom Domain', description: 'Scoped token, DNS and join address', icon: Cloud },
] as const

type SectionId = (typeof SECTIONS)[number]['id']

export function ServerSettingsTab({ server, onUpdated }: { server: Server; onUpdated: () => Promise<void> | void }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const rawSection = searchParams.get('section') ?? 'general'
  const section: SectionId = SECTIONS.some((item) => item.id === rawSection) ? (rawSection as SectionId) : 'general'

  const setSection = (next: SectionId) => {
    setSearchParams(
      (current) => {
        const params = new URLSearchParams(current)
        params.set('tab', 'settings')
        params.set('section', next)
        return params
      },
      { replace: true },
    )
  }

  return (
    <div className="space-y-4" role="tabpanel" id="panel-settings" aria-labelledby="tab-settings">
      <div className="panel p-2.5">
        <nav aria-label="Server settings sections" className="flex gap-1 overflow-x-auto lg:grid lg:grid-cols-3 xl:grid-cols-6">
          {SECTIONS.map((item) => {
            const Icon = item.icon
            const active = section === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex min-w-[170px] items-start gap-2.5 rounded-[var(--radius-control)] border px-3 py-2.5 text-left transition-colors lg:min-w-0',
                  active ? 'border-primary/40 bg-primary/10 text-foreground' : 'border-transparent text-muted-foreground hover:border-border hover:bg-secondary/30 hover:text-foreground',
                )}
              >
                <Icon className={cn('mt-0.5 size-4 shrink-0', active ? 'text-primary' : 'text-muted-foreground')} aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block text-xs font-semibold leading-tight">{item.label}</span>
                  <span className="mt-0.5 block text-[10.5px] leading-snug text-muted-foreground">{item.description}</span>
                </span>
              </button>
            )
          })}
        </nav>
      </div>

      <Suspense
        fallback={
          <div className="panel flex items-center gap-2 p-6 text-sm text-muted-foreground" role="status">
            <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" /> Loading settings section…
          </div>
        }
      >
        {section === 'general' ? <GeneralSettingsTab server={server} /> : null}
        {section === 'software' ? <SoftwareVersionSection server={server} onUpdated={onUpdated} /> : null}
        {section === 'java' ? <JavaRuntimeSection server={server} onUpdated={onUpdated} /> : null}
        {section === 'reinstall' ? <ReinstallSection server={server} onUpdated={onUpdated} /> : null}
        {section === 'connectivity' ? <ConnectivityPlayitSection server={server} onUpdated={onUpdated} /> : null}
        {section === 'cloudflare' ? <CloudflareDomainSection server={server} onUpdated={onUpdated} /> : null}
      </Suspense>
    </div>
  )
}
