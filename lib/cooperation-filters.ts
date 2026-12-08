import { prisma } from '@/lib/prisma'
import { CRITICAL_MONTHS, WARNING_MONTHS, addMonths } from '@/lib/document-status'

export type CooperationFilters = {
  q?: string
  partnerId?: string
  regionId?: string
  unitId?: string
  documentType?: string
  validation?: string
  expiry?: string
  year?: string
  activityType?: string
}

type CooperationWhere = NonNullable<Parameters<typeof prisma.cooperation.findMany>[0]>['where']
type DocumentWhere = NonNullable<
  Parameters<typeof prisma.cooperationDocument.findMany>[0]
>['where']

// Syarat dokumen (tipe, validasi, masa berlaku, tahun) berlaku pada SATU dokumen yang sama.
export function buildCooperationFilters(filters: CooperationFilters) {
  const docWhere: NonNullable<DocumentWhere> = {}
  if (filters.documentType && ['MOU', 'PKS', 'IA'].includes(filters.documentType)) {
    docWhere.documentType = filters.documentType as 'MOU' | 'PKS' | 'IA'
  }
  if (
    filters.validation &&
    ['MENUNGGU_VALIDASI', 'TERVALIDASI', 'DITOLAK'].includes(filters.validation)
  ) {
    docWhere.validationStatus = filters.validation as
      | 'MENUNGGU_VALIDASI'
      | 'TERVALIDASI'
      | 'DITOLAK'
  }

  const now = new Date()
  const in3 = addMonths(now, CRITICAL_MONTHS)
  const in6 = addMonths(now, WARNING_MONTHS)
  if (filters.expiry === 'AKTIF') docWhere.endDate = { gt: in6 }
  if (filters.expiry === 'SEGERA_HABIS') docWhere.endDate = { gte: now, lte: in6 }
  if (filters.expiry === 'KRITIS') docWhere.endDate = { gte: now, lte: in3 }
  if (filters.expiry === 'KEDALUWARSA') docWhere.endDate = { lt: now }
  if (filters.expiry) {
    // Hanya dokumen tervalidasi yang dipantau, dan yang sudah diperpanjang tidak dihitung.
    docWhere.supersededAt = null
    docWhere.closedAt = null
    if (!docWhere.validationStatus) docWhere.validationStatus = 'TERVALIDASI'
  }

  const year = Number.parseInt(filters.year ?? '', 10)
  if (Number.isInteger(year) && year > 1900 && year < 2200) {
    docWhere.startDate = { gte: new Date(year, 0, 1), lt: new Date(year + 1, 0, 1) }
  }

  const where: NonNullable<CooperationWhere> = {}
  const q = filters.q?.trim()
  if (q) {
    where.OR = [
      { name: { contains: q, mode: 'insensitive' } },
      { partner: { name: { contains: q, mode: 'insensitive' } } },
    ]
  }
  if (filters.partnerId) where.partnerId = filters.partnerId
  // Hanya mitra aktif yang dipantau masa berlakunya.
  if (filters.expiry) where.partner = { isActive: true }
  if (filters.regionId) where.regionId = filters.regionId
  if (filters.unitId) where.organizationalUnitId = filters.unitId
  const activityType = filters.activityType?.trim()
  if (activityType) {
    where.activities = {
      some: { activityType: { contains: activityType, mode: 'insensitive' } },
    }
  }
  if (Object.keys(docWhere).length > 0) where.documents = { some: docWhere }

  return { where, docWhere }
}
