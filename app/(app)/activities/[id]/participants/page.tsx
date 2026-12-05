'use client'
import { useEffect, useState } from 'react'
import {
  ActionModal,
  DataTable,
  EmptyState,
  ModulePage,
} from '@/components/module-page'
import { Button } from '@/components/ui/button'
import { Pagination, usePagination } from '@/components/pagination'
import {
  addParticipant,
  getActivityInfo,
  getActivityParticipants,
  getInvolvedUnitOptions,
  removeParticipant,
} from '@/app/actions/activities'
import { errorMessage } from '@/lib/error-message'
import { getCurrentUser } from '@/app/actions/auth'
import { canInputRole } from '@/lib/roles'

export default function ParticipantsPage({ params }: { params: Promise<{ id: string }> }) {
  const [rows, setRows] = useState<any[]>([])
  const [units, setUnits] = useState<any[]>([])
  const [id, setId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [role, setRole] = useState<string | null>(null)
  const [removing, setRemoving] = useState<any>(null)
  const canCreate = canInputRole(role)
  const [info, setInfo] = useState<Awaited<ReturnType<typeof getActivityInfo>> | null>(null)
  const [total, setTotal] = useState(0)
  const { page, pageSize, setPage, changePageSize } = usePagination()

  const load = (activityId: string) =>
    getActivityParticipants(activityId, { page, pageSize })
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

  useEffect(() => {
    if (id) load(id)
  }, [id, page, pageSize])

  useEffect(() => {
    params.then(({ id }) => {
      setId(id)
      getActivityInfo(id)
        .then((data) => {
          setInfo(data)
          // Unit peserta hanya program studi terlibat dalam kerja sama (yang ada di scope akun).
          return getInvolvedUnitOptions(data.cooperation.id).then(setUnits)
        })
        .catch(() => {
          setInfo(null)
          setUnits([])
        })
    })
    getCurrentUser()
      .then((user) => setRole(user ? String(user.role) : null))
      .catch(() => setRole(null))
  }, [params])

  return (
    <>
      <ModulePage
        title={info ? `Peserta: ${info.activityName}` : 'Peserta kegiatan'}
        description={
          info
            ? `${info.activityType} · unit ${info.organizationalUnit.name} · kerja sama ${info.cooperation.name}`
            : 'Daftar peserta dan unit organisasi asalnya.'
        }
        backHref={info ? `/cooperations/${info.cooperation.id}/activities` : '/cooperations'}
        backLabel="Daftar kegiatan"
        actionLabel="Tambah peserta"
        error={error}
        fields={
          canCreate
            ? [
                { name: 'name', label: 'Nama peserta', required: true },
                { name: 'identityNumber', label: 'Nomor identitas', required: true },
                {
                  name: 'identityType',
                  label: 'Tipe identitas',
                  options: ['NIM', 'NIP', 'NIPH'],
                  required: true,
                },
                {
                  name: 'organizationalUnitId',
                  label: 'Program studi asal',
                  options: units.map((x) => ({
                    label: x.name,
                    value: x.id,
                  })),
                  required: true,
                  helpText: 'Hanya program studi yang terlibat dalam kerja sama ini.',
                },
              ]
            : undefined
        }
        onSubmit={
          canCreate
            ? async (data) => {
                const r = await addParticipant({
                  activityId: id,
                  name: data.name,
                  identityNumber: data.identityNumber,
                  identityType: data.identityType as 'NIM' | 'NIP' | 'NIPH',
                  organizationalUnitId: data.organizationalUnitId,
                })
                await load(id)
                return r
              }
            : undefined
        }
      >
        {rows.length > 0 ? (
          <DataTable
            columns={['Nama', 'Identitas', 'Unit organisasi', 'Aksi']}
            rows={rows.map((row) => ({
              Nama: <span className="font-medium text-foreground">{row.name}</span>,
              Identitas: `${row.identityType}: ${row.identityNumber}`,
              'Unit organisasi': row.organizationalUnit?.name ?? '-',
              Aksi: row.canEdit ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="border-destructive/30 text-destructive hover:bg-destructive/10"
                  onClick={() => setRemoving(row)}
                >
                  Hapus
                </Button>
              ) : (
                <span className="text-xs text-muted-foreground">Hanya lihat</span>
              ),
            }))}
          />
        ) : (
          !error && <EmptyState text="Belum ada peserta kegiatan." />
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
      {removing && (
        <ActionModal
          title={`Hapus peserta "${removing.name}"?`}
          description="Peserta dihapus dari kegiatan ini. Tindakan ini tidak dapat dibatalkan."
          submitLabel="Hapus"
          destructive
          onSubmit={async () => {
            const r = await removeParticipant(removing.id)
            await load(id)
            return r
          }}
          onClose={() => setRemoving(null)}
        />
      )}
    </>
  )
}
