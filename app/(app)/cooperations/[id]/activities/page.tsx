'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { ActionModal, DataTable, EmptyState, ModulePage, type FormField } from '@/components/module-page'
import { Button, buttonVariants } from '@/components/ui/button'
import { Pagination, usePagination } from '@/components/pagination'
import {
  createActivity,
  getActivitiesByCooperation,
  getInvolvedUnitOptions,
  updateActivity,
} from '@/app/actions/activities'
import { errorMessage } from '@/lib/error-message'
import { getCurrentUser } from '@/app/actions/auth'
import { canInputRole } from '@/lib/roles'

type ActivityStatus = 'ONGOING' | 'COMPLETED' | 'CANCELLED'

const statusLabel: Record<string, string> = {
  ONGOING: 'Berjalan',
  COMPLETED: 'Selesai',
  CANCELLED: 'Dibatalkan',
}

const statusClass: Record<string, string> = {
  ONGOING: 'bg-blue-50 text-blue-700 ring-blue-200',
  COMPLETED: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  CANCELLED: 'bg-muted text-muted-foreground ring-border',
}

const formatDate = (value?: Date | string | null) =>
  value ? new Date(value).toLocaleDateString('id-ID') : '-'
const toInputDate = (value?: Date | string | null) =>
  value ? new Date(value).toISOString().slice(0, 10) : ''

export default function CooperationActivitiesPage({ params }: { params: Promise<{ id: string }> }) {
  const [rows, setRows] = useState<any[]>([])
  const [units, setUnits] = useState<{ id: string; name: string }[]>([])
  const [unitsLoaded, setUnitsLoaded] = useState(false)
  const [id, setId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<any>(null)
  const [role, setRole] = useState<string | null>(null)
  const canCreate = canInputRole(role)
  const [total, setTotal] = useState(0)
  const { page, pageSize, setPage, changePageSize } = usePagination()

  const load = (cooperationId: string) =>
    getActivitiesByCooperation(cooperationId, { page, pageSize })
      .then((data) => {
        setRows(data.rows)
        setTotal(data.total)
        if (data.page !== page) setPage(data.page)
        setError(null)
      })
      .catch((e) => {
        setRows([])
        setTotal(0)
        setError(errorMessage(e))
      })

  const done = async (result: unknown) => {
    await load(id)
    return result
  }

  useEffect(() => {
    if (id) load(id)
  }, [id, page, pageSize])

  useEffect(() => {
    params.then(({ id }) => setId(id))
    getCurrentUser()
      .then((user) => setRole(user ? String(user.role) : null))
      .catch(() => setRole(null))
  }, [params])

  // Unit kegiatan hanya program studi terlibat dalam kerja sama ini (yang ada di scope akun).
  useEffect(() => {
    if (!id) return
    let active = true
    getInvolvedUnitOptions(id)
      .then((data) => {
        if (!active) return
        setUnits(data)
        setUnitsLoaded(true)
      })
      .catch(() => {
        if (!active) return
        setUnits([])
        setUnitsLoaded(true)
      })
    return () => {
      active = false
    }
  }, [id])

  const baseFields: FormField[] = [
    { name: 'activityType', label: 'Jenis kegiatan (mis. Magang, MBKM, Penelitian)', required: true },
    { name: 'activityName', label: 'Nama kegiatan', required: true },
    { name: 'startDate', label: 'Tanggal mulai', type: 'date' },
    { name: 'endDate', label: 'Tanggal selesai', type: 'date' },
    { name: 'description', label: 'Deskripsi', type: 'textarea' },
  ]
  const createFields: FormField[] = [
    baseFields[0],
    baseFields[1],
    {
      name: 'organizationalUnitId',
      label: 'Program studi pelaksana',
      options: units.map((x) => ({ label: x.name, value: x.id })),
      required: true,
      helpText: 'Hanya program studi yang terlibat dalam kerja sama ini.',
    },
    ...baseFields.slice(2),
  ]
  const editFields: FormField[] = [
    ...baseFields,
    {
      name: 'status',
      label: 'Status',
      options: Object.entries(statusLabel).map(([value, label]) => ({ value, label })),
      required: true,
    },
  ]

  return (
    <>
      <ModulePage
        title="Kegiatan kerja sama"
        description="Catat realisasi kegiatan dari kerja sama terpilih."
        backHref={id ? `/cooperations/${id}` : '/cooperations'}
        backLabel="Detail kerja sama"
        error={error}
        fields={canCreate ? createFields : undefined}
        onSubmit={
          canCreate
            ? async (data) =>
                done(
                  await createActivity({
                    cooperationId: id,
                    activityType: data.activityType,
                    activityName: data.activityName,
                    organizationalUnitId: data.organizationalUnitId,
                    startDate: data.startDate ? new Date(data.startDate) : undefined,
                    endDate: data.endDate ? new Date(data.endDate) : undefined,
                    description: data.description || undefined,
                  }),
                )
            : undefined
        }
      >
        {canCreate && unitsLoaded && units.length === 0 && (
          <p className="mb-4 rounded-lg border bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
            Belum ada program studi terlibat yang dapat Anda pakai pada kerja sama ini. Kegiatan hanya
            dapat ditambahkan untuk program studi yang dicentang terlibat pada kerja sama.
          </p>
        )}
        {rows.length > 0 ? (
          <DataTable
            columns={['Kegiatan', 'Unit pelaksana', 'Periode', 'Peserta', 'Dokumen', 'Status', 'Aksi']}
            rows={rows.map((row) => ({
              Kegiatan: (
                <div className="min-w-48">
                  <p className="font-medium text-foreground">{row.activityName}</p>
                  <p className="text-xs text-muted-foreground">{row.activityType}</p>
                  {row.description && (
                    <p className="mt-1 max-w-xs text-xs text-muted-foreground">{row.description}</p>
                  )}
                </div>
              ),
              'Unit pelaksana': row.organizationalUnit?.name ?? '-',
              Periode: (
                <span className="whitespace-nowrap">
                  {formatDate(row.startDate)} – {formatDate(row.endDate)}
                </span>
              ),
              Peserta: (
                <Link
                  className="font-medium text-primary hover:underline"
                  href={`/activities/${row.id}/participants`}
                >
                  {row._count?.participants ?? 0}
                </Link>
              ),
              Dokumen: (
                <Link
                  className="font-medium text-primary hover:underline"
                  href={`/activities/${row.id}/documents`}
                >
                  {row._count?.documents ?? 0}
                </Link>
              ),
              Status: (
                <span
                  className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ring-1 ${statusClass[row.status] ?? 'bg-muted text-muted-foreground ring-border'}`}
                >
                  {statusLabel[row.status] ?? row.status}
                </span>
              ),
              Aksi: (
                <div className="flex flex-wrap gap-2">
                  <Link
                    className={buttonVariants({ variant: 'outline', size: 'sm' })}
                    href={`/activities/${row.id}/participants`}
                  >
                    Peserta
                  </Link>
                  <Link
                    className={buttonVariants({ variant: 'outline', size: 'sm' })}
                    href={`/activities/${row.id}/documents`}
                  >
                    Dokumen
                  </Link>
                  {row.canEdit && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setEditing(row)}
                    >
                      Ubah
                    </Button>
                  )}
                </div>
              ),
            }))}
          />
        ) : (
          !error && <EmptyState text="Belum ada kegiatan." />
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
          title={`Ubah kegiatan: ${editing.activityName}`}
          fields={editFields}
          initialValues={{
            activityType: editing.activityType,
            activityName: editing.activityName,
            startDate: toInputDate(editing.startDate),
            endDate: toInputDate(editing.endDate),
            description: editing.description ?? '',
            status: editing.status,
          }}
          onSubmit={async (d) =>
            done(
              await updateActivity(editing.id, {
                activityType: d.activityType,
                activityName: d.activityName,
                startDate: d.startDate ? new Date(d.startDate) : undefined,
                endDate: d.endDate ? new Date(d.endDate) : undefined,
                description: d.description,
                status: d.status as ActivityStatus,
              }),
            )
          }
          onClose={() => setEditing(null)}
        />
      )}
    </>
  )
}
