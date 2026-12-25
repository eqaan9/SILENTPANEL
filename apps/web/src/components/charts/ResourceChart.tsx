import { useId, type ReactNode } from 'react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { WifiOff } from 'lucide-react'
import { useTheme } from '@/store/ThemeProvider'
import { cn, formatDateTime, formatTime } from '@/lib/utils'

export interface SeriesDef {
  key: string
  label: string
  color: string
  format?: (value: number) => string
  fill?: boolean
  dashed?: boolean
}

export type ChartDatum = Record<string, number | string>

interface ChartTooltipProps {
  active?: boolean
  payload?: Array<{ dataKey?: string | number; value?: number | string; color?: string }>
  label?: number | string
  series: SeriesDef[]
  labelFormatter?: (label: number) => string
}

function ChartTooltip({ active, payload, label, series, labelFormatter }: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null
  const labelNumber = typeof label === 'number' ? label : Number(label)
  return (
    <div className="chart-tooltip">
      <p className="chart-tooltip-label">
        {labelFormatter ? labelFormatter(labelNumber) : Number.isFinite(labelNumber) ? formatDateTime(labelNumber) : String(label ?? '')}
      </p>
      <div className="space-y-1.5">
        {payload.map((entry) => {
          const key = String(entry.dataKey ?? '')
          const def = series.find((item) => item.key === key)
          if (!def) return null
          const numeric = typeof entry.value === 'number' ? entry.value : Number(entry.value ?? 0)
          return (
            <div key={key} className="flex items-center gap-2">
              <span
                className="size-2 shrink-0 rounded-full"
                style={{ background: def.color }}
                aria-hidden="true"
              />
              <span className="flex-1 text-muted-foreground">{def.label}</span>
              <span className="font-mono text-[11px] font-medium text-popover-foreground">
                {def.format ? def.format(numeric) : numeric.toLocaleString()}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

interface ResourceChartProps {
  data: ChartDatum[]
  series: SeriesDef[]
  title: string
  subtitle?: string
  icon?: ReactNode
  actions?: ReactNode
  height?: number
  yMax?: number
  yTickFormatter?: (value: number) => string
  tooltipLabelFormatter?: (label: number) => string
  xTickFormatter?: (value: number) => string
  stale?: boolean
  staleLabel?: string
  className?: string
  showLegend?: boolean
  minimal?: boolean
}

const defaultTickFormatter = (value: number) => formatTime(value).slice(0, 5)

export function ResourceChart({
  data,
  series,
  title,
  subtitle,
  icon,
  actions,
  height = 230,
  yMax,
  yTickFormatter,
  tooltipLabelFormatter,
  xTickFormatter = defaultTickFormatter,
  stale = false,
  staleLabel = 'Telemetry paused — showing the last known values',
  className,
  showLegend = true,
  minimal = false,
}: ResourceChartProps) {
  const { effectiveReducedMotion, prefs } = useTheme()
  const uniqueId = useId().replace(/[:]/g, '')
  const lastPoint = data[data.length - 1]
  const axisFormatter = yTickFormatter ?? series[0]?.format ?? ((value: number) => String(value))

  return (
    <section className={cn('panel p-4 sm:p-5', minimal && 'p-4', className)}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          {icon ? (
            <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-secondary/50 text-primary [&_svg]:size-4">
              {icon}
            </span>
          ) : null}
          <div className="min-w-0">
            <h3 className="section-title">{title}</h3>
            {subtitle ? <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{subtitle}</p> : null}
          </div>
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>

      {showLegend ? (
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
          {series.map((def) => {
            const raw = lastPoint?.[def.key]
            const latest = typeof raw === 'number' ? raw : Number(raw ?? NaN)
            return (
              <div key={def.key} className="flex items-baseline gap-2">
                <span
                  className="inline-block size-2 shrink-0 translate-y-[-1px] rounded-full"
                  style={{ background: def.color }}
                  aria-hidden="true"
                />
                <span className="text-[11.5px] text-muted-foreground">{def.label}</span>
                {Number.isFinite(latest) ? (
                  <span className="font-mono text-[11.5px] font-medium text-foreground">
                    {def.format ? def.format(latest) : latest.toLocaleString()}
                  </span>
                ) : null}
              </div>
            )
          })}
        </div>
      ) : null}

      <div className="relative mt-4 w-full" style={{ height }}>
        {data.length === 0 ? (
          <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-border text-sm text-muted-foreground">
            No telemetry points yet.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 6, right: 4, left: -14, bottom: 0 }}>
              <defs>
                {series.map((def, index) => (
                  <linearGradient
                    key={def.key}
                    id={`chart-fill-${uniqueId}-${index}`}
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop offset="0%" stopColor={def.color} stopOpacity={0.34} />
                    <stop offset="70%" stopColor={def.color} stopOpacity={0.06} />
                    <stop offset="100%" stopColor={def.color} stopOpacity={0} />
                  </linearGradient>
                ))}
              </defs>
              <CartesianGrid strokeDasharray="3 6" vertical={false} stroke="var(--border)" />
              <XAxis
                dataKey="t"
                type="number"
                scale="time"
                domain={['dataMin', 'dataMax']}
                tickFormatter={xTickFormatter}
                tick={{ fill: 'var(--muted-foreground)' }}
                tickLine={false}
                axisLine={false}
                minTickGap={56}
                tickCount={5}
              />
              <YAxis
                domain={[0, yMax ?? 'auto']}
                tickFormatter={axisFormatter}
                tick={{ fill: 'var(--muted-foreground)' }}
                tickLine={false}
                axisLine={false}
                width={52}
              />
              <Tooltip
                cursor={{ stroke: 'var(--border-strong)', strokeDasharray: '4 4', strokeWidth: 1 }}
                content={(props) => (
                  <ChartTooltip
                    active={props.active}
                    payload={props.payload as unknown as ChartTooltipProps['payload']}
                    label={props.label as ChartTooltipProps['label']}
                    series={series}
                    labelFormatter={tooltipLabelFormatter}
                  />
                )}
              />
              {series.map((def, index) => (
                <Area
                  key={def.key}
                  type="monotone"
                  dataKey={def.key}
                  name={def.label}
                  stroke={def.color}
                  strokeWidth={def.dashed ? 1.6 : 2}
                  strokeDasharray={def.dashed ? '5 5' : undefined}
                  fill={def.fill === false ? 'transparent' : `url(#chart-fill-${uniqueId}-${index})`}
                  dot={false}
                  activeDot={{ r: 3.5, strokeWidth: 0, fill: def.color }}
                  isAnimationActive={!effectiveReducedMotion && !prefs.lowPerformance && !stale}
                  animationDuration={420}
                  animationEasing="ease-out"
                />
              ))}
            </AreaChart>
          </ResponsiveContainer>
        )}
        {stale ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-xl bg-background/45">
            <span className="inline-flex items-center gap-2 rounded-full border border-border-strong bg-popover/95 px-3 py-1.5 text-xs font-medium text-foreground shadow-lg">
              <WifiOff className="size-3.5 text-warning" aria-hidden="true" />
              {staleLabel}
            </span>
          </div>
        ) : null}
      </div>
    </section>
  )
}
