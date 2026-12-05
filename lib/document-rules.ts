import { getExpiryStatus } from './document-status'

export type RuleDocument = {
  documentType: string
  validationStatus: string
  endDate: Date | string | null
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

export { getExpiryStatus }
