'use client'
import Link from 'next/link'
import { FormEvent, useEffect, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import { DataTable, EmptyState } from '@/components/module-page'
import { Button, buttonVariants } from '@/components/ui/button'
import { inputClass } from '@/components/ui/field-styles'
import { Pagination } from '@/components/pagination'
import { getPartnerOverview } from '@/app/actions/partner-overview'
import { exportPartnerOverviewDocuments } from '@/app/actions/exports'
import { downloadXlsx } from '@/lib/download-excel'
import { getPartnerCategories } from '@/app/actions/partners'
import { getCooperationFilterOptions } from '@/app/actions/cooperations'
import { errorMessage } from '@/lib/error-message'
import { DEFAULT_PAGE_SIZE } from '@/lib/pagination'
import {
  expiryBadgeClass,
  expiryLabel,
  expiryTextClass,
  remainingLabel,
} from '@/lib/document-status'
import type { PartnerOverviewFilters } from '@/lib/document-rules'
import { cn } from '@/lib/utils'

type Row = Awaited<ReturnType<typeof getPartnerOverview>>['rows'][number]

const EMPTY_FILTERS: PartnerOverviewFilters = {
  q: '',
  categoryId: '',
  unitId: '',
  expiry: '',
}

const filterInputClass = cn(inputClass, 'h-9')
const badgeBase =
  'inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ring-1'

const formatDate = (value?: Date | string | null) =>
  value ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(new Date(value)) : '-'

const expiryOptions = [
  { label: 'Aktif (lebih dari 6 bulan)', value: 'AKTIF' },
  { label: 'Segera habis (6 bulan)', value: 'SEGERA_HABIS' },
  { label: 'Kritis (3 bulan)', value: 'KRITIS' },
  { label: 'Kedaluwarsa', value: 'KEDALUWARSA' },
  { label: 'Belum ada MoU valid', value: 'TANPA_MOU' },
  { label: 'Selesai (tidak diperpanjang)', value: 'SELESAI' },
]

function FilterSelect({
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
    <label className="grid gap-1.5">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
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
    </label>
  )
}

export function PartnerOverviewTable() {
  const [rows, setRows] = useState<Row[]>([])
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([])
  const [units, setUnits] = useState<{ id: string; name: string }[]>([])
  const [draft, setDraft] = useState<PartnerOverviewFilters>(EMPTY_FILTERS)
  const [applied, setApplied] = useState<PartnerOverviewFilters>(EMPTY_FILTERS)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [total, setTotal] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const requestId = useRef(0)

  // Jawaban lama yang datang terlambat diabaikan.
  useEffect(() => {
    const id = ++requestId.current
    getPartnerOverview(applied, { page, pageSize })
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
  }, [applied, page, pageSize])

  useEffect(() => {
    getPartnerCategories().then(setCategories).catch(() => setCategories([]))
    getCooperationFilterOptions()
      .then((o) => setUnits(o.units))
      .catch(() => setUnits([]))
  }, [])

  const setField = (name: keyof PartnerOverviewFilters, value: string) =>
    setDraft((prev) => ({ ...prev, [name]: value }))
  const filtered = Object.values(applied).some((v) => v)

  function applyFilters(event: FormEvent) {
    event.preventDefault()
    setApplied(draft)
    setPage(1)
  }

  // Mengekspor filter yang sedang diterapkan (yang tampil di daftar), bukan isian yang belum diterapkan.
  async function exportExcel() {
    setExporting(true)
    try {
      const result = await exportPartnerOverviewDocuments(applied)
      if (!result.ok) {
        setError(result.error)
        return
      }
      downloadXlsx(result.data.base64, result.data.filename)
    } finally {
      setExporting(false)
    }
  }

  return (
    <>
      <form
        onSubmit={applyFilters}
        className="mb-6 rounded-xl border bg-card p-4 shadow-sm"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="grid gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">Cari nama mitra</span>
            <input
              value={draft.q ?? ''}
              onChange={(e) => setField('q', e.target.value)}
              placeholder="Ketik lalu tekan Enter"
              className={filterInputClass}
            />
          </label>
          <FilterSelect
            label="Kategori mitra"
            value={draft.categoryId ?? ''}
            onChange={(v) => setField('categoryId', v)}
            options={categories.map((c) => ({ label: c.name, value: c.id }))}
          />
          <FilterSelect
            label="Unit pemilik"
            value={draft.unitId ?? ''}
            onChange={(v) => setField('unitId', v)}
            options={units.map((u) => ({ label: u.name, value: u.id }))}
          />
          <FilterSelect
            label="Status MoU"
            value={draft.expiry ?? ''}
            onChange={(v) => setField('expiry', v)}
            options={expiryOptions}
          />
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
              setPage(1)
            }}
          >
            Reset
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            loading={exporting}
            onClick={exportExcel}
          >
            {!exporting && <Download />}
            Ekspor Excel
          </Button>
          <p className="ml-auto text-xs text-muted-foreground">{total} mitra</p>
        </div>
      </form>

      {error && (
        <p className="mb-4 rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      {rows.length > 0 ? (
        <DataTable
          columns={['Mitra', 'Unit pemilik', 'Status MoU', 'PKS', 'IA', 'Aksi']}
          rows={rows.map((row) => ({
            Mitra: (
              <div className="min-w-48">
                <p className="font-medium text-foreground">{row.name}</p>
                <p className="text-xs text-muted-foreground">
                  {row.categoryName} · {row.cooperationCount} kerja sama
                </p>
              </div>
            ),
            'Unit pemilik': row.unitName,
            'Status MoU': (
              <div className="min-w-32 space-y-1">
                {row.mouStatus ? (
                  <span className={`${badgeBase} ${expiryBadgeClass[row.mouStatus]}`}>
                    {expiryLabel[row.mouStatus]}
                  </span>
                ) : row.mouClosed ? (
                  <div>
                    <span
                      className={`${badgeBase} bg-slate-100 text-slate-600 ring-slate-200`}
                    >
                      Selesai
                    </span>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Kerja sama tidak diperpanjang
                    </p>
                  </div>
                ) : (
                  <span className="text-xs text-muted-foreground">Belum ada MoU valid</span>
                )}
                {row.mouEndDate && (
                  <p className="text-xs text-muted-foreground">
                    Berakhir{' '}
                    <span className={row.mouStatus ? expiryTextClass[row.mouStatus] : undefined}>
                      {formatDate(row.mouEndDate)}
                    </span>
                    {row.mouStatus && remainingLabel(row.mouEndDate) && (
                      <span className={expiryTextClass[row.mouStatus]}>
                        {' '}
                        · {remainingLabel(row.mouEndDate)}
                      </span>
                    )}
                  </p>
                )}
                {row.pendingCount > 0 && (
                  <p className="text-xs text-amber-700">
                    {row.pendingCount} dokumen menunggu validasi
                  </p>
                )}
              </div>
            ),
            PKS: row.pksCount,
            IA: row.iaCount,
            Aksi: (
              <Link
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
                href={`/partners/${row.id}`}
              >
                Detail
              </Link>
            ),
          }))}
        />
      ) : (
        !error && (
          <EmptyState
            text={filtered ? 'Tidak ada mitra yang cocok dengan filter.' : 'Belum ada mitra.'}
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
  )
}
