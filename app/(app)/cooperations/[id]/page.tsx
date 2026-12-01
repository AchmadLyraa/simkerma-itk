'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import {
  deleteCooperation,
  getCooperationById,
  getCooperationRegions,
  getTridharmaCategories,
  updateCooperation,
} from '@/app/actions/cooperations'
import { getScopedOrganizationalUnits } from '@/app/actions/organizational-units'
import {
  ActionModal,
  DataTable,
  EmptyState,
  ModulePage,
  type FormField,
} from '@/components/module-page'
import { DocumentLink } from '@/components/document-link'
import { ExpiryBadge } from '@/components/expiry-badge'
import { ValidationBadge } from '@/components/validation-badge'

const activityStatusLabel: Record<string, string> = {
  ONGOING: 'Berjalan',
  COMPLETED: 'Selesai',
  CANCELLED: 'Dibatalkan',
}

const formatDate = (value?: Date | string | null) =>
  value ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(new Date(value)) : '-'
const toInputDate = (value?: Date | string | null) =>
  value ? new Date(value).toISOString().slice(0, 10) : ''

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs text-slate-500">{label}</p>
      <p className="mt-1 text-sm font-medium">{children || '-'}</p>
    </div>
  )
}

export default function CooperationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const [row, setRow] = useState<any>(null)
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()
  const [modal, setModal] = useState<'edit' | 'delete' | null>(null)
  const [units, setUnits] = useState<any[]>([])
  const [regions, setRegions] = useState<any[]>([])
  const [tridharma, setTridharma] = useState<any[]>([])

  const load = (id: string) =>
    getCooperationById(id)
      .then((data) => {
        setRow(data)
        setError(null)
      })
      .catch(() => setError('Kerja sama tidak ditemukan.'))

  useEffect(() => {
    params.then(({ id }) => load(id))
    getScopedOrganizationalUnits().then(setUnits).catch(() => setUnits([]))
    getCooperationRegions().then(setRegions).catch(() => setRegions([]))
    getTridharmaCategories().then(setTridharma).catch(() => setTridharma([]))
  }, [params])

  const editFields: FormField[] = [
    { name: 'name', label: 'Judul kerja sama', required: true },
    {
      name: 'regionId',
      label: 'Wilayah (kosongkan jika tidak diubah)',
      options: regions.map((x) => ({ label: x.name, value: x.id })),
    },
    { name: 'startDate', label: 'Tanggal mulai', type: 'date' },
    { name: 'endDate', label: 'Tanggal berakhir', type: 'date' },
    { name: 'cpDiPks', label: 'Kontak di PKS' },
    { name: 'benefit', label: 'Manfaat', type: 'textarea' },
    { name: 'notes', label: 'Catatan', type: 'textarea' },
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

  const linkClass =
    'rounded-lg border border-[#087f72] px-4 py-2 text-sm font-semibold text-[#087f72] hover:bg-[#e8f6f4]'

  return (
    <>
      <ModulePage
        title={row?.name ?? 'Detail kerja sama'}
        description={
          row
            ? `Mitra ${row.partner?.name ?? '-'} · milik ${row.organizationalUnit?.name ?? '-'}`
            : 'Ringkasan, dokumen, dan kegiatan kerja sama.'
        }
      >
        <Link href="/cooperations" className="mb-4 inline-block text-sm font-semibold text-[#087f72]">
          ← Kembali ke daftar kerja sama
        </Link>
        {error && (
          <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        )}
        {row && (
          <>
            <div className="flex flex-wrap gap-2">
              <Link href={`/cooperations/${row.id}/documents`} className={linkClass}>
                {row.canEdit ? 'Kelola dokumen' : 'Lihat dokumen'}
              </Link>
              <Link href={`/cooperations/${row.id}/activities`} className={linkClass}>
                {row.canEdit ? 'Kelola kegiatan' : 'Lihat kegiatan'}
              </Link>
              {row.canEdit && (
                <>
                  <button
                    onClick={() => setModal('edit')}
                    className="rounded-lg border px-4 py-2 text-sm font-semibold"
                  >
                    Ubah
                  </button>
                  <button
                    onClick={() => setModal('delete')}
                    className="rounded-lg border border-red-300 px-4 py-2 text-sm font-semibold text-red-600"
                  >
                    Hapus kerja sama
                  </button>
                </>
              )}
              {!row.canEdit && (
                <span className="self-center text-xs text-slate-400">
                  Hanya lihat: kerja sama milik unit lain
                </span>
              )}
            </div>

            <div className="mt-6 rounded-xl border bg-white p-5">
              <p className="text-xs text-slate-500">Mitra</p>
              <p className="mt-1 text-lg font-bold">{row.partner?.name}</p>
              <p className="text-sm text-slate-500">{row.partner?.category?.name ?? '-'}</p>
              <div className="mt-4 grid gap-5 sm:grid-cols-3">
                <Info label="Alamat">{row.partner?.address}</Info>
                <Info label="Website">
                  {row.partner?.website && /^https?:\/\//i.test(row.partner.website) ? (
                    <a
                      href={row.partner.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#087f72]"
                    >
                      {row.partner.website}
                    </a>
                  ) : (
                    row.partner?.website
                  )}
                </Info>
                <Info label="Kontak mitra">
                  {row.partner?.contacts?.length
                    ? row.partner.contacts.map((c: any) => (
                        <span key={c.id} className="block">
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

            <div className="mt-4 grid gap-5 rounded-xl border bg-white p-5 sm:grid-cols-2">
              <Info label="Unit pemilik">{row.organizationalUnit?.name}</Info>
              <Info label="Diinput oleh">
                {row.createdBy?.name ? `${row.createdBy.name}, ${formatDate(row.createdAt)}` : null}
              </Info>
              <Info label="Wilayah">{row.region?.name}</Info>
              <Info label="Periode kerja sama">{`${formatDate(row.startDate)} – ${formatDate(row.endDate)}`}</Info>
              <Info label="Kontak di PKS">{row.cpDiPks}</Info>
              <Info label="Program studi terlibat">
                {row.studyPrograms.map((p: any) => p.organizationalUnit.name).join(', ')}
              </Info>
              <Info label="Kategori tridharma">
                {row.tridharmaCategories.map((t: any) => t.tridharmaCategory.name).join(', ')}
              </Info>
              <Info label="Manfaat">{row.benefit}</Info>
              <Info label="Catatan">{row.notes}</Info>
            </div>

            <h2 className="mb-3 mt-8 text-lg font-bold">Dokumen ({row.documents.length})</h2>
            {row.documents.length > 0 ? (
              <DataTable
                columns={['Dokumen', 'Induk', 'Masa berlaku', 'Validasi', 'Pengunggah', 'Link']}
                rows={row.documents.map((d: any) => ({
                  Dokumen: (
                    <div>
                      <p className="font-semibold">{d.title}</p>
                      <p className="text-xs text-slate-500">
                        {d.documentType}
                        {d.documentNumber ? ` · No. ${d.documentNumber}` : ''}
                      </p>
                    </div>
                  ),
                  Induk: d.parent ? `${d.parent.documentType}: ${d.parent.title}` : '-',
                  'Masa berlaku': (
                    <div className="space-y-1">
                      <p className="text-xs">
                        {formatDate(d.startDate)} – {formatDate(d.endDate)}
                      </p>
                      <ExpiryBadge endDate={d.endDate} superseded={!!d.supersededAt} />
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
                      <p className="text-xs text-slate-500">{formatDate(d.createdAt)}</p>
                    </div>
                  ),
                  Link: <DocumentLink id={d.id} />,
                }))}
              />
            ) : (
              <EmptyState text="Belum ada dokumen." />
            )}

            <h2 className="mb-3 mt-8 text-lg font-bold">Kegiatan ({row.activities.length})</h2>
            {row.activities.length > 0 ? (
              <DataTable
                columns={['Kegiatan', 'Unit pelaksana', 'Periode', 'Peserta', 'Dokumen', 'Status', 'Aksi']}
                rows={row.activities.map((a: any) => ({
                  Kegiatan: (
                    <div>
                      <p className="font-semibold">{a.activityName}</p>
                      <p className="text-xs text-slate-500">{a.activityType}</p>
                    </div>
                  ),
                  'Unit pelaksana': a.organizationalUnit?.name ?? '-',
                  Periode: `${formatDate(a.startDate)} – ${formatDate(a.endDate)}`,
                  Peserta: a._count.participants,
                  Dokumen: a._count.documents,
                  Status: activityStatusLabel[a.status] ?? a.status,
                  Aksi: (
                    <span className="flex gap-3">
                      <Link
                        className="font-semibold text-[#087f72]"
                        href={`/activities/${a.id}/participants`}
                      >
                        Peserta
                      </Link>
                      <Link
                        className="font-semibold text-[#087f72]"
                        href={`/activities/${a.id}/documents`}
                      >
                        Dokumen
                      </Link>
                    </span>
                  ),
                }))}
              />
            ) : (
              <EmptyState text="Belum ada kegiatan." />
            )}
          </>
        )}
        {!row && !error && <p className="text-sm text-slate-500">Memuat...</p>}
      </ModulePage>

      {modal === 'delete' && row && (
        <ActionModal
          title={`Hapus kerja sama "${row.name}"?`}
          submitLabel="Hapus"
          fields={[
            {
              name: 'info',
              label:
                'Dokumen, kegiatan, dan peserta kerja sama ini ikut terhapus. Tindakan ini tidak dapat dibatalkan.',
              disabled: true,
            },
          ]}
          onSubmit={async () => {
            const result = await deleteCooperation(row.id)
            if (result.ok) router.push('/cooperations')
            return result
          }}
          onClose={() => setModal(null)}
        />
      )}
      {modal === 'edit' && row && (
        <ActionModal
          title={`Ubah kerja sama: ${row.name}`}
          fields={editFields}
          initialValues={{
            name: row.name,
            regionId: row.regionId ?? '',
            startDate: toInputDate(row.startDate),
            endDate: toInputDate(row.endDate),
            cpDiPks: row.cpDiPks ?? '',
            benefit: row.benefit ?? '',
            notes: row.notes ?? '',
            studyProgramIds: row.studyPrograms.map((p: any) => p.organizationalUnitId).join(','),
            tridharmaCategoryIds: row.tridharmaCategories
              .map((t: any) => t.tridharmaCategoryId)
              .join(','),
          }}
          onSubmit={async (d) => {
            const r = await updateCooperation(row.id, {
              name: d.name,
              regionId: d.regionId || undefined,
              startDate: d.startDate ? new Date(d.startDate) : undefined,
              endDate: d.endDate ? new Date(d.endDate) : undefined,
              cpDiPks: d.cpDiPks,
              benefit: d.benefit,
              notes: d.notes,
              studyProgramIds: d.studyProgramIds ? d.studyProgramIds.split(',') : [],
              tridharmaCategoryIds: d.tridharmaCategoryIds
                ? d.tridharmaCategoryIds.split(',')
                : [],
            })
            await load(row.id)
            return r
          }}
          onClose={() => setModal(null)}
        />
      )}
    </>
  )
}
