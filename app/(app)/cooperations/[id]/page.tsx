'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { FileText, ListChecks, Lock, Pencil, Trash2 } from 'lucide-react'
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
import { Button, buttonVariants } from '@/components/ui/button'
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

const cardClass = 'rounded-xl border bg-card p-5 shadow-sm'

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

  return (
    <>
      <ModulePage
        title={row?.name ?? 'Detail kerja sama'}
        description={
          row
            ? `Mitra ${row.partner?.name ?? '-'} · milik ${row.organizationalUnit?.name ?? '-'}`
            : 'Ringkasan, dokumen, dan kegiatan kerja sama.'
        }
        backHref="/cooperations"
        backLabel="Daftar kerja sama"
        headerActions={
          row && (
            <>
              <Link
                href={`/cooperations/${row.id}/documents`}
                className={buttonVariants({ variant: 'outline' })}
              >
                <FileText />
                {row.canAddDocument ? 'Kelola dokumen' : 'Lihat dokumen'}
              </Link>
              <Link
                href={`/cooperations/${row.id}/activities`}
                className={buttonVariants({ variant: 'outline' })}
              >
                <ListChecks />
                {row.canEdit ? 'Kelola kegiatan' : 'Lihat kegiatan'}
              </Link>
              {row.canEdit && (
                <>
                  <Button
                    variant="outline"
                    onClick={() => setModal('edit')}
                  >
                    <Pencil />
                    Ubah
                  </Button>
                  <Button
                    variant="outline"
                    className="border-destructive/30 text-destructive hover:bg-destructive/10"
                    onClick={() => setModal('delete')}
                  >
                    <Trash2 />
                    Hapus
                  </Button>
                </>
              )}
            </>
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
            {!row.canEdit && (
              <p className="mb-4 flex items-center gap-2 rounded-lg border bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
                <Lock size={14} />
                Hanya lihat: kerja sama milik unit lain.
              </p>
            )}

            <div className={cardClass}>
              <p className="text-xs text-muted-foreground">Mitra</p>
              <p className="mt-1 text-lg font-semibold text-foreground">{row.partner?.name}</p>
              <p className="text-sm text-muted-foreground">{row.partner?.category?.name ?? '-'}</p>
              <div className="mt-4 grid gap-5 border-t pt-4 sm:grid-cols-3">
                <Info label="Alamat">{row.partner?.address}</Info>
                <Info label="Website">
                  {row.partner?.website && /^https?:\/\//i.test(row.partner.website) ? (
                    <a
                      href={row.partner.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary hover:underline"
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

            <div className={`${cardClass} mt-4 grid gap-5 sm:grid-cols-2`}>
              <Info label="Unit pemilik">{row.organizationalUnit?.name}</Info>
              <Info label="Diinput oleh">
                {row.createdBy?.name ? `${row.createdBy.name}, ${formatDate(row.createdAt)}` : null}
              </Info>
              <Info label="Wilayah">{row.region?.name}</Info>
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

            <Section
              title="Dokumen"
              count={row.documents.length}
            >
              {row.documents.length > 0 ? (
                <DataTable
                  columns={['Dokumen', 'Induk', 'Masa berlaku', 'Validasi', 'Pengunggah', 'Link']}
                  rows={row.documents.map((d: any) => ({
                    Dokumen: (
                      <div className="min-w-48">
                        <p className="font-medium text-foreground">{d.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {d.documentType}
                          {d.documentNumber ? ` · No. ${d.documentNumber}` : ''}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Unit: {d.ownerUnit?.name ?? row.organizationalUnit?.name ?? '-'}
                        </p>
                      </div>
                    ),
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

            <Section
              title="Kegiatan"
              count={row.activities.length}
            >
              {row.activities.length > 0 ? (
                <DataTable
                  columns={['Kegiatan', 'Unit pelaksana', 'Periode', 'Peserta', 'Dokumen', 'Status', 'Aksi']}
                  rows={row.activities.map((a: any) => ({
                    Kegiatan: (
                      <div className="min-w-48">
                        <p className="font-medium text-foreground">{a.activityName}</p>
                        <p className="text-xs text-muted-foreground">{a.activityType}</p>
                      </div>
                    ),
                    'Unit pelaksana': a.organizationalUnit?.name ?? '-',
                    Periode: (
                      <span className="whitespace-nowrap">
                        {formatDate(a.startDate)} – {formatDate(a.endDate)}
                      </span>
                    ),
                    Peserta: (
                      <Link
                        className="font-medium text-primary hover:underline"
                        href={`/activities/${a.id}/participants`}
                      >
                        {a._count.participants}
                      </Link>
                    ),
                    Dokumen: (
                      <Link
                        className="font-medium text-primary hover:underline"
                        href={`/activities/${a.id}/documents`}
                      >
                        {a._count.documents}
                      </Link>
                    ),
                    Status: activityStatusLabel[a.status] ?? a.status,
                    Aksi: (
                      <div className="flex gap-2">
                        <Link
                          className={buttonVariants({ variant: 'outline', size: 'sm' })}
                          href={`/activities/${a.id}/participants`}
                        >
                          Peserta
                        </Link>
                        <Link
                          className={buttonVariants({ variant: 'outline', size: 'sm' })}
                          href={`/activities/${a.id}/documents`}
                        >
                          Dokumen
                        </Link>
                      </div>
                    ),
                  }))}
                />
              ) : (
                <EmptyState text="Belum ada kegiatan." />
              )}
            </Section>
          </>
        )}
        {!row && !error && <p className="text-sm text-muted-foreground">Memuat...</p>}
      </ModulePage>

      {modal === 'delete' && row && (
        <ActionModal
          title={`Hapus kerja sama "${row.name}"?`}
          description="Dokumen, kegiatan, dan peserta kerja sama ini ikut terhapus. Tindakan ini tidak dapat dibatalkan."
          submitLabel="Hapus"
          destructive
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
            startDate: row.startDate
              ? new Date(row.startDate).toISOString().slice(0, 10)
              : '',
            endDate: row.endDate
              ? new Date(row.endDate).toISOString().slice(0, 10)
              : '',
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
