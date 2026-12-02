'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { ActionModal, DataTable, EmptyState, ModulePage } from '@/components/module-page'
import { DocumentLink } from '@/components/document-link'
import { ExpiryBadge } from '@/components/expiry-badge'
import { ValidationBadge } from '@/components/validation-badge'
import {
  getValidationQueue,
  validateActivityDocument,
  validateCooperationDocument,
} from '@/app/actions/validations'
import { errorMessage } from '@/lib/error-message'

type Queue = Awaited<ReturnType<typeof getValidationQueue>>

type Target = {
  kind: 'cooperation' | 'activity'
  id: string
  title: string
  decision: 'TERVALIDASI' | 'DITOLAK'
}

const formatDate = (value?: Date | string | null) =>
  value ? new Date(value).toLocaleDateString('id-ID') : '-'

export default function ValidationsPage() {
  const [queue, setQueue] = useState<Queue | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [target, setTarget] = useState<Target | null>(null)

  const load = () =>
    getValidationQueue()
      .then((data) => {
        setQueue(data)
        setError(null)
      })
      .catch((e) => {
        setQueue(null)
        setError(errorMessage(e))
      })

  useEffect(() => {
    load()
  }, [])

  const done = async (result: unknown) => {
    await load()
    return result
  }

  const actions = (kind: Target['kind'], id: string, title: string) => (
    <span className="flex gap-3">
      <button
        className="font-semibold text-[#087f72]"
        onClick={() => setTarget({ kind, id, title, decision: 'TERVALIDASI' })}
      >
        Validasi
      </button>
      <button
        className="font-semibold text-red-600"
        onClick={() => setTarget({ kind, id, title, decision: 'DITOLAK' })}
      >
        Tolak
      </button>
    </span>
  )

  const coopCount = queue?.cooperationDocuments.length ?? 0
  const activityCount = queue?.activityDocuments.length ?? 0

  return (
    <>
      <ModulePage
        title="Validasi dokumen"
        description="Antrean dokumen kerja sama dan laporan kegiatan yang menunggu validasi LPPM."
        error={error}
      >
        {!queue && !error && <p className="text-sm text-slate-500">Memuat...</p>}
        {queue && (
          <>
            <h2 className="mb-3 text-lg font-bold">Dokumen kerja sama ({coopCount})</h2>
            {coopCount > 0 ? (
              <DataTable
                columns={['Dokumen', 'Kerja sama', 'Unit & pengunggah', 'Masa berlaku', 'Aksi']}
                rows={queue.cooperationDocuments.map((d) => ({
                  Dokumen: (
                    <div>
                      <p className="font-semibold">{d.title}</p>
                      <p className="text-xs text-slate-500">
                        {d.documentType}
                        {d.documentNumber ? ` · No. ${d.documentNumber}` : ''}
                      </p>
                      {d.parent && (
                        <p className="text-xs text-slate-500">
                          Induk: {d.parent.documentType}, {d.parent.title}
                        </p>
                      )}
                      <DocumentLink id={d.id} />
                    </div>
                  ),
                  'Kerja sama': (
                    <div>
                      <Link
                        className="font-semibold text-[#087f72]"
                        href={`/cooperations/${d.cooperation.id}`}
                      >
                        {d.cooperation.name}
                      </Link>
                      <p className="text-xs text-slate-500">Mitra: {d.cooperation.partner.name}</p>
                    </div>
                  ),
                  'Unit & pengunggah': (
                    <div>
                      <p>{d.ownerUnit?.name ?? d.cooperation.organizationalUnit.name}</p>
                      <p className="text-xs text-slate-500">
                        oleh {d.uploadedBy.name}, {formatDate(d.createdAt)}
                      </p>
                    </div>
                  ),
                  'Masa berlaku': (
                    <div className="space-y-1">
                      <p className="text-xs">
                        {formatDate(d.startDate)} – {formatDate(d.endDate)}
                      </p>
                      <ExpiryBadge endDate={d.endDate} />
                    </div>
                  ),
                  Aksi: actions('cooperation', d.id, d.title),
                }))}
              />
            ) : (
              <EmptyState text="Tidak ada dokumen kerja sama yang menunggu validasi." />
            )}

            <h2 className="mb-3 mt-8 text-lg font-bold">Laporan kegiatan ({activityCount})</h2>
            {activityCount > 0 ? (
              <DataTable
                columns={['Dokumen', 'Kegiatan', 'Kerja sama', 'Pengunggah', 'Aksi']}
                rows={queue.activityDocuments.map((d) => ({
                  Dokumen: (
                    <div>
                      <p className="font-semibold">{d.title}</p>
                      <p className="text-xs text-slate-500">{d.documentType ?? '-'}</p>
                      <DocumentLink id={d.id} />
                    </div>
                  ),
                  Kegiatan: (
                    <div>
                      <p>{d.activity.activityName}</p>
                      <p className="text-xs text-slate-500">
                        Unit: {d.activity.organizationalUnit.name}
                      </p>
                    </div>
                  ),
                  'Kerja sama': (
                    <div>
                      <Link
                        className="font-semibold text-[#087f72]"
                        href={`/cooperations/${d.activity.cooperation.id}`}
                      >
                        {d.activity.cooperation.name}
                      </Link>
                      <p className="text-xs text-slate-500">
                        Mitra: {d.activity.cooperation.partner.name}
                      </p>
                    </div>
                  ),
                  Pengunggah: (
                    <div>
                      <p>{d.uploadedBy.name}</p>
                      <p className="text-xs text-slate-500">{formatDate(d.createdAt)}</p>
                    </div>
                  ),
                  Aksi: actions('activity', d.id, d.title),
                }))}
              />
            ) : (
              <EmptyState text="Tidak ada laporan kegiatan yang menunggu validasi." />
            )}

            <h2 className="mb-3 mt-8 text-lg font-bold">Riwayat keputusan terakhir</h2>
            {queue.history.length > 0 ? (
              <DataTable
                columns={['Dokumen', 'Jenis', 'Keputusan']}
                rows={queue.history.map((h) => ({
                  Dokumen: (
                    <div>
                      <p className="font-semibold">{h.title}</p>
                      <p className="text-xs text-slate-500">{h.context}</p>
                    </div>
                  ),
                  Jenis: h.kind,
                  Keputusan: (
                    <ValidationBadge status={h.status} note={h.note} by={h.by} at={h.at} />
                  ),
                }))}
              />
            ) : (
              <EmptyState text="Belum ada keputusan validasi." />
            )}
          </>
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
          fields={[
            {
              name: 'note',
              label:
                target.decision === 'DITOLAK' ? 'Alasan penolakan' : 'Catatan (opsional)',
              type: 'textarea',
              required: target.decision === 'DITOLAK',
            },
          ]}
          onSubmit={async (d) => {
            const run =
              target.kind === 'cooperation'
                ? validateCooperationDocument
                : validateActivityDocument
            return done(await run(target.id, target.decision, d.note))
          }}
          onClose={() => setTarget(null)}
        />
      )}
    </>
  )
}
