import { randomUUID } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import {
  canInputCooperation,
  requireScope,
  scopedOrganizationalUnitIds,
} from '@/lib/rbac'
import { canChooseOwnerUnit, isAutoValidatedRole } from '@/lib/roles'
import { proposingUnitMessage } from '@/lib/org-tree'
import { writeAuditLog } from '@/lib/audit'
import { deleteObject, putObject, signedDownloadUrl } from '@/lib/s3'
import {
  futureIssueDateMessage,
  mouRequirementMessage,
  singleMouMessage,
} from '@/lib/document-rules'

type Scope = Awaited<ReturnType<typeof requireScope>>
export type DocumentSource = 'LINK' | 'UPLOAD'

const MAX_FILE_SIZE = 10 * 1024 * 1024
const ALLOWED_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/png',
  'image/jpeg',
]

export function validateDocumentInput(input: {
  documentSource?: DocumentSource
  fileUrl?: string
}) {
  const source = input.documentSource ?? 'LINK'
  if (source === 'LINK') {
    if (!input.fileUrl) throw new Error('URL dokumen wajib diisi')
    let valid = false
    try {
      const { protocol } = new URL(input.fileUrl)
      valid = protocol === 'https:' || protocol === 'http:'
    } catch {
      valid = false
    }
    if (!valid) throw new Error('URL dokumen harus berupa link http:// atau https://')
    return source
  }
  throw new Error('UPLOAD_REQUIRES_OBJECT_STORAGE_INTEGRATION')
}

function text(formData: FormData, name: string) {
  const value = formData.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

// Kalau insert DB gagal setelah file terunggah, hapus file supaya tidak yatim di bucket.
async function cleanupOnFailure<T>(filePath: string | undefined, fn: () => Promise<T>) {
  try {
    return await fn()
  } catch (e) {
    if (filePath) await deleteObject(filePath).catch((err) => console.error(err))
    throw e
  }
}

type FileInput = {
  fileUrl?: string
  filePath?: string
  mimeType?: string
  fileSize?: number
}

// Baca link atau file dari form. File langsung diunggah ke S3 di sini,
// jadi semua validasi lain harus selesai SEBELUM fungsi ini dipanggil.
async function readFileInput(
  formData: FormData,
  source: DocumentSource,
  keyPrefix: string,
): Promise<FileInput> {
  if (source === 'LINK') {
    const fileUrl = text(formData, 'fileUrl')
    validateDocumentInput({ documentSource: 'LINK', fileUrl })
    return { fileUrl }
  }
  const file = formData.get('file')
  if (!(file instanceof File) || file.size === 0) {
    throw new Error('Pilih file yang akan diunggah')
  }
  if (file.size > MAX_FILE_SIZE) throw new Error('Ukuran file maksimal 10 MB')
  if (!ALLOWED_TYPES.includes(file.type)) {
    throw new Error('Tipe file harus PDF, Word, PNG, atau JPG')
  }
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
  const filePath = `${keyPrefix}/${randomUUID()}-${safeName}`
  await putObject(filePath, Buffer.from(await file.arrayBuffer()), file.type)
  return { filePath, mimeType: file.type, fileSize: file.size }
}

function optionalDate(formData: FormData, name: string) {
  const value = text(formData, name)
  if (!value) return undefined
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) throw new Error('Format tanggal tidak valid')
  return date
}

// Aturan induk: MOU tanpa induk; PKS hanya ke MOU; IA ke MOU atau PKS.
// Induk harus satu mitra (boleh beda kerja sama); tanggal anak tidak boleh keluar dari rentang induk.
export async function checkParentDocument(input: {
  cooperationId: string
  documentType: string
  parentDocumentId?: string
  startDate?: Date
  endDate?: Date
}) {
  const { documentType, parentDocumentId } = input
  if (!parentDocumentId) return
  if (documentType === 'MOU') throw new Error('MOU tidak boleh memiliki dokumen induk')

  const [parent, own] = await Promise.all([
    prisma.cooperationDocument.findUnique({
      where: { id: parentDocumentId },
      select: {
        documentType: true,
        startDate: true,
        endDate: true,
        cooperation: { select: { partnerId: true } },
      },
    }),
    prisma.cooperation.findUnique({
      where: { id: input.cooperationId },
      select: { partnerId: true },
    }),
  ])
  if (!parent) throw new Error('Dokumen induk tidak ditemukan')
  if (!own) throw new Error('NOT_FOUND')
  if (parent.cooperation.partnerId !== own.partnerId) {
    throw new Error('Dokumen induk harus berada pada mitra yang sama')
  }
  if (documentType === 'PKS' && parent.documentType !== 'MOU') {
    throw new Error('PKS hanya boleh mengacu ke MOU')
  }
  if (documentType === 'IA' && parent.documentType === 'IA') {
    throw new Error('IA hanya boleh mengacu ke MOU atau PKS')
  }
  if (input.startDate && parent.startDate && input.startDate < parent.startDate) {
    throw new Error('Tanggal mulai tidak boleh sebelum tanggal mulai dokumen induk')
  }
  if (input.endDate && parent.endDate && input.endDate > parent.endDate) {
    throw new Error('Tanggal berakhir tidak boleh melewati tanggal berakhir dokumen induk')
  }
}

// Perpanjangan: dokumen lama satu mitra, jenis sama, belum diperpanjang, dan belum punya
// perpanjangan lain yang diajukan atau tervalidasi.
async function checkRenewal(input: {
  cooperationId: string
  documentType: string
  renewsDocumentId?: string
}) {
  if (!input.renewsDocumentId) return
  const [old, own, pending] = await Promise.all([
    prisma.cooperationDocument.findUnique({
      where: { id: input.renewsDocumentId },
      select: {
        documentType: true,
        supersededAt: true,
        cooperation: { select: { partnerId: true } },
      },
    }),
    prisma.cooperation.findUnique({
      where: { id: input.cooperationId },
      select: { partnerId: true },
    }),
    prisma.cooperationDocument.count({
      where: {
        renewsDocumentId: input.renewsDocumentId,
        validationStatus: { not: 'DITOLAK' },
      },
    }),
  ])
  if (!old) throw new Error('Dokumen yang diperpanjang tidak ditemukan')
  if (!own) throw new Error('NOT_FOUND')
  if (old.cooperation.partnerId !== own.partnerId) {
    throw new Error('Dokumen yang diperpanjang harus pada mitra yang sama')
  }
  if (old.documentType !== input.documentType) {
    throw new Error('Perpanjangan harus berjenis sama dengan dokumen lama')
  }
  if (old.supersededAt) throw new Error('Dokumen tersebut sudah diperpanjang')
  if (pending > 0) {
    throw new Error('Dokumen tersebut sudah memiliki perpanjangan yang diajukan atau divalidasi.')
  }
}

// Fakultas tempat sebuah unit berada (unit itu sendiri jika FACULTY). Kerja sama milik Institut
// tidak punya fakultas dan dianggap payung bagi semua fakultas.
async function inSameFaculty(writerUnitId: string, ownerUnitId: string) {
  const units = await prisma.organizationalUnit.findMany({
    select: { id: true, parentId: true, type: true },
  })
  const byId = new Map(units.map((u) => [u.id, u]))
  const facultyOf = (unitId: string) => {
    let cursor = byId.get(unitId)
    for (let step = 0; cursor && step < 10; step++) {
      if (cursor.type === 'FACULTY') return cursor.id
      cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined
    }
    return null
  }
  const ownerFaculty = facultyOf(ownerUnitId)
  if (!ownerFaculty) return true
  return facultyOf(writerUnitId) === ownerFaculty
}

// PKS dan IA hanya boleh dibuat jika mitra punya MOU (belum ditolak) di kerja sama mana pun.
async function checkPartnerHasMou(cooperationId: string, documentType: string) {
  if (documentType === 'MOU') return
  const cooperation = await prisma.cooperation.findUnique({
    where: { id: cooperationId },
    select: { partnerId: true },
  })
  if (!cooperation) throw new Error('NOT_FOUND')
  const mouCount = await prisma.cooperationDocument.count({
    where: {
      documentType: 'MOU',
      validationStatus: { not: 'DITOLAK' },
      cooperation: { partnerId: cooperation.partnerId },
    },
  })
  const message = mouRequirementMessage(documentType, mouCount)
  if (message) throw new Error(message)
}

// Satu MOU per mitra: MOU baru hanya sebagai perpanjangan dari MOU hidup
// (tidak ditolak dan belum diperpanjang) milik mitra itu.
async function checkSingleMou(
  cooperationId: string,
  documentType: string,
  renewsDocumentId?: string,
) {
  if (documentType !== 'MOU') return
  const cooperation = await prisma.cooperation.findUnique({
    where: { id: cooperationId },
    select: { partnerId: true },
  })
  if (!cooperation) throw new Error('NOT_FOUND')
  const live = await prisma.cooperationDocument.findMany({
    where: {
      documentType: 'MOU',
      supersededAt: null,
      closedAt: null,
      validationStatus: { not: 'DITOLAK' },
      cooperation: { partnerId: cooperation.partnerId },
    },
    select: { id: true },
  })
  const message = singleMouMessage(
    live.map((d) => d.id),
    renewsDocumentId,
  )
  if (message) throw new Error(message)
}

export async function saveCooperationDocument(scope: Scope, formData: FormData) {
  if (!canInputCooperation(String(scope.role))) throw new Error('FORBIDDEN')
  const cooperationId = text(formData, 'cooperationId')
  const title = text(formData, 'title')
  const documentType = text(formData, 'documentType')
  const source = text(formData, 'documentSource')

  if (!title) throw new Error('Judul dokumen wajib diisi')
  if (!['MOU', 'PKS', 'IA'].includes(documentType)) {
    throw new Error('Tipe dokumen tidak valid')
  }
  if (source !== 'LINK' && source !== 'UPLOAD') throw new Error('Pilih sumber dokumen')

  const issueDate = optionalDate(formData, 'issueDate')
  const startDate = optionalDate(formData, 'startDate')
  const endDate = optionalDate(formData, 'endDate')
  const futureMessage = futureIssueDateMessage(issueDate)
  if (futureMessage) throw new Error(futureMessage)
  if (!endDate && (documentType === 'MOU' || documentType === 'PKS')) {
    throw new Error('Tanggal berakhir wajib diisi untuk MOU dan PKS')
  }
  if (startDate && endDate && endDate < startDate) {
    throw new Error('Tanggal berakhir tidak boleh sebelum tanggal mulai')
  }

  const cooperation = await prisma.cooperation.findUnique({
    where: { id: cooperationId },
    select: { id: true, organizationalUnitId: true },
  })
  if (!cooperation) throw new Error('NOT_FOUND')
  const ids = await scopedOrganizationalUnitIds(scope)
  const ownsCooperation = ids === undefined || ids.includes(cooperation.organizationalUnitId)
  // Super Admin dan LPPM menginput atas nama unit lain. Kosong = unit pemilik kerja sama.
  const chooser = canChooseOwnerUnit(String(scope.role))
  const ownerUnitId = chooser
    ? text(formData, 'ownerUnitId') || cooperation.organizationalUnitId
    : scope.organizationalUnitId
  if (!ownerUnitId) throw new Error('FORBIDDEN_SCOPE')
  if (chooser) {
    const unit = await prisma.organizationalUnit.findUnique({
      where: { id: ownerUnitId },
      select: { id: true, type: true },
    })
    if (!unit) throw new Error('NOT_FOUND')
    const unitMessage = proposingUnitMessage(unit.type)
    if (unitMessage) throw new Error(unitMessage)
    if (ids && !ids.includes(ownerUnitId)) throw new Error('FORBIDDEN_SCOPE')
  }

  const parentDocumentId = text(formData, 'parentDocumentId') || undefined
  if (!ownsCooperation) {
    if (!(await inSameFaculty(ownerUnitId, cooperation.organizationalUnitId))) {
      throw new Error(
        'Kerja sama ini milik fakultas lain. Anda hanya dapat menambah dokumen pada kerja sama di fakultas Anda.',
      )
    }
    if (documentType === 'MOU') {
      throw new Error('Unit lain hanya dapat menambah PKS atau IA pada kerja sama ini.')
    }
    if (!parentDocumentId) {
      throw new Error('Pilih dokumen induk (MOU atau PKS) untuk dokumen ini.')
    }
  }

  const renewsDocumentId = text(formData, 'renewsDocumentId') || undefined
  await checkRenewal({ cooperationId, documentType, renewsDocumentId })
  if (renewsDocumentId && ids) {
    const old = await prisma.cooperationDocument.findUnique({
      where: { id: renewsDocumentId },
      select: { ownerUnitId: true },
    })
    const oldOwnerUnitId = old?.ownerUnitId ?? cooperation.organizationalUnitId
    if (!ids.includes(oldOwnerUnitId)) throw new Error('FORBIDDEN_SCOPE')
  }
  await checkParentDocument({
    cooperationId,
    documentType,
    parentDocumentId,
    startDate,
    endDate,
  })
  await checkPartnerHasMou(cooperationId, documentType)
  await checkSingleMou(cooperationId, documentType, renewsDocumentId)

  const { fileUrl, filePath, mimeType, fileSize } = await readFileInput(
    formData,
    source,
    `cooperations/${cooperationId}`,
  )

  // Input LPPM langsung tervalidasi; perpanjangan langsung menandai dokumen lama.
  const autoValidate = isAutoValidatedRole(String(scope.role))
  const validatedNow = new Date()
  const createDocument = () =>
    prisma.cooperationDocument.create({
      data: {
        cooperationId,
        ownerUnitId,
        documentType: documentType as 'MOU' | 'PKS' | 'IA',
        documentNumber: text(formData, 'documentNumber') || undefined,
        parentDocumentId,
        renewsDocumentId,
        title,
        documentSource: source,
        fileUrl,
        filePath,
        mimeType,
        fileSize,
        issueDate,
        startDate,
        endDate,
        uploadedById: scope.userId,
        ...(autoValidate
          ? {
              validationStatus: 'TERVALIDASI' as const,
              validatedById: scope.userId,
              validatedAt: validatedNow,
            }
          : {}),
      },
    })
  const document = await cleanupOnFailure(filePath, async () => {
    if (autoValidate && renewsDocumentId) {
      const [created] = await prisma.$transaction([
        createDocument(),
        prisma.cooperationDocument.update({
          where: { id: renewsDocumentId },
          data: { supersededAt: validatedNow },
        }),
      ])
      return created
    }
    return createDocument()
  })
  await writeAuditLog({
    userId: scope.userId,
    action: 'document.create',
    entityType: 'CooperationDocument',
    entityId: document.id,
    newValue: document,
  })
  if (autoValidate && renewsDocumentId) {
    await writeAuditLog({
      userId: scope.userId,
      action: 'document.renew',
      entityType: 'CooperationDocument',
      entityId: renewsDocumentId,
      newValue: { renewedBy: document.id, title: document.title },
    })
  }
  revalidatePath('/')
  return document
}

export async function saveActivityDocument(scope: Scope, formData: FormData) {
  if (!canInputCooperation(String(scope.role))) throw new Error('FORBIDDEN')
  const activityId = text(formData, 'activityId')
  const title = text(formData, 'title')
  const source = text(formData, 'documentSource')

  if (!title) throw new Error('Judul dokumen wajib diisi')
  if (source !== 'LINK' && source !== 'UPLOAD') throw new Error('Pilih sumber dokumen')

  const activity = await prisma.cooperationActivity.findUnique({
    where: { id: activityId },
    select: { id: true, organizationalUnitId: true },
  })
  if (!activity) throw new Error('NOT_FOUND')
  const ids = await scopedOrganizationalUnitIds(scope)
  if (ids && !ids.includes(activity.organizationalUnitId)) {
    throw new Error('FORBIDDEN_SCOPE')
  }

  const { fileUrl, filePath, mimeType, fileSize } = await readFileInput(
    formData,
    source,
    `activities/${activityId}`,
  )

  const document = await cleanupOnFailure(filePath, () => prisma.activityDocument.create({
    data: {
      activityId,
      title,
      documentType: text(formData, 'documentType') || undefined,
      documentSource: source,
      fileUrl,
      filePath,
      mimeType,
      fileSize,
      uploadedById: scope.userId,
      ...(isAutoValidatedRole(String(scope.role))
        ? {
            validationStatus: 'TERVALIDASI' as const,
            validatedById: scope.userId,
            validatedAt: new Date(),
          }
        : {}),
    },
  }))
  await writeAuditLog({
    userId: scope.userId,
    action: 'activity_document.create',
    entityType: 'ActivityDocument',
    entityId: document.id,
    newValue: document,
  })
  revalidatePath('/')
  return document
}

// URL tujuan untuk membuka dokumen: link langsung, atau link sementara dari S3.
export async function resolveDocumentUrl(_scope: Scope, id: string) {
  const document =
    (await prisma.cooperationDocument.findUnique({ where: { id } })) ??
    (await prisma.activityDocument.findUnique({ where: { id } }))
  if (!document) throw new Error('NOT_FOUND')
  if (document.documentSource === 'UPLOAD') {
    if (!document.filePath) throw new Error('File tidak ditemukan')
    return signedDownloadUrl(document.filePath)
  }
  if (!document.fileUrl) throw new Error('Link dokumen kosong')
  return document.fileUrl
}
