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

// Baca terbuka: cukup login. canEdit hanya untuk tombol UI; penjaga sebenarnya ada di action tulis.
export async function listCooperationDocuments(cooperationId: string) {
  const scope = await requireScope()
  const cooperation = await prisma.cooperation.findUnique({
    where: { id: cooperationId },
    select: {
      name: true,
      organizationalUnitId: true,
      partner: { select: { name: true } },
      organizationalUnit: { select: { name: true } },
    },
  })
  if (!cooperation) throw new Error('NOT_FOUND')
  const ids = await scopedOrganizationalUnitIds(scope)
  const canEdit =
    canInputCooperation(String(scope.role)) &&
    (ids === undefined || ids.includes(cooperation.organizationalUnitId))
  const documents = await prisma.cooperationDocument.findMany({
    where: { cooperationId },
    orderBy: { createdAt: 'desc' },
    include: {
      uploadedBy: { select: { name: true } },
      validatedBy: { select: { name: true } },
      parent: { select: { title: true, documentType: true } },
    },
  })
  return {
    canEdit,
    cooperation: {
      name: cooperation.name,
      partnerName: cooperation.partner.name,
      unitName: cooperation.organizationalUnit.name,
    },
    documents,
  }
}

export async function listActivityDocuments(activityId: string) {
  const scope = await requireScope()
  const activity = await prisma.cooperationActivity.findUnique({
    where: { id: activityId },
    select: { activityName: true, cooperationId: true, organizationalUnitId: true },
  })
  if (!activity) throw new Error('NOT_FOUND')
  const ids = await scopedOrganizationalUnitIds(scope)
  const canEdit =
    canInputCooperation(String(scope.role)) &&
    (ids === undefined || ids.includes(activity.organizationalUnitId))
  const documents = await prisma.activityDocument.findMany({
    where: { activityId },
    orderBy: { createdAt: 'desc' },
    include: {
      uploadedBy: { select: { name: true } },
      validatedBy: { select: { name: true } },
    },
  })
  return {
    canEdit,
    activityName: activity.activityName,
    cooperationId: activity.cooperationId,
    documents,
  }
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
    const childCount = await prisma.cooperationDocument.count({
      where: { parentDocumentId: id },
    })
    if (childCount > 0) {
      throw new Error(
        `Dokumen ini menjadi induk ${childCount} dokumen lain. Hapus dokumen turunannya dulu.`,
      )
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

export async function deleteActivityDocument(id: string) {
  return safe(async () => {
    const scope = await requireScope()
    if (!canInputCooperation(String(scope.role))) throw new Error('FORBIDDEN')
    const document = await prisma.activityDocument.findUnique({
      where: { id },
      include: { activity: { select: { organizationalUnitId: true } } },
    })
    if (!document) throw new Error('NOT_FOUND')
    const ids = await scopedOrganizationalUnitIds(scope)
    if (ids && !ids.includes(document.activity.organizationalUnitId)) {
      throw new Error('FORBIDDEN_SCOPE')
    }
    if (document.validationStatus === 'TERVALIDASI' && !isAdmin(String(scope.role))) {
      throw new Error('Dokumen yang sudah divalidasi hanya dapat dihapus Super Admin.')
    }
    await prisma.activityDocument.delete({ where: { id } })
    if (document.documentSource === 'UPLOAD' && document.filePath) {
      await deleteObject(document.filePath).catch((e) => console.error(e))
    }
    await writeAuditLog({
      userId: scope.userId,
      action: 'activity_document.delete',
      entityType: 'ActivityDocument',
      entityId: id,
      oldValue: { title: document.title, activityId: document.activityId },
    })
    revalidatePath('/')
  })
}
