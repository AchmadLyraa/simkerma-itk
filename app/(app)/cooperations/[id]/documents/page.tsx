'use client'
import { useEffect, useState } from 'react'
import { Info as InfoIcon } from 'lucide-react'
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
import { ExpiryBadge } from '@/components/expiry-badge'
import { ValidationBadge } from '@/components/validation-badge'
import {
  deleteCooperationDocument,
  listCooperationDocuments,
  updateCooperationDocument,
} from '@/app/actions/documents'
import { markDocumentNotRenewed, reopenDocument } from '@/app/actions/validations'
import { errorMessage } from '@/lib/error-message'
import { getCurrentUser } from '@/app/actions/auth'
import { getScopedOrganizationalUnits } from '@/app/actions/organizational-units'
import { canChooseOwnerUnit, unitTypeLabel } from '@/lib/roles'
import { isProposingUnit } from '@/lib/org-tree'

type Info = { name: string; partnerName: string; unitName: string }

const formatDate = (value?: Date | string | null) =>
  value ? new Date(value).toLocaleDateString('id-ID') : '-'
const toInputDate = (value?: Date | string | null) =>
  value ? new Date(value).toISOString().slice(0, 10) : ''

function buildFields(
  docs: any[],
  ownsCooperation: boolean,
  ownerUnits?: { label: string; value: string }[],
): FormField[] {
  return [
    { name: 'title', label: 'Judul dokumen', required: true },
    ...(ownerUnits
      ? [
          {
            name: 'ownerUnitId',
            label: 'Unit pengusul',
            options: ownerUnits,
            required: true,
            helpText: 'Unit yang mengusulkan dokumen ini.',
          },
        ]
      : []),
    {
      name: 'documentType',
      label: 'Tipe dokumen',
      options: ownsCooperation ? ['MOU', 'PKS', 'IA'] : ['PKS', 'IA'],
      helpText: ownsCooperation
        ? undefined
        : 'Kerja sama ini milik unit lain: Anda hanya dapat menambah PKS atau IA, dan wajib memilih dokumen induk.',
      required: true,
    },
    { name: 'documentNumber', label: 'Nomor dokumen' },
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
    { name: 'issueDate', label: 'Tanggal terbit', type: 'date' },
    { name: 'startDate', label: 'Tanggal mulai berlaku', type: 'date' },
    {
      name: 'endDate',
      label: 'Tanggal berakhir',
      type: 'date',
      helpText: 'Wajib untuk MOU dan PKS, dipakai untuk peringatan masa berlaku.',
    },
    {
      name: 'parentDocumentId',
      label: 'Dokumen induk (opsional)',
      helpText:
        'PKS mengacu ke MOU. IA mengacu ke MOU atau PKS. Boleh dari kerja sama lain milik mitra yang sama.',
      options: docs
        .filter((d) => d.documentType !== 'IA')
        .map((d) => ({ label: d.label, value: d.id })),
      showIf: (d) => d.documentType === 'PKS' || d.documentType === 'IA',
    },
    {
      name: 'renewsDocumentId',
      label: 'Memperpanjang dokumen (opsional)',
      helpText:
        'Pilih dokumen lama yang berjenis sama. Satu mitra hanya punya satu MOU, jadi MOU baru hanya dapat dibuat sebagai perpanjangan. Dokumen lama otomatis menjadi Diperpanjang setelah dokumen baru divalidasi LPPM.',
      options: docs
        .filter((d) => !d.supersededAt)
        .map((d) => ({ label: d.label, value: d.id })),
      showIf: (d) => !!d.documentType,
    },
  ]
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-4 flex items-start gap-2 rounded-lg border bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
      <InfoIcon
        size={16}
        className="mt-0.5 shrink-0"
      />
      <span>{children}</span>
    </p>
  )
}

export default function DocumentsPage({ params }: { params: Promise<{ id: string }> }) {
  const [rows, setRows] = useState<any[]>([])
  const [id, setId] = useState('')
  const [info, setInfo] = useState<Info | null>(null)
  const [canEdit, setCanEdit] = useState(false)
  const [owns, setOwns] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<any>(null)
  const [editing, setEditing] = useState<any>(null)
  const [closing, setClosing] = useState<any>(null)
  const [reopening, setReopening] = useState<any>(null)
  const [options, setOptions] = useState<any[]>([])
  const [ownerUnits, setOwnerUnits] = useState<{ label: string; value: string }[] | undefined>(
    undefined,
  )
  const [total, setTotal] = useState(0)
  const { page, pageSize, setPage, changePageSize } = usePagination()

  const load = (cooperationId: string) =>
    listCooperationDocuments(cooperationId, { page, pageSize })
      .then((data) => {
        setRows(data.documents)
        setOptions(data.options)
        setTotal(data.total)
        if (data.page !== page) setPage(data.page)
        setCanEdit(data.canEdit)
        setOwns(data.ownsCooperation)
        setInfo(data.cooperation)
        setError(null)
      })
      .catch((e) => {
        setRows([])
        setOptions([])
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
    getCurrentUser()
      .then(async (user) => {
        if (!user || !canChooseOwnerUnit(String(user.role))) return
        const units = await getScopedOrganizationalUnits()
        setOwnerUnits(
          units
            .filter((u) => isProposingUnit(u.type))
            .map((u) => ({
              label: `${u.name} (${unitTypeLabel[u.type] ?? u.type})`,
              value: u.id,
            })),
        )
      })
      .catch(() => setOwnerUnits(undefined))
  }, [])

  useEffect(() => {
    if (id) load(id)
  }, [id, page, pageSize])

  return (
    <>
      <ModulePage
        title="Dokumen kerja sama"
        description={
          info
            ? `${info.name} · mitra ${info.partnerName} · milik ${info.unitName}`
            : 'Dokumen final kerja sama: simpan sebagai link atau unggah file.'
        }
        backHref={id ? `/cooperations/${id}` : '/cooperations'}
        backLabel="Detail kerja sama"
        actionLabel="Tambah dokumen"
        error={error}
        fields={canEdit ? buildFields(options, owns, ownerUnits) : undefined}
        onSubmit={
          canEdit
            ? async (data, files) => {
                const form = new FormData()
                form.set('cooperationId', id)
                for (const [key, value] of Object.entries(data)) form.set(key, value)
                // Induk hanya berlaku untuk PKS dan IA. Nilai sisa dari tipe sebelumnya dibuang.
                if (data.documentType !== 'PKS' && data.documentType !== 'IA') {
                  form.delete('parentDocumentId')
                }
                if (data.documentSource === 'UPLOAD' && files.file) {
                  form.set('file', files.file)
                }
                const response = await fetch('/api/documents', {
                  method: 'POST',
                  body: form,
                })
                // Sesi berakhir: proxy mengalihkan ke /login sehingga balasannya bukan JSON.
                const result = await response.json().catch(() => ({
                  ok: false,
                  error: 'Sesi Anda berakhir. Silakan masuk kembali.',
                }))
                return done(result)
              }
            : undefined
        }
      >
        {!canEdit && info && <Notice>Hanya lihat: role Anda tidak dapat menambah dokumen.</Notice>}
        {canEdit && !owns && info && (
          <Notice>
            Kerja sama milik unit lain: Anda dapat menambah PKS atau IA, dan hanya dapat mengubah
            dokumen unit Anda.
          </Notice>
        )}
        {rows.length > 0 ? (
          <DataTable
            columns={['Dokumen', 'Induk', 'Masa berlaku', 'Validasi', 'Pengunggah', 'Aksi']}
            rows={rows.map((row) => ({
              Dokumen: (
                <div className="min-w-48">
                  <p className="font-medium text-foreground">{row.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {row.documentType}
                    {row.documentNumber ? ` · No. ${row.documentNumber}` : ''}
                    {` · ${row.documentSource === 'UPLOAD' ? 'File' : 'Link'}`}
                  </p>
                  <p className="text-xs text-muted-foreground">Unit: {row.ownerUnitName}</p>
                  {row.renews && (
                    <p className="text-xs text-muted-foreground">
                      Memperpanjang: {row.renews.documentType}, {row.renews.title}
                    </p>
                  )}
                </div>
              ),
              Induk: row.parent ? `${row.parent.documentType}: ${row.parent.title}` : '-',
              'Masa berlaku': (
                <div className="space-y-1">
                  <p className="whitespace-nowrap text-xs">
                    {formatDate(row.startDate)} – {formatDate(row.endDate)}
                  </p>
                  {row.issueDate && (
                    <p className="text-xs text-muted-foreground">
                      Terbit {formatDate(row.issueDate)}
                    </p>
                  )}
                  <ExpiryBadge
                    endDate={row.endDate}
                    superseded={!!row.supersededAt}
                    closed={!!row.closedAt}
                    validated={row.validationStatus === 'TERVALIDASI'}
                  />
                  {row.closedAt && row.closedNote && (
                    <p className="max-w-xs text-xs text-muted-foreground">
                      Selesai: {row.closedNote}
                    </p>
                  )}
                </div>
              ),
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
                  <p className="text-xs text-muted-foreground">{formatDate(row.createdAt)}</p>
                </div>
              ),
              Aksi: (
                <div className="flex flex-wrap gap-2">
                  <DocumentLink id={row.id} />
                  {row.canClose && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setClosing(row)}
                    >
                      Tandai selesai
                    </Button>
                  )}
                  {row.canReopen && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setReopening(row)}
                    >
                      Buka kembali
                    </Button>
                  )}
                  {row.canModify && (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setEditing(row)}
                      >
                        Ubah
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="border-destructive/30 text-destructive hover:bg-destructive/10"
                        onClick={() => setDeleting(row)}
                      >
                        Hapus
                      </Button>
                    </>
                  )}
                </div>
              ),
            }))}
          />
        ) : (
          !error && <EmptyState text="Belum ada dokumen untuk kerja sama ini." />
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

      {editing && (
        <ActionModal
          title={`Ubah dokumen: ${editing.title}`}
          fields={[
            {
              name: 'title',
              label: 'Judul dokumen',
              required: true,
              helpText:
                editing.validationStatus === 'DITOLAK'
                  ? 'Setelah disimpan, dokumen otomatis diajukan ulang ke LPPM.'
                  : undefined,
            },
            { name: 'documentNumber', label: 'Nomor dokumen' },
            { name: 'issueDate', label: 'Tanggal terbit', type: 'date' },
            { name: 'startDate', label: 'Tanggal mulai berlaku', type: 'date' },
            { name: 'endDate', label: 'Tanggal berakhir', type: 'date' },
          ]}
          initialValues={{
            title: editing.title,
            documentNumber: editing.documentNumber ?? '',
            issueDate: toInputDate(editing.issueDate),
            startDate: toInputDate(editing.startDate),
            endDate: toInputDate(editing.endDate),
          }}
          onSubmit={async (d) =>
            done(
              await updateCooperationDocument(editing.id, {
                title: d.title,
                documentNumber: d.documentNumber,
                issueDate: d.issueDate,
                startDate: d.startDate,
                endDate: d.endDate,
              }),
            )
          }
          onClose={() => setEditing(null)}
        />
      )}
      {closing && (
        <ActionModal
          title={`Tandai selesai: "${closing.title}"?`}
          description="Gunakan jika kerja sama tidak akan diperpanjang. Dokumen tetap tersimpan sebagai arsip, tapi tidak lagi dihitung kritis atau kedaluwarsa. Bisa dibuka kembali."
          submitLabel="Tandai selesai"
          fields={[
            {
              name: 'note',
              label: 'Catatan (wajib)',
              type: 'textarea',
              required: true,
              helpText: 'Mis. alasan kerja sama tidak dilanjutkan.',
            },
          ]}
          onSubmit={async (d) => done(await markDocumentNotRenewed(closing.id, d.note))}
          onClose={() => setClosing(null)}
        />
      )}
      {reopening && (
        <ActionModal
          title={`Buka kembali "${reopening.title}"?`}
          description="Dokumen kembali dipantau sesuai tanggal berakhirnya."
          submitLabel="Buka kembali"
          onSubmit={async () => done(await reopenDocument(reopening.id))}
          onClose={() => setReopening(null)}
        />
      )}
      {deleting && (
        <ActionModal
          title={`Hapus dokumen "${deleting.title}"?`}
          description="Dokumen akan dihapus permanen. Tindakan ini tidak dapat dibatalkan."
          submitLabel="Hapus"
          destructive
          onSubmit={async () => done(await deleteCooperationDocument(deleting.id))}
          onClose={() => setDeleting(null)}
        />
      )}
    </>
  )
}
