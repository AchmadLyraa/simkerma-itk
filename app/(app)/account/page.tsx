'use client'
import { useEffect, useState } from 'react'
import { CheckCircle2 } from 'lucide-react'
import { changeOwnPassword, getCurrentUser } from '@/app/actions/auth'
import { ModulePage } from '@/components/module-page'
import { roleDescription, roleLabel } from '@/lib/roles'

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 break-words text-sm font-medium text-foreground">{children}</p>
    </div>
  )
}

export default function AccountPage() {
  const [user, setUser] = useState<{
    name: string
    email: string
    role: string
    unitName: string | null
  } | null>(null)
  const [done, setDone] = useState(false)

  useEffect(() => {
    getCurrentUser()
      .then(setUser)
      .catch(() => setUser(null))
  }, [])

  return (
    <ModulePage
      title="Akun saya"
      description="Informasi akun dan keamanan."
      actionLabel="Ganti password"
      fields={[
        { name: 'current', label: 'Password saat ini', type: 'password', required: true },
        {
          name: 'next',
          label: 'Password baru (minimal 8 karakter)',
          type: 'password',
          required: true,
        },
        { name: 'confirm', label: 'Ulangi password baru', type: 'password', required: true },
      ]}
      onSubmit={async (d) => {
        if (d.next !== d.confirm) return { ok: false, error: 'Konfirmasi password tidak sama' }
        const r = await changeOwnPassword(d.current, d.next)
        if (r.ok) setDone(true)
        return r
      }}
    >
      {done && (
        <p className="mb-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          <CheckCircle2 size={16} />
          Password berhasil diganti.
        </p>
      )}
      <div className="grid gap-5 rounded-xl border bg-card p-5 shadow-sm sm:grid-cols-2">
        <Info label="Nama">{user?.name ?? '-'}</Info>
        <Info label="Email">{user?.email ?? '-'}</Info>
        <Info label="Role">{user ? (roleLabel[user.role] ?? user.role) : '-'}</Info>
        <Info label="Unit">{user?.unitName ?? '-'}</Info>
        <div className="sm:col-span-2">
          <Info label="Hak akses">{user ? (roleDescription[user.role] ?? '-') : '-'}</Info>
        </div>
      </div>
    </ModulePage>
  )
}
