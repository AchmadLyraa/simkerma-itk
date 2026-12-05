'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { getDashboardSummary } from '@/app/actions/dashboard'
import {
  Building2,
  Clock,
  FileText,
  Handshake,
  ListChecks,
  Search,
} from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { inputClass } from '@/components/ui/field-styles'
import { cn } from '@/lib/utils'
import { expiryBadgeClass, expiryLabel, getExpiryStatus } from '@/lib/document-status'

type DashboardSummary = Awaited<ReturnType<typeof getDashboardSummary>>

const formatDate = (value: Date | string) =>
  new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(new Date(value))

const cardClass = 'rounded-xl border bg-card shadow-sm'

export default function Dashboard() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null)
  const [mode, setMode] = useState<'mine' | 'all'>('mine')
  const [loading, setLoading] = useState(false)
  const [query, setQuery] = useState('')
  const [error, setError] = useState<string | null>(null)

  // Awalnya selalu "Scope saya"; jawaban lama yang datang terlambat diabaikan.
  useEffect(() => {
    let active = true
    setLoading(true)
    getDashboardSummary(mode)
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
  }, [mode])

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

  const scopeText =
    summary.scope.mode === 'all'
      ? 'seluruh unit ITK'
      : `${summary.scope.unitName} dan unit di bawahnya`

  const cards = [
    { label: 'Total mitra', value: summary.partners, icon: Building2 },
    { label: 'Kerja sama', value: summary.cooperations, icon: Handshake },
    { label: 'Dokumen', value: summary.documents, icon: FileText },
    { label: 'Kegiatan', value: summary.activities, icon: ListChecks },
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

  const groups: [string, { name?: string; year?: number; count: number }[]][] = [
    ['Tahun', summary.byYear],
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
          summary.scope.canToggle && (
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant={mode === 'mine' ? 'default' : 'outline'}
                disabled={loading}
                onClick={() => setMode('mine')}
              >
                Scope saya
              </Button>
              <Button
                type="button"
                size="sm"
                variant={mode === 'all' ? 'default' : 'outline'}
                disabled={loading}
                onClick={() => setMode('all')}
              >
                Seluruh ITK
              </Button>
            </div>
          )
        }
      />

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map(({ label, value, icon: Icon }) => (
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
          </div>
        ))}
      </section>

      <section className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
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
          <h2 className="text-base font-semibold">Segera berakhir</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Dokumen tervalidasi yang berakhir dalam 3 bulan (kritis).
          </p>
        </div>
        <div className="divide-y">
          {summary.expiringDocuments.map((item) => {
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
                    href={`/cooperations/${item.cooperation.id}/documents`}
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
          {summary.expiringDocuments.length === 0 && (
            <p className="p-5 text-sm text-muted-foreground">
              Tidak ada dokumen yang berakhir dalam 3 bulan.
            </p>
          )}
        </div>
      </section>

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
                  <td className="px-5 py-3 font-medium">{partner.name}</td>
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

      <section className="mt-6 grid gap-4 md:grid-cols-3 xl:grid-cols-5">
        {groups.map(([label, values]) => (
          <div
            key={label}
            className={cn(cardClass, 'p-5')}
          >
            <h3 className="text-sm font-semibold">{label}</h3>
            <div className="mt-3 space-y-2">
              {values.map((value) => (
                <div
                  className="flex justify-between gap-3 text-xs"
                  key={`${value.name ?? value.year}`}
                >
                  <span className="min-w-0 truncate text-muted-foreground">
                    {value.name ?? value.year}
                  </span>
                  <strong className="shrink-0">{value.count}</strong>
                </div>
              ))}
              {values.length === 0 && (
                <p className="text-xs text-muted-foreground">Belum ada data.</p>
              )}
            </div>
          </div>
        ))}
      </section>
    </main>
  )
}
