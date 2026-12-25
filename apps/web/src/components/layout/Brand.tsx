import { useData } from '@/store/DataProvider'
import { cn } from '@/lib/utils'

export function BrandMark({ className, size = 'md' }: { className?: string; size?: 'sm' | 'md' | 'lg' }) {
  const dims =
    size === 'sm' ? 'size-8 rounded-[10px]' : size === 'lg' ? 'size-11 rounded-[14px]' : 'size-9 rounded-[11px]'
  const icon = size === 'sm' ? 'size-[18px]' : size === 'lg' ? 'size-6' : 'size-5'
  return (
    <span
      className={cn(
        'brand-mark inline-flex shrink-0 items-center justify-center bg-primary text-primary-foreground',
        dims,
        className,
      )}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" fill="none" className={icon}>
        <path
          d="M6.5 6.5h7.7a2.6 2.6 0 0 1 0 5.2h-4.4a2.6 2.6 0 0 0 0 5.2h7.7"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <circle cx="17.4" cy="16.9" r="1.45" fill="currentColor" />
      </svg>
    </span>
  )
}

export function Brand({
  size = 'md',
  tone = 'default',
  showText = true,
  className,
}: {
  size?: 'sm' | 'md' | 'lg'
  tone?: 'default' | 'nav' | 'light'
  showText?: boolean
  className?: string
}) {
  const { data } = useData()
  const panelName = (data.settings.panelName || 'SILENTPANEL').trim().toUpperCase()
  const splitAt = panelName === 'SILENTPANEL' ? 6 : Math.ceil(panelName.length / 2)
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-2.5', className)}>
      <BrandMark size={size} />
      {showText ? (
        <span className="flex min-w-0 flex-col leading-none">
          <span
            className={cn(
              'truncate font-semibold tracking-[0.17em]',
              size === 'lg' ? 'text-[20px]' : size === 'sm' ? 'text-[13px]' : 'text-[15px]',
              tone === 'nav' && 'text-nav',
              tone === 'default' && 'text-foreground',
              tone === 'light' && 'text-white',
            )}
          >
            {panelName.slice(0, splitAt)}
            <span className="font-light text-primary">{panelName.slice(splitAt)}</span>
          </span>
          <span
            className={cn(
              'mt-1.5 font-mono text-[8.5px] font-medium uppercase tracking-[0.26em]',
              tone === 'nav' && 'text-nav-muted',
              tone === 'default' && 'text-muted-foreground',
              tone === 'light' && 'text-white/45',
            )}
          >
            Game server control
          </span>
        </span>
      ) : null}
    </span>
  )
}
