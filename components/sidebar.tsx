'use client'

import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import {
  Building2,
  ClipboardCheck,
  FileText,
  Handshake,
  LayoutDashboard,
  LogOut,
  Menu,
  ScrollText,
  Users,
  X,
} from 'lucide-react'
import { signOut } from '@/app/actions/auth'
import { getPendingValidationCount } from '@/app/actions/validations'
import { Button } from '@/components/ui/button'
import { canValidateRole, roleLabel } from '@/lib/roles'

const ALL = [
  'SUPER_ADMIN',
  'PENGELOLA_LPPM',
  'PENGELOLA_FAKULTAS',
  'PENGELOLA_JURUSAN',
  'PENGELOLA_PRODI',
]

const links = [
  {
    href: '/',
    label: 'Ringkasan',
    icon: LayoutDashboard,
    roles: ALL,
  },
  {
    href: '/cooperations',
    label: 'Kerja sama',
    icon: FileText,
    roles: ALL,
  },
  {
    href: '/partners',
    label: 'Mitra & kontak',
    icon: Handshake,
    roles: ALL,
  },
  {
    href: '/validations',
    label: 'Validasi',
    icon: ClipboardCheck,
    roles: ['SUPER_ADMIN', 'PENGELOLA_LPPM'],
  },
  {
    href: '/organizational-units',
    label: 'Unit organisasi',
    icon: Building2,
    roles: ['SUPER_ADMIN'],
  },
  {
    href: '/users',
    label: 'Pengguna',
    icon: Users,
    roles: ['SUPER_ADMIN'],
  },
  {
    href: '/audit-logs',
    label: 'Audit log',
    icon: ScrollText,
    roles: ['SUPER_ADMIN'],
  },
]

export function Sidebar({
  user,
}: {
  user: { name: string; email: string; role: string; unitName: string | null }
}) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(0)
  const isActive = (href: string) =>
    href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`)
  const initials = user.name
    .split(' ')
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

  // Tutup laci setiap pindah halaman.
  useEffect(() => {
    setOpen(false)
  }, [pathname])

  // Badge jumlah dokumen menunggu validasi; disegarkan tiap pindah halaman.
  useEffect(() => {
    if (!canValidateRole(user.role)) return
    let active = true
    getPendingValidationCount()
      .then((count) => {
        if (active) setPending(count)
      })
      .catch(() => {
        if (active) setPending(0)
      })
    return () => {
      active = false
    }
  }, [pathname, user.role])
  return (
    <>
      {/* Bar atas: hanya di layar kecil */}
      <div className="fixed inset-x-0 top-0 z-20 flex h-14 items-center gap-2 border-b bg-card px-3 lg:hidden">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => setOpen(true)}
          aria-label="Buka menu"
        >
          <Menu />
        </Button>
        <Image
          src="/Logo_ITK_White_BG.jpg"
          alt="Logo Institut Teknologi Kalimantan"
          width={28}
          height={28}
          className="size-7 shrink-0 object-contain"
        />
        <p className="text-sm font-semibold tracking-wide text-foreground">SIMKERMA</p>
      </div>

      {open && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/40 lg:hidden"
          onClick={() => setOpen(false)}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[248px] flex-col border-r border-sidebar-border bg-sidebar transition-transform duration-200 lg:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <div className="flex h-16 items-center gap-3 border-b border-sidebar-border px-5">
          <Image
            src="/Logo_ITK_White_BG.jpg"
            alt="Logo Institut Teknologi Kalimantan"
            width={36}
            height={36}
            priority
            className="size-9 shrink-0 object-contain"
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold tracking-wide text-foreground">SIMKERMA</p>
            <p className="text-[11px] text-muted-foreground">Institut Teknologi Kalimantan</p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => setOpen(false)}
            aria-label="Tutup menu"
            className="lg:hidden"
          >
            <X />
          </Button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {links
            .filter((l) => l.roles.includes(user.role))
            .map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                aria-current={isActive(href) ? 'page' : undefined}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${isActive(href) ? 'bg-primary/10 font-medium text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}
              >
                <Icon size={18} />
                {label}
                {href === '/validations' && pending > 0 && (
                  <span className="ml-auto rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                    {pending}
                  </span>
                )}
              </Link>
            ))}
        </nav>

        <div className="border-t border-sidebar-border p-3">
          <Link
            href="/account"
            aria-current={isActive('/account') ? 'page' : undefined}
            className={`flex items-center gap-3 rounded-lg p-2 transition-colors ${isActive('/account') ? 'bg-primary/10' : 'hover:bg-muted'}`}
          >
            <div className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
              {initials}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-foreground">{user.name}</p>
              <p className="truncate text-xs text-muted-foreground">
                {roleLabel[user.role] ?? user.role}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {user.unitName ?? 'Tanpa unit'}
              </p>
            </div>
          </Link>
          <form
            action={signOut}
            className="mt-2"
          >
            <Button
              type="submit"
              variant="ghost"
              className="w-full justify-start text-muted-foreground"
            >
              <LogOut />
              Keluar
            </Button>
          </form>
        </div>
      </aside>
    </>
  )
}
