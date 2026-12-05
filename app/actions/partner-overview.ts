'use server'

import { prisma } from '@/lib/prisma'
import { requireScope } from '@/lib/rbac'
import { resolvePage, type PaginationInput } from '@/lib/pagination'
import {
  PARTNER_EXPIRY_FILTERS,
  summarizePartnerDocuments,
  type PartnerOverviewFilters,
} from '@/lib/document-rules'

type PartnerWhere = NonNullable<Parameters<typeof prisma.partner.findMany>[0]>['where']

// Baca terbuka: semua role yang login melihat semua mitra. Satu baris = satu mitra.
export async function getPartnerOverview(
  filters: PartnerOverviewFilters = {},
  pagination: PaginationInput = {},
) {
  await requireScope()

  const where: NonNullable<PartnerWhere> = { isActive: true }
  const q = filters.q?.trim()
  if (q) where.name = { contains: q, mode: 'insensitive' }
  if (filters.categoryId) where.categoryId = filters.categoryId
  if (filters.unitId) where.organizationalUnitId = filters.unitId

  const partners = await prisma.partner.findMany({
    where,
    select: {
      id: true,
      name: true,
      category: { select: { name: true } },
      organizationalUnit: { select: { name: true } },
      cooperations: {
        select: {
          documents: {
            select: {
              documentType: true,
              validationStatus: true,
              endDate: true,
              supersededAt: true,
            },
          },
        },
      },
    },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  })

  const now = new Date()
  const all = partners.map((partner) => {
    const summary = summarizePartnerDocuments(
      partner.cooperations.flatMap((c) => c.documents),
      now,
    )
    return {
      id: partner.id,
      name: partner.name,
      categoryName: partner.category.name,
      unitName: partner.organizationalUnit.name,
      cooperationCount: partner.cooperations.length,
      ...summary,
    }
  })

  const expiry = PARTNER_EXPIRY_FILTERS.find((value) => value === filters.expiry)
  const filtered = expiry
    ? all.filter((row) =>
        expiry === 'TANPA_MOU' ? row.mouStatus === null : row.mouStatus === expiry,
      )
    : all

  const total = filtered.length
  const { page, pageSize, skip, take } = resolvePage(pagination, total)
  return { rows: filtered.slice(skip, skip + take), total, page, pageSize }
}
