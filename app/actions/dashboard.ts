'use server'

import { prisma } from '@/lib/prisma'
import { requireScope, scopedOrganizationalUnitIds } from '@/lib/rbac'
import { CRITICAL_MONTHS, WARNING_MONTHS, addMonths } from '@/lib/document-status'
import { breakdownByChild, subtreeIds, type UnitNode } from '@/lib/org-tree'
import { resolvePage, type PaginationInput } from '@/lib/pagination'
import { DASHBOARD_DOCUMENT_TYPES, type DashboardFilters } from '@/lib/dashboard-filters'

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

// Urutan penentuan scope: unit pilihan > "seluruh ITK" > scope akun.
// Akun yang scope-nya sudah seluruh ITK tidak punya pilihan "mine" (canToggle = false).
async function resolveDashboardScope(filters: DashboardFilters) {
  const scope = await requireScope()
  const ownIds = await scopedOrganizationalUnitIds(scope)
  const units: UnitNode[] = await prisma.organizationalUnit.findMany({
    select: { id: true, name: true, type: true, parentId: true },
  })
  const covers = ownIds === undefined || ownIds.length >= units.length
  const root = units.find((u) => u.type === 'INSTITUTION' && !u.parentId)
  const ownUnit = units.find((u) => u.id === scope.organizationalUnitId)
  const picked = filters.unitId ? units.find((u) => u.id === filters.unitId) : undefined

  if (picked) {
    return {
      units,
      ownUnit,
      canToggle: !covers,
      mode: 'unit' as const,
      ids: subtreeIds(units, picked.id) as string[] | undefined,
      base: picked as UnitNode | undefined,
    }
  }
  if (filters.mode === 'all' || covers) {
    return {
      units,
      ownUnit,
      canToggle: !covers,
      mode: 'all' as const,
      ids: undefined as string[] | undefined,
      base: root,
    }
  }
  return {
    units,
    ownUnit,
    canToggle: true,
    mode: 'mine' as const,
    ids: ownIds as string[] | undefined,
    base: ownUnit,
  }
}

// Dokumen dihitung ke unit pengusul, atau unit pemilik kerja sama jika unit pengusul kosong.
function buildScopeWhere(ids: string[] | undefined) {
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
  return { documentUnit, cooperationWhere, activityWhere, partnerWhere }
}

// Hanya dokumen tervalidasi yang dipantau, dan yang sudah diperpanjang tidak dihitung.
const validatedLive = {
  validationStatus: 'TERVALIDASI' as const,
  supersededAt: null,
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

// Daftar dokumen kritis (3 bulan atau kurang) atau kedaluwarsa, dipaginasi di server.
// Baca terbuka; ikut filter unit yang sama dengan ringkasan. Selalu semua jenis dokumen.
export async function getDashboardExpiryList(
  kind: 'KRITIS' | 'KEDALUWARSA',
  filters: DashboardFilters = {},
  pagination: PaginationInput = {},
) {
  const { ids } = await resolveDashboardScope(filters)
  const { documentUnit } = buildScopeWhere(ids)
  const now = new Date()
  const in3 = addMonths(now, CRITICAL_MONTHS)
  const critical = kind === 'KRITIS'
  const where: NonNullable<DocumentWhere> = {
    ...validatedLive,
    ...documentUnit,
    endDate: critical ? { gte: now, lte: in3 } : { lt: now },
  }
  const total = await prisma.cooperationDocument.count({ where })
  const { page, pageSize, skip, take } = resolvePage(pagination, total)
  const rows = await prisma.cooperationDocument.findMany({
    where,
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
          partner: { select: { id: true, name: true } },
          organizationalUnit: { select: { name: true } },
        },
      },
    },
    orderBy: [{ endDate: critical ? 'asc' : 'desc' }, { id: 'asc' }],
    skip,
    take,
  })
  return { rows, total, page, pageSize }
}

// Baca terbuka. Lihat resolveDashboardScope untuk aturan scope.
export async function getDashboardSummary(filters: DashboardFilters = {}) {
  const { units, ownUnit, canToggle, mode, ids, base } = await resolveDashboardScope(filters)
  const { documentUnit, cooperationWhere, activityWhere, partnerWhere } = buildScopeWhere(ids)

  // Filter jenis hanya untuk kartu status dan donut.
  const documentType = DASHBOARD_DOCUMENT_TYPES.find((t) => t === filters.documentType)
  const typeWhere: NonNullable<DocumentWhere> = documentType ? { documentType } : {}

  const now = new Date()
  const in3 = addMonths(now, CRITICAL_MONTHS)
  const in6 = addMonths(now, WARNING_MONTHS)

  const [
    partners,
    mouCount,
    pksCount,
    activitiesOngoing,
    documents,
    docActive,
    docSoon,
    docCritical,
    docExpired,
    docNoDate,
    pendingDocs,
    pendingActivityDocs,
    recentPartners,
    byYear,
    byTridharma,
    byRegion,
    byCategory,
    byUnit,
    breakdownDocs,
  ] = await Promise.all([
    prisma.partner.count({ where: partnerWhere }),
    // Kartu MOU dan PKS: tervalidasi dan belum diperpanjang, termasuk yang sudah kedaluwarsa.
    prisma.cooperationDocument.count({
      where: { ...validatedLive, ...documentUnit, documentType: 'MOU' },
    }),
    prisma.cooperationDocument.count({
      where: { ...validatedLive, ...documentUnit, documentType: 'PKS' },
    }),
    prisma.cooperationActivity.count({ where: { ...activityWhere, status: 'ONGOING' } }),
    prisma.cooperationDocument.count({ where: { ...documentUnit, ...typeWhere } }),
    prisma.cooperationDocument.count({
      where: { ...validatedLive, ...documentUnit, ...typeWhere, endDate: { gt: in6 } },
    }),
    prisma.cooperationDocument.count({
      where: { ...validatedLive, ...documentUnit, ...typeWhere, endDate: { gt: in3, lte: in6 } },
    }),
    prisma.cooperationDocument.count({
      where: { ...validatedLive, ...documentUnit, ...typeWhere, endDate: { gte: now, lte: in3 } },
    }),
    prisma.cooperationDocument.count({
      where: { ...validatedLive, ...documentUnit, ...typeWhere, endDate: { lt: now } },
    }),
    prisma.cooperationDocument.count({
      where: { ...validatedLive, ...documentUnit, ...typeWhere, endDate: null },
    }),
    prisma.cooperationDocument.count({
      where: { validationStatus: 'MENUNGGU_VALIDASI', ...documentUnit, ...typeWhere },
    }),
    // Laporan kegiatan tidak punya jenis MOU, PKS, atau IA: tidak ikut saat filter jenis aktif.
    documentType
      ? Promise.resolve(0)
      : prisma.activityDocument.count({
          where: {
            validationStatus: 'MENUNGGU_VALIDASI',
            ...(ids ? { activity: { organizationalUnitId: { in: ids } } } : {}),
          },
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

  const breakdown = base
    ? breakdownByChild(
        units,
        base.id,
        breakdownDocs.map((d) => ({
          unitId: d.ownerUnitId ?? d.cooperation.organizationalUnitId,
          endDate: d.endDate,
        })),
        now,
      )
    : []

  return {
    scope: {
      mode,
      canToggle,
      unitName: ownUnit?.name ?? 'unit Anda',
      filterUnitName: mode === 'unit' ? (base?.name ?? '') : '',
    },
    // Pilihan filter bertingkat: fakultas, jurusan, prodi.
    unitOptions: units
      .filter((u) => u.type !== 'INSTITUTION')
      .sort((a, b) => a.name.localeCompare(b.name)),
    breakdownBase: base?.name ?? '',
    breakdown,
    partners,
    mou: mouCount,
    pks: pksCount,
    activitiesOngoing,
    documents,
    pendingValidation: pendingDocs + pendingActivityDocs,
    pendingDocuments: pendingDocs,
    expiry: {
      active: docActive,
      soon: docSoon + docCritical,
      critical: docCritical,
      expired: docExpired,
      noDate: docNoDate,
    },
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
