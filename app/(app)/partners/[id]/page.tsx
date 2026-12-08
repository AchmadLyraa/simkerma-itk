'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { getPartnerDetail } from '@/app/actions/partner-overview'
import { exportPartnerDetail } from '@/app/actions/exports'
import { DataTable, EmptyState, ModulePage } from '@/components/module-page'
import { Button, buttonVariants } from '@/components/ui/button'
import { downloadXlsx } from '@/lib/download-excel'
import { DocumentLink } from '@/components/document-link'
import { ExpiryBadge } from '@/components/expiry-badge'
import { ValidationBadge } from '@/components/validation-badge'
import { expiryBadgeClass, expiryLabel } from '@/lib/document-status'

type Detail = Awaited<ReturnType<typeof getPartnerDetail>>

const formatDate = (value?: Date | string | null) =>
  value ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(new Date(value)) : '-'

const cardClass = 'rounded-xl border bg-card p-5 shadow-sm'
const badgeBase =
  'inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ring-1'

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="mt-1 break-words text-sm font-medium text-foreground">{children || '-'}</div>
    </div>
  )
}

function Section({
  title,
  count,
  children,
}: {
  title: string
  count: number
  children: React.ReactNode
}) {
  return (
    <section className="mt-8">
      <div className="mb-3 flex items-center gap-2">
        <h2 className="text-base font-semibold text-foreground">{title}</h2>
        <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
          {count}
        </span>
      </div>
      {children}
    </section>
  )
}

export default function PartnerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const [row, setRow] = useState<Detail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)

  useEffect(() => {
    params.then(({ id }) =>
      getPartnerDetail(id)
        .then((data) => {
          setRow(data)
          setError(null)
        })
        .catch(() => setError('Mitra tidak ditemukan.')),
    )
  }, [params])

  async function exportExcel() {
    if (!row) return
    setExporting(true)
    try {
      const result = await exportPartnerDetail(row.id)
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
    <ModulePage
      title={row?.name ?? 'Detail mitra'}
      description={
        row
          ? `${row.categoryName} · milik ${row.unitName}`
          : 'Status MoU, kerja sama, dan semua dokumen mitra.'
      }
      backHref="/cooperations"
      backLabel="Daftar kerja sama"
      headerActions={
        row && (
          <Button
            variant="outline"
            onClick={exportExcel}
            loading={exporting}
          >
            {!exporting && <Download />}
            Ekspor Excel
          </Button>
        )
      }
    >
      {error && (
        <p className="mb-4 rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      {row && (
        <>
          <div className={cardClass}>
            <div className="grid gap-5 sm:grid-cols-4">
              <Info label="Status MoU terbaru">
                {row.summary.mouStatus ? (
                  <span className={`${badgeBase} ${expiryBadgeClass[row.summary.mouStatus]}`}>
                    {expiryLabel[row.summary.mouStatus]}
                  </span>
                ) : row.summary.mouClosed ? (
                  <span className={`${badgeBase} bg-slate-100 text-slate-600 ring-slate-200`}>
                    Selesai (tidak diperpanjang)
                  </span>
                ) : (
                  'Belum ada MoU valid'
                )}
              </Info>
              <Info label="MoU berakhir">
                {row.summary.mouEndDate ? formatDate(row.summary.mouEndDate) : null}
              </Info>
              <Info label="PKS / IA aktif">
                {row.summary.pksCount} PKS · {row.summary.iaCount} IA
              </Info>
              <Info label="Menunggu validasi">{row.summary.pendingCount || null}</Info>
            </div>
            <div className="mt-4 grid gap-5 border-t pt-4 sm:grid-cols-3">
              <Info label="Alamat">{row.address}</Info>
              <Info label="Website">
                {row.website && /^https?:\/\//i.test(row.website) ? (
                  <a
                    href={row.website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary hover:underline"
                  >
                    {row.website}
                  </a>
                ) : (
                  row.website
                )}
              </Info>
              <Info label="Kontak mitra">
                {row.contacts.length
                  ? row.contacts.map((c) => (
                      <span
                        key={c.id}
                        className="block"
                      >
                        {c.name}
                        {c.position ? ` (${c.position})` : ''}
                        {c.isPrimary ? ' ★' : ''}
                        {c.phone ? ` · ${c.phone}` : ''}
                        {c.email ? ` · ${c.email}` : ''}
                      </span>
                    ))
                  : null}
              </Info>
            </div>
          </div>

          <Section
            title="Kerja sama"
            count={row.cooperations.length}
          >
            {row.cooperations.length > 0 ? (
              <DataTable
                columns={['Kerja sama', 'Unit pemilik', 'Dokumen', 'Aksi']}
                rows={row.cooperations.map((c) => ({
                  'Kerja sama': <span className="font-medium text-foreground">{c.name}</span>,
                  'Unit pemilik': c.unitName,
                  Dokumen: c.documentCount,
                  Aksi: (
                    <Link
                      className={buttonVariants({ variant: 'outline', size: 'sm' })}
                      href={`/cooperations/${c.id}`}
                    >
                      Detail
                    </Link>
                  ),
                }))}
              />
            ) : (
              <EmptyState text="Belum ada kerja sama." />
            )}
          </Section>

          <Section
            title="Dokumen (MoU, PKS, IA)"
            count={row.documents.length}
          >
            {row.documents.length > 0 ? (
              <DataTable
                columns={[
                  'Dokumen',
                  'Kerja sama',
                  'Induk',
                  'Masa berlaku',
                  'Validasi',
                  'Pengunggah',
                  'Link',
                ]}
                rows={row.documents.map((d) => ({
                  Dokumen: (
                    <div className="min-w-48">
                      <p className="font-medium text-foreground">{d.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {d.documentType}
                        {d.documentNumber ? ` · No. ${d.documentNumber}` : ''}
                      </p>
                      <p className="text-xs text-muted-foreground">Unit: {d.ownerUnitName}</p>
                    </div>
                  ),
                  'Kerja sama': d.cooperationName,
                  Induk: d.parent ? `${d.parent.documentType}: ${d.parent.title}` : '-',
                  'Masa berlaku': (
                    <div className="space-y-1">
                      <p className="whitespace-nowrap text-xs">
                        {formatDate(d.startDate)} – {formatDate(d.endDate)}
                      </p>
                      <ExpiryBadge
                        endDate={d.endDate}
                        superseded={!!d.supersededAt}
                        closed={!!d.closedAt}
                        validated={d.validationStatus === 'TERVALIDASI'}
                      />
                    </div>
                  ),
                  Validasi: (
                    <ValidationBadge
                      status={d.validationStatus}
                      note={d.validationNote}
                      by={d.validatedBy?.name}
                      at={d.validatedAt}
                    />
                  ),
                  Pengunggah: (
                    <div>
                      <p>{d.uploadedBy?.name ?? '-'}</p>
                      <p className="text-xs text-muted-foreground">{formatDate(d.createdAt)}</p>
                    </div>
                  ),
                  Link: <DocumentLink id={d.id} />,
                }))}
              />
            ) : (
              <EmptyState text="Belum ada dokumen." />
            )}
          </Section>
        </>
      )}
      {!row && !error && <p className="text-sm text-muted-foreground">Memuat...</p>}
    </ModulePage>
  )
}
