'use server'

import ExcelJS from 'exceljs'
import { prisma } from '@/lib/prisma'
import { requireScope } from '@/lib/rbac'
import { safe } from '@/lib/error-message'
import { buildCooperationFilters, type CooperationFilters } from '@/lib/cooperation-filters'
import {
  expiryLabel,
  getExpiryStatus,
  validationLabel,
  type ValidationStatus,
} from '@/lib/document-status'

// Satu baris per dokumen, mengikuti filter yang aktif. Tidak memuat data peserta.
export async function exportCooperationDocuments(filters: CooperationFilters = {}) {
  return safe(async () => {
    await requireScope()
    const { where, docWhere } = buildCooperationFilters(filters)
    const documents = await prisma.cooperationDocument.findMany({
      where: { ...docWhere, cooperation: where },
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

    const workbook = new ExcelJS.Workbook()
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

    const buffer = await workbook.xlsx.writeBuffer()
    const stamp = new Date().toISOString().slice(0, 10)
    return {
      filename: `kerja-sama-${stamp}.xlsx`,
      base64: Buffer.from(buffer).toString('base64'),
      count: documents.length,
    }
  })
}
