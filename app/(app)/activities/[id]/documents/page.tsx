'use client'
import { useEffect, useState } from 'react'
import {
  ActionModal,
  DataTable,
  EmptyState,
  ModulePage,
  type FormField,
} from '@/components/module-page'
import { Button } from '@/components/ui/button'
import { DocumentLink } from '@/components/document-link'
import { Pagination, usePagination } from '@/components/pagination'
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
  const [total, setTotal] = useState(0)
  const { page, pageSize, setPage, changePageSize } = usePagination()

  const load = (activityId: string) =>
    listActivityDocuments(activityId, { page, pageSize })
      .then((data) => {
        setRows(data.documents)
        setTotal(data.total)
        if (data.page !== page) setPage(data.page)
        setCanEdit(data.canEdit)
        setActivityName(data.activityName)
        setCooperationId(data.cooperationId)
        setError(null)
      })
      .catch((e) => {
        setRows([])
        setTotal(0)
        setCanEdit(false)
        setError(errorMessage(e))
      })

  const done = async (result: unknown) => {
    await load(id)
    return result
  }

  useEffect(() => {
    params.then(({ id }) => setId(id))
  }, [params])

  useEffect(() => {
    if (id) load(id)
  }, [id, page, pageSize])

  return (
    <>
      <ModulePage
        title="Dokumen kegiatan"
        description={
          activityName
            ? `Laporan dan bukti pelaksanaan: ${activityName}`
            : 'Laporan dan bukti pelaksanaan kegiatan.'
        }
        backHref={cooperationId ? `/cooperations/${cooperationId}/activities` : '/cooperations'}
        backLabel="Daftar kegiatan"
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
        {rows.length > 0 ? (
          <DataTable
            columns={['Judul', 'Jenis', 'Validasi', 'Pengunggah', 'Sumber', 'Aksi']}
            rows={rows.map((row) => ({
              Judul: <span className="font-medium text-foreground">{row.title}</span>,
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
                  <p className="text-xs text-muted-foreground">
                    {new Date(row.createdAt).toLocaleDateString('id-ID')}
                  </p>
                </div>
              ),
              Sumber: row.documentSource === 'UPLOAD' ? 'File' : 'Link',
              Aksi: (
                <div className="flex flex-wrap gap-2">
                  <DocumentLink id={row.id} />
                  {canEdit && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="border-destructive/30 text-destructive hover:bg-destructive/10"
                      onClick={() => setDeleting(row)}
                    >
                      Hapus
                    </Button>
                  )}
                </div>
              ),
            }))}
          />
        ) : (
          !error && <EmptyState text="Belum ada dokumen untuk kegiatan ini." />
        )}
        {total > 0 && (
          <Pagination
            page={page}
            pageSize={pageSize}
            total={total}
            onPageChange={setPage}
            onPageSizeChange={changePageSize}
          />
        )}
      </ModulePage>
      {deleting && (
        <ActionModal
          title={`Hapus dokumen "${deleting.title}"?`}
          description="Dokumen akan dihapus permanen. Tindakan ini tidak dapat dibatalkan."
          submitLabel="Hapus"
          destructive
          onSubmit={async () => done(await deleteActivityDocument(deleting.id))}
          onClose={() => setDeleting(null)}
        />
      )}
    </>
  )
}
