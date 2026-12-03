import { getAuditLogs } from '@/app/actions/audit-logs'
import { ModulePage, DataTable, EmptyState } from '@/components/module-page'
import { UrlPagination } from '@/components/pagination'

type AuditLog = Awaited<ReturnType<typeof getAuditLogs>>['rows'][number]

const summaryBySuffix: Record<string, string> = {
  create: 'Data dibuat',
  add: 'Data ditambahkan',
  update: 'Data diperbarui',
  delete: 'Data dihapus',
  remove: 'Data dihapus',
  deactivate: 'Data dinonaktifkan',
  activate: 'Data diaktifkan',
  reopen: 'Dikembalikan ke draft',
  set_role_scope: 'Role dan scope diubah',
  reset_password: 'Password direset',
  change_password: 'Password diganti',
  submit: 'Diajukan untuk approval',
  approve: 'Disetujui',
  reject: 'Ditolak',
  validate: 'Dokumen divalidasi',
  supersede: 'Ditandai diganti',
  unsupersede: 'Tanda diganti dibatalkan',
  renew: 'Dokumen diperpanjang',
  assign_scope: 'Scope diberikan',
  revoke_scope: 'Scope dicabut',
}

const actionLabel: Record<string, string> = {
  'cooperation.create': 'Tambah kerja sama',
  'cooperation.update': 'Ubah kerja sama',
  'cooperation.submit': 'Ajukan kerja sama',
  'cooperation.approve': 'Setujui kerja sama',
  'cooperation.reject': 'Tolak kerja sama',
  'partner.create': 'Tambah mitra',
  'partner.update': 'Ubah mitra',
  'partner.deactivate': 'Nonaktifkan mitra',
  'partner_contact.create': 'Tambah kontak mitra',
  'partner_contact.update': 'Ubah kontak mitra',
  'partner_contact.delete': 'Hapus kontak mitra',
  'activity.create': 'Tambah kegiatan',
  'activity.update': 'Ubah kegiatan',
  'participant.add': 'Tambah peserta',
  'participant.remove': 'Hapus peserta',
  'document.create': 'Tambah dokumen',
  'document.delete': 'Hapus dokumen',
  'activity_document.create': 'Tambah dokumen kegiatan',
  'activity_document.delete': 'Hapus dokumen kegiatan',
  'document.update': 'Ubah dokumen',
  'document.supersede': 'Tandai dokumen diganti',
  'document.unsupersede': 'Batalkan tanda diganti',
  'document.renew': 'Dokumen diperpanjang',
  'document.validate': 'Validasi dokumen',
  'document.reject': 'Tolak dokumen',
  'activity_document.validate': 'Validasi dokumen kegiatan',
  'activity_document.reject': 'Tolak dokumen kegiatan',
  'org_unit.create': 'Tambah unit organisasi',
  'org_unit.update': 'Ubah unit organisasi',
  'org_unit.delete': 'Hapus unit organisasi',
  'user.assign_scope': 'Beri scope pengguna',
  'user.revoke_scope': 'Cabut scope pengguna',
  'user.create': 'Tambah pengguna',
  'user.activate': 'Aktifkan pengguna',
  'user.deactivate': 'Nonaktifkan pengguna',
  'user.reset_password': 'Reset password pengguna',
  'cooperation.reopen': 'Kembalikan kerja sama ke draft',
  'user.set_role_scope': 'Ubah role & scope pengguna',
  'user.change_password': 'Ganti password sendiri',
  'cooperation.delete': 'Hapus kerja sama',
  'partner.activate': 'Aktifkan mitra',
  'partner.delete': 'Hapus mitra',
  'user.delete': 'Hapus pengguna',
}

const entityLabel: Record<string, string> = {
  Cooperation: 'Kerja sama',
  CooperationDocument: 'Dokumen kerja sama',
  ActivityDocument: 'Dokumen kegiatan',
  CooperationActivity: 'Kegiatan',
  ActivityParticipant: 'Peserta',
  Partner: 'Mitra',
  PartnerContact: 'Kontak mitra',
  OrganizationalUnit: 'Unit organisasi',
  User: 'Pengguna',
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

// Nama objek dibaca dari isi log; jika tidak ada, tampilkan 8 karakter pertama id.
function objectName(log: AuditLog) {
  const data = { ...asRecord(log.oldValue), ...asRecord(log.newValue) }
  for (const key of ['title', 'name', 'activityName', 'email']) {
    const value = data[key]
    if (typeof value === 'string' && value) return value
  }
  return log.entityId.slice(0, 8)
}

function logNote(log: AuditLog) {
  const note = asRecord(log.newValue).note
  return typeof note === 'string' && note ? note : null
}

export default async function AuditLogsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; pageSize?: string }>
}) {
  const params = await searchParams
  const { rows: logs, total, page, pageSize } = await getAuditLogs(params)
  const rows = logs.map((log: AuditLog) => ({
    Waktu: (
      <span className="whitespace-nowrap">
        {new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(
          log.timestamp,
        )}
      </span>
    ),
    Aktor: log.user.name || log.user.email,
    Entitas: (
      <div className="min-w-40">
        <p className="text-xs text-muted-foreground">
          {entityLabel[log.entityType] ?? log.entityType}
        </p>
        <p className="font-medium text-foreground">{objectName(log)}</p>
      </div>
    ),
    Aksi: (
      <span className="inline-flex whitespace-nowrap rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-foreground ring-1 ring-border">
        {actionLabel[log.action] ?? log.action}
      </span>
    ),
    Ringkasan: (() => {
      const base = summaryBySuffix[log.action.split('.').pop() ?? ''] ?? log.action
      const note = logNote(log)
      return note ? `${base}: ${note}` : base
    })(),
  }))

  return (
    <ModulePage
      title="Audit log"
      description="Histori perubahan seluruh sistem (hanya lihat)."
    >
      {total > 0 ? (
        <>
          <DataTable
            columns={['Waktu', 'Aktor', 'Entitas', 'Aksi', 'Ringkasan']}
            rows={rows}
          />
          <UrlPagination
            page={page}
            pageSize={pageSize}
            total={total}
          />
        </>
      ) : (
        <EmptyState text="Belum ada histori perubahan." />
      )}
    </ModulePage>
  )
}
