import { prisma } from '@/lib/prisma'
import {
  PARTNER_EXPIRY_FILTERS,
  summarizePartnerDocuments,
  type PartnerOverviewFilters,
} from '@/lib/document-rules'

type PartnerWhere = NonNullable<Parameters<typeof prisma.partner.findMany>[0]>['where']

// Semua mitra aktif yang cocok dengan filter (tanpa paginasi), satu baris per mitra.
export async function listPartnerOverview(filters: PartnerOverviewFilters = {}) {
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
              closedAt: true,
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
  if (!expiry) return all
  return all.filter((row) => {
    if (expiry === 'SELESAI') return row.mouClosed
    if (expiry === 'TANPA_MOU') return row.mouStatus === null && !row.mouClosed
    return row.mouStatus === expiry
  })
}
