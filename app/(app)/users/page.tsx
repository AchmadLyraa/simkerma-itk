'use client'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  ActionModal,
  DataTable,
  EmptyState,
  ModulePage,
  type FormField,
} from '@/components/module-page'
import {
  createUser,
  deleteUser,
  getUsers,
  resetUserPassword,
  setUserActive,
  setUserRoleScope,
} from '@/app/actions/users'
import { getOrganizationalUnits } from '@/app/actions/organizational-units'
import { Pagination, usePagination } from '@/components/pagination'
import { errorMessage } from '@/lib/error-message'
import { roleLabel, unitTypeLabel } from '@/lib/roles'
import { cn } from '@/lib/utils'

type RoleName =
  | 'SUPER_ADMIN'
  | 'PENGELOLA_LPPM'
  | 'PENGELOLA_FAKULTAS'
  | 'PENGELOLA_JURUSAN'
  | 'PENGELOLA_PRODI'

type ModalState = {
  title: string
  fields: FormField[]
  initialValues?: Record<string, string>
  submitLabel?: string
  description?: string
  destructive?: boolean
  submit: (data: Record<string, string>) => Promise<unknown>
}

const roles: RoleName[] = [
  'SUPER_ADMIN',
  'PENGELOLA_LPPM',
  'PENGELOLA_FAKULTAS',
  'PENGELOLA_JURUSAN',
  'PENGELOLA_PRODI',
]

const roleOptions = roles.map((r) => ({ label: roleLabel[r], value: r }))

// Tipe unit yang sah untuk scope tiap role.
const unitTypeByRole: Record<RoleName, string> = {
  SUPER_ADMIN: 'INSTITUTION',
  PENGELOLA_LPPM: 'INSTITUTION',
  PENGELOLA_FAKULTAS: 'FACULTY',
  PENGELOLA_JURUSAN: 'DEPARTMENT',
  PENGELOLA_PRODI: 'STUDY_PROGRAM',
}

const dangerClass = 'border-destructive/30 text-destructive hover:bg-destructive/10'

export default function UsersPage() {
  const [rows, setRows] = useState<any[]>([])
  const [units, setUnits] = useState<any[]>([])
  const [error, setError] = useState<string | null>(null)
  const [modal, setModal] = useState<ModalState | null>(null)
  const [total, setTotal] = useState(0)
  const { page, pageSize, setPage, changePageSize } = usePagination()

  const load = () =>
    getUsers({ page, pageSize })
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
    await load()
    return result
  }

  useEffect(() => {
    load()
  }, [page, pageSize])

  useEffect(() => {
    getOrganizationalUnits()
      .then(setUnits)
      .catch(() => setUnits([]))
  }, [])

  const unitOptionsFor = (role?: string) => {
      const expected = role ? unitTypeByRole[role as RoleName] : undefined
      if (!expected) return []
      return units
        .filter((x) => x.type === expected)
        .map((x) => ({
          label: `${x.name} (${unitTypeLabel[x.type] ?? x.type})`,
          value: x.id,
        }))
    }

  return (
    <>
      <ModulePage
        title="Manajemen pengguna"
        description="Admin membuat pengguna, mengatur role, scope unit organisasi, dan status akun."
        actionLabel="Tambah pengguna"
        error={error}
        fields={[
          { name: 'name', label: 'Nama lengkap', required: true },
          { name: 'email', label: 'Email', type: 'email', required: true },
          {
            name: 'password',
            label: 'Password awal (minimal 8 karakter)',
            type: 'password',
            required: true,
          },
          { name: 'role', label: 'Role', options: roleOptions, required: true },
          {
            name: 'organizationalUnitId',
            label: 'Unit scope',
            getOptions: (d) => unitOptionsFor(d.role),
            helpText: 'Pilihan mengikuti role. Super Admin dan LPPM berada di tingkat Institut.',
            required: true,
          },
        ]}
        onSubmit={async (data) =>
          done(
            await createUser({
              name: data.name,
              email: data.email,
              password: data.password,
              role: data.role as RoleName,
              organizationalUnitId: data.organizationalUnitId,
            }),
          )
        }
      >
        {rows.length > 0 ? (
          <DataTable
            columns={['Pengguna', 'Status', 'Role', 'Scope', 'Aksi']}
            rows={rows.map((user) => ({
              Pengguna: (
                <div className="min-w-48">
                  <p className="font-medium text-foreground">{user.name}</p>
                  <p className="text-xs text-muted-foreground">{user.email}</p>
                </div>
              ),
              Status: (
                <span
                  className={cn(
                    'inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ring-1',
                    user.isActive
                      ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                      : 'bg-muted text-muted-foreground ring-border',
                  )}
                >
                  {user.isActive ? 'Aktif' : 'Nonaktif'}
                </span>
              ),
              Role:
                user.roles.map((x: any) => roleLabel[x.role.name] ?? x.role.name).join(', ') || '-',
              Scope:
                user.scopes
                  .map(
                    (x: any) =>
                      `${x.organizationalUnit.name} (${unitTypeLabel[x.organizationalUnit.type] ?? x.organizationalUnit.type})`,
                  )
                  .join(', ') || '-',
              Aksi: (
                <div className="flex min-w-56 flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setModal({
                        title: `Ubah role & scope: ${user.name}`,
                        fields: [
                          { name: 'role', label: 'Role', options: roleOptions, required: true },
                          {
                            name: 'organizationalUnitId',
                            label: 'Unit scope',
                            getOptions: (d) => unitOptionsFor(d.role),
                            required: true,
                          },
                        ],
                        initialValues: {
                          role: user.roles[0]?.role.name ?? '',
                          organizationalUnitId: user.scopes[0]?.organizationalUnitId ?? '',
                        },
                        submit: async (d) =>
                          done(
                            await setUserRoleScope({
                              userId: user.id,
                              role: d.role as RoleName,
                              organizationalUnitId: d.organizationalUnitId,
                            }),
                          ),
                      })
                    }
                  >
                    Role &amp; scope
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setModal({
                        title: `Reset password: ${user.name}`,
                        fields: [
                          {
                            name: 'password',
                            label: 'Password baru (minimal 8 karakter)',
                            type: 'password',
                            required: true,
                          },
                        ],
                        submit: async (d) => resetUserPassword(user.id, d.password),
                      })
                    }
                  >
                    Reset password
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setModal({
                        title: `${user.isActive ? 'Nonaktifkan' : 'Aktifkan'} ${user.name}?`,
                        description: user.isActive
                          ? 'Pengguna tidak bisa masuk selama akun nonaktif.'
                          : 'Pengguna bisa masuk kembali.',
                        submitLabel: user.isActive ? 'Nonaktifkan' : 'Aktifkan',
                        fields: [],
                        submit: async () => done(await setUserActive(user.id, !user.isActive)),
                      })
                    }
                  >
                    {user.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className={dangerClass}
                    onClick={() =>
                      setModal({
                        title: `Hapus permanen ${user.name}?`,
                        description: 'Tindakan ini tidak dapat dibatalkan.',
                        submitLabel: 'Hapus',
                        destructive: true,
                        fields: [],
                        submit: async () => done(await deleteUser(user.id)),
                      })
                    }
                  >
                    Hapus
                  </Button>
                </div>
              ),
            }))}
          />
        ) : (
          !error && <EmptyState text="Belum ada pengguna untuk dikelola." />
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
