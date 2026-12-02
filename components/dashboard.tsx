'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { getDashboardSummary } from '@/app/actions/dashboard'
import {
  Building2,
  Clock,
  FileText,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react'
import { expiryBadgeClass, expiryLabel, getExpiryStatus } from '@/lib/document-status'

type DashboardSummary = Awaited<ReturnType<typeof getDashboardSummary>>

const formatDate = (value: Date | string) =>
  new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(new Date(value))

export default function Dashboard() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null)
  const [query, setQuery] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    getDashboardSummary()
      .then((data) => {
        if (active) setSummary(data)
      })
      .catch(() => {
        if (active) setError('Data dashboard tidak dapat dimuat.')
      })
    return () => {
      active = false
    }
  }, [])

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
      <main className="grid min-h-screen place-items-center bg-[#f5f7fa] p-6 text-sm text-red-700">
        {error}
      </main>
    )
  }
  if (!summary) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#f5f7fa] p-6 text-sm text-slate-500">
        Memuat ringkasan...
      </main>
    )
  }

  const cards = [
    { label: 'Total mitra', value: summary.partners, icon: Building2 },
    { label: 'Kerja sama', value: summary.cooperations, icon: ShieldCheck },
    { label: 'Dokumen', value: summary.documents, icon: FileText },
    { label: 'Kegiatan', value: summary.activities, icon: Users },
  ]

  const { expiry } = summary

  const statCards = [
    { label: 'Dokumen aktif', value: expiry.active, note: 'Tervalidasi, berlaku lebih dari 6 bulan', tone: 'text-emerald-700' },
    {
      label: 'Segera habis',
      value: expiry.soon,
      note: `${expiry.critical} kritis (3 bulan atau kurang)`,
      tone: expiry.critical > 0 ? 'text-red-600' : 'text-amber-700',
    },
    { label: 'Kedaluwarsa', value: expiry.expired, note: 'Sudah melewati tanggal berakhir', tone: 'text-red-900' },
    { label: 'Menunggu validasi', value: summary.pendingValidation, note: 'Dokumen belum divalidasi LPPM', tone: 'text-amber-700' },
  ]

  const groups: [string, { name?: string; year?: number; count: number }[]][] = [
    ['Tahun', summary.byYear],
    ['Tridharma', summary.byTridharma],
    ['Wilayah', summary.byRegion],
    ['Kategori mitra', summary.byCategory],
    ['Kerja sama per unit', summary.byUnit],
  ]

  return (
    <div className="min-h-screen bg-[#f5f7fa] text-[#172b4d]">
      <main className="mx-auto max-w-[1400px] px-6 py-8 sm:px-10">
        <div className="mb-8">
          <p className="mb-2 text-sm font-medium text-[#35a99a]">Data aktual dari database</p>
          <h2 className="text-2xl font-bold tracking-tight">Arsip kerja sama ITK</h2>
          <p className="mt-1 text-sm text-[#718096]">
            Mitra, dokumen, kegiatan, dan masa berlaku seluruh unit.
          </p>
        </div>

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {cards.map(({ label, value, icon: Icon }) => (
            <div key={label} className="rounded-xl border border-[#e4eaf0] bg-white p-5">
              <div className="flex items-start justify-between">
                <p className="text-sm font-medium text-[#718096]">{label}</p>
                <div className="rounded-lg bg-[#e8f6f4] p-2 text-[#087f72]">
                  <Icon size={17} />
                </div>
              </div>
              <p className="mt-4 text-3xl font-bold">{value}</p>
            </div>
          ))}
        </section>

        <section className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {statCards.map((card) => (
            <div key={card.label} className="rounded-xl border border-[#e4eaf0] bg-white p-5">
              <p className="text-sm font-medium text-[#718096]">{card.label}</p>
              <p className={`mt-3 text-3xl font-bold ${card.tone}`}>{card.value}</p>
              <p className="mt-1 text-xs text-[#718096]">{card.note}</p>
            </div>
          ))}
        </section>
        {expiry.noDate > 0 && (
          <p className="mt-2 text-xs text-[#718096]">
            {expiry.noDate} dokumen belum memiliki tanggal berakhir.
          </p>
        )}

        <section className="mt-7 rounded-xl border border-[#e4eaf0] bg-white">
          <div className="border-b border-[#edf0f3] px-5 py-4">
            <h3 className="font-bold">Segera berakhir</h3>
            <p className="mt-1 text-xs text-[#718096]">
              Dokumen yang berakhir dalam 6 bulan. Merah = 3 bulan atau kurang.
            </p>
          </div>
          <div className="divide-y divide-[#edf0f3]">
            {summary.expiringDocuments.map((item) => {
              const status = getExpiryStatus(item.endDate)
              return (
                <div className="flex items-center gap-4 px-5 py-4" key={item.id}>
                  <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#edf7f5] text-[#087f72]">
                    <Clock size={16} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/cooperations/${item.cooperation.id}/documents`}
                      className="block truncate text-sm font-semibold text-[#253858] hover:text-[#087f72]"
                    >
                      {item.documentType}: {item.title}
                    </Link>
                    <p className="mt-1 truncate text-xs text-[#718096]">
                      {item.cooperation.name} · mitra {item.cooperation.partner.name} ·{' '}
                      {item.ownerUnit?.name ?? item.cooperation.organizationalUnit.name}
                    </p>
                    <p className="truncate text-xs text-[#718096]">
                      berakhir {item.endDate ? formatDate(item.endDate) : '-'}
                    </p>
                  </div>
                  <span
                    className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${expiryBadgeClass[status]}`}
                  >
                    {expiryLabel[status]}
                  </span>
                </div>
              )
            })}
            {summary.expiringDocuments.length === 0 && (
              <p className="p-5 text-sm text-slate-500">
                Tidak ada dokumen mendekati masa berakhir.
              </p>
            )}
          </div>
        </section>

        <section className="mt-7 rounded-xl border border-[#e4eaf0] bg-white">
          <div className="flex flex-col gap-4 border-b border-[#edf0f3] px-5 py-4 md:flex-row md:items-center md:justify-between">
            <div>
              <h3 className="font-bold">Mitra terbaru</h3>
              <p className="mt-1 text-xs text-[#718096]">Mitra aktif dari seluruh unit.</p>
            </div>
            <div className="relative w-full md:w-64">
              <Search
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                size={16}
              />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Cari mitra atau kategori"
                className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs"
              />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-[#fafbfc] text-[11px] uppercase tracking-wider text-[#8a98a9]">
                <tr>
                  <th className="px-5 py-3">Nama mitra</th>
                  <th className="px-5 py-3">Kategori</th>
                  <th className="px-5 py-3">Kontak</th>
                  <th className="px-5 py-3">Diperbarui</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf0f3]">
                {partners.map((partner) => (
                  <tr key={partner.id}>
                    <td className="px-5 py-4 font-semibold">{partner.name}</td>
                    <td className="px-5 py-4 text-xs">{partner.category?.name ?? '-'}</td>
                    <td className="px-5 py-4 text-xs">{partner.contacts[0]?.name ?? '-'}</td>
                    <td className="px-5 py-4 text-xs">{formatDate(partner.updatedAt)}</td>
                  </tr>
                ))}
                {partners.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-5 py-8 text-center text-sm text-slate-500">
                      Tidak ada mitra.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="mt-7 grid gap-4 md:grid-cols-3 xl:grid-cols-5">
          {groups.map(([label, values]) => (
            <div key={label} className="rounded-xl border border-[#e4eaf0] bg-white p-5">
              <p className="text-sm font-bold">{label}</p>
              <div className="mt-3 space-y-2">
                {values.map((value) => (
                  <div className="flex justify-between text-xs" key={`${value.name ?? value.year}`}>
                    <span>{value.name ?? value.year}</span>
                    <strong>{value.count}</strong>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </section>
      </main>
    </div>
  )
}
