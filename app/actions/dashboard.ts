'use server'

import { prisma } from '@/lib/prisma'
import { requireScope, scopedOrganizationalUnitIds } from '@/lib/rbac'
import { CRITICAL_MONTHS, WARNING_MONTHS, addMonths } from '@/lib/document-status'
import { breakdownByChild } from '@/lib/org-tree'

type NameRow = { id: string; name: string }
type CountRow = { id: string; count: number }
type CooperationWhere = NonNullable<Parameters<typeof prisma.cooperation.count>[0]>['where']
type DocumentWhere = NonNullable<Parameters<typeof prisma.cooperationDocument.count>[0]>['where']
type ActivityWhere = NonNullable<Parameters<typeof prisma.cooperationActivity.count>[0]>['where']
type PartnerWhere = NonNullable<Parameters<typeof prisma.partner.count>[0]>['where']

function withNames(names: NameRow[], counts: CountRow[]) {
  const nameById = new Map(names.map((n) => [n.id, n.name]))
  return counts.map((c) => ({ name: nameById.get(c.id) ?? c.id, count: c.count }))
}

// Jumlah kerja sama per tahun (startDate, jika kosong createdAt), dihitung di database.
// Rentang tahun dibatasi 60 tahun ke belakang supaya salah ketik tanggal tidak memicu ratusan query.
async function cooperationsByYear(base: NonNullable<CooperationWhere>) {
  const range = await prisma.cooperation.aggregate({
    where: base,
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
          AND: [
            base,
            {
              OR: [
                { startDate: { gte: from, lt: to } },
                { startDate: null, createdAt: { gte: from, lt: to } },
              ],
            },
          ],
        },
      })
      return { year, count }
    }),
  )
  return counts.filter((row) => row.count > 0)
}

// Baca terbuka. mode 'mine' = unit akun dan turunannya; 'all' = seluruh ITK.
// Akun yang scope-nya sudah seluruh ITK selalu memakai 'all' (canToggle = false).
export async function getDashboardSummary(mode: 'mine' | 'all' = 'mine') {
  const scope = await requireScope()
  const ownIds = await scopedOrganizationalUnitIds(scope)
  const units = await prisma.organizationalUnit.findMany({
    select: { id: true, name: true, type: true, parentId: true },
  })

  const covers = ownIds === undefined || ownIds.length >= units.length
  const canToggle = !covers
  // undefined = tanpa batas unit (seluruh ITK).
  const ids = mode === 'all' || covers ? undefined : ownIds

  const root = units.find((u) => u.type === 'INSTITUTION' && !u.parentId)
  const ownUnit = units.find((u) => u.id === scope.organizationalUnitId)
  const baseUnitId = ids === undefined ? (root?.id ?? null) : (ownUnit?.id ?? null)

  const now = new Date()
  const in3 = addMonths(now, CRITICAL_MONTHS)
  const in6 = addMonths(now, WARNING_MONTHS)

  // Dokumen: unit pengusul, atau unit pemilik kerja sama jika unit pengusul kosong.
  const documentUnit: NonNullable<DocumentWhere> = ids
    ? {
        OR: [
          { ownerUnitId: { in: ids } },
          { ownerUnitId: null, cooperation: { organizationalUnitId: { in: ids } } },
        ],
      }
    : {}
  const cooperationWhere: NonNullable<CooperationWhere> = ids
    ? { organizationalUnitId: { in: ids } }
    : {}
  const activityWhere: NonNullable<ActivityWhere> = ids
    ? { organizationalUnitId: { in: ids } }
    : {}
  const partnerWhere: NonNullable<PartnerWhere> = {
    isActive: true,
    ...(ids ? { organizationalUnitId: { in: ids } } : {}),
  }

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
    breakdownDocs,
  ] = await Promise.all([
    prisma.partner.count({ where: partnerWhere }),
    prisma.cooperation.count({ where: cooperationWhere }),
    prisma.cooperationActivity.count({ where: activityWhere }),
    prisma.cooperationDocument.count({ where: documentUnit }),
    prisma.cooperationDocument.count({
      where: { ...validatedLive, ...documentUnit, endDate: { gt: in6 } },
    }),
    prisma.cooperationDocument.count({
      where: { ...validatedLive, ...documentUnit, endDate: { gt: in3, lte: in6 } },
    }),
    prisma.cooperationDocument.count({
      where: { ...validatedLive, ...documentUnit, endDate: { gte: now, lte: in3 } },
    }),
    prisma.cooperationDocument.count({
      where: { ...validatedLive, ...documentUnit, endDate: { lt: now } },
    }),
    prisma.cooperationDocument.count({
      where: { ...validatedLive, ...documentUnit, endDate: null },
    }),
    prisma.cooperationDocument.count({
      where: { validationStatus: 'MENUNGGU_VALIDASI', ...documentUnit },
    }),
    prisma.activityDocument.count({
      where: {
        validationStatus: 'MENUNGGU_VALIDASI',
        ...(ids ? { activity: { organizationalUnitId: { in: ids } } } : {}),
      },
    }),
    // "Segera berakhir" di dashboard = kritis (3 bulan atau kurang).
    prisma.cooperationDocument.findMany({
      where: { ...validatedLive, ...documentUnit, endDate: { gte: now, lte: in3 } },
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
      where: partnerWhere,
      include: {
        category: true,
        contacts: { where: { isPrimary: true }, take: 1 },
      },
      orderBy: { updatedAt: 'desc' },
      take: 10,
    }),
    cooperationsByYear(cooperationWhere),
    prisma.cooperationTridharmaCategory.groupBy({
      by: ['tridharmaCategoryId'],
      where: ids ? { cooperation: { organizationalUnitId: { in: ids } } } : undefined,
      _count: { _all: true },
    }),
    prisma.cooperation.groupBy({
      by: ['regionId'],
      where: cooperationWhere,
      _count: { _all: true },
    }),
    prisma.partner.groupBy({
      by: ['categoryId'],
      where: partnerWhere,
      _count: { _all: true },
    }),
    prisma.cooperation.groupBy({
      by: ['organizationalUnitId'],
      where: cooperationWhere,
      _count: { _all: true },
    }),
    prisma.cooperationDocument.findMany({
      where: { ...validatedLive, ...documentUnit },
      select: {
        ownerUnitId: true,
        endDate: true,
        cooperation: { select: { organizationalUnitId: true } },
      },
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

  const breakdown = baseUnitId
    ? breakdownByChild(
        units,
        baseUnitId,
        breakdownDocs.map((d) => ({
          unitId: d.ownerUnitId ?? d.cooperation.organizationalUnitId,
          endDate: d.endDate,
        })),
        now,
      )
    : []

  return {
    scope: {
      mode: ids === undefined ? ('all' as const) : ('mine' as const),
      canToggle,
      unitName: ownUnit?.name ?? 'unit Anda',
    },
    breakdownBase: units.find((u) => u.id === baseUnitId)?.name ?? '',
    breakdown,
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
