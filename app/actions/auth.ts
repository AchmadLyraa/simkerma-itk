'use server'

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { hashPassword, verifyPassword } from '@/lib/password'
import { writeAuditLog } from '@/lib/audit'
import { safe } from '@/lib/error-message'
import { createSessionToken, verifySessionToken, SESSION_COOKIE, SESSION_MAX_AGE } from '@/lib/session'

// Urutan prioritas jika satu user punya beberapa role.
const ROLE_PRIORITY = [
  'SUPER_ADMIN',
  'PENGELOLA_LPPM',
  'PENGELOLA_FAKULTAS',
  'PENGELOLA_JURUSAN',
  'PENGELOLA_PRODI',
] as const

export async function signIn(
  _prev: { error: string } | null,
  formData: FormData,
) {
  const email = String(formData.get('email') ?? '').trim().toLowerCase()
  const password = String(formData.get('password') ?? '')
  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      passwordHash: true,
      isActive: true,
      sessionVersion: true,
      roles: { select: { role: { select: { name: true } } } },
    },
  })
  const valid = user && user.isActive && (await verifyPassword(password, user.passwordHash))
  if (!user || !valid) return { error: 'Email atau kata sandi tidak valid.' }
  // Dicek setelah kata sandi benar supaya status role tidak bocor ke orang lain.
  const hasRole = user.roles.some((r) =>
    (ROLE_PRIORITY as readonly string[]).includes(r.role.name),
  )
  if (!hasRole) return { error: 'Akun ini belum memiliki role. Hubungi Super Admin.' }
  const cookieJar = await cookies()
  cookieJar.set(SESSION_COOKIE, await createSessionToken(user.id, user.sessionVersion), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_MAX_AGE,
  })
  redirect('/')
}

export async function getCurrentUser() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value
  const session = token ? await verifySessionToken(token) : null
  if (!session) return null
  const user = await prisma.user.findUnique({
    where: { id: session.sub },
    select: {
      id: true,
      name: true,
      email: true,
      isActive: true,
      sessionVersion: true,
      roles: { select: { role: { select: { name: true } } } },
      scopes: {
        select: {
          organizationalUnitId: true,
          organizationalUnit: { select: { name: true } },
        },
      },
    },
  })
  if (!user || !user.isActive) return null
  if (user.sessionVersion !== session.v) return null
  const names: string[] = user.roles.map((r) => r.role.name)
  const role = ROLE_PRIORITY.find((r) => names.includes(r))
  if (!role) return null
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role,
    organizationalUnitId: user.scopes[0]?.organizationalUnitId ?? null,
    unitName: user.scopes[0]?.organizationalUnit.name ?? null,
  }
}

export async function signOut() {
  const cookieJar = await cookies()
  cookieJar.delete(SESSION_COOKIE)
  redirect('/login')
}

export async function changeOwnPassword(currentPassword: string, newPassword: string) {
  return safe(async () => {
    const session = await getCurrentUser()
    if (!session) throw new Error('UNAUTHORIZED')
    if (!newPassword || newPassword.length < 8) throw new Error('Password baru minimal 8 karakter')
    if (newPassword === currentPassword) throw new Error('Password baru harus berbeda dari password saat ini')
    const user = await prisma.user.findUnique({ where: { id: session.id }, select: { passwordHash: true } })
    if (!user || !(await verifyPassword(currentPassword, user.passwordHash))) throw new Error('Password saat ini salah')
    const updated = await prisma.user.update({
      where: { id: session.id },
      data: { passwordHash: await hashPassword(newPassword), sessionVersion: { increment: 1 } },
      select: { sessionVersion: true },
    })
    // Sesi lain mati; sesi ini dibuatkan ulang supaya pengguna tidak ikut keluar.
    ;(await cookies()).set(SESSION_COOKIE, await createSessionToken(session.id, updated.sessionVersion), {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: SESSION_MAX_AGE,
    })
    // Password sengaja tidak masuk audit log.
    await writeAuditLog({ userId: session.id, action: 'user.change_password', entityType: 'User', entityId: session.id, newValue: { name: session.name } })
  })
}
