'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { DataTable, EmptyState, ModulePage, type FormField } from '@/components/module-page'
import {
  createCooperation,
  getCooperationRegions,
  getCooperations,
  getTridharmaCategories,
} from '@/app/actions/cooperations'
import { getCurrentUser } from '@/app/actions/auth'
import { getPartners } from '@/app/actions/partners'
import { getScopedOrganizationalUnits } from '@/app/actions/organizational-units'
import { errorMessage } from '@/lib/error-message'
import { canInputRole } from '@/lib/roles'

const statusLabel: Record<string, string> = {
  APPROVED: 'Aktif',
}

const split = (value?: string) => (value ? value.split(',') : [])
const formatDate = (value?: Date | string | null) =>
  value ? new Date(value).toLocaleDateString('id-ID') : '-'

export default function CooperationsPage() {
  const [rows, setRows] = useState<any[]>([])
  const [partners, setPartners] = useState<any[]>([])
  const [units, setUnits] = useState<any[]>([])
  const [regions, setRegions] = useState<any[]>([])
  const [tridharma, setTridharma] = useState<any[]>([])
  const [role, setRole] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = () =>
    getCooperations()
      .then((data) => {
        setRows(data)
        setError(null)
      })
      .catch((e) => {
        setRows([])
        setError(errorMessage(e))
      })

  useEffect(() => {
    load()
    getCurrentUser()
      .then((user) => setRole(user ? String(user.role) : null))
      .catch(() => setRole(null))
    getPartners().then(setPartners).catch(() => setPartners([]))
    getScopedOrganizationalUnits().then(setUnits).catch(() => setUnits([]))
    getCooperationRegions().then(setRegions).catch(() => setRegions([]))
    getTridharmaCategories().then(setTridharma).catch(() => setTridharma([]))
  }, [])

  const canCreate = canInputRole(role)

  const fields: FormField[] = [
    { name: 'name', label: 'Nama kerja sama', required: true },
    {
      name: 'partnerId',
      label: 'Mitra',
      options: partners.map((x) => ({ label: x.name, value: x.id })),
      required: true,
    },
    ...(role === 'SUPER_ADMIN'
      ? [
          {
            name: 'organizationalUnitId',
            label: 'Unit pemilik',
            options: units.map((x) => ({ label: `${x.name} (${x.type})`, value: x.id })),
            required: true,
          },
        ]
      : []),
    {
      name: 'regionId',
      label: 'Wilayah',
      options: regions.map((x) => ({ label: x.name, value: x.id })),
    },
    { name: 'startDate', label: 'Tanggal mulai', type: 'date' },
    { name: 'endDate', label: 'Tanggal berakhir', type: 'date' },
    { name: 'cpDiPks', label: 'Kontak di PKS' },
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
    <ModulePage
      title="Kerja sama"
      description="Arsip kerja sama ITK: mitra, periode, prodi terlibat, tridharma, dan wilayah."
      error={error}
      fields={canCreate ? fields : undefined}
      onSubmit={
        canCreate
          ? async (data) => {
              const r = await createCooperation({
                name: data.name,
                partnerId: data.partnerId,
                organizationalUnitId: data.organizationalUnitId || undefined,
                regionId: data.regionId || undefined,
                startDate: data.startDate ? new Date(data.startDate) : undefined,
                endDate: data.endDate ? new Date(data.endDate) : undefined,
                cpDiPks: data.cpDiPks || undefined,
                studyProgramIds: split(data.studyProgramIds),
                tridharmaCategoryIds: split(data.tridharmaCategoryIds),
              })
              await load()
              return r
            }
          : undefined
      }
    >
      {rows.length > 0 ? (
        <DataTable
          columns={['Nama', 'Mitra', 'Periode', 'Status', 'Wilayah', 'Aksi']}
          rows={rows.map((row) => ({
            Nama: row.name,
            Mitra: row.partner?.name ?? '-',
            Periode: `${formatDate(row.startDate)} – ${formatDate(row.endDate)}`,
            Status: statusLabel[row.status] ?? row.status,
            Wilayah: row.region?.name ?? '-',
            Aksi: (
              <span className="flex gap-3">
                <Link
                  className="rounded-md border border-[#087f72] px-3 py-1 text-xs font-semibold text-[#087f72] hover:bg-[#e8f6f4]"
                  href={`/cooperations/${row.id}`}
                >
                  Detail
                </Link>
                <Link
                  className="rounded-md border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  href={`/cooperations/${row.id}/documents`}
                >
                  Dokumen
                </Link>
              </span>
            ),
          }))}
        />
      ) : (
        !error && <EmptyState text="Belum ada kerja sama." />
      )}
    </ModulePage>
  )
}
