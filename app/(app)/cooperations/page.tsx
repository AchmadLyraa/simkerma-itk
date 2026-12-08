'use client'
import Link from 'next/link'
import { FormEvent, useEffect, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import { DataTable, EmptyState, ModulePage, type FormField } from '@/components/module-page'
import { Button, buttonVariants } from '@/components/ui/button'
import { inputClass } from '@/components/ui/field-styles'
import {
  createCooperation,
  getCooperationFilterOptions,
  getCooperationRegions,
  getCooperations,
  getTridharmaCategories,
} from '@/app/actions/cooperations'
import { getCurrentUser } from '@/app/actions/auth'
import { searchPartnerOptions } from '@/app/actions/partners'
import { RemoteSelect } from '@/components/remote-select'
import { getScopedOrganizationalUnits } from '@/app/actions/organizational-units'
import { errorMessage } from '@/lib/error-message'
import { canChooseOwnerUnit, canInputRole, unitTypeLabel } from '@/lib/roles'
import { isProposingUnit, studyProgramsUnder } from '@/lib/org-tree'
import { DEFAULT_PAGE_SIZE } from '@/lib/pagination'
import { Pagination } from '@/components/pagination'
import { PartnerOverviewTable } from '@/components/partner-overview-table'
import { cn } from '@/lib/utils'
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

const filterInputClass = cn(inputClass, 'h-9')
const badgeBase = 'inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ring-1'

function FilterLabel({ text, children }: { text: string; children: React.ReactNode }) {
  return (
    <label className="grid gap-1.5">
      <span className="text-xs font-medium text-muted-foreground">{text}</span>
      {children}
    </label>
  )
}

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
    <FilterLabel text={label}>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={filterInputClass}
      >
        <option value="">Semua</option>
        {options.map((o) => (
          <option
            key={o.value}
            value={o.value}
          >
            {o.label}
          </option>
        ))}
      </select>
    </FilterLabel>
  )
}

export default function CooperationsPage() {
  const [rows, setRows] = useState<any[]>([])
  const [partnerLabel, setPartnerLabel] = useState('')
  const [units, setUnits] = useState<any[]>([])
  const [filterUnits, setFilterUnits] = useState<any[]>([])
  const [regions, setRegions] = useState<any[]>([])
  const [tridharma, setTridharma] = useState<any[]>([])
  const [role, setRole] = useState<string | null>(null)
  const [myUnitId, setMyUnitId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState<Filters>(EMPTY_FILTERS)
  const [applied, setApplied] = useState<Filters>(EMPTY_FILTERS)
  const [exporting, setExporting] = useState(false)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [total, setTotal] = useState(0)
  const [view, setView] = useState<'partner' | 'cooperation'>('partner')

  const requestId = useRef(0)

  // Jawaban lama yang datang terlambat diabaikan.
  const load = () => {
    const id = ++requestId.current
    return getCooperations(applied, { page, pageSize })
      .then((data) => {
        if (id !== requestId.current) return
        setRows(data.rows)
        setTotal(data.total)
        if (data.page !== page) setPage(data.page)
        setError(null)
      })
      .catch((e) => {
        if (id !== requestId.current) return
        setRows([])
        setTotal(0)
        setError(errorMessage(e))
      })
  }

  useEffect(() => {
    load()
  }, [applied, page, pageSize])

  useEffect(() => {
    getCurrentUser()
      .then((user) => {
        setRole(user ? String(user.role) : null)
        setMyUnitId(user?.organizationalUnitId ?? '')
      })
      .catch(() => {
        setRole(null)
        setMyUnitId('')
      })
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

  function applyFilters(event: FormEvent) {
    event.preventDefault()
    setApplied(draft)
    setPage(1)
  }

  async function exportExcel() {
    setExporting(true)
    try {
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
    } finally {
      setExporting(false)
    }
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
      remote: { search: (q: string) => searchPartnerOptions(q) },
      required: true,
    },
    ...(canChooseOwnerUnit(role)
      ? [
          {
            name: 'organizationalUnitId',
            label: 'Unit pengusul',
            options: units
              .filter((x) => isProposingUnit(x.type))
              .map((x) => ({
                label: `${x.name} (${unitTypeLabel[x.type] ?? x.type})`,
                value: x.id,
              })),
            helpText: 'Fakultas, jurusan, atau program studi yang mengusulkan (bukan Institut).',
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
      selectAll: true,
      getOptions: (d) =>
        studyProgramsUnder(
          units,
          canChooseOwnerUnit(role) ? (d.organizationalUnitId ?? '') : myUnitId,
        ).map((x) => ({ label: x.name, value: x.id })),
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
      headerActions={
        view === 'cooperation' ? (
          <Button
            variant="outline"
            onClick={exportExcel}
            loading={exporting}
          >
            {!exporting && <Download />}
            Ekspor Excel
          </Button>
        ) : undefined
      }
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
    <div className="mb-4 flex gap-2">
      <Button
        type="button"
        size="sm"
        variant={view === 'partner' ? undefined : 'outline'}
        onClick={() => setView('partner')}
      >
        Per mitra
      </Button>
      <Button
        type="button"
        size="sm"
        variant={view === 'cooperation' ? undefined : 'outline'}
        onClick={() => setView('cooperation')}
      >
        Per kerja sama
      </Button>
    </div>
    {view === 'partner' ? (
      <PartnerOverviewTable />
    ) : (
      <>
    <form
      onSubmit={applyFilters}
      className="mb-6 rounded-xl border bg-card p-4 shadow-sm"
    >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <FilterLabel text="Cari nama kerja sama atau mitra">
            <input
              value={draft.q ?? ''}
              onChange={(e) => setField('q', e.target.value)}
              placeholder="Ketik lalu tekan Enter"
              className={filterInputClass}
            />
          </FilterLabel>
          <div className="grid gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">Mitra</span>
            <RemoteSelect
              value={draft.partnerId ?? ''}
              selectedLabel={partnerLabel}
              search={(q) => searchPartnerOptions(q, true)}
              onChange={(value, label) => {
                setField('partnerId', value)
                setPartnerLabel(label)
              }}
              placeholder="Cari mitra"
              className={filterInputClass}
            />
          </div>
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
          <FilterLabel text="Tahun mulai">
            <input
              value={draft.year ?? ''}
              onChange={(e) => setField('year', e.target.value)}
              placeholder="mis. 2025"
              inputMode="numeric"
              className={filterInputClass}
            />
          </FilterLabel>
          <FilterLabel text="Jenis kegiatan (mis. Magang)">
            <input
              value={draft.activityType ?? ''}
              onChange={(e) => setField('activityType', e.target.value)}
              className={filterInputClass}
            />
          </FilterLabel>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t pt-4">
          <Button
            type="submit"
            size="sm"
          >
            Terapkan filter
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setDraft(EMPTY_FILTERS)
              setApplied(EMPTY_FILTERS)
              setPartnerLabel('')
              setPage(1)
            }}
          >
            Reset
          </Button>
          <p className="ml-auto text-xs text-muted-foreground">{total} kerja sama</p>
        </div>
      </form>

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
              <div className="min-w-48">
                <p className="font-medium text-foreground">{row.name}</p>
                <p className="text-xs text-muted-foreground">Mitra: {row.partner?.name ?? '-'}</p>
              </div>
            ),
            'Unit & penginput': (
              <div className="min-w-40">
                <p>{row.organizationalUnit?.name ?? '-'}</p>
                <p className="text-xs text-muted-foreground">oleh {row.createdBy?.name ?? '-'}</p>
              </div>
            ),
            Dokumen: <span className="whitespace-nowrap">{documentSummary(row.documents)}</span>,
            'Masa berlaku': (() => {
              const live = row.documents.filter(
                (d: any) =>
                  d.validationStatus === 'TERVALIDASI' && !d.supersededAt && !d.closedAt,
              )
              const status = mostUrgentExpiry(live.map((d: any) => d.endDate))
              if (!status) {
                return (
                  <span className="text-xs text-muted-foreground">
                    {row.documents.length ? 'Belum ada dokumen valid' : 'Belum ada dokumen'}
                  </span>
                )
              }
              return <span className={`${badgeBase} ${expiryBadgeClass[status]}`}>{expiryLabel[status]}</span>
            })(),
            Validasi: (() => {
              const status = summarizeValidation(row.documents.map((d: any) => d.validationStatus))
              if (!status) return '-'
              return (
                <span className={`${badgeBase} ${validationBadgeClass[status]}`}>
                  {validationLabel[status]}
                </span>
              )
            })(),
            Wilayah: row.region?.name ?? '-',
            Aksi: (
              <div className="flex gap-2">
                <Link
                  className={buttonVariants({ variant: 'outline', size: 'sm' })}
                  href={`/cooperations/${row.id}`}
                >
                  Detail
                </Link>
                <Link
                  className={buttonVariants({ variant: 'ghost', size: 'sm' })}
                  href={`/cooperations/${row.id}/documents`}
                >
                  Dokumen
                </Link>
              </div>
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
      {total > 0 && (
        <Pagination
          page={page}
          pageSize={pageSize}
          total={total}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size)
            setPage(1)
          }}
        />
      )}
          </>
        )}
    </ModulePage>
  )
}
