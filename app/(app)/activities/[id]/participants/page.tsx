'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { DataTable, EmptyState, ModulePage } from '@/components/module-page'
import {
  addParticipant,
  getActivityInfo,
  getActivityParticipants,
  removeParticipant,
} from '@/app/actions/activities'
import { getScopedOrganizationalUnits } from '@/app/actions/organizational-units'
import { errorMessage } from '@/lib/error-message'
import { getCurrentUser } from '@/app/actions/auth'
import { canInputRole } from '@/lib/roles'

export default function ParticipantsPage({ params }: { params: Promise<{ id: string }> }) {
  const [rows, setRows] = useState<any[]>([])
  const [units, setUnits] = useState<any[]>([])
  const [id, setId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [role, setRole] = useState<string | null>(null)
  const canCreate = canInputRole(role)
  const [info, setInfo] = useState<Awaited<ReturnType<typeof getActivityInfo>> | null>(null)

  const load = (activityId: string) =>
    getActivityParticipants(activityId)
      .then((data) => { setRows(data); setError(null) })
      .catch((e) => { setRows([]); setError(errorMessage(e)) })

  useEffect(() => {
    params.then(({ id }) => {
      setId(id)
      load(id)
      getActivityInfo(id).then(setInfo).catch(() => setInfo(null))
    })
    getCurrentUser()
      .then((user) => setRole(user ? String(user.role) : null))
      .catch(() => setRole(null))
    getScopedOrganizationalUnits().then(setUnits).catch(() => setUnits([]))
  }, [params])

  async function remove(participantId: string) {
    const err = errorMessage(await removeParticipant(participantId))
    if (err) setError(err)
    else await load(id)
  }


  return (
    <ModulePage
      title={info ? `Peserta: ${info.activityName}` : 'Peserta kegiatan'}
      description={
        info
          ? `${info.activityType} · unit ${info.organizationalUnit.name} · kerja sama ${info.cooperation.name}`
          : 'Daftar peserta dan unit organisasi asalnya.'
      }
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
                label: 'Unit organisasi',
                options: units.map((x) => ({
                  label: `${x.name} (${x.type})`,
                  value: x.id,
                })),
                required: true,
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
      {info && (
        <Link
          href={`/cooperations/${info.cooperation.id}/activities`}
          className="mb-4 inline-block text-sm font-semibold text-[#087f72]"
        >
          ← Kembali ke daftar kegiatan
        </Link>
      )}

      {rows.length > 0 ? (
        <DataTable
          columns={['Nama', 'Identitas', 'Unit organisasi', 'Aksi']}
          rows={rows.map((row) => ({
            Nama: row.name,
            Identitas: `${row.identityType}: ${row.identityNumber}`,
            'Unit organisasi': row.organizationalUnit?.name ?? '-',
            Aksi: row.canEdit ? (
              <button
                onClick={() => remove(row.id)}
                className="font-semibold text-red-600"
              >
                Hapus
              </button>
            ) : (
              <span className="text-xs text-slate-400">Hanya lihat</span>
            ),
          }))}
        />
      ) : (
        !error && <EmptyState text="Belum ada peserta kegiatan." />
      )}
    </ModulePage>
  )
}
