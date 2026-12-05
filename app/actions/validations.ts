'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { canValidateDocument, requireScope } from '@/lib/rbac'
import { writeAuditLog } from '@/lib/audit'
import { safe } from '@/lib/error-message'
import { resolvePage, type PaginationInput } from '@/lib/pagination'

type Decision = 'TERVALIDASI' | 'DITOLAK'

function checkDecision(decision: Decision, note?: string) {
  if (decision !== 'TERVALIDASI' && decision !== 'DITOLAK') {
    throw new Error('Keputusan tidak valid')
  }
  const clean = note?.trim() || undefined
  if (decision === 'DITOLAK' && !clean) {
    throw new Error('Catatan wajib diisi saat menolak dokumen')
  }
  return clean
}

async function requireValidator() {
  const scope = await requireScope()
  if (!canValidateDocument(String(scope.role))) throw new Error('FORBIDDEN')
  return scope
}

// Jumlah dokumen menunggu untuk badge menu. 0 untuk role non-validator, tanpa galat.
export async function getPendingValidationCount() {
  const scope = await requireScope()
  if (!canValidateDocument(String(scope.role))) return 0
  const [documents, activityDocuments] = await Promise.all([
    prisma.cooperationDocument.count({ where: { validationStatus: 'MENUNGGU_VALIDASI' } }),
    prisma.activityDocument.count({ where: { validationStatus: 'MENUNGGU_VALIDASI' } }),
  ])
  return documents + activityDocuments
}

export async function getCooperationDocumentQueue(pagination: PaginationInput = {}) {
  await requireValidator()
  const total = await prisma.cooperationDocument.count({
    where: { validationStatus: 'MENUNGGU_VALIDASI' },
  })
  const { page, pageSize, skip, take } = resolvePage(pagination, total)
  const rows = await prisma.cooperationDocument.findMany({
    where: { validationStatus: 'MENUNGGU_VALIDASI' },
    include: {
      cooperation: {
        select: {
          id: true,
          name: true,
          partner: { select: { name: true } },
          organizationalUnit: { select: { name: true } },
        },
      },
      ownerUnit: { select: { name: true } },
      uploadedBy: { select: { name: true } },
      parent: { select: { title: true, documentType: true } },
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    skip,
    take,
  })
  return { rows, total, page, pageSize }
}

export async function getActivityDocumentQueue(pagination: PaginationInput = {}) {
  await requireValidator()
  const total = await prisma.activityDocument.count({
    where: { validationStatus: 'MENUNGGU_VALIDASI' },
  })
  const { page, pageSize, skip, take } = resolvePage(pagination, total)
  const rows = await prisma.activityDocument.findMany({
    where: { validationStatus: 'MENUNGGU_VALIDASI' },
    include: {
      activity: {
        select: {
          id: true,
          activityName: true,
          organizationalUnit: { select: { name: true } },
          cooperation: {
            select: { id: true, name: true, partner: { select: { name: true } } },
          },
        },
      },
      uploadedBy: { select: { name: true } },
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    skip,
    take,
  })
  return { rows, total, page, pageSize }
}

// Riwayat gabungan dua tabel: ambil (skip + take) teratas dari tiap tabel,
// gabung, urutkan, lalu potong ke halaman yang diminta.
export async function getValidationHistory(pagination: PaginationInput = {}) {
  await requireValidator()
  const [coopTotal, activityTotal] = await Promise.all([
    prisma.cooperationDocument.count({
      where: { validationStatus: { in: ['TERVALIDASI', 'DITOLAK'] } },
    }),
    prisma.activityDocument.count({
      where: { validationStatus: { in: ['TERVALIDASI', 'DITOLAK'] } },
    }),
  ])
  const total = coopTotal + activityTotal
  const { page, pageSize, skip, take } = resolvePage(pagination, total)
  const limit = skip + take

  const [coopHistory, activityHistory] = await Promise.all([
    prisma.cooperationDocument.findMany({
      where: { validationStatus: { in: ['TERVALIDASI', 'DITOLAK'] } },
      orderBy: [{ validatedAt: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }],
      take: limit,
      select: {
        id: true,
        title: true,
        documentType: true,
        validationStatus: true,
        validationNote: true,
        validatedAt: true,
        validatedBy: { select: { name: true } },
        cooperation: { select: { name: true } },
      },
    }),
    prisma.activityDocument.findMany({
      where: { validationStatus: { in: ['TERVALIDASI', 'DITOLAK'] } },
      orderBy: [{ validatedAt: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }],
      take: limit,
      select: {
        id: true,
        title: true,
        validationStatus: true,
        validationNote: true,
        validatedAt: true,
        validatedBy: { select: { name: true } },
        activity: { select: { activityName: true } },
      },
    }),
  ])

  const rows = [
    ...coopHistory.map((d) => ({
      id: d.id,
      kind: `Dokumen ${d.documentType}`,
      title: d.title,
      context: d.cooperation.name,
      status: d.validationStatus,
      note: d.validationNote,
      by: d.validatedBy?.name ?? null,
      at: d.validatedAt,
    })),
    ...activityHistory.map((d) => ({
      id: d.id,
      kind: 'Laporan kegiatan',
      title: d.title,
      context: d.activity.activityName,
      status: d.validationStatus,
      note: d.validationNote,
      by: d.validatedBy?.name ?? null,
      at: d.validatedAt,
    })),
  ]
    .sort(
      (a, b) =>
        (b.at?.getTime() ?? 0) - (a.at?.getTime() ?? 0) ||
        (a.id < b.id ? 1 : a.id > b.id ? -1 : 0),
    )
    .slice(skip, skip + take)

  return { rows, total, page, pageSize }
}

export async function validateCooperationDocument(
  id: string,
  decision: Decision,
  note?: string,
) {
  return safe(async () => {
    const scope = await requireScope()
    if (!canValidateDocument(String(scope.role))) throw new Error('FORBIDDEN')
    const clean = checkDecision(decision, note)
    const existing = await prisma.cooperationDocument.findUnique({ where: { id } })
    if (!existing) throw new Error('NOT_FOUND')
    if (existing.validationStatus !== 'MENUNGGU_VALIDASI') {
      throw new Error('Dokumen ini sudah diproses.')
    }
    const row = await prisma.cooperationDocument.update({
      where: { id },
      data: {
        validationStatus: decision,
        validationNote: clean ?? null,
        validatedById: scope.userId,
        validatedAt: new Date(),
      },
    })
    if (decision === 'TERVALIDASI' && row.renewsDocumentId) {
      await prisma.cooperationDocument.update({
        where: { id: row.renewsDocumentId },
        data: { supersededAt: new Date() },
      })
      await writeAuditLog({
        userId: scope.userId,
        action: 'document.renew',
        entityType: 'CooperationDocument',
        entityId: row.renewsDocumentId,
        newValue: { renewedBy: id, title: existing.title },
      })
    }
    await writeAuditLog({
      userId: scope.userId,
      action: decision === 'TERVALIDASI' ? 'document.validate' : 'document.reject',
      entityType: 'CooperationDocument',
      entityId: id,
      oldValue: { validationStatus: existing.validationStatus },
      newValue: { validationStatus: row.validationStatus, note: clean, title: existing.title },
    })
    revalidatePath('/')
    return { id: row.id }
  })
}

export async function validateActivityDocument(
  id: string,
  decision: Decision,
  note?: string,
) {
  return safe(async () => {
    const scope = await requireScope()
    if (!canValidateDocument(String(scope.role))) throw new Error('FORBIDDEN')
    const clean = checkDecision(decision, note)
    const existing = await prisma.activityDocument.findUnique({ where: { id } })
    if (!existing) throw new Error('NOT_FOUND')
    if (existing.validationStatus !== 'MENUNGGU_VALIDASI') {
      throw new Error('Dokumen ini sudah diproses.')
    }
    const row = await prisma.activityDocument.update({
      where: { id },
      data: {
        validationStatus: decision,
        validationNote: clean ?? null,
        validatedById: scope.userId,
        validatedAt: new Date(),
      },
    })
    await writeAuditLog({
      userId: scope.userId,
      action:
        decision === 'TERVALIDASI'
          ? 'activity_document.validate'
          : 'activity_document.reject',
      entityType: 'ActivityDocument',
      entityId: id,
      oldValue: { validationStatus: existing.validationStatus },
      newValue: { validationStatus: row.validationStatus, note: clean, title: existing.title },
    })
    revalidatePath('/')
    return { id: row.id }
  })
}
