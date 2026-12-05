'use server'

import { prisma } from '@/lib/prisma'
import { requireScope } from '@/lib/rbac'
import { resolvePage, type PaginationInput } from '@/lib/pagination'
import { summarizePartnerDocuments, type PartnerOverviewFilters } from '@/lib/document-rules'
import { listPartnerOverview } from '@/lib/partner-overview'

// Baca terbuka: semua role yang login melihat semua mitra. Satu baris = satu mitra.
export async function getPartnerOverview(
  filters: PartnerOverviewFilters = {},
  pagination: PaginationInput = {},
) {
  await requireScope()
  const filtered = await listPartnerOverview(filters)
  const total = filtered.length
  const { page, pageSize, skip, take } = resolvePage(pagination, total)
  return { rows: filtered.slice(skip, skip + take), total, page, pageSize }
}

// Detail mitra: semua dokumen (MOU, PKS, IA) dari semua kerja sama mitra, termasuk riwayat.
export async function getPartnerDetail(id: string) {
  await requireScope()
  const partner = await prisma.partner.findUnique({
    where: { id },
    include: {
      category: true,
      contacts: true,
      organizationalUnit: { select: { name: true } },
      cooperations: {
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          organizationalUnit: { select: { name: true } },
          documents: {
            include: {
              ownerUnit: { select: { name: true } },
              uploadedBy: { select: { name: true } },
              validatedBy: { select: { name: true } },
              parent: { select: { title: true, documentType: true } },
            },
          },
        },
      },
    },
  })
  if (!partner) throw new Error('NOT_FOUND')

  const typeOrder: Record<string, number> = { MOU: 0, PKS: 1, IA: 2 }
  const documents = partner.cooperations
    .flatMap((cooperation) =>
      cooperation.documents.map((document) => ({
        ...document,
        cooperationName: cooperation.name,
        ownerUnitName: document.ownerUnit?.name ?? cooperation.organizationalUnit.name,
      })),
    )
    .sort(
      (a, b) =>
        typeOrder[a.documentType] - typeOrder[b.documentType] ||
        (b.startDate?.getTime() ?? 0) - (a.startDate?.getTime() ?? 0),
    )

  return {
    id: partner.id,
    name: partner.name,
    categoryName: partner.category.name,
    unitName: partner.organizationalUnit.name,
    address: partner.address,
    website: partner.website,
    contacts: partner.contacts,
    summary: summarizePartnerDocuments(documents),
    cooperations: partner.cooperations.map((cooperation) => ({
      id: cooperation.id,
      name: cooperation.name,
      unitName: cooperation.organizationalUnit.name,
      documentCount: cooperation.documents.length,
    })),
    documents,
  }
}
