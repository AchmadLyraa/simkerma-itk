'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { getDashboardExpiryList, getDashboardSummary } from '@/app/actions/dashboard'
import {
  Building2,
  CalendarDays,
  Clock,
  FileText,
  Handshake,
  ListChecks,
  Search,
} from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { Pagination, usePagination } from '@/components/pagination'
import { Button } from '@/components/ui/button'
import { inputClass } from '@/components/ui/field-styles'
import { cn } from '@/lib/utils'
import {
  expiryBadgeClass,
  expiryLabel,
  expiryTextClass,
  getExpiryStatus,
  remainingLabel,
} from '@/lib/document-status'
import type { DashboardDocumentType, DashboardFilters } from '@/lib/dashboard-filters'
import { BarChart, ColumnChart, DonutChart, SplitBar } from '@/components/charts'
import { unitTypeLabel } from '@/lib/roles'

type DashboardSummary = Awaited<ReturnType<typeof getDashboardSummary>>
type ExpiryRows = Awaited<ReturnType<typeof getDashboardExpiryList>>['rows']

const formatDate = (value: Date | string) =>
  new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(new Date(value))

const cardClass = 'rounded-xl border bg-card shadow-sm'
const selectClass = cn(inputClass, 'h-9')

function UnitSelect({
  label,
  value,
  onChange,
  options,
  disabled,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  options: { id: string; name: string }[]
  disabled?: boolean
}) {
  return (
    <label className="grid gap-1.5">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <select
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className={selectClass}
      >
        <option value="">Semua</option>
        {options.map((o) => (
          <option
            key={o.id}
            value={o.id}
          >
            {o.name}
          </option>
        ))}
      </select>
    </label>
  )
}

// Daftar dokumen kritis atau kedaluwarsa; halaman dimuat dari server, item menuju detail mitra.
function ExpiryList({
  kind,
  filters,
  title,
  note,
  emptyText,
}: {
  kind: 'KRITIS' | 'KEDALUWARSA'
  filters: DashboardFilters
  title: string
  note: string
  emptyText: string
}) {
  const [rows, setRows] = useState<ExpiryRows>([])
  const [total, setTotal] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const { page, pageSize, setPage, changePageSize } = usePagination()
  // Daftar ini hanya bergantung pada scope unit, bukan pada jenis dokumen atau tahun.
  const filterKey = `${filters.mode ?? ''}|${filters.unitId ?? ''}`

  useEffect(() => {
    setPage(1)
  }, [filterKey])

  // Jawaban lama yang datang terlambat diabaikan.
  useEffect(() => {
    let active = true
    getDashboardExpiryList(kind, filters, { page, pageSize })
      .then((data) => {
        if (!active) return
        setRows(data.rows)
        setTotal(data.total)
        if (data.page !== page) setPage(data.page)
        setError(null)
      })
      .catch(() => {
        if (!active) return
        setRows([])
        setTotal(0)
        setError('Daftar tidak dapat dimuat.')
      })
    return () => {
      active = false
    }
  }, [kind, filterKey, page, pageSize])

  return (
    <section className={cn(cardClass, 'mt-6')}>
      <div className="border-b px-5 py-4">
        <h2 className="text-base font-semibold">
          {title}
          <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
            {total}
          </span>
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">{note}</p>
      </div>
      <div className="divide-y">
        {rows.map((item) => {
          const status = getExpiryStatus(item.endDate)
          const remaining = remainingLabel(item.endDate)
          return (
            <div
              className="flex items-center gap-4 px-5 py-4"
              key={item.id}
            >
              <div className="hidden size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary sm:grid">
                <Clock size={16} />
              </div>
              <div className="min-w-0 flex-1">
                <Link
                  href={`/partners/${item.cooperation.partner.id}`}
                  className="block truncate text-sm font-medium text-foreground hover:text-primary"
                >
                  {item.documentType}: {item.title}
                </Link>
                <p className="mt-1 truncate text-xs text-muted-foreground">
                  {item.cooperation.name} · mitra {item.cooperation.partner.name} ·{' '}
                  {item.ownerUnit?.name ?? item.cooperation.organizationalUnit.name}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  berakhir{' '}
                  <span className={expiryTextClass[status]}>
                    {item.endDate ? formatDate(item.endDate) : '-'}
                  </span>
                  {remaining && <span className={expiryTextClass[status]}> · {remaining}</span>}
                </p>
              </div>
              <span
                className={`inline-flex shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ring-1 ${expiryBadgeClass[status]}`}
              >
                {expiryLabel[status]}
              </span>
            </div>
          )
        })}
        {rows.length === 0 && (
          <p className={cn('p-5 text-sm', error ? 'text-destructive' : 'text-muted-foreground')}>
            {error ?? emptyText}
          </p>
        )}
      </div>
      {total > 0 && (
        <div className="border-t p-3">
          <Pagination
            page={page}
            pageSize={pageSize}
            total={total}
            onPageChange={setPage}
            onPageSizeChange={changePageSize}
          />
        </div>
      )}
    </section>
  )
}

// Rekap tahunan: dokumen tervalidasi per tahun terbit, mengikuti filter tahun di atas.
function YearChart({ rows }: { rows: { year: number; count: number }[] }) {
  const total = rows.reduce((sum, row) => sum + row.count, 0)
  return (
    <section className={cn(cardClass, 'mt-6')}>
      <div className="border-b px-5 py-4">
        <h2 className="text-base font-semibold">Rekap tahunan</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Dokumen tervalidasi per tahun terbit. Total: {total}.
        </p>
        <p className="text-xs text-muted-foreground">
          Jika tanggal terbit kosong, dipakai tanggal mulai berlaku.
        </p>
      </div>
      <div className="px-5 py-4">
        {rows.length > 0 ? (
          <ColumnChart rows={rows.map((r) => ({ label: String(r.year), value: r.count }))} />
        ) : (
          <p className="text-sm text-muted-foreground">Tidak ada data pada rentang ini.</p>
        )}
      </div>
    </section>
  )
}

export default function Dashboard() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null)
  const [mode, setMode] = useState<'mine' | 'all'>('mine')
  const [facultyId, setFacultyId] = useState('')
  const [departmentId, setDepartmentId] = useState('')
  const [prodiId, setProdiId] = useState('')
  const [documentType, setDocumentType] = useState<'' | DashboardDocumentType>('')
  const [yearFrom, setYearFrom] = useState('')
  const [yearTo, setYearTo] = useState('')
  const [loading, setLoading] = useState(false)
  const [query, setQuery] = useState('')
  const [error, setError] = useState<string | null>(null)

  const unitId = prodiId || departmentId || facultyId
  const filters = useMemo<DashboardFilters>(
    () => ({
      mode,
      unitId: unitId || undefined,
      documentType: documentType || undefined,
      yearFrom: yearFrom ? Number(yearFrom) : undefined,
      yearTo: yearTo ? Number(yearTo) : undefined,
    }),
    [mode, unitId, documentType, yearFrom, yearTo],
  )

  // Awalnya selalu scope akun dan semua tahun; jawaban lama yang datang terlambat diabaikan.
  useEffect(() => {
    let active = true
    setLoading(true)
    getDashboardSummary(filters)
      .then((data) => {
        if (!active) return
        setSummary(data)
        setError(null)
      })
      .catch(() => {
        if (active) setError('Data dashboard tidak dapat dimuat.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [filters])

  // Tahun terpilih yang tidak lagi tersedia setelah scope berubah dikembalikan ke "Semua".
  useEffect(() => {
    if (!summary) return
    const years = summary.year.options.map(String)
    if (yearFrom && !years.includes(yearFrom)) setYearFrom('')
    if (yearTo && !years.includes(yearTo)) setYearTo('')
  }, [summary])

  const partners = useMemo(() => {
    const rows = summary?.recentPartners ?? []
    const normalized = query.trim().toLowerCase()
    return rows.filter(
      (partner) =>
        !normalized ||
        partner.name.toLowerCase().includes(normalized) ||
        (partner.category?.name ?? '').toLowerCase().includes(normalized),
    )
  }, [summary, query])

  if (error) {
    return (
      <main className="grid min-h-[60vh] place-items-center p-6 text-sm text-destructive">
        {error}
      </main>
    )
  }
  if (!summary) {
    return (
      <main className="grid min-h-[60vh] place-items-center p-6 text-sm text-muted-foreground">
        Memuat ringkasan...
      </main>
    )
  }

  const clearUnits = () => {
    setFacultyId('')
    setDepartmentId('')
    setProdiId('')
  }
  const pickMode = (next: 'mine' | 'all') => {
    clearUnits()
    setMode(next)
  }

  const options = summary.unitOptions
  const faculties = options.filter((o) => o.type === 'FACULTY')
  const departments = facultyId
    ? options.filter((o) => o.type === 'DEPARTMENT' && o.parentId === facultyId)
    : []
  const prodis = departmentId
    ? options.filter((o) => o.type === 'STUDY_PROGRAM' && o.parentId === departmentId)
    : []
  const yearOptions = summary.year.options.map((y) => ({ id: String(y), name: String(y) }))

  const { from, to } = summary.year
  const yearLabel =
    from === null && to === null
      ? 'semua tahun'
      : from !== null && to !== null
        ? from === to
          ? `tahun ${from}`
          : `${from} sampai ${to}`
        : from !== null
          ? `sejak ${from}`
          : `sampai ${to}`

  const scopeText =
    summary.scope.mode === 'all'
      ? 'seluruh unit ITK'
      : summary.scope.mode === 'unit'
        ? `${summary.scope.filterUnitName} dan unit di bawahnya`
        : `${summary.scope.unitName} dan unit di bawahnya`

  const cards = [
    {
      label: 'Total mitra',
      value: summary.partners,
      icon: Building2,
      note: 'Mitra aktif',
    },
    {
      label: 'MOU',
      value: summary.mou,
      icon: FileText,
      note: 'Tervalidasi. Yang kedaluwarsa ikut dihitung',
    },
    {
      label: 'PKS',
      value: summary.pks,
      icon: Handshake,
      note: 'Tervalidasi. Yang kedaluwarsa ikut dihitung',
    },
    {
      label: 'Kegiatan berjalan',
      value: summary.activitiesOngoing,
      icon: ListChecks,
      note: 'Berstatus Berjalan',
    },
  ]

  const { expiry } = summary

  const statCards = [
    {
      label: 'Masih berlaku',
      value: expiry.valid,
      note: `${expiry.active} aman · ${expiry.soon} segera habis · ${expiry.critical} kritis`,
      tone: 'text-emerald-700',
    },
    {
      label: 'Segera habis',
      value: expiry.soon,
      note: 'Berakhir dalam 3 sampai 6 bulan',
      tone: 'text-amber-700',
    },
    {
      label: 'Kritis',
      value: expiry.critical,
      note: 'Berakhir dalam 3 bulan atau kurang',
      tone: expiry.critical > 0 ? 'text-red-600' : 'text-muted-foreground',
    },
    {
      label: 'Kedaluwarsa',
      value: expiry.expired,
      note: 'Sudah lewat tanggal berakhir',
      tone: 'text-red-900',
    },
    {
      label: 'Menunggu validasi',
      value: summary.pendingValidation,
      note: `${summary.pendingDocuments} dokumen · ${summary.pendingReports} laporan kegiatan`,
      tone: 'text-amber-700',
    },
  ]

  const created = summary.createdInRange
  const yearCards = [
    {
      label: 'Dokumen dibuat',
      value: created.total,
      icon: CalendarDays,
      note: `MOU ${created.mou} · PKS ${created.pks} · IA ${created.ia}`,
    },
    {
      label: 'Mitra dengan kegiatan',
      value: summary.partnersWithActivity.count,
      icon: Building2,
      note: `dari ${summary.partnersWithActivity.of} mitra (PKS terbit atau kegiatan mulai di periode ini)`,
    },
    {
      label: 'Kegiatan aktif',
      value: summary.activeActivitiesTotal,
      icon: ListChecks,
      note: 'Tidak dibatalkan dan berjalan di periode ini',
    },
  ]

  const groups: [string, { name: string; count: number }[]][] = [
    [`Kegiatan aktif per unit (${yearLabel})`, summary.activeActivitiesByUnit],
    ['Tridharma', summary.byTridharma],
    ['Wilayah', summary.byRegion],
    ['Kategori mitra', summary.byCategory],
  ]

  return (
    <main
      className={cn(
        'mx-auto min-w-0 max-w-7xl p-4 text-foreground transition-opacity sm:p-6 lg:p-8',
        loading && 'opacity-60',
      )}
    >
      <PageHeader
        title="Ringkasan"
        description={`Data ${scopeText}. Mitra nonaktif tidak dihitung.`}
        actions={
          summary.scope.canToggle ? (
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant={!unitId && mode === 'mine' ? 'default' : 'outline'}
                disabled={loading}
                onClick={() => pickMode('mine')}
              >
                Scope saya
              </Button>
              <Button
                type="button"
                size="sm"
                variant={!unitId && mode === 'all' ? 'default' : 'outline'}
                disabled={loading}
                onClick={() => pickMode('all')}
              >
                Seluruh ITK
              </Button>
            </div>
          ) : (
            unitId && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={loading}
                onClick={clearUnits}
              >
                Reset filter
              </Button>
            )
          )
        }
      />

      <section className={cn(cardClass, 'mb-6 p-4')}>
        <p className="mb-3 text-xs font-medium text-muted-foreground">Filter unit</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <UnitSelect
            label="Fakultas"
            value={facultyId}
            options={faculties}
            onChange={(value) => {
              setFacultyId(value)
              setDepartmentId('')
              setProdiId('')
            }}
          />
          <UnitSelect
            label="Jurusan"
            value={departmentId}
            options={departments}
            disabled={!facultyId}
            onChange={(value) => {
              setDepartmentId(value)
              setProdiId('')
            }}
          />
          <UnitSelect
            label="Prodi"
            value={prodiId}
            options={prodis}
            disabled={!departmentId}
            onChange={setProdiId}
          />
        </div>
        <div className="mb-3 mt-4 border-t pt-4">
          <p className="text-xs font-medium text-muted-foreground">Filter tahun</p>
          <p className="text-xs text-muted-foreground">
            Mengubah kartu periode terpilih, rekap tahunan, dan kegiatan per unit.
          </p>
        </div>
        <div className="grid items-end gap-3 sm:grid-cols-3">
          <UnitSelect
            label="Dari tahun"
            value={yearFrom}
            options={yearOptions}
            onChange={setYearFrom}
          />
          <UnitSelect
            label="Sampai tahun"
            value={yearTo}
            options={yearOptions}
            onChange={setYearTo}
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={loading || (!yearFrom && !yearTo)}
            onClick={() => {
              setYearFrom('')
              setYearTo('')
            }}
          >
            Reset tahun
          </Button>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map(({ label, value, icon: Icon, note }) => (
          <div
            key={label}
            className={cn(cardClass, 'p-5')}
          >
            <div className="flex items-start justify-between">
              <p className="text-sm text-muted-foreground">{label}</p>
              <div className="rounded-lg bg-primary/10 p-2 text-primary">
                <Icon size={17} />
              </div>
            </div>
            <p className="mt-3 text-3xl font-semibold">{value}</p>
            <p className="mt-1 text-xs text-muted-foreground">{note}</p>
          </div>
        ))}
      </section>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-muted-foreground">
          Jenis dokumen untuk kartu status dan donat:
        </span>
        {(
          [
            ['', 'Semua'],
            ['MOU', 'MOU'],
            ['PKS', 'PKS'],
            ['IA', 'IA'],
          ] as const
        ).map(([value, label]) => (
          <Button
            key={value}
            type="button"
            size="sm"
            variant={documentType === value ? 'default' : 'outline'}
            disabled={loading}
            onClick={() => setDocumentType(value)}
          >
            {label}
          </Button>
        ))}
      </div>

      <section className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {statCards.map((card) => (
          <div
            key={card.label}
            className={cn(cardClass, 'p-5')}
          >
            <p className="text-sm text-muted-foreground">{card.label}</p>
            <p className={`mt-3 text-3xl font-semibold ${card.tone}`}>{card.value}</p>
            <p className="mt-1 text-xs text-muted-foreground">{card.note}</p>
          </div>
        ))}
      </section>
      {expiry.noDate > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">
          {expiry.noDate} dokumen (umumnya IA) tidak punya tanggal berakhir, jadi tidak dipantau.
        </p>
      )}

      <p className="mb-3 mt-6 text-xs font-medium text-muted-foreground">
        Periode terpilih: {yearLabel}
      </p>
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {yearCards.map(({ label, value, icon: Icon, note }) => (
          <div
            key={label}
            className={cn(cardClass, 'p-5')}
          >
            <div className="flex items-start justify-between">
              <p className="text-sm text-muted-foreground">{label}</p>
              <div className="rounded-lg bg-primary/10 p-2 text-primary">
                <Icon size={17} />
              </div>
            </div>
            <p className="mt-3 text-3xl font-semibold">{value}</p>
            <p className="mt-1 text-xs text-muted-foreground">{note}</p>
          </div>
        ))}
      </section>

      <section className={cn(cardClass, 'mt-6')}>
        <div className="border-b px-5 py-4">
          <h2 className="text-base font-semibold">Komposisi dokumen</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {documentType ? `Dokumen ${documentType}` : 'Semua dokumen kerja sama'} di {scopeText}.
          </p>
          <p className="text-xs text-muted-foreground">Satu dokumen masuk satu kelompok.</p>
        </div>
        <div className="p-5">
          <DonutChart
            centerLabel="dokumen"
            slices={[
              { label: 'Berlaku lebih dari 6 bulan', value: expiry.active, tone: 'emerald' },
              {
                label: 'Segera habis (3 sampai 6 bulan)',
                value: expiry.soon,
                tone: 'amber',
              },
              { label: 'Kritis (3 bulan atau kurang)', value: expiry.critical, tone: 'red' },
              { label: 'Kedaluwarsa', value: expiry.expired, tone: 'maroon' },
              { label: 'Tanpa tanggal berakhir (IA)', value: expiry.noDate, tone: 'slate' },
              { label: 'Menunggu validasi', value: summary.pendingDocuments, tone: 'sky' },
              {
                label: 'Selesai (tidak diperpanjang)',
                value: summary.closedDocuments,
                tone: 'teal',
              },
              { label: 'Ditolak LPPM', value: summary.rejectedDocuments, tone: 'orange' },
              {
                label: 'Sudah diperpanjang',
                value: Math.max(
                  0,
                  summary.documents -
                    (expiry.active +
                      expiry.soon +
                      expiry.critical +
                      expiry.expired +
                      expiry.noDate +
                      summary.pendingDocuments +
                      summary.closedDocuments +
                      summary.rejectedDocuments),
                ),
                tone: 'violet',
              },
            ]}
          />
        </div>
      </section>

      <YearChart rows={summary.yearSeries} />

      <ExpiryList
        kind="KRITIS"
        filters={filters}
        title="Dokumen kritis"
        note="Tervalidasi dan berakhir dalam 3 bulan. Klik untuk melihat mitranya."
        emptyText="Tidak ada dokumen yang berakhir dalam 3 bulan."
      />

      <ExpiryList
        kind="KEDALUWARSA"
        filters={filters}
        title="Dokumen kedaluwarsa"
        note="Tervalidasi, sudah lewat tanggal berakhir, belum diperpanjang atau ditandai selesai."
        emptyText="Tidak ada dokumen kedaluwarsa."
      />

      {summary.canSeeUnitSummary && summary.unitSummary.length > 0 && (
        <section className={cn(cardClass, 'mt-6')}>
          <div className="border-b px-5 py-4">
            <h2 className="text-base font-semibold">Mitra, kerja sama, dan dokumen per unit</h2>
            <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
              <li>
                Angka tiap baris milik unit itu sendiri, tidak dijumlahkan dengan unit di bawahnya.
              </li>
              <li>
                MOU, PKS, IA: tervalidasi, belum diperpanjang atau selesai, dihitung ke unit
                pengusul.
              </li>
              <li>
                Mitra: mitra unik dari kerja sama milik unit atau dokumen yang diusulkan unit itu.
              </li>
            </ul>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-5 py-3">Unit</th>
                  <th className="px-5 py-3">Jenis</th>
                  <th className="px-5 py-3">Mitra</th>
                  <th className="px-5 py-3">Kerja sama</th>
                  <th className="px-5 py-3">MOU</th>
                  <th className="px-5 py-3">PKS</th>
                  <th className="px-5 py-3">IA</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {summary.unitSummary.map((row) => (
                  <tr
                    key={row.id}
                    className="hover:bg-muted/40"
                  >
                    <td
                      className="py-3 pr-5 font-medium"
                      style={{ paddingLeft: `${20 + row.depth * 16}px` }}
                    >
                      {row.name}
                    </td>
                    <td className="px-5 py-3 text-muted-foreground">
                      {unitTypeLabel[row.type] ?? row.type}
                    </td>
                    <td className="px-5 py-3">{row.partners}</td>
                    <td className="px-5 py-3">{row.cooperations}</td>
                    <td className="px-5 py-3">{row.mou}</td>
                    <td className="px-5 py-3">{row.pks}</td>
                    <td className="px-5 py-3">{row.ia}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {summary.breakdown.length > 0 && (
        <section className={cn(cardClass, 'mt-6')}>
          <div className="border-b px-5 py-4">
            <h2 className="text-base font-semibold">Rincian per unit</h2>
            <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
              <li>
                Di bawah {summary.breakdownBase}. Dokumen tervalidasi, dihitung ke unit pengusul.
              </li>
              <li>Belum berakhir = masih berlaku, termasuk yang segera habis dan kritis.</li>
              <li>Kedaluwarsa = sudah lewat tanggal berakhir.</li>
            </ul>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-left text-sm">
              <thead className="border-b bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-5 py-3">Unit</th>
                  <th className="px-5 py-3">Belum berakhir</th>
                  <th className="px-5 py-3">Kedaluwarsa</th>
                  <th className="px-5 py-3">Proporsi</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {summary.breakdown.map((row) => (
                  <tr
                    key={row.id}
                    className="hover:bg-muted/40"
                  >
                    <td className="px-5 py-3 font-medium">{row.name}</td>
                    <td className="px-5 py-3 text-emerald-700">{row.active}</td>
                    <td className="px-5 py-3 text-red-900">{row.inactive}</td>
                    <td className="px-5 py-3">
                      <SplitBar
                        active={row.active}
                        inactive={row.inactive}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className={cn(cardClass, 'mt-6')}>
        <div className="flex flex-col gap-3 border-b px-5 py-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-base font-semibold">Mitra baru (30 hari terakhir)</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Mitra aktif milik {scopeText}, maksimal 10.
            </p>
          </div>
          <div className="relative w-full md:w-72">
            <Search
              className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              size={16}
            />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Cari mitra atau kategori"
              className={cn(inputClass, 'h-9 pl-9')}
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-5 py-3">Nama mitra</th>
                <th className="px-5 py-3">Kategori</th>
                <th className="px-5 py-3">Kontak</th>
                <th className="px-5 py-3">Ditambahkan</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {partners.map((partner) => (
                <tr
                  key={partner.id}
                  className="hover:bg-muted/40"
                >
                  <td className="px-5 py-3 font-medium">
                    <Link
                      href={`/partners/${partner.id}`}
                      className="hover:text-primary"
                    >
                      {partner.name}
                    </Link>
                  </td>
                  <td className="px-5 py-3">{partner.category?.name ?? '-'}</td>
                  <td className="px-5 py-3">{partner.contacts[0]?.name ?? '-'}</td>
                  <td className="px-5 py-3">{formatDate(partner.createdAt)}</td>
                </tr>
              ))}
              {partners.length === 0 && (
                <tr>
                  <td
                    colSpan={4}
                    className="px-5 py-8 text-center text-sm text-muted-foreground"
                  >
                    {query.trim()
                      ? 'Tidak ada mitra yang cocok.'
                      : 'Tidak ada mitra baru dalam 30 hari terakhir.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-6 grid gap-4 md:grid-cols-2">
        {groups.map(([label, values]) => (
          <div
            key={label}
            className={cn(cardClass, 'p-5')}
          >
            <h3 className="text-sm font-semibold">{label}</h3>
            <div className="mt-4">
              <BarChart rows={values.map((v) => ({ label: v.name, value: v.count }))} />
            </div>
          </div>
        ))}
      </section>
    </main>
  )
}
