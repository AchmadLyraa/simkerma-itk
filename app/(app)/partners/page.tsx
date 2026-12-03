'use client'
import { useEffect, useState } from 'react'
import { Pencil, Plus, Search, Trash2 } from 'lucide-react'
import {
  ActionModal,
  DataTable,
  EmptyState,
  ModulePage,
  type FormField,
} from '@/components/module-page'
import { Button } from '@/components/ui/button'
import { inputClass } from '@/components/ui/field-styles'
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
import { cn } from '@/lib/utils'

type ModalState = {
  title: string
  fields: FormField[]
  initialValues?: Record<string, string>
  submitLabel?: string
  description?: string
  destructive?: boolean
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

const dangerClass = 'border-destructive/30 text-destructive hover:bg-destructive/10'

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
    cn(
      'rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
      selected
        ? 'bg-card text-foreground shadow-sm'
        : 'text-muted-foreground hover:text-foreground',
    )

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
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="inline-flex w-fit rounded-lg bg-muted p-1">
            <button
              type="button"
              className={tabClass(tab === 'active')}
              onClick={() => setTab('active')}
            >
              Aktif ({activeCount})
            </button>
            <button
              type="button"
              className={tabClass(tab === 'inactive')}
              onClick={() => setTab('inactive')}
            >
              Nonaktif ({inactiveCount})
            </button>
          </div>
          <div className="relative w-full sm:w-80">
            <Search
              className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              size={16}
            />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Cari mitra, kategori, atau unit pemilik"
              className={cn(inputClass, 'pl-9')}
            />
          </div>
        </div>

        {visible.length > 0 ? (
          <DataTable
            columns={['Mitra', 'Kategori', 'Unit pemilik', 'Kerja sama', 'Status', 'Kontak', 'Aksi']}
            rows={visible.map((row) => ({
              Mitra: (
                <div className="min-w-48">
                  <p className="font-medium text-foreground">{row.name}</p>
                  {row.address && (
                    <p className="max-w-xs text-xs text-muted-foreground">{row.address}</p>
                  )}
                  {row.website &&
                    (/^https?:\/\//i.test(row.website) ? (
                      <a
                        href={row.website}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-primary hover:underline"
                      >
                        {row.website}
                      </a>
                    ) : (
                      <p className="text-xs text-muted-foreground">{row.website}</p>
                    ))}
                </div>
              ),
              Kategori: row.category?.name ?? '-',
              'Unit pemilik': row.organizationalUnit?.name ?? '-',
              'Kerja sama': row._count?.cooperations ?? 0,
              Status: (
                <span
                  className={cn(
                    'inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ring-1',
                    row.isActive
                      ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                      : 'bg-muted text-muted-foreground ring-border',
                  )}
                >
                  {row.isActive ? 'Aktif' : 'Nonaktif'}
                </span>
              ),
              Kontak: (
                <div className="min-w-56 space-y-2">
                  {row.contacts.map((contact: any) => (
                    <div
                      key={contact.id}
                      className="flex items-start justify-between gap-2"
                    >
                      <span className="text-sm">
                        {contact.name}
                        {contact.position ? ` (${contact.position})` : ''}
                        {contact.isPrimary ? ' ★' : ''}
                        {contact.phone ? ` · ${contact.phone}` : ''}
                        {contact.email ? ` · ${contact.email}` : ''}
                      </span>
                      {row.canEdit && row.isActive && (
                        <span className="flex shrink-0 gap-1">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Ubah kontak ${contact.name}`}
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
                            <Pencil />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Hapus kontak ${contact.name}`}
                            className="text-destructive hover:bg-destructive/10"
                            onClick={() =>
                              setModal({
                                title: `Hapus kontak "${contact.name}"?`,
                                description: 'Kontak ini akan dihapus permanen.',
                                submitLabel: 'Hapus',
                                destructive: true,
                                fields: [],
                                submit: async () => done(await deletePartnerContact(contact.id)),
                              })
                            }
                          >
                            <Trash2 />
                          </Button>
                        </span>
                      )}
                    </div>
                  ))}
                  {row.contacts.length === 0 && (
                    <p className="text-xs text-muted-foreground">Belum ada kontak.</p>
                  )}
                  {row.canEdit && row.isActive && (
                    <Button
                      variant="outline"
                      size="xs"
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
                      <Plus />
                      Kontak
                    </Button>
                  )}
                </div>
              ),
              Aksi: row.canEdit ? (
                <div className="flex min-w-36 flex-wrap gap-2">
                  {row.isActive && (
                    <Button
                      variant="outline"
                      size="sm"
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
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setModal({
                        title: row.isActive
                          ? `Nonaktifkan mitra "${row.name}"?`
                          : `Aktifkan kembali mitra "${row.name}"?`,
                        description: row.isActive
                          ? 'Mitra nonaktif tidak bisa dipilih untuk kerja sama baru.'
                          : 'Mitra akan bisa dipilih lagi untuk kerja sama baru.',
                        submitLabel: row.isActive ? 'Nonaktifkan' : 'Aktifkan',
                        fields: [],
                        submit: async () => done(await setPartnerActive(row.id, !row.isActive)),
                      })
                    }
                  >
                    {row.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className={dangerClass}
                    onClick={() =>
                      setModal({
                        title: `Hapus permanen mitra "${row.name}"?`,
                        description: 'Tindakan ini tidak dapat dibatalkan.',
                        submitLabel: 'Hapus',
                        destructive: true,
                        fields: [],
                        submit: async () => done(await deletePartner(row.id)),
                      })
                    }
                  >
                    Hapus
                  </Button>
                </div>
              ) : (
                <span className="text-xs text-muted-foreground">Hanya lihat</span>
              ),
            }))}
          />
        ) : (
          !error && (
            <EmptyState
              text={tab === 'active' ? 'Belum ada mitra aktif.' : 'Tidak ada mitra nonaktif.'}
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
          description={modal.description}
          destructive={modal.destructive}
          onSubmit={modal.submit}
          onClose={() => setModal(null)}
        />
      )}
    </>
  )
}
