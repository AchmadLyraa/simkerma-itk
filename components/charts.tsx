import { cn } from '@/lib/utils'

type Tone =
  | 'emerald'
  | 'amber'
  | 'red'
  | 'maroon'
  | 'sky'
  | 'slate'
  | 'violet'
  | 'teal'
  | 'orange'

// Kelas ditulis utuh supaya terbaca oleh Tailwind.
const tones: Record<Tone, { stroke: string; bg: string }> = {
  emerald: { stroke: 'stroke-emerald-600', bg: 'bg-emerald-600' },
  amber: { stroke: 'stroke-amber-500', bg: 'bg-amber-500' },
  red: { stroke: 'stroke-red-500', bg: 'bg-red-500' },
  maroon: { stroke: 'stroke-red-900', bg: 'bg-red-900' },
  sky: { stroke: 'stroke-sky-500', bg: 'bg-sky-500' },
  slate: { stroke: 'stroke-slate-400', bg: 'bg-slate-400' },
  violet: { stroke: 'stroke-violet-500', bg: 'bg-violet-500' },
  teal: { stroke: 'stroke-teal-500', bg: 'bg-teal-500' },
  orange: { stroke: 'stroke-orange-500', bg: 'bg-orange-500' },
}
export type DonutSlice = { label: string; value: number; tone: Tone }

const RADIUS = 40
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

export function DonutChart({
  slices,
  centerLabel,
}: {
  slices: DonutSlice[]
  centerLabel: string
}) {
  const total = slices.reduce((sum, s) => sum + s.value, 0)
  let consumed = 0
  const arcs = slices
    .filter((s) => s.value > 0)
    .map((s) => {
      const length = (s.value / total) * CIRCUMFERENCE
      const arc = { ...s, length, offset: consumed }
      consumed += length
      return arc
    })

  return (
    <div className="flex flex-col items-center gap-6 sm:flex-row">
      <div className="relative size-44 shrink-0">
        <svg
          viewBox="0 0 100 100"
          className="size-full -rotate-90"
          role="img"
          aria-label={`Komposisi ${centerLabel}`}
        >
          <circle
            cx="50"
            cy="50"
            r={RADIUS}
            fill="none"
            strokeWidth="14"
            className="stroke-muted"
          />
          {arcs.map((arc) => (
            <circle
              key={arc.label}
              cx="50"
              cy="50"
              r={RADIUS}
              fill="none"
              strokeWidth="14"
              className={tones[arc.tone].stroke}
              strokeDasharray={`${arc.length} ${CIRCUMFERENCE - arc.length}`}
              strokeDashoffset={-arc.offset}
            />
          ))}
        </svg>
        <div className="absolute inset-0 grid place-items-center text-center">
          <div>
            <p className="text-2xl font-semibold">{total}</p>
            <p className="text-xs text-muted-foreground">{centerLabel}</p>
          </div>
        </div>
      </div>
      <ul className="grid w-full gap-2 text-sm">
        {slices.map((s) => (
          <li
            key={s.label}
            className="flex items-center gap-2"
          >
            <span className={cn('size-3 shrink-0 rounded-full', tones[s.tone].bg)} />
            <span className="min-w-0 flex-1 truncate text-muted-foreground">{s.label}</span>
            <strong>{s.value}</strong>
            <span className="w-12 text-right text-xs text-muted-foreground">
              {total > 0 ? `${Math.round((s.value / total) * 100)}%` : '0%'}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export type ChartRow = { label: string; value: number }

// Bar mendatar, diurutkan terbesar, maksimal 10 baris.
export function BarChart({ rows }: { rows: ChartRow[] }) {
  const sorted = [...rows].sort((a, b) => b.value - a.value).slice(0, 10)
  const max = Math.max(1, ...sorted.map((r) => r.value))
  if (sorted.length === 0) {
    return <p className="text-xs text-muted-foreground">Belum ada data.</p>
  }
  return (
    <div className="space-y-3">
      {sorted.map((row) => (
        <div
          key={row.label}
          className="grid gap-1"
        >
          <div className="flex justify-between gap-3 text-xs">
            <span className="min-w-0 truncate text-muted-foreground">{row.label}</span>
            <strong className="shrink-0">{row.value}</strong>
          </div>
          <div className="h-2.5 rounded-full bg-muted">
            <div
              className="h-2.5 rounded-full bg-primary"
              style={{ width: `${Math.max(3, (row.value / max) * 100)}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  )
}

// Kolom tegak, urutan sesuai masukan (dipakai untuk tahun).
export function ColumnChart({ rows }: { rows: ChartRow[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <div className="flex h-52 items-end gap-2 overflow-x-auto pt-2">
      {rows.map((row) => (
        <div
          key={row.label}
          className="flex h-full min-w-10 flex-1 flex-col items-center justify-end gap-1"
        >
          <span className="text-xs font-semibold">{row.value}</span>
          <div
            className="w-full max-w-12 rounded-t bg-primary"
            style={{ height: `${Math.max(3, (row.value / max) * 70)}%` }}
          />
          <span className="text-xs text-muted-foreground">{row.label}</span>
        </div>
      ))}
    </div>
  )
}

// Proporsi aktif (hijau) dan tidak aktif (merah) dalam satu batang.
export function SplitBar({ active, inactive }: { active: number; inactive: number }) {
  const total = active + inactive
  if (total === 0) return <span className="text-xs text-muted-foreground">-</span>
  return (
    <div className="flex h-2.5 w-40 overflow-hidden rounded-full bg-muted">
      <div
        className="bg-emerald-600"
        style={{ width: `${(active / total) * 100}%` }}
      />
      <div
        className="bg-red-900"
        style={{ width: `${(inactive / total) * 100}%` }}
      />
    </div>
  )
}
