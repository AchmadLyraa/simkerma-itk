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
import { buildCooperationFilters, type CooperationFilters } from '@/lib/cooperation-filters'
import { canChooseOwnerUnit } from '@/lib/roles'
import { proposingUnitMessage } from '@/lib/org-tree'
import { resolvePage, type PaginationInput } from '@/lib/pagination'

type Scope = Awaited<ReturnType<typeof requireScope>>

type CooperationInput = {
  partnerId: string
  name: string
  organizationalUnitId?: string
  cpDiPks?: string
  benefit?: string
  notes?: string
  regionId?: string
  studyProgramIds?: string[]
  tridharmaCategoryIds?: string[]
}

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
          ownerUnit: { select: { name: true } },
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
  return {
    ...row,
    canEdit,
    canAddDocument: canInputCooperation(String(scope.role)),
  }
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

export async function getCooperations(
  filters: CooperationFilters = {},
  pagination: PaginationInput = {},
) {
  await requireScope()
  const { where } = buildCooperationFilters(filters)
  const total = await prisma.cooperation.count({ where })
  const { page, pageSize, skip, take } = resolvePage(pagination, total)

  const rows = await prisma.cooperation.findMany({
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
          closedAt: true,
        },
      },
      organizationalUnit: { select: { name: true } },
      createdBy: { select: { name: true } },
    },
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    skip,
    take,
  })

  return { rows, total, page, pageSize }
}

export async function createCooperation(input: CooperationInput) {
  return safe(async () => {
    const scope = await requireScope()
    const role = String(scope.role)
    if (!canInputCooperation(role)) throw new Error('FORBIDDEN')

    const ownerUnitId = canChooseOwnerUnit(role)
      ? input.organizationalUnitId
      : scope.organizationalUnitId
    if (!ownerUnitId) throw new Error('Unit pengusul kerja sama wajib diisi')
    if (!input.name?.trim()) throw new Error('Nama kerja sama wajib diisi')

    const ids = await scopedOrganizationalUnitIds(scope)
    if (canChooseOwnerUnit(role)) {
      const unit = await prisma.organizationalUnit.findUnique({
        where: { id: ownerUnitId },
        select: { id: true, type: true },
      })
      if (!unit) throw new Error('NOT_FOUND')
      const unitMessage = proposingUnitMessage(unit.type)
      if (unitMessage) throw new Error(unitMessage)
      if (ids && !ids.includes(ownerUnitId)) throw new Error('FORBIDDEN_SCOPE')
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
    const { existing, ids } = await findWritable(id, scope)
    // Dokumen kerja sama ini boleh menjadi induk atau pendahulu dokumen di kerja sama lain milik
    // mitra yang sama. Menghapusnya diam-diam melepas induk, atau membuat dokumen lama tidak
    // dipantau lagi karena masih tertandai diperpanjang.
    const [childrenElsewhere, renewalsElsewhere, renewsElsewhere] = await Promise.all([
      prisma.cooperationDocument.count({
        where: { cooperationId: { not: id }, parent: { cooperationId: id } },
      }),
      prisma.cooperationDocument.count({
        where: { cooperationId: { not: id }, renews: { cooperationId: id } },
      }),
      prisma.cooperationDocument.count({
        where: { cooperationId: id, renews: { cooperationId: { not: id } } },
      }),
    ])
    if (childrenElsewhere + renewalsElsewhere + renewsElsewhere > 0) {
      throw new Error(
        'Kerja sama ini memegang dokumen yang menjadi induk atau pendahulu dokumen di kerja sama lain, atau memperpanjang dokumen di kerja sama lain. Hapus dokumen tersebut satu per satu lewat halaman dokumen supaya induk dan status perpanjangannya tetap benar.',
      )
    }
    if (!isAdmin(String(scope.role))) {
      const otherUnitDocuments = ids
        ? await prisma.cooperationDocument.count({
            where: { cooperationId: id, ownerUnitId: { notIn: ids } },
          })
        : 0
      if (otherUnitDocuments > 0) {
        throw new Error(
          'Kerja sama memiliki dokumen dari unit lain. Hanya Super Admin yang dapat menghapusnya.',
        )
      }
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
