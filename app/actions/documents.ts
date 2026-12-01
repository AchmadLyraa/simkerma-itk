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
import { checkParentDocument } from '@/lib/documents'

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
    isAdmin: isAdmin(String(scope.role)),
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

function parseDate(value?: string) {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) throw new Error('Format tanggal tidak valid')
  return date
}

async function writableDocument(id: string) {
  const scope = await requireScope()
  if (!canInputCooperation(String(scope.role))) throw new Error('FORBIDDEN')
  const existing = await prisma.cooperationDocument.findUnique({
    where: { id },
    include: { cooperation: { select: { organizationalUnitId: true } } },
  })
  if (!existing) throw new Error('NOT_FOUND')
  const ids = await scopedOrganizationalUnitIds(scope)
  if (ids && !ids.includes(existing.cooperation.organizationalUnitId)) {
    throw new Error('FORBIDDEN_SCOPE')
  }
  return { scope, existing }
}

export async function updateCooperationDocument(
  id: string,
  input: {
    title: string
    documentNumber?: string
    issueDate?: string
    startDate?: string
    endDate?: string
  },
) {
  return safe(async () => {
    const { scope, existing } = await writableDocument(id)
    // Dokumen tervalidasi = arsip resmi yang terkunci.
    if (existing.validationStatus === 'TERVALIDASI' && !isAdmin(String(scope.role))) {
      throw new Error('Dokumen yang sudah divalidasi hanya dapat diubah Super Admin.')
    }
    const title = input.title?.trim()
    if (!title) throw new Error('Judul dokumen wajib diisi')
    const issueDate = parseDate(input.issueDate)
    const startDate = parseDate(input.startDate)
    const endDate = parseDate(input.endDate)
    if (startDate && endDate && endDate < startDate) {
      throw new Error('Tanggal berakhir tidak boleh sebelum tanggal mulai')
    }
    if (!endDate && (existing.documentType === 'MOU' || existing.documentType === 'PKS')) {
      throw new Error('Tanggal berakhir wajib diisi untuk MOU dan PKS')
    }
    await checkParentDocument({
      cooperationId: existing.cooperationId,
      documentType: existing.documentType,
      parentDocumentId: existing.parentDocumentId ?? undefined,
      startDate: startDate ?? undefined,
      endDate: endDate ?? undefined,
    })
    const earlier = startDate
      ? await prisma.cooperationDocument.count({
          where: { parentDocumentId: id, startDate: { lt: startDate } },
        })
      : 0
    const later = endDate
      ? await prisma.cooperationDocument.count({
          where: { parentDocumentId: id, endDate: { gt: endDate } },
        })
      : 0
    if (earlier + later > 0) {
      throw new Error('Tanggal baru membuat dokumen turunan keluar dari rentang induknya.')
    }

    // Dokumen ditolak yang diperbaiki otomatis diajukan ulang ke LPPM.
    const resubmit = existing.validationStatus === 'DITOLAK'
    const row = await prisma.cooperationDocument.update({
      where: { id },
      data: {
        title,
        documentNumber: input.documentNumber?.trim() || null,
        issueDate,
        startDate,
        endDate,
        ...(resubmit
          ? {
              validationStatus: 'MENUNGGU_VALIDASI' as const,
              validationNote: null,
              validatedAt: null,
              validatedById: null,
            }
          : {}),
      },
    })
    await writeAuditLog({
      userId: scope.userId,
      action: 'document.update',
      entityType: 'CooperationDocument',
      entityId: id,
      oldValue: {
        title: existing.title,
        documentNumber: existing.documentNumber,
        startDate: existing.startDate,
        endDate: existing.endDate,
        validationStatus: existing.validationStatus,
      },
      newValue: {
        title: row.title,
        documentNumber: row.documentNumber,
        startDate: row.startDate,
        endDate: row.endDate,
        resubmitted: resubmit,
      },
    })
    revalidatePath('/')
    return { id: row.id }
  })
}

// Penanda saja, bukan perubahan isi: boleh dilakukan pemilik unit walau dokumen sudah tervalidasi.
export async function setDocumentSuperseded(id: string, superseded: boolean) {
  return safe(async () => {
    const { scope, existing } = await writableDocument(id)
    await prisma.cooperationDocument.update({
      where: { id },
      data: { supersededAt: superseded ? new Date() : null },
    })
    await writeAuditLog({
      userId: scope.userId,
      action: superseded ? 'document.supersede' : 'document.unsupersede',
      entityType: 'CooperationDocument',
      entityId: id,
      newValue: { title: existing.title },
    })
    revalidatePath('/')
  })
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
