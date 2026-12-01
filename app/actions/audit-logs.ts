'use server'

import { prisma } from '@/lib/prisma'
import { isAdmin, requireScope } from '@/lib/rbac'

// Audit log hanya untuk Super Admin: isinya bisa memuat data peserta (NIM/NIP).
export async function getAuditLogs() {
  const scope = await requireScope()
  if (!isAdmin(String(scope.role))) throw new Error('FORBIDDEN')

  return prisma.auditLog.findMany({
    orderBy: { timestamp: 'desc' },
    take: 200,
    select: {
      id: true,
      timestamp: true,
      action: true,
      entityType: true,
      entityId: true,
      user: { select: { name: true, email: true } },
      oldValue: true,
      newValue: true,
    },
  })
}
