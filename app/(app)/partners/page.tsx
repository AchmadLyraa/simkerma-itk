'use client'
import { useEffect, useState } from 'react'
import {
  ActionModal,
  DataTable,
  EmptyState,
  ModulePage,
  type FormField,
} from '@/components/module-page'
import {
  addPartner,
  deletePartner,
  getPartnerCategories,
  getPartners,
  setPartnerActive,
  updatePartner,
} from '@/app/actions/partners'
import {
  addPartnerContact,
  deletePartnerContact,
  updatePartnerContact,
} from '@/app/actions/partner-contacts'
import { errorMessage } from '@/lib/error-message'
import { getCurrentUser } from '@/app/actions/auth'
import { canInputRole } from '@/lib/roles'

type ModalState = {
  title: string
  fields: FormField[]
  initialValues?: Record<string, string>
  submitLabel?: string
  submit: (data: Record<string, string>) => Promise<unknown>
}

const contactFields: FormField[] = [
  { name: 'name', label: 'Nama kontak', required: true },
  { name: 'position', label: 'Jabatan' },
  { name: 'phone', label: 'Telepon' },
  { name: 'email', label: 'Email', type: 'email' },
  {
    name: 'isPrimary',
    label: 'Kontak utama',
    options: [
      { label: 'Ya', value: 'true' },
      { label: 'Tidak', value: 'false' },
    ],
  },
]

export default function PartnersPage() {
  const [rows, setRows] = useState<any[]>([])
  const [categories, setCategories] = useState<any[]>([])
  const [modal, setModal] = useState<ModalState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<'active' | 'inactive'>('active')
  const [role, setRole] = useState<string | null>(null)
  const canCreate = canInputRole(role)
  const [q, setQ] = useState('')

  const load = () =>
    getPartners(true)
      .then((data) => {
        setRows(data)
        setError(null)
      })
      .catch((e) => {
        setRows([])
        setError(errorMessage(e))
      })

  // Muat ulang daftar, lalu teruskan hasil action ke modal (modal yang menampilkan error).
  const done = async (result: unknown) => {
    await load()
    return result
  }

  useEffect(() => {
    load()
    getCurrentUser()
      .then((user) => setRole(user ? String(user.role) : null))
      .catch(() => setRole(null))
    getPartnerCategories()
      .then(setCategories)
      .catch(() => setCategories([]))
  }, [])

  const partnerFields: FormField[] = [
    { name: 'name', label: 'Nama mitra', required: true },
    {
      name: 'categoryId',
      label: 'Kategori mitra',
      options: categories.map((x) => ({ label: x.name, value: x.id })),
      required: true,
    },
    { name: 'address', label: 'Alamat' },
    { name: 'website', label: 'Website' },
  ]

  const activeCount = rows.filter((r) => r.isActive).length
  const inactiveCount = rows.length - activeCount
  const needle = q.trim().toLowerCase()
  const visible = rows.filter(
    (r) =>
      (tab === 'active' ? r.isActive : !r.isActive) &&
      (!needle ||
        r.name.toLowerCase().includes(needle) ||
        (r.category?.name ?? '').toLowerCase().includes(needle) ||
        (r.organizationalUnit?.name ?? '').toLowerCase().includes(needle)),
  )

  const tabClass = (selected: boolean) =>
    `rounded-lg px-4 py-2 text-sm font-semibold ${
      selected
        ? 'bg-[#087f72] text-white'
        : 'border border-slate-300 bg-white text-slate-700'
    }`

  return (
    <>
      <ModulePage
        title="Mitra & kontak"
        description="Daftar mitra seluruh unit. Ubah dan hapus hanya untuk mitra milik unit Anda."
        error={error}
        fields={canCreate ? partnerFields : undefined}
        onSubmit={
          canCreate
            ? async (data) =>
                done(
                  await addPartner({
                    name: data.name,
                    categoryId: data.categoryId,
                    address: data.address || undefined,
                    website: data.website || undefined,
                  }),
                )
            : undefined
        }
      >
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Cari mitra, kategori, atau unit pemilik"
          className="mb-4 h-9 w-full max-w-sm rounded-lg border border-slate-300 bg-white px-3 text-sm"
        />
        <div className="mb-4 flex gap-2">
          <button className={tabClass(tab === 'active')} onClick={() => setTab('active')}>
            Aktif ({activeCount})
          </button>
          <button className={tabClass(tab === 'inactive')} onClick={() => setTab('inactive')}>
            Nonaktif ({inactiveCount})
          </button>
        </div>

        {visible.length > 0 ? (
          <DataTable
          columns={['Mitra', 'Kategori', 'Unit pemilik', 'Kerja sama', 'Status', 'Aksi', 'Kontak']}
          rows={visible.map((row) => ({
            Mitra: (
              <div>
                <p className="font-semibold">{row.name}</p>
                {row.address && <p className="max-w-xs text-xs text-slate-500">{row.address}</p>}
                {row.website &&
                  (/^https?:\/\//i.test(row.website) ? (
                    <a
                      href={row.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-[#087f72]"
                    >
                      {row.website}
                    </a>
                  ) : (
                    <p className="text-xs text-slate-500">{row.website}</p>
                  ))}
              </div>
            ),
            Kategori: row.category?.name ?? '-',
            'Unit pemilik': row.organizationalUnit?.name ?? '-',
            'Kerja sama': row._count?.cooperations ?? 0,
              Status: row.isActive ? 'Aktif' : 'Nonaktif',
              Aksi: row.canEdit ? (
                <div className="flex flex-wrap gap-x-3 gap-y-1">
                  {row.isActive && (
                    <button
                      className="font-semibold text-[#087f72]"
                      onClick={() =>
                        setModal({
                          title: `Ubah mitra: ${row.name}`,
                          fields: partnerFields,
                          initialValues: {
                            name: row.name,
                            categoryId: row.categoryId,
                            address: row.address ?? '',
                            website: row.website ?? '',
                          },
                          submit: async (d) =>
                            done(
                              await updatePartner(row.id, {
                                name: d.name,
                                categoryId: d.categoryId,
                                address: d.address,
                                website: d.website,
                              }),
                            ),
                        })
                      }
                    >
                      Ubah
                    </button>
                  )}
                  <button
                    className="font-semibold text-amber-700"
                    onClick={() =>
                      setModal({
                        title: row.isActive
                          ? `Nonaktifkan mitra "${row.name}"?`
                          : `Aktifkan kembali mitra "${row.name}"?`,
                        submitLabel: row.isActive ? 'Nonaktifkan' : 'Aktifkan',
                        fields: [],
                        submit: async () =>
                          done(await setPartnerActive(row.id, !row.isActive)),
                      })
                    }
                  >
                    {row.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                  </button>
                  <button
                    className="font-semibold text-red-600"
                    onClick={() =>
                      setModal({
                        title: `Hapus permanen mitra "${row.name}"?`,
                        submitLabel: 'Hapus',
                        fields: [],
                        submit: async () => done(await deletePartner(row.id)),
                      })
                    }
                  >
                    Hapus
                  </button>
                </div>
              ) : (
                <span className="text-xs text-slate-400">Hanya lihat</span>
              ),
              Kontak: (
                <div className="space-y-1">
                  {row.contacts.map((contact: any) => (
                    <div key={contact.id} className="flex flex-wrap items-center gap-x-2">
                      <span>
                        {contact.name}
                        {contact.position ? ` (${contact.position})` : ''}
                        {contact.isPrimary ? ' ★' : ''}
                        {contact.phone ? ` · ${contact.phone}` : ''}
                        {contact.email ? ` · ${contact.email}` : ''}
                      </span>
                      {row.canEdit && row.isActive && (
                        <>
                          <button
                            className="text-xs font-semibold text-[#087f72]"
                            onClick={() =>
                              setModal({
                                title: `Ubah kontak: ${contact.name}`,
                                fields: contactFields,
                                initialValues: {
                                  name: contact.name,
                                  position: contact.position ?? '',
                                  phone: contact.phone ?? '',
                                  email: contact.email ?? '',
                                  isPrimary: String(contact.isPrimary),
                                },
                                submit: async (d) =>
                                  done(
                                    await updatePartnerContact(contact.id, {
                                      name: d.name,
                                      position: d.position,
                                      phone: d.phone,
                                      email: d.email,
                                      isPrimary: d.isPrimary === 'true',
                                    }),
                                  ),
                              })
                            }
                          >
                            Ubah
                          </button>
                          <button
                            className="text-xs font-semibold text-red-600"
                            onClick={() =>
                              setModal({
                                title: `Hapus kontak "${contact.name}"?`,
                                submitLabel: 'Hapus',
                                fields: [],
                                submit: async () =>
                                  done(await deletePartnerContact(contact.id)),
                              })
                            }
                          >
                            Hapus
                          </button>
                        </>
                      )}
                    </div>
                  ))}
                  {row.canEdit && row.isActive && (
                    <button
                      className="text-xs font-semibold text-[#087f72]"
                      onClick={() =>
                        setModal({
                          title: `Tambah kontak untuk ${row.name}`,
                          fields: contactFields,
                          submit: async (d) =>
                            done(
                              await addPartnerContact(row.id, {
                                name: d.name,
                                position: d.position || undefined,
                                phone: d.phone || undefined,
                                email: d.email || undefined,
                                isPrimary: d.isPrimary === 'true',
                              }),
                            ),
                        })
                      }
                    >
                      + Kontak
                    </button>
                  )}
                </div>
              ),
            }))}
          />
        ) : (
          !error && (
            <EmptyState
              text={
                tab === 'active'
                  ? 'Belum ada mitra aktif.'
                  : 'Tidak ada mitra nonaktif.'
              }
            />
          )
        )}
      </ModulePage>
      {modal && (
        <ActionModal
          title={modal.title}
          fields={modal.fields}
          initialValues={modal.initialValues}
          submitLabel={modal.submitLabel}
          onSubmit={modal.submit}
          onClose={() => setModal(null)}
        />
      )}
    </>
  )
}
