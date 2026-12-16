import { getExpiryStatus, type ExpiryStatus } from './document-status'

export type RuleDocument = {
  documentType: string
  validationStatus: string
  endDate: Date | string | null
}

export type PartnerDocument = RuleDocument & {
  supersededAt: Date | string | null
  // Ditandai selesai (tidak diperpanjang) oleh LPPM atau Super Admin.
  closedAt?: Date | string | null
}

export type PartnerSummary = {
  mouStatus: ExpiryStatus | null
  // true = MOU terakhir mitra ditandai selesai: tidak dipantau dan bukan "kedaluwarsa".
  mouClosed: boolean
  mouEndDate: Date | string | null
  pksCount: number
  iaCount: number
  pendingCount: number
}

export const PARTNER_EXPIRY_FILTERS = [
  'AKTIF',
  'SEGERA_HABIS',
  'KRITIS',
  'KEDALUWARSA',
  'TANPA_MOU',
  'SELESAI',
] as const

export type PartnerOverviewFilters = {
  q?: string
  categoryId?: string
  unitId?: string
  expiry?: string
}

// "MOU terbaru" = MOU tervalidasi dengan tanggal berakhir paling akhir.
export function pickLatestMou<T extends RuleDocument>(docs: T[]): T | null {
  let latest: T | null = null
  let latestTime = Number.NEGATIVE_INFINITY
  for (const doc of docs) {
    if (doc.documentType !== 'MOU') continue
    if (doc.validationStatus !== 'TERVALIDASI') continue
    if (!doc.endDate) continue
    const time = new Date(doc.endDate).getTime()
    if (time > latestTime) {
      latest = doc
      latestTime = time
    }
  }
  return latest
}

// Pesan galat jika PKS/IA dibuat pada mitra tanpa MOU. null = lolos.
export function mouRequirementMessage(documentType: string, partnerMouCount: number) {
  if (documentType === 'MOU') return null
  if (partnerMouCount > 0) return null
  return `${documentType} tidak dapat dibuat: mitra ini belum memiliki MOU. Tambahkan MOU terlebih dahulu.`
}

// Satu MOU per mitra. liveMouIds = MOU mitra yang tidak ditolak dan belum diperpanjang.
// MOU baru hanya boleh jika belum ada MOU hidup, atau sebagai perpanjangan dari MOU hidup itu.
export function singleMouMessage(liveMouIds: string[], renewsDocumentId?: string) {
  if (liveMouIds.length === 0) return null
  if (!renewsDocumentId) {
    return 'Mitra ini sudah memiliki MOU. MOU baru hanya dapat dibuat sebagai perpanjangan: pilih "Memperpanjang dokumen" dan pilih MOU yang lama.'
  }
  if (!liveMouIds.includes(renewsDocumentId)) {
    return 'Perpanjangan harus mengacu ke MOU aktif milik mitra ini.'
  }
  return null
}

// Tanggal terbit tidak boleh di masa depan (toleransi satu hari untuk selisih zona waktu).
// Tanggal mulai berlaku di masa depan tetap boleh.
export function futureIssueDateMessage(
  issueDate: Date | null | undefined,
  now: Date = new Date(),
) {
  if (!issueDate) return null
  if (issueDate.getTime() > now.getTime() + 24 * 60 * 60 * 1000) {
    return 'Tanggal terbit tidak boleh setelah hari ini. Pakai tanggal mulai berlaku untuk tanggal di masa depan.'
  }
  return null
}

// Ringkasan satu mitra dari semua dokumen di semua kerja samanya.
export function summarizePartnerDocuments(
  docs: PartnerDocument[],
  now: Date = new Date(),
): PartnerSummary {
  // MOU yang belum ditandai selesai diutamakan; jika tidak ada, MOU terakhir yang sudah selesai.
  const openMou = pickLatestMou(docs.filter((d) => !d.closedAt))
  const latestMou = openMou ?? pickLatestMou(docs)
  const closed = !openMou && !!latestMou
  const live = docs.filter(
    (d) => d.validationStatus === 'TERVALIDASI' && !d.supersededAt && !d.closedAt,
  )
  return {
    mouStatus: latestMou && !closed ? getExpiryStatus(latestMou.endDate, now) : null,
    mouClosed: closed,
    mouEndDate: latestMou ? latestMou.endDate : null,
    pksCount: live.filter((d) => d.documentType === 'PKS').length,
    iaCount: live.filter((d) => d.documentType === 'IA').length,
    pendingCount: docs.filter((d) => d.validationStatus === 'MENUNGGU_VALIDASI').length,
  }
}

export { getExpiryStatus }
