'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import {
  canInputCooperation,
  canValidateDocument,
  requireScope,
  scopedOrganizationalUnitIds,
} from '@/lib/rbac'
import { writeAuditLog } from '@/lib/audit'
import { safe } from '@/lib/error-message'
import { deleteObject } from '@/lib/s3'
import { checkParentDocument } from '@/lib/documents'
import { futureIssueDateMessage } from '@/lib/document-rules'
import { resolvePage, type PaginationInput } from '@/lib/pagination'

// Pemilik unit boleh ubah/hapus selama belum tervalidasi. LPPM dan Super Admin boleh semuanya.
function canModify(role: string, ownerInScope: boolean, status: string) {
  if (canValidateDocument(role)) return true
  return canInputCooperation(role) && ownerInScope && status !== 'TERVALIDASI'
}

function assertCanModify(role: string, ownerInScope: boolean, status: string) {
  if (canModify(role, ownerInScope, status)) return
  if (!canInputCooperation(role)) throw new Error('FORBIDDEN')
  if (!ownerInScope) throw new Error('FORBIDDEN_SCOPE')
  throw new Error(
    'Dokumen yang sudah divalidasi hanya dapat diubah atau dihapus LPPM atau Super Admin.',
  )
}

// Baca terbuka: cukup login. canEdit untuk tombol Tambah, canModify per dokumen untuk Ubah/Hapus.
export async function listCooperationDocuments(
  cooperationId: string,
  pagination: PaginationInput = {},
) {
  const scope = await requireScope()
  const role = String(scope.role)
  const cooperation = await prisma.cooperation.findUnique({
    where: { id: cooperationId },
    select: {
      name: true,
      partnerId: true,
      organizationalUnitId: true,
      partner: { select: { name: true } },
      organizationalUnit: { select: { name: true } },
    },
  })
  if (!cooperation) throw new Error('NOT_FOUND')
  const ids = await scopedOrganizationalUnitIds(scope)
  const ownsCooperation = ids === undefined || ids.includes(cooperation.organizationalUnitId)
  const canEdit = canInputCooperation(role)
  const total = await prisma.cooperationDocument.count({ where: { cooperationId } })
  const { page, pageSize, skip, take } = resolvePage(pagination, total)
  const [rows, options] = await Promise.all([
    prisma.cooperationDocument.findMany({
      where: { cooperationId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip,
      take,
      include: {
        ownerUnit: { select: { name: true } },
        uploadedBy: { select: { name: true } },
        validatedBy: { select: { name: true } },
        parent: { select: { title: true, documentType: true } },
        renews: { select: { title: true, documentType: true } },
      },
    }),
    // Opsi induk dan perpanjangan di form: SEMUA dokumen semua kerja sama mitra ini (satu MOU per
    // mitra, induk boleh lintas kerja sama), bukan satu halaman.
    prisma.cooperationDocument.findMany({
      where: { cooperation: { partnerId: cooperation.partnerId } },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        cooperationId: true,
        documentType: true,
        title: true,
        supersededAt: true,
        cooperation: { select: { name: true } },
      },
    }),
  ])
  return {
    canEdit,
    ownsCooperation,
    cooperation: {
      name: cooperation.name,
      partnerName: cooperation.partner.name,
      unitName: cooperation.organizationalUnit.name,
    },
    documents: rows.map((d) => {
      const ownerUnitId = d.ownerUnitId ?? cooperation.organizationalUnitId
      const ownerInScope = ids === undefined || ids.includes(ownerUnitId)
      return {
        ...d,
        ownerUnitName: d.ownerUnit?.name ?? cooperation.organizationalUnit.name,
        canModify: canModify(role, ownerInScope, d.validationStatus),
        canClose:
          canValidateDocument(role) &&
          d.validationStatus === 'TERVALIDASI' &&
          !d.supersededAt &&
          !d.closedAt,
        canReopen: canValidateDocument(role) && !!d.closedAt,
      }
    }),
    options: options.map((d) => ({
      id: d.id,
      documentType: d.documentType,
      title: d.title,
      supersededAt: d.supersededAt,
      label:
        d.cooperationId === cooperationId
          ? `${d.documentType}: ${d.title}`
          : `${d.documentType}: ${d.title} (kerja sama ${d.cooperation.name})`,
    })),
    total,
    page,
    pageSize,
  }
}

export async function listActivityDocuments(
  activityId: string,
  pagination: PaginationInput = {},
) {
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
  const total = await prisma.activityDocument.count({ where: { activityId } })
  const { page, pageSize, skip, take } = resolvePage(pagination, total)
  const documents = await prisma.activityDocument.findMany({
    where: { activityId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    skip,
    take,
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
    total,
    page,
    pageSize,
  }
}

function parseDate(value?: string) {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) throw new Error('Format tanggal tidak valid')
  return date
}

async function loadModifiableDocument(id: string) {
  const scope = await requireScope()
  const existing = await prisma.cooperationDocument.findUnique({
    where: { id },
    include: { cooperation: { select: { organizationalUnitId: true } } },
  })
  if (!existing) throw new Error('NOT_FOUND')
  const ids = await scopedOrganizationalUnitIds(scope)
  const ownerUnitId = existing.ownerUnitId ?? existing.cooperation.organizationalUnitId
  const ownerInScope = ids === undefined || ids.includes(ownerUnitId)
  assertCanModify(String(scope.role), ownerInScope, existing.validationStatus)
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
    const { scope, existing } = await loadModifiableDocument(id)
    const title = input.title?.trim()
    if (!title) throw new Error('Judul dokumen wajib diisi')
    const issueDate = parseDate(input.issueDate)
    const startDate = parseDate(input.startDate)
    const endDate = parseDate(input.endDate)
    const futureMessage = futureIssueDateMessage(issueDate)
    if (futureMessage) throw new Error(futureMessage)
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

export async function deleteCooperationDocument(id: string) {
  return safe(async () => {
    const { scope, existing: document } = await loadModifiableDocument(id)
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
    // Pengganti yang sudah valid dihapus: dokumen lama dipantau lagi kecuali ada pengganti valid lain.
    if (document.renewsDocumentId && document.validationStatus === 'TERVALIDASI') {
      const other = await prisma.cooperationDocument.count({
        where: {
          renewsDocumentId: document.renewsDocumentId,
          validationStatus: 'TERVALIDASI',
        },
      })
      if (other === 0) {
        await prisma.cooperationDocument.update({
          where: { id: document.renewsDocumentId },
          data: { supersededAt: null },
        })
      }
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
    const document = await prisma.activityDocument.findUnique({
      where: { id },
      include: { activity: { select: { organizationalUnitId: true } } },
    })
    if (!document) throw new Error('NOT_FOUND')
    const ids = await scopedOrganizationalUnitIds(scope)
    const ownerInScope = ids === undefined || ids.includes(document.activity.organizationalUnitId)
    assertCanModify(String(scope.role), ownerInScope, document.validationStatus)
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
