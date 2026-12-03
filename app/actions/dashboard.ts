'use server'

import { prisma } from '@/lib/prisma'
import { requireScope } from '@/lib/rbac'
import { CRITICAL_MONTHS, WARNING_MONTHS, addMonths } from '@/lib/document-status'

type NameRow = { id: string; name: string }
type CountRow = { id: string; count: number }

function withNames(names: NameRow[], counts: CountRow[]) {
  const nameById = new Map(names.map((n) => [n.id, n.name]))
  return counts.map((c) => ({ name: nameById.get(c.id) ?? c.id, count: c.count }))
}

// Jumlah kerja sama per tahun (startDate, jika kosong createdAt), dihitung di database.
// Rentang tahun dibatasi 60 tahun ke belakang supaya salah ketik tanggal tidak memicu ratusan query.
async function cooperationsByYear() {
  const range = await prisma.cooperation.aggregate({
    _min: { startDate: true, createdAt: true },
    _max: { startDate: true, createdAt: true },
  })
  const lows = [range._min.startDate, range._min.createdAt].filter(
    (d): d is Date => d !== null,
  )
  const highs = [range._max.startDate, range._max.createdAt].filter(
    (d): d is Date => d !== null,
  )
  if (lows.length === 0 || highs.length === 0) return []

  const last = Math.max(...highs.map((d) => d.getFullYear()))
  const first = Math.max(Math.min(...lows.map((d) => d.getFullYear())), last - 60)

  const years: number[] = []
  for (let year = last; year >= first; year--) years.push(year)

  const counts = await Promise.all(
    years.map(async (year) => {
      const from = new Date(year, 0, 1)
      const to = new Date(year + 1, 0, 1)
      const count = await prisma.cooperation.count({
        where: {
          OR: [
            { startDate: { gte: from, lt: to } },
            { startDate: null, createdAt: { gte: from, lt: to } },
          ],
        },
      })
      return { year, count }
    }),
  )
  return counts.filter((row) => row.count > 0)
}

// Dashboard bersifat global: semua role melihat data seluruh unit.
export async function getDashboardSummary() {
  await requireScope()
  const now = new Date()
  const in3 = addMonths(now, CRITICAL_MONTHS)
  const in6 = addMonths(now, WARNING_MONTHS)
  // Hanya dokumen tervalidasi yang dipantau, dan yang sudah diperpanjang tidak dihitung.
  const validatedLive = {
    validationStatus: 'TERVALIDASI' as const,
    supersededAt: null,
  }

  const [
    partners,
    cooperations,
    activities,
    documents,
    docActive,
    docSoon,
    docCritical,
    docExpired,
    docNoDate,
    pendingDocs,
    pendingActivityDocs,
    expiringDocuments,
    recentPartners,
    byYear,
    byTridharma,
    byRegion,
    byCategory,
    byUnit,
  ] = await Promise.all([
    prisma.partner.count({ where: { isActive: true } }),
    prisma.cooperation.count(),
    prisma.cooperationActivity.count(),
    prisma.cooperationDocument.count(),
    prisma.cooperationDocument.count({ where: { ...validatedLive, endDate: { gt: in6 } } }),
    prisma.cooperationDocument.count({
      where: { ...validatedLive, endDate: { gt: in3, lte: in6 } },
    }),
    prisma.cooperationDocument.count({
      where: { ...validatedLive, endDate: { gte: now, lte: in3 } },
    }),
    prisma.cooperationDocument.count({ where: { ...validatedLive, endDate: { lt: now } } }),
    prisma.cooperationDocument.count({ where: { ...validatedLive, endDate: null } }),
    prisma.cooperationDocument.count({ where: { validationStatus: 'MENUNGGU_VALIDASI' } }),
    prisma.activityDocument.count({ where: { validationStatus: 'MENUNGGU_VALIDASI' } }),
    prisma.cooperationDocument.findMany({
      where: { ...validatedLive, endDate: { gte: now, lte: in6 } },
      select: {
        id: true,
        title: true,
        documentType: true,
        endDate: true,
        ownerUnit: { select: { name: true } },
        cooperation: {
          select: {
            id: true,
            name: true,
            partner: { select: { name: true } },
            organizationalUnit: { select: { name: true } },
          },
        },
      },
      orderBy: { endDate: 'asc' },
      take: 10,
    }),
    prisma.partner.findMany({
      where: { isActive: true },
      include: {
        category: true,
        contacts: { where: { isPrimary: true }, take: 1 },
      },
      orderBy: { updatedAt: 'desc' },
      take: 10,
    }),
    cooperationsByYear(),
    prisma.cooperationTridharmaCategory.groupBy({
      by: ['tridharmaCategoryId'],
      _count: { _all: true },
    }),
    prisma.cooperation.groupBy({ by: ['regionId'], _count: { _all: true } }),
    prisma.partner.groupBy({
      by: ['categoryId'],
      where: { isActive: true },
      _count: { _all: true },
    }),
    prisma.cooperation.groupBy({
      by: ['organizationalUnitId'],
      _count: { _all: true },
    }),
  ])

  const regionRows = byRegion.flatMap((r) =>
    r.regionId ? [{ id: r.regionId, count: r._count._all }] : [],
  )

    const [tridharmaNames, regionNames, categoryNames, unitNames] = await Promise.all([
    prisma.tridharmaCategory.findMany({
      where: { id: { in: byTridharma.map((x) => x.tridharmaCategoryId) } },
      select: { id: true, name: true },
    }),
    prisma.cooperationRegion.findMany({
      where: { id: { in: regionRows.map((x) => x.id) } },
      select: { id: true, name: true },
    }),
    prisma.partnerCategory.findMany({
      where: { id: { in: byCategory.map((x) => x.categoryId) } },
      select: { id: true, name: true },
    }),
    prisma.organizationalUnit.findMany({
      where: { id: { in: byUnit.map((x) => x.organizationalUnitId) } },
      select: { id: true, name: true },
    }),
  ])

    return {
    partners,
    cooperations,
    activities,
    documents,
    pendingValidation: pendingDocs + pendingActivityDocs,
    expiry: {
      active: docActive,
      soon: docSoon + docCritical,
      critical: docCritical,
      expired: docExpired,
      noDate: docNoDate,
    },
    expiringDocuments,
    recentPartners,
    byYear,
    byTridharma: withNames(
      tridharmaNames,
      byTridharma.map((x) => ({ id: x.tridharmaCategoryId, count: x._count._all })),
    ),
    byRegion: withNames(regionNames, regionRows),
    byCategory: withNames(
      categoryNames,
      byCategory.map((x) => ({ id: x.categoryId, count: x._count._all })),
    ),
    byUnit: withNames(
      unitNames,
      byUnit.map((x) => ({ id: x.organizationalUnitId, count: x._count._all })),
    ),
  }
}
