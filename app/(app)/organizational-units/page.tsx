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
  createOrganizationalUnit,
  deleteOrganizationalUnit,
  getOrganizationalUnits,
  getOrganizationalUnitsPage,
  updateOrganizationalUnit,
} from '@/app/actions/organizational-units'
import { Pagination, usePagination } from '@/components/pagination'
import { errorMessage } from '@/lib/error-message'
import { unitTypeLabel } from '@/lib/roles'

type UnitType = 'INSTITUTION' | 'FACULTY' | 'DEPARTMENT' | 'STUDY_PROGRAM'

type ModalState = {
  title: string
  fields: FormField[]
  initialValues?: Record<string, string>
  submitLabel?: string
  description?: string
  destructive?: boolean
  submit: (data: Record<string, string>) => Promise<unknown>
}

const types: UnitType[] = ['INSTITUTION', 'FACULTY', 'DEPARTMENT', 'STUDY_PROGRAM']

const parentTypeOf: Record<string, string | null> = {
  INSTITUTION: null,
  FACULTY: 'INSTITUTION',
  DEPARTMENT: 'FACULTY',
  STUDY_PROGRAM: 'DEPARTMENT',
}

export default function OrganizationalUnitsPage() {
  const [rows, setRows] = useState<any[]>([])
  const [allUnits, setAllUnits] = useState<any[]>([])
  const [modal, setModal] = useState<ModalState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [total, setTotal] = useState(0)
  const { page, pageSize, setPage, changePageSize } = usePagination()

  // rows = isi tabel (satu halaman); allUnits = daftar lengkap untuk opsi parent.
  const load = () =>
    Promise.all([getOrganizationalUnitsPage({ page, pageSize }), getOrganizationalUnits()])
      .then(([pageData, all]) => {
        setRows(pageData.rows)
        setTotal(pageData.total)
        setAllUnits(all)
        if (pageData.page !== page) setPage(pageData.page)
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

  const parentOptions = (type?: string, excludeId?: string) => {
    if (!type) return [{ label: 'Pilih tipe unit dulu', value: '' }]
    const expected = parentTypeOf[type]
    if (!expected) return [{ label: 'Tanpa parent (institusi)', value: '' }]
    return allUnits
      .filter((x) => x.type === expected && x.id !== excludeId)
      .map((x) => ({ label: x.name, value: x.id }))
  }

  const unitFields = (excludeId?: string): FormField[] => [
    { name: 'name', label: 'Nama unit', required: true },
    { name: 'type', label: 'Tipe unit', options: types, required: true },
    {
      name: 'parentId',
      label: 'Parent unit',
      getOptions: (d) => parentOptions(d.type, excludeId),
    },
  ]

  return (
    <>
      <ModulePage
        title="Unit organisasi"
        description="Admin mengelola struktur organisasi."
        error={error}
        fields={unitFields()}
        onSubmit={async (data) =>
          done(
            await createOrganizationalUnit({
              name: data.name,
              type: data.type as UnitType,
              parentId: data.parentId || undefined,
            }),
          )
        }
      >
        {rows.length > 0 ? (
          <DataTable
            columns={['Nama unit', 'Tipe', 'Parent', 'Pemakaian', 'Aksi']}
            rows={rows.map((row) => ({
              'Nama unit': <span className="font-medium text-foreground">{row.name}</span>,
              Tipe: unitTypeLabel[row.type] ?? row.type,
              Parent: row.parent?.name ?? '-',
              Pemakaian: (
                <span className="text-xs text-muted-foreground">
                  {row._count.cooperations} kerja sama, {row._count.partners} mitra,{' '}
                  {row._count.userScopes} pengguna, {row._count.children} unit anak
                </span>
              ),
              Aksi: (
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setModal({
                        title: `Ubah unit: ${row.name}`,
                        fields: unitFields(row.id),
                        initialValues: {
                          name: row.name,
                          type: row.type,
                          parentId: row.parentId ?? '',
                        },
                        submit: async (d) =>
                          done(
                            await updateOrganizationalUnit(row.id, {
                              name: d.name,
                              type: d.type as UnitType,
                              parentId: d.parentId || null,
                            }),
                          ),
                      })
                    }
                  >
                    Ubah
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="border-destructive/30 text-destructive hover:bg-destructive/10"
                    onClick={() =>
                      setModal({
                        title: `Hapus unit "${row.name}"?`,
                        description: 'Unit dihapus permanen. Tindakan ini tidak dapat dibatalkan.',
                        submitLabel: 'Hapus',
                        destructive: true,
                        fields: [],
                        submit: async () => done(await deleteOrganizationalUnit(row.id)),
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
          !error && <EmptyState text="Belum ada unit organisasi." />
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
