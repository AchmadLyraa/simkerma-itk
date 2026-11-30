'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import {
  ActionModal,
  DataTable,
  EmptyState,
  ModulePage,
  type FormField,
} from '@/components/module-page'
import { DocumentLink } from '@/components/document-link'
import {
  deleteActivityDocument,
  listActivityDocuments,
} from '@/app/actions/documents'
import { errorMessage } from '@/lib/error-message'
import { ValidationBadge } from '@/components/validation-badge'

const fields: FormField[] = [
  { name: 'title', label: 'Judul dokumen', required: true },
  { name: 'documentType', label: 'Jenis dokumen (mis. Laporan, Dokumentasi)' },
  {
    name: 'documentSource',
    label: 'Sumber dokumen',
    options: [
      { label: 'Link eksternal', value: 'LINK' },
      { label: 'Unggah file', value: 'UPLOAD' },
    ],
    required: true,
  },
  {
    name: 'fileUrl',
    label: 'URL dokumen',
    helpText: 'Contoh: https://drive.google.com/...',
    showIf: (d) => d.documentSource === 'LINK',
  },
  {
    name: 'file',
    label: 'File (PDF, Word, PNG, JPG; maksimal 10 MB)',
    type: 'file',
    showIf: (d) => d.documentSource === 'UPLOAD',
  },
]

export default function ActivityDocumentsPage({ params }: { params: Promise<{ id: string }> }) {
  const [rows, setRows] = useState<any[]>([])
  const [id, setId] = useState('')
  const [canEdit, setCanEdit] = useState(false)
  const [activityName, setActivityName] = useState('')
  const [cooperationId, setCooperationId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<any>(null)

  const load = (activityId: string) =>
    listActivityDocuments(activityId)
      .then((data) => {
        setRows(data.documents)
        setCanEdit(data.canEdit)
        setActivityName(data.activityName)
        setCooperationId(data.cooperationId)
        setError(null)
      })
      .catch((e) => {
        setRows([])
        setCanEdit(false)
        setError(errorMessage(e))
      })

  const done = async (result: unknown) => {
    await load(id)
    return result
  }

  useEffect(() => {
    params.then(({ id }) => {
      setId(id)
      load(id)
    })
  }, [params])

  return (
    <>
      <ModulePage
        title="Dokumen kegiatan"
        description={
          activityName
            ? `Laporan dan bukti pelaksanaan: ${activityName}`
            : 'Laporan dan bukti pelaksanaan kegiatan.'
        }
        actionLabel="Tambah dokumen"
        error={error}
        fields={canEdit ? fields : undefined}
        onSubmit={
          canEdit
            ? async (data, files) => {
                const form = new FormData()
                form.set('activityId', id)
                for (const [key, value] of Object.entries(data)) form.set(key, value)
                if (data.documentSource === 'UPLOAD' && files.file) {
                  form.set('file', files.file)
                }
                const response = await fetch('/api/documents', {
                  method: 'POST',
                  body: form,
                })
                const result = await response.json().catch(() => ({
                  ok: false,
                  error: 'Sesi Anda berakhir. Silakan masuk kembali.',
                }))
                return done(result)
              }
            : undefined
        }
      >
        {cooperationId && (
          <Link
            href={`/cooperations/${cooperationId}/activities`}
            className="mb-4 inline-block text-sm font-semibold text-[#087f72]"
          >
            ← Kembali ke daftar kegiatan
          </Link>
        )}
        {rows.length > 0 ? (
          <DataTable
            columns={['Judul', 'Jenis', 'Validasi', 'Pengunggah', 'Sumber', 'Aksi']}
            rows={rows.map((row) => ({
              Judul: row.title,
              Jenis: row.documentType ?? '-',
              Validasi: (
                <ValidationBadge
                  status={row.validationStatus}
                  note={row.validationNote}
                  by={row.validatedBy?.name}
                  at={row.validatedAt}
                />
              ),
              Pengunggah: (
                <div>
                  <p>{row.uploadedBy?.name ?? '-'}</p>
                  <p className="text-xs text-slate-500">
                    {new Date(row.createdAt).toLocaleDateString('id-ID')}
                  </p>
                </div>
              ),
              Sumber: row.documentSource === 'UPLOAD' ? 'File' : 'Link',
              Aksi: (
                <span className="flex gap-3">
                  <DocumentLink id={row.id} />
                  {canEdit && (
                    <button onClick={() => setDeleting(row)} className="font-semibold text-red-600">
                      Hapus
                    </button>
                  )}
                </span>
              ),
            }))}
          />
        ) : (
          !error && <EmptyState text="Belum ada dokumen untuk kegiatan ini." />
        )}
      </ModulePage>
      {deleting && (
        <ActionModal
          title={`Hapus dokumen "${deleting.title}"?`}
          submitLabel="Hapus"
          onSubmit={async () => done(await deleteActivityDocument(deleting.id))}
          onClose={() => setDeleting(null)}
        />
      )}
    </>
  )
}
