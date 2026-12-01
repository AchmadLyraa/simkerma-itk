'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import {
  canInputCooperation,
  isAdmin,
  requireScope,
  scopedOrganizationalUnitIds,
} from '@/lib/rbac'
import { writeAuditLog } from '@/lib/audit'
import { safe } from '@/lib/error-message'
import { deleteObject } from '@/lib/s3'
import { CRITICAL_MONTHS, WARNING_MONTHS, addMonths } from '@/lib/document-status'

type Scope = Awaited<ReturnType<typeof requireScope>>

type CooperationInput = {
  partnerId: string
  name: string
  organizationalUnitId?: string
  cpDiPks?: string
  benefit?: string
  notes?: string
  startDate?: Date
  endDate?: Date
  regionId?: string
  studyProgramIds?: string[]
  tridharmaCategoryIds?: string[]
}

type CooperationFilters = {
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

// Hak tulis = cek role DAN cek unit. Keduanya wajib.
async function findWritable(id: string, scope: Scope) {
  if (!canInputCooperation(String(scope.role))) throw new Error('FORBIDDEN')
  const existing = await prisma.cooperation.findUnique({ where: { id } })
  if (!existing) throw new Error('NOT_FOUND')
  const ids = await scopedOrganizationalUnitIds(scope)
  if (ids && !ids.includes(existing.organizationalUnitId)) {
    throw new Error('FORBIDDEN_SCOPE')
  }
  return { existing, ids }
}

async function checkStudyPrograms(programIds: string[], ids: string[] | undefined) {
  if (!programIds.length) return
  const allowed = ids ? programIds.filter((p) => ids.includes(p)) : programIds
  const found = await prisma.organizationalUnit.count({
    where: { id: { in: allowed }, type: 'STUDY_PROGRAM' },
  })
  if (found !== programIds.length) throw new Error('FORBIDDEN_SCOPE')
}

async function checkTridharma(tridharmaIds: string[]) {
  if (!tridharmaIds.length) return
  const found = await prisma.tridharmaCategory.count({
    where: { id: { in: tridharmaIds }, active: true },
  })
  if (found !== tridharmaIds.length) throw new Error('NOT_FOUND')
}

export async function getCooperationRegions() {
  await requireScope()
  return prisma.cooperationRegion.findMany({ orderBy: { name: 'asc' } })
}

export async function getTridharmaCategories() {
  await requireScope()
  return prisma.tridharmaCategory.findMany({
    where: { active: true },
    orderBy: { name: 'asc' },
  })
}

// Baca terbuka: semua role yang login boleh melihat. canEdit hanya untuk tombol UI.

// Baca terbuka: semua role yang login boleh melihat. canEdit hanya untuk tombol UI.
export async function getCooperationById(id: string) {
  const scope = await requireScope()
  const ids = await scopedOrganizationalUnitIds(scope)

  const row = await prisma.cooperation.findUnique({
    where: { id },
    include: {
      partner: { include: { category: true, contacts: true } },
      region: true,
      organizationalUnit: { select: { name: true } },
      createdBy: { select: { name: true } },
      studyPrograms: { include: { organizationalUnit: true } },
      tridharmaCategories: { include: { tridharmaCategory: true } },
      documents: {
        orderBy: { createdAt: 'desc' },
        include: {
          uploadedBy: { select: { name: true } },
          validatedBy: { select: { name: true } },
          parent: { select: { title: true, documentType: true } },
        },
      },
      activities: {
        orderBy: { startDate: 'desc' },
        include: {
          organizationalUnit: { select: { name: true } },
          _count: { select: { participants: true, documents: true } },
        },
      },
    },
  })

  if (!row) throw new Error('NOT_FOUND')

  const canEdit =
    canInputCooperation(String(scope.role)) &&
    (ids === undefined || ids.includes(row.organizationalUnitId))

  return { ...row, canEdit }
}


export async function getCooperationFilterOptions() {
  await requireScope()
  const units = await prisma.organizationalUnit.findMany({
    where: { cooperations: { some: {} } },
    select: { id: true, name: true, type: true },
    orderBy: { name: 'asc' },
  })
  return { units }
}

export async function getCooperations(filters: CooperationFilters = {}) {
  await requireScope()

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
  if (filters.expiry) docWhere.supersededAt = null

  const where: NonNullable<CooperationWhere> = {}
  const q = filters.q?.trim()
  if (q) {
    where.OR = [
      { name: { contains: q, mode: 'insensitive' } },
      { partner: { name: { contains: q, mode: 'insensitive' } } },
    ]
  }
  if (filters.partnerId) where.partnerId = filters.partnerId
  if (filters.regionId) where.regionId = filters.regionId
  if (filters.unitId) where.organizationalUnitId = filters.unitId
  const year = Number.parseInt(filters.year ?? '', 10)
  if (Number.isInteger(year) && year > 1900 && year < 2200) {
    const range = { gte: new Date(year, 0, 1), lt: new Date(year + 1, 0, 1) }
    where.AND = [
      {
        OR: [
          { startDate: range },
          { startDate: null, documents: { some: { startDate: range } } },
        ],
      },
    ]
  }
  const activityType = filters.activityType?.trim()
  if (activityType) {
    where.activities = {
      some: { activityType: { contains: activityType, mode: 'insensitive' } },
    }
  }
  if (Object.keys(docWhere).length > 0) where.documents = { some: docWhere }

  return prisma.cooperation.findMany({
    where,
    include: {
      partner: true,
      region: true,
      studyPrograms: true,
      tridharmaCategories: true,
      documents: {
        select: {
          documentType: true,
          endDate: true,
          validationStatus: true,
          supersededAt: true,
        },
      },
      organizationalUnit: { select: { name: true } },
      createdBy: { select: { name: true } },
    },
    orderBy: { updatedAt: 'desc' },
  })
}

export async function createCooperation(input: CooperationInput) {
  return safe(async () => {
    const scope = await requireScope()
    const role = String(scope.role)
    if (!canInputCooperation(role)) throw new Error('FORBIDDEN')

    const ownerUnitId = isAdmin(role)
      ? input.organizationalUnitId
      : scope.organizationalUnitId
    if (!ownerUnitId) throw new Error('Unit pemilik kerja sama wajib diisi')
    if (!input.name?.trim()) throw new Error('Nama kerja sama wajib diisi')

    const ids = await scopedOrganizationalUnitIds(scope)
    if (isAdmin(role)) {
      const unit = await prisma.organizationalUnit.findUnique({
        where: { id: ownerUnitId },
        select: { id: true },
      })
      if (!unit) throw new Error('NOT_FOUND')
    }

    const partner = await prisma.partner.findFirst({
      where: { id: input.partnerId, isActive: true },
      select: { id: true },
    })
    if (!partner) throw new Error('NOT_FOUND')

    const programSet = new Set(input.studyProgramIds ?? [])
    if (role === 'PENGELOLA_PRODI' && scope.organizationalUnitId) {
      programSet.add(scope.organizationalUnitId)
    }
    const programIds = [...programSet]
    await checkStudyPrograms(programIds, ids)

    const tridharmaIds = [...new Set(input.tridharmaCategoryIds ?? [])]
    await checkTridharma(tridharmaIds)

    const row = await prisma.cooperation.create({
      data: {
        partnerId: input.partnerId,
        organizationalUnitId: ownerUnitId,
        name: input.name.trim(),
        cpDiPks: input.cpDiPks || undefined,
        benefit: input.benefit || undefined,
        notes: input.notes || undefined,
        regionId: input.regionId || undefined,
        startDate: input.startDate ? new Date(input.startDate) : undefined,
        endDate: input.endDate ? new Date(input.endDate) : undefined,
        studyPrograms: programIds.length
          ? {
              create: programIds.map((organizationalUnitId) => ({
                organizationalUnitId,
              })),
            }
          : undefined,
        tridharmaCategories: tridharmaIds.length
          ? {
              create: tridharmaIds.map((tridharmaCategoryId) => ({
                tridharmaCategoryId,
              })),
            }
          : undefined,
        createdById: scope.userId,
      },
    })
    await writeAuditLog({
      userId: scope.userId,
      action: 'cooperation.create',
      entityType: 'Cooperation',
      entityId: row.id,
      newValue: row,
    })
    revalidatePath('/')
    return row
  })
}

export async function updateCooperation(id: string, input: Partial<CooperationInput>) {
  return safe(async () => {
    const scope = await requireScope()
    const { existing, ids } = await findWritable(id, scope)
    if (input.name !== undefined && !input.name.trim()) {
      throw new Error('Nama kerja sama wajib diisi')
    }

    const programIds =
      input.studyProgramIds === undefined
        ? undefined
        : [...new Set(input.studyProgramIds)]
    if (programIds) await checkStudyPrograms(programIds, ids)

    const tridharmaIds =
      input.tridharmaCategoryIds === undefined
        ? undefined
        : [...new Set(input.tridharmaCategoryIds)]
    if (tridharmaIds) await checkTridharma(tridharmaIds)

    const row = await prisma.cooperation.update({
      where: { id },
      data: {
        name: input.name?.trim() || undefined,
        cpDiPks: input.cpDiPks,
        benefit: input.benefit,
        notes: input.notes,
        regionId: input.regionId || undefined,
        startDate: input.startDate ? new Date(input.startDate) : undefined,
        endDate: input.endDate ? new Date(input.endDate) : undefined,
        studyPrograms: programIds
          ? {
              deleteMany: {},
              create: programIds.map((organizationalUnitId) => ({
                organizationalUnitId,
              })),
            }
          : undefined,
        tridharmaCategories: tridharmaIds
          ? {
              deleteMany: {},
              create: tridharmaIds.map((tridharmaCategoryId) => ({
                tridharmaCategoryId,
              })),
            }
          : undefined,
      },
    })
    await writeAuditLog({
      userId: scope.userId,
      action: 'cooperation.update',
      entityType: 'Cooperation',
      entityId: id,
      oldValue: existing,
      newValue: row,
    })
    revalidatePath('/')
    return row
  })
}

export async function deleteCooperation(id: string) {
  return safe(async () => {
    const scope = await requireScope()
    const { existing } = await findWritable(id, scope)
    if (!isAdmin(String(scope.role))) {
      const validated = await prisma.cooperationDocument.count({
        where: { cooperationId: id, validationStatus: 'TERVALIDASI' },
      })
      if (validated > 0) {
        throw new Error(
          'Kerja sama memiliki dokumen tervalidasi. Hanya Super Admin yang dapat menghapusnya.',
        )
      }
    }

    const documents = await prisma.cooperationDocument.findMany({
      where: { cooperationId: id },
      select: { documentSource: true, filePath: true },
    })
    const filePaths = documents
      .filter((d) => d.documentSource === 'UPLOAD' && d.filePath)
      .map((d) => d.filePath as string)

    await prisma.cooperation.delete({ where: { id } })

    // Gagal hapus file di bucket tidak boleh menggagalkan penghapusan data.
    for (const path of filePaths) {
      await deleteObject(path).catch((e) => console.error(e))
    }

    await writeAuditLog({
      userId: scope.userId,
      action: 'cooperation.delete',
      entityType: 'Cooperation',
      entityId: id,
      oldValue: {
        name: existing.name,
        partnerId: existing.partnerId,
        organizationalUnitId: existing.organizationalUnitId,
      },
    })
    revalidatePath('/')
  })
}
