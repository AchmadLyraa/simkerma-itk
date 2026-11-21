'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { ActionModal, DataTable, EmptyState, ModulePage } from '@/components/module-page'
import { DocumentLink } from '@/components/document-link'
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

const formatDate = (value: Date | string) =>
  new Date(value).toLocaleDateString('id-ID')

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
            <h2 className="mb-3 text-lg font-bold">
              Dokumen kerja sama ({coopCount})
            </h2>
            {coopCount > 0 ? (
              <DataTable
                columns={['Dokumen', 'Tipe', 'Kerja sama', 'Pengunggah', 'Diunggah', 'Aksi']}
                rows={queue.cooperationDocuments.map((d) => ({
                  Dokumen: (
                    <span className="flex items-center gap-3">
                      {d.title}
                      <DocumentLink id={d.id} />
                    </span>
                  ),
                  Tipe: d.documentType,
                  'Kerja sama': (
                    <Link
                      className="font-semibold text-[#087f72]"
                      href={`/cooperations/${d.cooperation.id}`}
                    >
                      {d.cooperation.name}
                    </Link>
                  ),
                  Pengunggah: d.uploadedBy.name,
                  Diunggah: formatDate(d.createdAt),
                  Aksi: actions('cooperation', d.id, d.title),
                }))}
              />
            ) : (
              <EmptyState text="Tidak ada dokumen kerja sama yang menunggu validasi." />
            )}

            <h2 className="mb-3 mt-8 text-lg font-bold">
              Laporan kegiatan ({activityCount})
            </h2>
            {activityCount > 0 ? (
              <DataTable
                columns={['Dokumen', 'Kegiatan', 'Kerja sama', 'Pengunggah', 'Diunggah', 'Aksi']}
                rows={queue.activityDocuments.map((d) => ({
                  Dokumen: (
                    <span className="flex items-center gap-3">
                      {d.title}
                      {d.fileUrl && (
                        <a
                          href={d.fileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-[#087f72]"
                        >
                          Buka
                        </a>
                      )}
                    </span>
                  ),
                  Kegiatan: d.activity.activityName,
                  'Kerja sama': (
                    <Link
                      className="font-semibold text-[#087f72]"
                      href={`/cooperations/${d.activity.cooperation.id}`}
                    >
                      {d.activity.cooperation.name}
                    </Link>
                  ),
                  Pengunggah: d.uploadedBy.name,
                  Diunggah: formatDate(d.createdAt),
                  Aksi: actions('activity', d.id, d.title),
                }))}
              />
            ) : (
              <EmptyState text="Tidak ada laporan kegiatan yang menunggu validasi." />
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
                target.decision === 'DITOLAK'
                  ? 'Alasan penolakan'
                  : 'Catatan (opsional)',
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
