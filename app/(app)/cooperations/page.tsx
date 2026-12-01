'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { DataTable, EmptyState, ModulePage, type FormField } from '@/components/module-page'
import {
  createCooperation,
  getCooperationFilterOptions,
  getCooperationRegions,
  getCooperations,
  getTridharmaCategories,
} from '@/app/actions/cooperations'
import { getCurrentUser } from '@/app/actions/auth'
import { getPartners } from '@/app/actions/partners'
import { getScopedOrganizationalUnits } from '@/app/actions/organizational-units'
import { errorMessage } from '@/lib/error-message'
import { canInputRole } from '@/lib/roles'
import { exportCooperationDocuments } from '@/app/actions/exports'
import {
  expiryBadgeClass,
  expiryLabel,
  mostUrgentExpiry,
  summarizeValidation,
  validationBadgeClass,
  validationLabel,
} from '@/lib/document-status'

type Filters = NonNullable<Parameters<typeof getCooperations>[0]>

const EMPTY_FILTERS: Filters = {
  q: '',
  partnerId: '',
  regionId: '',
  unitId: '',
  documentType: '',
  validation: '',
  expiry: '',
  year: '',
  activityType: '',
}

const split = (value?: string) => (value ? value.split(',') : [])

// Ringkasan isi dokumen per tipe, mis. "MOU ×1, PKS ×2".
const documentSummary = (documents: { documentType: string }[]) => {
  const parts = ['MOU', 'PKS', 'IA']
    .map((type) => [type, documents.filter((d) => d.documentType === type).length] as const)
    .filter(([, count]) => count > 0)
    .map(([type, count]) => `${type} ×${count}`)
  return parts.length ? parts.join(', ') : 'Belum ada'
}

const inputClass = 'h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs'

function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  options: { label: string; value: string }[]
}) {
  return (
    <label className="grid gap-1">
      <span className="text-[11px] font-semibold text-slate-500">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={inputClass}>
        <option value="">Semua</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  )
}

export default function CooperationsPage() {
  const [rows, setRows] = useState<any[]>([])
  const [partners, setPartners] = useState<any[]>([])
  const [units, setUnits] = useState<any[]>([])
  const [filterUnits, setFilterUnits] = useState<any[]>([])
  const [regions, setRegions] = useState<any[]>([])
  const [tridharma, setTridharma] = useState<any[]>([])
  const [role, setRole] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState<Filters>(EMPTY_FILTERS)
  const [applied, setApplied] = useState<Filters>(EMPTY_FILTERS)

  const load = () =>
    getCooperations(applied)
      .then((data) => {
        setRows(data)
        setError(null)
      })
      .catch((e) => {
        setRows([])
        setError(errorMessage(e))
      })

  useEffect(() => {
    load()
  }, [applied])

  useEffect(() => {
    getCurrentUser()
      .then((user) => setRole(user ? String(user.role) : null))
      .catch(() => setRole(null))
    getPartners().then(setPartners).catch(() => setPartners([]))
    getScopedOrganizationalUnits().then(setUnits).catch(() => setUnits([]))
    getCooperationFilterOptions()
      .then((o) => setFilterUnits(o.units))
      .catch(() => setFilterUnits([]))
    getCooperationRegions().then(setRegions).catch(() => setRegions([]))
    getTridharmaCategories().then(setTridharma).catch(() => setTridharma([]))
  }, [])

  const canCreate = canInputRole(role)
  const setField = (name: keyof Filters, value: string) =>
    setDraft((prev) => ({ ...prev, [name]: value }))
  const filtered = Object.values(applied).some((v) => v)

  async function exportExcel() {
    const result = await exportCooperationDocuments(applied)
    if (!result.ok) {
      setError(result.error)
      return
    }
    const bytes = Uint8Array.from(atob(result.data.base64), (c) => c.charCodeAt(0))
    const blob = new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = result.data.filename
    link.click()
    URL.revokeObjectURL(url)
  }

  const fields: FormField[] = [
    {
      name: 'name',
      label: 'Judul kerja sama',
      required: true,
      helpText:
        'Contoh: Magang MBKM dengan PT X. Dokumen MOU, PKS, dan IA ditambahkan setelah ini lewat tombol Dokumen.',
    },
    {
      name: 'partnerId',
      label: 'Mitra',
      options: partners.map((x) => ({ label: x.name, value: x.id })),
      required: true,
    },
    ...(role === 'SUPER_ADMIN'
      ? [
          {
            name: 'organizationalUnitId',
            label: 'Unit pemilik',
            options: units.map((x) => ({ label: `${x.name} (${x.type})`, value: x.id })),
            required: true,
          },
        ]
      : []),
    {
      name: 'regionId',
      label: 'Wilayah',
      options: regions.map((x) => ({ label: x.name, value: x.id })),
    },
    { name: 'cpDiPks', label: 'Kontak di PKS' },
    {
      name: 'studyProgramIds',
      label: 'Program studi terlibat',
      multiple: true,
      options: units
        .filter((x) => x.type === 'STUDY_PROGRAM')
        .map((x) => ({ label: x.name, value: x.id })),
    },
    {
      name: 'tridharmaCategoryIds',
      label: 'Kategori tridharma',
      multiple: true,
      options: tridharma.map((x) => ({ label: x.name, value: x.id })),
    },
  ]

  return (
    <ModulePage
      title="Kerja sama"
      description="Arsip kerja sama ITK: cari berdasarkan mitra, wilayah, unit, dokumen, tahun, dan kegiatan."
      error={error}
      fields={canCreate ? fields : undefined}
      onSubmit={
        canCreate
          ? async (data) => {
              const r = await createCooperation({
                name: data.name,
                partnerId: data.partnerId,
                organizationalUnitId: data.organizationalUnitId || undefined,
                regionId: data.regionId || undefined,
                cpDiPks: data.cpDiPks || undefined,
                studyProgramIds: split(data.studyProgramIds),
                tridharmaCategoryIds: split(data.tridharmaCategoryIds),
              })
              await load()
              return r
            }
          : undefined
      }
    >
      <div className="mb-6 rounded-xl border bg-white p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="grid gap-1">
            <span className="text-[11px] font-semibold text-slate-500">
              Cari nama kerja sama atau mitra
            </span>
            <input
              value={draft.q ?? ''}
              onChange={(e) => setField('q', e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') setApplied(draft)
              }}
              className={inputClass}
            />
          </label>
          <Select
            label="Mitra"
            value={draft.partnerId ?? ''}
            onChange={(v) => setField('partnerId', v)}
            options={partners.map((x) => ({ label: x.name, value: x.id }))}
          />
          <Select
            label="Wilayah"
            value={draft.regionId ?? ''}
            onChange={(v) => setField('regionId', v)}
            options={regions.map((x) => ({ label: x.name, value: x.id }))}
          />
          <Select
            label="Unit pemilik"
            value={draft.unitId ?? ''}
            onChange={(v) => setField('unitId', v)}
            options={filterUnits.map((x) => ({ label: x.name, value: x.id }))}
          />
          <Select
            label="Tipe dokumen"
            value={draft.documentType ?? ''}
            onChange={(v) => setField('documentType', v)}
            options={['MOU', 'PKS', 'IA'].map((x) => ({ label: x, value: x }))}
          />
          <Select
            label="Masa berlaku dokumen"
            value={draft.expiry ?? ''}
            onChange={(v) => setField('expiry', v)}
            options={[
              { label: 'Aktif (lebih dari 6 bulan)', value: 'AKTIF' },
              { label: 'Segera habis (6 bulan)', value: 'SEGERA_HABIS' },
              { label: 'Kritis (3 bulan)', value: 'KRITIS' },
              { label: 'Kedaluwarsa', value: 'KEDALUWARSA' },
            ]}
          />
          <Select
            label="Validasi dokumen"
            value={draft.validation ?? ''}
            onChange={(v) => setField('validation', v)}
            options={[
              { label: 'Menunggu validasi', value: 'MENUNGGU_VALIDASI' },
              { label: 'Tervalidasi', value: 'TERVALIDASI' },
              { label: 'Ditolak', value: 'DITOLAK' },
            ]}
          />
          <label className="grid gap-1">
            <span className="text-[11px] font-semibold text-slate-500">Tahun mulai</span>
            <input
              value={draft.year ?? ''}
              onChange={(e) => setField('year', e.target.value)}
              placeholder="mis. 2025"
              inputMode="numeric"
              className={inputClass}
            />
          </label>
          <label className="grid gap-1">
            <span className="text-[11px] font-semibold text-slate-500">
              Jenis kegiatan (mis. Magang)
            </span>
            <input
              value={draft.activityType ?? ''}
              onChange={(e) => setField('activityType', e.target.value)}
              className={inputClass}
            />
          </label>
        </div>
        <div className="mt-4 flex gap-2">
          <button
            onClick={() => setApplied(draft)}
            className="rounded-lg bg-[#087f72] px-4 py-2 text-xs font-semibold text-white"
          >
            Terapkan
          </button>
          <button
            onClick={() => {
              setDraft(EMPTY_FILTERS)
              setApplied(EMPTY_FILTERS)
            }}
            className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold"
          >
            Reset
          </button>
          <button
            onClick={exportExcel}
            className="ml-auto rounded-lg border border-[#087f72] px-4 py-2 text-xs font-semibold text-[#087f72]"
          >
            Ekspor Excel
          </button>
        </div>
      </div>

      {rows.length > 0 ? (
        <DataTable
          columns={[
            'Kerja sama',
            'Unit & penginput',
            'Dokumen',
            'Masa berlaku',
            'Validasi',
            'Wilayah',
            'Aksi',
          ]}
          rows={rows.map((row) => ({
            'Kerja sama': (
              <div>
                <p className="font-semibold">{row.name}</p>
                <p className="text-xs text-slate-500">Mitra: {row.partner?.name ?? '-'}</p>
              </div>
            ),
            'Unit & penginput': (
              <div>
                <p>{row.organizationalUnit?.name ?? '-'}</p>
                <p className="text-xs text-slate-500">oleh {row.createdBy?.name ?? '-'}</p>
              </div>
            ),
            Dokumen: documentSummary(row.documents),
            'Masa berlaku': (() => {
              const live = row.documents.filter(
                (d: any) => d.validationStatus === 'TERVALIDASI' && !d.supersededAt,
              )
              const status = mostUrgentExpiry(live.map((d: any) => d.endDate))
              if (!status) {
                return (
                  <span className="text-xs text-slate-400">
                    {row.documents.length ? 'Belum ada dokumen valid' : 'Belum ada dokumen'}
                  </span>
                )
              }
              return (
                <span
                  className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${expiryBadgeClass[status]}`}
                >
                  {expiryLabel[status]}
                </span>
              )
            })(),
            Validasi: (() => {
              const status = summarizeValidation(
                row.documents.map((d: any) => d.validationStatus),
              )
              if (!status) return '-'
              return (
                <span
                  className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${validationBadgeClass[status]}`}
                >
                  {validationLabel[status]}
                </span>
              )
            })(),
            Wilayah: row.region?.name ?? '-',
            Aksi: (
              <span className="flex gap-3">
                <Link
                  className="rounded-md border border-[#087f72] px-3 py-1 text-xs font-semibold text-[#087f72] hover:bg-[#e8f6f4]"
                  href={`/cooperations/${row.id}`}
                >
                  Detail
                </Link>
                <Link
                  className="rounded-md border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  href={`/cooperations/${row.id}/documents`}
                >
                  Dokumen
                </Link>
              </span>
            ),
          }))}
        />
      ) : (
        !error && (
          <EmptyState
            text={filtered ? 'Tidak ada kerja sama yang cocok dengan filter.' : 'Belum ada kerja sama.'}
          />
        )
      )}
    </ModulePage>
  )
}
