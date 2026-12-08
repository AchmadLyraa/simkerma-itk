'use server'

import ExcelJS from 'exceljs'
import { prisma } from '@/lib/prisma'
import { requireScope } from '@/lib/rbac'
import { safe } from '@/lib/error-message'
import { buildCooperationFilters, type CooperationFilters } from '@/lib/cooperation-filters'
import { listPartnerOverview } from '@/lib/partner-overview'
import type { PartnerOverviewFilters } from '@/lib/document-rules'
import {
  expiryLabel,
  getExpiryStatus,
  validationLabel,
  type ValidationStatus,
} from '@/lib/document-status'

type DocumentWhere = NonNullable<Parameters<typeof prisma.cooperationDocument.findMany>[0]>['where']

const activityStatusLabel: Record<string, string> = {
  ONGOING: 'Berjalan',
  COMPLETED: 'Selesai',
  CANCELLED: 'Dibatalkan',
}

function fileSlug(text: string) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
}

async function loadDocuments(where: DocumentWhere) {
  return prisma.cooperationDocument.findMany({
    where,
    include: {
      cooperation: {
        select: {
          name: true,
          partner: { select: { name: true } },
          organizationalUnit: { select: { name: true } },
          createdBy: { select: { name: true } },
        },
      },
      ownerUnit: { select: { name: true } },
      uploadedBy: { select: { name: true } },
    },
    orderBy: [{ cooperation: { name: 'asc' } }, { documentType: 'asc' }],
  })
}

type ExportDocument = Awaited<ReturnType<typeof loadDocuments>>[number]

// Satu baris per dokumen.
function addDocumentSheet(workbook: ExcelJS.Workbook, documents: ExportDocument[]) {
  const sheet = workbook.addWorksheet('Dokumen kerja sama')
  sheet.columns = [
    { header: 'Kerja sama', key: 'cooperation', width: 36 },
    { header: 'Mitra', key: 'partner', width: 28 },
    { header: 'Unit pemilik', key: 'unit', width: 28 },
    { header: 'Unit dokumen', key: 'docUnit', width: 28 },
    { header: 'Diinput oleh', key: 'creator', width: 22 },
    { header: 'Tipe', key: 'type', width: 8 },
    { header: 'Judul dokumen', key: 'title', width: 36 },
    { header: 'Nomor', key: 'number', width: 20 },
    { header: 'Tanggal mulai', key: 'start', width: 14 },
    { header: 'Tanggal berakhir', key: 'end', width: 16 },
    { header: 'Masa berlaku', key: 'expiry', width: 16 },
    { header: 'Validasi', key: 'validation', width: 18 },
    { header: 'Pengunggah', key: 'uploader', width: 22 },
  ]
  sheet.getRow(1).font = { bold: true }
  sheet.views = [{ state: 'frozen', ySplit: 1 }]

  for (const d of documents) {
    const expiry = d.supersededAt
      ? 'Diperpanjang'
      : d.closedAt
        ? 'Selesai (tidak diperpanjang)'
        : d.validationStatus === 'DITOLAK'
          ? 'Ditolak, tidak dipantau'
          : d.validationStatus !== 'TERVALIDASI'
            ? 'Menunggu validasi'
            : expiryLabel[getExpiryStatus(d.endDate)]
    sheet.addRow({
      cooperation: d.cooperation.name,
      partner: d.cooperation.partner.name,
      unit: d.cooperation.organizationalUnit.name,
      docUnit: d.ownerUnit?.name ?? d.cooperation.organizationalUnit.name,
      creator: d.cooperation.createdBy.name,
      type: d.documentType,
      title: d.title,
      number: d.documentNumber ?? '',
      start: d.startDate ?? '',
      end: d.endDate ?? '',
      expiry,
      validation: validationLabel[d.validationStatus as ValidationStatus],
      uploader: d.uploadedBy.name,
    })
  }
  sheet.getColumn('start').numFmt = 'dd/mm/yyyy'
  sheet.getColumn('end').numFmt = 'dd/mm/yyyy'
}

async function toResult(workbook: ExcelJS.Workbook, prefix: string, count: number) {
  const buffer = await workbook.xlsx.writeBuffer()
  const stamp = new Date().toISOString().slice(0, 10)
  return {
    filename: `${prefix}-${stamp}.xlsx`,
    base64: Buffer.from(buffer).toString('base64'),
    count,
  }
}

// Satu baris per dokumen, mengikuti filter tampilan "Per kerja sama". Tidak memuat data peserta.
export async function exportCooperationDocuments(filters: CooperationFilters = {}) {
  return safe(async () => {
    await requireScope()
    const { where, docWhere } = buildCooperationFilters(filters)
    const documents = await loadDocuments({ ...docWhere, cooperation: where })
    const workbook = new ExcelJS.Workbook()
    addDocumentSheet(workbook, documents)
    return toResult(workbook, 'kerja-sama', documents.length)
  })
}

// Semua dokumen dari mitra yang lolos filter tampilan "Per mitra".
export async function exportPartnerOverviewDocuments(filters: PartnerOverviewFilters = {}) {
  return safe(async () => {
    await requireScope()
    const partners = await listPartnerOverview(filters)
    const documents = await loadDocuments({
      cooperation: { partnerId: { in: partners.map((p) => p.id) } },
    })
    const workbook = new ExcelJS.Workbook()
    addDocumentSheet(workbook, documents)
    return toResult(workbook, 'mitra', documents.length)
  })
}

// Satu mitra: dokumen, kegiatan, dan bukti kegiatan dari semua kerja samanya.
export async function exportPartnerDetail(partnerId: string) {
  return safe(async () => {
    await requireScope()
    const partner = await prisma.partner.findUnique({
      where: { id: partnerId },
      select: { id: true, name: true },
    })
    if (!partner) throw new Error('NOT_FOUND')

    const [documents, activities] = await Promise.all([
      loadDocuments({ cooperation: { partnerId } }),
      prisma.cooperationActivity.findMany({
        where: { cooperation: { partnerId } },
        include: {
          cooperation: { select: { name: true } },
          organizationalUnit: { select: { name: true } },
          _count: { select: { participants: true } },
          documents: {
            select: {
              title: true,
              documentType: true,
              validationStatus: true,
              documentSource: true,
              fileUrl: true,
            },
            orderBy: { createdAt: 'asc' },
          },
        },
        orderBy: [{ cooperation: { name: 'asc' } }, { startDate: 'desc' }],
      }),
    ])

    const workbook = new ExcelJS.Workbook()
    addDocumentSheet(workbook, documents)

    const activitySheet = workbook.addWorksheet('Kegiatan')
    activitySheet.columns = [
      { header: 'Kerja sama', key: 'cooperation', width: 36 },
      { header: 'Jenis kegiatan', key: 'type', width: 18 },
      { header: 'Nama kegiatan', key: 'name', width: 36 },
      { header: 'Program studi pelaksana', key: 'unit', width: 28 },
      { header: 'Tanggal mulai', key: 'start', width: 14 },
      { header: 'Tanggal selesai', key: 'end', width: 14 },
      { header: 'Status', key: 'status', width: 14 },
      { header: 'Jumlah peserta', key: 'participants', width: 16 },
      { header: 'Jumlah bukti', key: 'evidence', width: 14 },
    ]
    activitySheet.getRow(1).font = { bold: true }
    activitySheet.views = [{ state: 'frozen', ySplit: 1 }]
    for (const a of activities) {
      activitySheet.addRow({
        cooperation: a.cooperation.name,
        type: a.activityType,
        name: a.activityName,
        unit: a.organizationalUnit.name,
        start: a.startDate ?? '',
        end: a.endDate ?? '',
        status: activityStatusLabel[a.status] ?? a.status,
        participants: a._count.participants,
        evidence: a.documents.length,
      })
    }
    activitySheet.getColumn('start').numFmt = 'dd/mm/yyyy'
    activitySheet.getColumn('end').numFmt = 'dd/mm/yyyy'

    const evidenceSheet = workbook.addWorksheet('Bukti kegiatan')
    evidenceSheet.columns = [
      { header: 'Kerja sama', key: 'cooperation', width: 36 },
      { header: 'Kegiatan', key: 'activity', width: 36 },
      { header: 'Judul bukti', key: 'title', width: 36 },
      { header: 'Jenis', key: 'type', width: 18 },
      { header: 'Validasi', key: 'validation', width: 18 },
      { header: 'Link bukti', key: 'link', width: 48 },
    ]
    evidenceSheet.getRow(1).font = { bold: true }
    evidenceSheet.views = [{ state: 'frozen', ySplit: 1 }]
    for (const a of activities) {
      for (const d of a.documents) {
        evidenceSheet.addRow({
          cooperation: a.cooperation.name,
          activity: a.activityName,
          title: d.title,
          type: d.documentType ?? '',
          validation: validationLabel[d.validationStatus as ValidationStatus],
          link:
            d.documentSource === 'LINK' && d.fileUrl
              ? { text: d.fileUrl, hyperlink: d.fileUrl }
              : 'File tersimpan di sistem',
        })
      }
    }

    return toResult(workbook, `mitra-${fileSlug(partner.name)}`, documents.length)
  })
}
