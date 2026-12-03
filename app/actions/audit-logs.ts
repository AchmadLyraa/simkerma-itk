'use server'

import { prisma } from '@/lib/prisma'
import { isAdmin, requireScope } from '@/lib/rbac'
import { resolvePage, type PaginationInput } from '@/lib/pagination'

// Audit log hanya untuk Super Admin: isinya bisa memuat data peserta (NIM/NIP).
export async function getAuditLogs(input: PaginationInput = {}) {
  const scope = await requireScope()
  if (!isAdmin(String(scope.role))) throw new Error('FORBIDDEN')

  const total = await prisma.auditLog.count()
  const { page, pageSize, skip, take } = resolvePage(input, total)

  const rows = await prisma.auditLog.findMany({
    orderBy: [{ timestamp: 'desc' }, { id: 'desc' }],
    skip,
    take,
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

  return { rows, total, page, pageSize }
}
