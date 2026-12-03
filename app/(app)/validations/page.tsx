'use client'
import Link from 'next/link'
import { ReactNode, useEffect, useState } from 'react'
import { Check, X } from 'lucide-react'
import { ActionModal, DataTable, EmptyState, ModulePage } from '@/components/module-page'
import { Pagination } from '@/components/pagination'
import { Button } from '@/components/ui/button'
import { DocumentLink } from '@/components/document-link'
import { ExpiryBadge } from '@/components/expiry-badge'
import { ValidationBadge } from '@/components/validation-badge'
import {
  getActivityDocumentQueue,
  getCooperationDocumentQueue,
  getValidationHistory,
  validateActivityDocument,
  validateCooperationDocument,
} from '@/app/actions/validations'
import { errorMessage } from '@/lib/error-message'
import { DEFAULT_PAGE_SIZE } from '@/lib/pagination'

type CoopQueue = Awaited<ReturnType<typeof getCooperationDocumentQueue>>
type ActivityQueue = Awaited<ReturnType<typeof getActivityDocumentQueue>>
type History = Awaited<ReturnType<typeof getValidationHistory>>

type Target = {
  kind: 'cooperation' | 'activity'
  id: string
  title: string
  decision: 'TERVALIDASI' | 'DITOLAK'
}

const formatDate = (value?: Date | string | null) =>
  value ? new Date(value).toLocaleDateString('id-ID') : '-'

// Tiga bagian halaman ini masing-masing punya halaman dan ukuran sendiri.
function usePager() {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  return { page, pageSize, setPage, setPageSize }
}

type Pager = ReturnType<typeof usePager>

const pagerProps = (
  pager: Pager,
  data: { page: number; pageSize: number; total: number },
) => ({
  page: data.page,
  pageSize: data.pageSize,
  total: data.total,
  onPageChange: pager.setPage,
  onPageSizeChange: (size: number) => {
    pager.setPageSize(size)
    pager.setPage(1)
  },
})

function Section({
  title,
  count,
  children,
}: {
  title: string
  count?: number
  children: ReactNode
}) {
  return (
    <section className="mt-8 first:mt-0">
      <div className="mb-3 flex items-center gap-2">
        <h2 className="text-base font-semibold text-foreground">{title}</h2>
        {count !== undefined && (
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
            {count}
          </span>
        )}
      </div>
      {children}
    </section>
  )
}

export default function ValidationsPage() {
  const [coop, setCoop] = useState<CoopQueue | null>(null)
  const [activity, setActivity] = useState<ActivityQueue | null>(null)
  const [history, setHistory] = useState<History | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [target, setTarget] = useState<Target | null>(null)
  const coopPager = usePager()
  const activityPager = usePager()
  const historyPager = usePager()

  function track<T extends { page: number }>(
    fetcher: () => Promise<T>,
    pager: Pager,
    set: (data: T | null) => void,
  ) {
    return fetcher()
      .then((data) => {
        set(data)
        if (data.page !== pager.page) pager.setPage(data.page)
        setError(null)
      })
      .catch((e) => {
        set(null)
        setError(errorMessage(e))
      })
  }

  const loadCoop = () =>
    track(
      () => getCooperationDocumentQueue({ page: coopPager.page, pageSize: coopPager.pageSize }),
      coopPager,
      setCoop,
    )
  const loadActivity = () =>
    track(
      () =>
        getActivityDocumentQueue({ page: activityPager.page, pageSize: activityPager.pageSize }),
      activityPager,
      setActivity,
    )
  const loadHistory = () =>
    track(
      () => getValidationHistory({ page: historyPager.page, pageSize: historyPager.pageSize }),
      historyPager,
      setHistory,
    )

  useEffect(() => {
    loadCoop()
  }, [coopPager.page, coopPager.pageSize])

  useEffect(() => {
    loadActivity()
  }, [activityPager.page, activityPager.pageSize])

  useEffect(() => {
    loadHistory()
  }, [historyPager.page, historyPager.pageSize])

  // Setelah keputusan, antrean berkurang dan riwayat bertambah: muat ulang ketiganya.
  const done = async (result: unknown) => {
    await Promise.all([loadCoop(), loadActivity(), loadHistory()])
    return result
  }

  const actions = (kind: Target['kind'], id: string, title: string) => (
    <div className="flex gap-2">
      <Button
        size="sm"
        onClick={() => setTarget({ kind, id, title, decision: 'TERVALIDASI' })}
      >
        <Check />
        Validasi
      </Button>
      <Button
        size="sm"
        variant="outline"
        className="border-destructive/30 text-destructive hover:bg-destructive/10"
        onClick={() => setTarget({ kind, id, title, decision: 'DITOLAK' })}
      >
        <X />
        Tolak
      </Button>
    </div>
  )

  const loading = !coop && !activity && !history && !error

  return (
    <>
      <ModulePage
        title="Validasi dokumen"
        description="Antrean dokumen kerja sama dan laporan kegiatan yang menunggu validasi LPPM."
        error={error}
      >
        {loading && <p className="text-sm text-muted-foreground">Memuat...</p>}

        {coop && (
          <Section
            title="Dokumen kerja sama"
            count={coop.total}
          >
            {coop.total > 0 ? (
              <>
                <DataTable
                  columns={['Dokumen', 'Kerja sama', 'Unit & pengunggah', 'Masa berlaku', 'Aksi']}
                  rows={coop.rows.map((d) => ({
                    Dokumen: (
                      <div className="min-w-48 space-y-1">
                        <p className="font-medium text-foreground">{d.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {d.documentType}
                          {d.documentNumber ? ` · No. ${d.documentNumber}` : ''}
                        </p>
                        {d.parent && (
                          <p className="text-xs text-muted-foreground">
                            Induk: {d.parent.documentType}, {d.parent.title}
                          </p>
                        )}
                        <div className="pt-1">
                          <DocumentLink id={d.id} />
                        </div>
                      </div>
                    ),
                    'Kerja sama': (
                      <div className="min-w-40">
                        <Link
                          className="font-medium text-primary hover:underline"
                          href={`/cooperations/${d.cooperation.id}`}
                        >
                          {d.cooperation.name}
                        </Link>
                        <p className="text-xs text-muted-foreground">
                          Mitra: {d.cooperation.partner.name}
                        </p>
                      </div>
                    ),
                    'Unit & pengunggah': (
                      <div className="min-w-40">
                        <p>{d.ownerUnit?.name ?? d.cooperation.organizationalUnit.name}</p>
                        <p className="text-xs text-muted-foreground">
                          oleh {d.uploadedBy.name}, {formatDate(d.createdAt)}
                        </p>
                      </div>
                    ),
                    'Masa berlaku': (
                      <div className="space-y-1">
                        <p className="whitespace-nowrap text-xs">
                          {formatDate(d.startDate)} – {formatDate(d.endDate)}
                        </p>
                        <ExpiryBadge endDate={d.endDate} />
                      </div>
                    ),
                    Aksi: actions('cooperation', d.id, d.title),
                  }))}
                />
                <Pagination {...pagerProps(coopPager, coop)} />
              </>
            ) : (
              <EmptyState text="Tidak ada dokumen kerja sama yang menunggu validasi." />
            )}
          </Section>
        )}

        {activity && (
          <Section
            title="Laporan kegiatan"
            count={activity.total}
          >
            {activity.total > 0 ? (
              <>
                <DataTable
                  columns={['Dokumen', 'Kegiatan', 'Kerja sama', 'Pengunggah', 'Aksi']}
                  rows={activity.rows.map((d) => ({
                    Dokumen: (
                      <div className="min-w-48 space-y-1">
                        <p className="font-medium text-foreground">{d.title}</p>
                        <p className="text-xs text-muted-foreground">{d.documentType ?? '-'}</p>
                        <div className="pt-1">
                          <DocumentLink id={d.id} />
                        </div>
                      </div>
                    ),
                    Kegiatan: (
                      <div className="min-w-40">
                        <p>{d.activity.activityName}</p>
                        <p className="text-xs text-muted-foreground">
                          Unit: {d.activity.organizationalUnit.name}
                        </p>
                      </div>
                    ),
                    'Kerja sama': (
                      <div className="min-w-40">
                        <Link
                          className="font-medium text-primary hover:underline"
                          href={`/cooperations/${d.activity.cooperation.id}`}
                        >
                          {d.activity.cooperation.name}
                        </Link>
                        <p className="text-xs text-muted-foreground">
                          Mitra: {d.activity.cooperation.partner.name}
                        </p>
                      </div>
                    ),
                    Pengunggah: (
                      <div>
                        <p>{d.uploadedBy.name}</p>
                        <p className="text-xs text-muted-foreground">{formatDate(d.createdAt)}</p>
                      </div>
                    ),
                    Aksi: actions('activity', d.id, d.title),
                  }))}
                />
                <Pagination {...pagerProps(activityPager, activity)} />
              </>
            ) : (
              <EmptyState text="Tidak ada laporan kegiatan yang menunggu validasi." />
            )}
          </Section>
        )}

        {history && (
          <Section title="Riwayat keputusan">
            {history.total > 0 ? (
              <>
                <DataTable
                  columns={['Dokumen', 'Jenis', 'Keputusan']}
                  rows={history.rows.map((h) => ({
                    Dokumen: (
                      <div className="min-w-48">
                        <p className="font-medium text-foreground">{h.title}</p>
                        <p className="text-xs text-muted-foreground">{h.context}</p>
                      </div>
                    ),
                    Jenis: h.kind,
                    Keputusan: (
                      <ValidationBadge
                        status={h.status}
                        note={h.note}
                        by={h.by}
                        at={h.at}
                      />
                    ),
                  }))}
                />
                <Pagination {...pagerProps(historyPager, history)} />
              </>
            ) : (
              <EmptyState text="Belum ada keputusan validasi." />
            )}
          </Section>
        )}
      </ModulePage>

      {target && (
        <ActionModal
          title={
            target.decision === 'TERVALIDASI'
              ? `Validasi dokumen "${target.title}"?`
              : `Tolak dokumen "${target.title}"?`
          }
          submitLabel={target.decision === 'TERVALIDASI' ? 'Validasi' : 'Tolak'}
          destructive={target.decision === 'DITOLAK'}
          fields={[
            {
              name: 'note',
              label: target.decision === 'DITOLAK' ? 'Alasan penolakan' : 'Catatan (opsional)',
              type: 'textarea',
              required: target.decision === 'DITOLAK',
            },
          ]}
          onSubmit={async (d) => {
            const run =
              target.kind === 'cooperation' ? validateCooperationDocument : validateActivityDocument
            return done(await run(target.id, target.decision, d.note))
          }}
          onClose={() => setTarget(null)}
        />
      )}
    </>
  )
}
