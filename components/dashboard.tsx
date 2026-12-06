'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { getDashboardExpiryList, getDashboardSummary } from '@/app/actions/dashboard'
import {
  Building2,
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
import { expiryBadgeClass, expiryLabel, getExpiryStatus } from '@/lib/document-status'
import type { DashboardDocumentType, DashboardFilters } from '@/lib/dashboard-filters'
import { BarChart, ColumnChart, DonutChart, SplitBar } from '@/components/charts'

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
                  berakhir {item.endDate ? formatDate(item.endDate) : '-'}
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

// Rekap tahunan: kerja sama per tahun, dengan rentang tahun yang bisa dipilih.
function YearChart({ rows }: { rows: { year: number; count: number }[] }) {
  const years = useMemo(() => rows.map((r) => r.year).sort((a, b) => a - b), [rows])
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  // Pilihan yang tidak lagi tersedia setelah filter unit berubah dikembalikan ke "Semua".
  useEffect(() => {
    if (from && !years.includes(Number(from))) setFrom('')
    if (to && !years.includes(Number(to))) setTo('')
  }, [years, from, to])

  const visible = useMemo(
    () =>
      rows
        .filter(
          (r) => (!from || r.year >= Number(from)) && (!to || r.year <= Number(to)),
        )
        .sort((a, b) => a.year - b.year),
    [rows, from, to],
  )
  const total = visible.reduce((sum, r) => sum + r.count, 0)
  const yearOptions = years.map((y) => ({ id: String(y), name: String(y) }))

  return (
    <section className={cn(cardClass, 'mt-6')}>
      <div className="flex flex-col gap-3 border-b px-5 py-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 className="text-base font-semibold">Rekap tahunan</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Jumlah kerja sama per tahun mulai. Total pada rentang terpilih: {total}.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3 md:w-72">
          <UnitSelect
            label="Dari tahun"
            value={from}
            onChange={setFrom}
            options={yearOptions}
          />
          <UnitSelect
            label="Sampai tahun"
            value={to}
            onChange={setTo}
            options={yearOptions}
          />
        </div>
      </div>
      <div className="px-5 py-4">
        {visible.length > 0 ? (
          <ColumnChart rows={visible.map((r) => ({ label: String(r.year), value: r.count }))} />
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
  const [loading, setLoading] = useState(false)
  const [query, setQuery] = useState('')
  const [error, setError] = useState<string | null>(null)

  const unitId = prodiId || departmentId || facultyId
  const filters = useMemo<DashboardFilters>(
    () => ({
      mode,
      unitId: unitId || undefined,
      documentType: documentType || undefined,
    }),
    [mode, unitId, documentType],
  )

  // Awalnya selalu scope akun; jawaban lama yang datang terlambat diabaikan.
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
      note: 'Tervalidasi, termasuk yang sudah kedaluwarsa',
    },
    {
      label: 'PKS',
      value: summary.pks,
      icon: Handshake,
      note: 'Tervalidasi, termasuk yang sudah kedaluwarsa',
    },
    {
      label: 'Kegiatan berjalan',
      value: summary.activitiesOngoing,
      icon: ListChecks,
      note: 'Kegiatan berstatus Berjalan',
    },
  ]

  const { expiry } = summary

  const statCards = [
    {
      label: 'Dokumen aktif',
      value: expiry.active,
      note: 'Tervalidasi, berlaku lebih dari 6 bulan',
      tone: 'text-emerald-700',
    },
    {
      label: 'Segera habis',
      value: expiry.soon,
      note: `${expiry.critical} kritis (3 bulan atau kurang)`,
      tone: expiry.critical > 0 ? 'text-red-600' : 'text-amber-700',
    },
    {
      label: 'Kedaluwarsa',
      value: expiry.expired,
      note: 'Sudah melewati tanggal berakhir',
      tone: 'text-red-900',
    },
    {
      label: 'Menunggu validasi',
      value: summary.pendingValidation,
      note: 'Dokumen belum divalidasi LPPM',
      tone: 'text-amber-700',
    },
  ]

  const groups: [string, { name: string; count: number }[]][] = [
    ['Tridharma', summary.byTridharma],
    ['Wilayah', summary.byRegion],
    ['Kategori mitra', summary.byCategory],
    ['Kerja sama per unit', summary.byUnit],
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
        description={`Mitra, dokumen, kegiatan, dan masa berlaku ${scopeText}.`}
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
          Jenis dokumen pada kartu status dan grafik:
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

      <section className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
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
          {expiry.noDate} dokumen belum memiliki tanggal berakhir.
        </p>
      )}

      <section className={cn(cardClass, 'mt-6')}>
        <div className="border-b px-5 py-4">
          <h2 className="text-base font-semibold">Status dokumen</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Komposisi {documentType ? `dokumen ${documentType}` : 'semua dokumen kerja sama'} di{' '}
            {scopeText}, apa pun status validasinya.
          </p>
        </div>
        <div className="p-5">
          <DonutChart
            centerLabel="dokumen"
            slices={[
              { label: 'Aktif (lebih dari 6 bulan)', value: expiry.active, tone: 'emerald' },
              {
                label: 'Segera habis (3 sampai 6 bulan)',
                value: expiry.soon - expiry.critical,
                tone: 'amber',
              },
              { label: 'Kritis (3 bulan atau kurang)', value: expiry.critical, tone: 'red' },
              { label: 'Kedaluwarsa', value: expiry.expired, tone: 'maroon' },
              { label: 'Tanpa tanggal berakhir (IA)', value: expiry.noDate, tone: 'slate' },
              { label: 'Menunggu validasi', value: summary.pendingDocuments, tone: 'sky' },
              {
                label: 'Ditolak atau diperpanjang',
                value: Math.max(
                  0,
                  summary.documents -
                    (expiry.active +
                      expiry.soon +
                      expiry.expired +
                      expiry.noDate +
                      summary.pendingDocuments),
                ),
                tone: 'violet',
              },
            ]}
          />
        </div>
      </section>

      <YearChart rows={summary.byYear} />

      <ExpiryList
        kind="KRITIS"
        filters={filters}
        title="Segera berakhir"
        note="Dokumen tervalidasi yang berakhir dalam 3 bulan (kritis). Klik untuk membuka detail mitra."
        emptyText="Tidak ada dokumen yang berakhir dalam 3 bulan."
      />

      <ExpiryList
        kind="KEDALUWARSA"
        filters={filters}
        title="Kedaluwarsa"
        note="Dokumen tervalidasi yang sudah melewati tanggal berakhir dan belum diperpanjang."
        emptyText="Tidak ada dokumen kedaluwarsa."
      />

      {summary.breakdown.length > 0 && (
        <section className={cn(cardClass, 'mt-6')}>
          <div className="border-b px-5 py-4">
            <h2 className="text-base font-semibold">Rincian per unit</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Dokumen tervalidasi di bawah {summary.breakdownBase}, dihitung ke unit pengusul.
              Aktif = belum berakhir, tidak aktif = kedaluwarsa.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-left text-sm">
              <thead className="border-b bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-5 py-3">Unit</th>
                  <th className="px-5 py-3">Aktif</th>
                  <th className="px-5 py-3">Tidak aktif</th>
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
            <h2 className="text-base font-semibold">Mitra terbaru</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Mitra aktif milik {scopeText}.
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
                <th className="px-5 py-3">Diperbarui</th>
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
                  <td className="px-5 py-3">{formatDate(partner.updatedAt)}</td>
                </tr>
              ))}
              {partners.length === 0 && (
                <tr>
                  <td
                    colSpan={4}
                    className="px-5 py-8 text-center text-sm text-muted-foreground"
                  >
                    Tidak ada mitra.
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
