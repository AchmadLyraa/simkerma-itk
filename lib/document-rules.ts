import { getExpiryStatus, type ExpiryStatus } from './document-status'

export type RuleDocument = {
  documentType: string
  validationStatus: string
  endDate: Date | string | null
}

export type PartnerDocument = RuleDocument & {
  supersededAt: Date | string | null
}

export type PartnerSummary = {
  mouStatus: ExpiryStatus | null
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

// Ringkasan satu mitra dari semua dokumen di semua kerja samanya.
export function summarizePartnerDocuments(
  docs: PartnerDocument[],
  now: Date = new Date(),
): PartnerSummary {
  const latestMou = pickLatestMou(docs)
  const live = docs.filter((d) => d.validationStatus === 'TERVALIDASI' && !d.supersededAt)
  return {
    mouStatus: latestMou ? getExpiryStatus(latestMou.endDate, now) : null,
    mouEndDate: latestMou ? latestMou.endDate : null,
    pksCount: live.filter((d) => d.documentType === 'PKS').length,
    iaCount: live.filter((d) => d.documentType === 'IA').length,
    pendingCount: docs.filter((d) => d.validationStatus === 'MENUNGGU_VALIDASI').length,
  }
}

export { getExpiryStatus }
