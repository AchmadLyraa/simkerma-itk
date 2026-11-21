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
import { validateDocumentInput, type DocumentSource } from '@/lib/documents'

// Baca terbuka: cukup login. canEdit hanya untuk tombol UI; penjaga sebenarnya ada di action tulis.
export async function listCooperationDocuments(cooperationId: string) {
  const scope = await requireScope()
  const cooperation = await prisma.cooperation.findUnique({
    where: { id: cooperationId },
    select: { organizationalUnitId: true },
  })
  if (!cooperation) throw new Error('NOT_FOUND')
  const ids = await scopedOrganizationalUnitIds(scope)
  const canEdit =
    canInputCooperation(String(scope.role)) &&
    (ids === undefined || ids.includes(cooperation.organizationalUnitId))
  const documents = await prisma.cooperationDocument.findMany({
    where: { cooperationId },
    orderBy: { createdAt: 'desc' },
  })
  return { canEdit, documents }
}

export async function deleteCooperationDocument(id: string) {
  return safe(async () => {
    const scope = await requireScope()
    if (!canInputCooperation(String(scope.role))) throw new Error('FORBIDDEN')
    const document = await prisma.cooperationDocument.findUnique({
      where: { id },
      include: { cooperation: { select: { organizationalUnitId: true } } },
    })
    if (!document) throw new Error('NOT_FOUND')
    const ids = await scopedOrganizationalUnitIds(scope)
    if (ids && !ids.includes(document.cooperation.organizationalUnitId)) {
      throw new Error('FORBIDDEN_SCOPE')
    }
    if (document.validationStatus === 'TERVALIDASI' && !isAdmin(String(scope.role))) {
      throw new Error('Dokumen yang sudah divalidasi hanya dapat dihapus Super Admin.')
    }
    await prisma.cooperationDocument.delete({ where: { id } })
    if (document.documentSource === 'UPLOAD' && document.filePath) {
      // Gagal hapus file di bucket tidak boleh menggagalkan penghapusan data.
      await deleteObject(document.filePath).catch((e) => console.error(e))
    }
    await writeAuditLog({
      userId: scope.userId,
      action: 'document.delete',
      entityType: 'CooperationDocument',
      entityId: id,
      oldValue: {
        title: document.title,
        documentType: document.documentType,
        cooperationId: document.cooperationId,
      },
    })
    revalidatePath('/')
  })
}

export async function createActivityDocument(input: {
  activityId: string
  title: string
  documentSource?: DocumentSource
  filePath?: string
  fileUrl?: string
  mimeType?: string
  fileSize?: number
  documentType?: string
}) {
  return safe(async () => {
    const scope = await requireScope()
    if (!canInputCooperation(String(scope.role))) throw new Error('FORBIDDEN')
    if (!input.title?.trim()) throw new Error('Judul dokumen wajib diisi')
    const documentSource = validateDocumentInput(input)
    const activity = await prisma.cooperationActivity.findUnique({
      where: { id: input.activityId },
      select: { id: true, organizationalUnitId: true },
    })
    if (!activity) throw new Error('NOT_FOUND')
    const ids = await scopedOrganizationalUnitIds(scope)
    if (ids && !ids.includes(activity.organizationalUnitId)) {
      throw new Error('FORBIDDEN_SCOPE')
    }
    const row = await prisma.activityDocument.create({
      data: {
        activityId: input.activityId,
        title: input.title.trim(),
        documentSource,
        filePath: input.filePath,
        fileUrl: input.fileUrl,
        mimeType: input.mimeType,
        fileSize: input.fileSize,
        documentType: input.documentType,
        uploadedById: scope.userId,
      },
    })
    await writeAuditLog({
      userId: scope.userId,
      action: 'activity_document.create',
      entityType: 'ActivityDocument',
      entityId: row.id,
      newValue: row,
    })
    return row
  })
}
