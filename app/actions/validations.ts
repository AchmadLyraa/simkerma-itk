'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { canValidateDocument, requireScope } from '@/lib/rbac'
import { writeAuditLog } from '@/lib/audit'
import { safe } from '@/lib/error-message'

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

export async function getValidationQueue() {
  const scope = await requireScope()
  if (!canValidateDocument(String(scope.role))) throw new Error('FORBIDDEN')
  const [cooperationDocuments, activityDocuments] = await Promise.all([
    prisma.cooperationDocument.findMany({
      where: { validationStatus: 'MENUNGGU_VALIDASI' },
      include: {
        cooperation: { select: { id: true, name: true } },
        uploadedBy: { select: { name: true } },
      },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.activityDocument.findMany({
      where: { validationStatus: 'MENUNGGU_VALIDASI' },
      include: {
        activity: {
          select: {
            id: true,
            activityName: true,
            cooperation: { select: { id: true, name: true } },
          },
        },
        uploadedBy: { select: { name: true } },
      },
      orderBy: { createdAt: 'asc' },
    }),
  ])
  return { cooperationDocuments, activityDocuments }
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
    await writeAuditLog({
      userId: scope.userId,
      action: decision === 'TERVALIDASI' ? 'document.validate' : 'document.reject',
      entityType: 'CooperationDocument',
      entityId: id,
      oldValue: { validationStatus: existing.validationStatus },
      newValue: { validationStatus: row.validationStatus, note: clean },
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
      newValue: { validationStatus: row.validationStatus, note: clean },
    })
    revalidatePath('/')
    return { id: row.id }
  })
}
