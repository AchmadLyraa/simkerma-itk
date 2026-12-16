'use server'

import { prisma } from '@/lib/prisma'
import { requireScope, scopedOrganizationalUnitIds } from '@/lib/rbac'
import { CRITICAL_MONTHS, WARNING_MONTHS, addMonths } from '@/lib/document-status'
import { breakdownByChild, subtreeIds, type UnitNode } from '@/lib/org-tree'
import { canValidateRole } from '@/lib/roles'
import { unitSummaryRows } from '@/lib/unit-summary'
import { resolvePage, type PaginationInput } from '@/lib/pagination'
import { DASHBOARD_DOCUMENT_TYPES, type DashboardFilters } from '@/lib/dashboard-filters'
import {
  documentYear,
  normalizeYearRange,
  yearBounds,
  yearOptionsFrom,
  yearSeries,
  type YearBounds,
} from '@/lib/dashboard-years'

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
  const role = String(scope.role)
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
      role,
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
      role,
      mode: 'all' as const,
      ids: undefined as string[] | undefined,
      base: root,
    }
  }
  return {
    units,
    ownUnit,
    role,
    mode: 'mine' as const,
    ids: ownIds as string[] | undefined,
    base: ownUnit,
  }
}

// Dokumen dihitung ke unit pengusul, atau unit pemilik kerja sama jika unit pengusul kosong.
// Mitra nonaktif tidak dipantau lagi: dokumen, kerja sama, dan kegiatannya tidak dihitung.
function buildScopeWhere(ids: string[] | undefined) {
  const documentUnit: NonNullable<DocumentWhere> = {
    ...(ids
      ? {
          OR: [
            { ownerUnitId: { in: ids } },
            { ownerUnitId: null, cooperation: { organizationalUnitId: { in: ids } } },
          ],
        }
      : {}),
    cooperation: { partner: { isActive: true } },
  }
  const cooperationWhere: NonNullable<CooperationWhere> = {
    ...(ids ? { organizationalUnitId: { in: ids } } : {}),
    partner: { isActive: true },
  }
  const activityWhere: NonNullable<ActivityWhere> = {
    ...(ids ? { organizationalUnitId: { in: ids } } : {}),
    cooperation: { partner: { isActive: true } },
  }
  const partnerWhere: NonNullable<PartnerWhere> = {
    isActive: true,
    ...(ids ? { organizationalUnitId: { in: ids } } : {}),
  }
  return { documentUnit, cooperationWhere, activityWhere, partnerWhere }
}

// Hanya dokumen tervalidasi yang dipantau. Yang sudah diperpanjang atau ditandai selesai
// (kerja sama tidak dilanjutkan) tidak dihitung.
const validatedLive = {
  validationStatus: 'TERVALIDASI' as const,
  supersededAt: null,
  closedAt: null,
}

// Dokumen dengan tanggal terbit (cadangan: tanggal mulai) di dalam batas. Tanpa batas = semua.
function docDateWhere(bounds: YearBounds): NonNullable<DocumentWhere> {
  if (!bounds.gte && !bounds.lt) return {}
  return { OR: [{ issueDate: bounds }, { issueDate: null, startDate: bounds }] }
}

// Kegiatan yang tanggal mulainya di dalam batas. Tanpa batas = semua.
function activityStartWhere(bounds: YearBounds): NonNullable<ActivityWhere> {
  if (!bounds.gte && !bounds.lt) return {}
  return { startDate: bounds }
}

// Kegiatan yang periodenya beririsan dengan batas. Tanpa batas = semua.
function activityOverlapWhere(bounds: YearBounds): NonNullable<ActivityWhere> {
  const and: NonNullable<ActivityWhere>[] = []
  if (bounds.lt) and.push({ startDate: { lt: bounds.lt } })
  if (bounds.gte) and.push({ OR: [{ endDate: null }, { endDate: { gte: bounds.gte } }] })
  return and.length > 0 ? { AND: and } : {}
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
  const { units, ownUnit, canToggle, role, mode, ids, base } = await resolveDashboardScope(filters)
  const { documentUnit, cooperationWhere, activityWhere, partnerWhere } = buildScopeWhere(ids)

  // Filter jenis hanya untuk kartu status dan donut.
  const documentType = DASHBOARD_DOCUMENT_TYPES.find((t) => t === filters.documentType)
  const typeWhere: NonNullable<DocumentWhere> = documentType ? { documentType } : {}

  const range = normalizeYearRange(filters.yearFrom, filters.yearTo)
  const bounds = yearBounds(range)

  const now = new Date()
  const in3 = addMonths(now, CRITICAL_MONTHS)
  const in6 = addMonths(now, WARNING_MONTHS)
  const recentSince = new Date(now)
  recentSince.setDate(recentSince.getDate() - 30)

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
    docClosed,
    docRejected,
    pendingDocs,
    pendingActivityDocs,
    recentPartners,
    yearDocs,
    pksInRange,
    activitiesInRange,
    scopePartners,
    activeByUnit,
    byTridharma,
    byRegion,
    byCategory,
    breakdownDocs,
    unitCooperations,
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
    // Dokumen tervalidasi yang ditandai selesai (kerja sama tidak diperpanjang).
    prisma.cooperationDocument.count({
      where: {
        validationStatus: 'TERVALIDASI',
        supersededAt: null,
        closedAt: { not: null },
        ...documentUnit,
        ...typeWhere,
      },
    }),
    prisma.cooperationDocument.count({
      where: { validationStatus: 'DITOLAK', ...documentUnit, ...typeWhere },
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
            activity: activityWhere,
          },
        }),
    prisma.partner.findMany({
      where: { ...partnerWhere, createdAt: { gte: recentSince } },
      include: {
        category: true,
        contacts: { where: { isPrimary: true }, take: 1 },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 10,
    }),
    // Semua dokumen tervalidasi di scope (termasuk yang diperpanjang atau kedaluwarsa),
    // untuk menghitung tahun terbit, pilihan tahun, dan rekap tahunan.
    prisma.cooperationDocument.findMany({
      where: { validationStatus: 'TERVALIDASI', ...documentUnit },
      select: { documentType: true, issueDate: true, startDate: true },
    }),
    prisma.cooperationDocument.findMany({
      where: {
        validationStatus: 'TERVALIDASI',
        documentType: 'PKS',
        AND: [documentUnit, docDateWhere(bounds)],
      },
      select: { cooperation: { select: { partnerId: true } } },
    }),
    prisma.cooperationActivity.findMany({
      where: {
        status: { not: 'CANCELLED' },
        AND: [activityWhere, activityStartWhere(bounds)],
      },
      select: { cooperation: { select: { partnerId: true } } },
    }),
    prisma.cooperation.findMany({
      where: cooperationWhere,
      select: { partnerId: true },
      distinct: ['partnerId'],
    }),
    prisma.cooperationActivity.groupBy({
      by: ['organizationalUnitId'],
      where: {
        status: { not: 'CANCELLED' },
        AND: [activityWhere, activityOverlapWhere(bounds)],
      },
      _count: { _all: true },
    }),
    prisma.cooperationTridharmaCategory.groupBy({
      by: ['tridharmaCategoryId'],
      where: { cooperation: cooperationWhere },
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
    prisma.cooperationDocument.findMany({
      where: { ...validatedLive, ...documentUnit },
      select: {
        ownerUnitId: true,
        endDate: true,
        documentType: true,
        cooperation: { select: { organizationalUnitId: true, partnerId: true } },
      },
    }),
    prisma.cooperation.findMany({
      where: cooperationWhere,
      select: { id: true, partnerId: true, organizationalUnitId: true },
    }),
  ])

  const regionRows = byRegion.flatMap((r) =>
    r.regionId ? [{ id: r.regionId, count: r._count._all }] : [],
  )

  const [tridharmaNames, regionNames, categoryNames] = await Promise.all([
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

  // Tahun dokumen, pilihan tahun, dokumen dibuat di rentang, dan deret rekap tahunan.
  const docYears = yearDocs.map((d) => ({
    type: d.documentType as string,
    year: documentYear(d.issueDate, d.startDate),
  }))
  const allYears = docYears.flatMap((d) => (d.year === null ? [] : [d.year]))
  const yearOptions = yearOptionsFrom(allYears, now.getFullYear())
  const createdInRange = { total: 0, mou: 0, pks: 0, ia: 0 }
  for (const doc of docYears) {
    if (doc.year === null) continue
    if (range.from !== undefined && doc.year < range.from) continue
    if (range.to !== undefined && doc.year > range.to) continue
    createdInRange.total++
    if (doc.type === 'MOU') createdInRange.mou++
    if (doc.type === 'PKS') createdInRange.pks++
    if (doc.type === 'IA') createdInRange.ia++
  }

  const partnersWithActivity = new Set<string>([
    ...pksInRange.map((d) => d.cooperation.partnerId),
    ...activitiesInRange.map((a) => a.cooperation.partnerId),
  ])

  // Tabel per unit hanya untuk LPPM dan Super Admin; unit dibatasi ke filter unit yang aktif.
  const canSeeUnitSummary = canValidateRole(role)
  const scopedUnitIds = ids ? new Set(ids) : null
  const unitSummary = canSeeUnitSummary
    ? unitSummaryRows(
        scopedUnitIds ? units.filter((u) => scopedUnitIds.has(u.id)) : units,
        breakdownDocs.map((d) => ({
          unitId: d.ownerUnitId ?? d.cooperation.organizationalUnitId,
          partnerId: d.cooperation.partnerId,
          documentType: d.documentType,
        })),
        unitCooperations.map((c) => ({
          id: c.id,
          unitId: c.organizationalUnitId,
          partnerId: c.partnerId,
        })),
      )
    : []

  const unitNameById = new Map(units.map((u) => [u.id, u.name]))
  const activeActivitiesByUnit = activeByUnit
    .map((row) => ({
      name: unitNameById.get(row.organizationalUnitId) ?? row.organizationalUnitId,
      count: row._count._all,
    }))
    .sort((a, b) => b.count - a.count)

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
    year: {
      options: yearOptions,
      from: range.from ?? null,
      to: range.to ?? null,
    },
    createdInRange,
    partnersWithActivity: {
      count: partnersWithActivity.size,
      of: scopePartners.length,
    },
    activeActivitiesByUnit,
    activeActivitiesTotal: activeActivitiesByUnit.reduce((sum, row) => sum + row.count, 0),
    yearSeries: yearSeries(allYears, yearOptions, range),
    breakdownBase: base?.name ?? '',
    breakdown,
    canSeeUnitSummary,
    unitSummary,
    partners,
    mou: mouCount,
    pks: pksCount,
    activitiesOngoing,
    documents,
    closedDocuments: docClosed,
    rejectedDocuments: docRejected,
    pendingValidation: pendingDocs + pendingActivityDocs,
    pendingDocuments: pendingDocs,
    pendingReports: pendingActivityDocs,
    expiry: {
      active: docActive,
      soon: docSoon,
      critical: docCritical,
      valid: docActive + docSoon + docCritical,
      expired: docExpired,
      noDate: docNoDate,
    },
    recentPartners,
    byTridharma: withNames(
      tridharmaNames,
      byTridharma.map((x) => ({ id: x.tridharmaCategoryId, count: x._count._all })),
    ),
    byRegion: withNames(regionNames, regionRows),
    byCategory: withNames(
      categoryNames,
      byCategory.map((x) => ({ id: x.categoryId, count: x._count._all })),
    ),
  }
}
