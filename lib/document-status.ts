export const CRITICAL_MONTHS = 3
export const WARNING_MONTHS = 6

export type ExpiryStatus =
  | 'KEDALUWARSA'
  | 'KRITIS'
  | 'SEGERA_HABIS'
  | 'AKTIF'
  | 'TANPA_TANGGAL'

export function addMonths(date: Date, months: number) {
  const next = new Date(date)
  next.setMonth(next.getMonth() + months)
  return next
}

export function getExpiryStatus(
  endDate: Date | string | null | undefined,
  now: Date = new Date(),
): ExpiryStatus {
  if (!endDate) return 'TANPA_TANGGAL'
  const end = new Date(endDate)
  if (end < now) return 'KEDALUWARSA'
  if (end <= addMonths(now, CRITICAL_MONTHS)) return 'KRITIS'
  if (end <= addMonths(now, WARNING_MONTHS)) return 'SEGERA_HABIS'
  return 'AKTIF'
}

export const expiryLabel: Record<ExpiryStatus, string> = {
  KEDALUWARSA: 'Kedaluwarsa',
  KRITIS: 'Kritis',
  SEGERA_HABIS: 'Segera habis',
  AKTIF: 'Aktif',
  TANPA_TANGGAL: 'Tanpa tanggal',
}

export const expiryBadgeClass: Record<ExpiryStatus, string> = {
  KEDALUWARSA: 'bg-slate-200 text-slate-700 ring-slate-300',
  KRITIS: 'bg-red-50 text-red-700 ring-red-200',
  SEGERA_HABIS: 'bg-amber-50 text-amber-700 ring-amber-200',
  AKTIF: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  TANPA_TANGGAL: 'bg-slate-100 text-slate-600 ring-slate-200',
}

export type ValidationStatus = 'MENUNGGU_VALIDASI' | 'TERVALIDASI' | 'DITOLAK'

export const validationLabel: Record<ValidationStatus, string> = {
  MENUNGGU_VALIDASI: 'Menunggu validasi',
  TERVALIDASI: 'Tervalidasi',
  DITOLAK: 'Ditolak',
}

export const validationBadgeClass: Record<ValidationStatus, string> = {
  MENUNGGU_VALIDASI: 'bg-amber-50 text-amber-700 ring-amber-200',
  TERVALIDASI: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  DITOLAK: 'bg-red-50 text-red-700 ring-red-200',
}

const EXPIRY_URGENCY: Record<ExpiryStatus, number> = {
  KRITIS: 4,
  SEGERA_HABIS: 3,
  KEDALUWARSA: 2,
  AKTIF: 1,
  TANPA_TANGGAL: 0,
}

// Status masa berlaku paling mendesak dari sekumpulan dokumen. null = tidak ada dokumen.
export function mostUrgentExpiry(
  endDates: (Date | string | null | undefined)[],
): ExpiryStatus | null {
  let result: ExpiryStatus | null = null
  for (const endDate of endDates) {
    const status = getExpiryStatus(endDate)
    if (result === null || EXPIRY_URGENCY[status] > EXPIRY_URGENCY[result]) {
      result = status
    }
  }
  return result
}

// Ringkasan validasi: Ditolak > Menunggu > Tervalidasi. null = tidak ada dokumen.
export function summarizeValidation(statuses: string[]): ValidationStatus | null {
  if (statuses.length === 0) return null
  if (statuses.includes('DITOLAK')) return 'DITOLAK'
  if (statuses.includes('MENUNGGU_VALIDASI')) return 'MENUNGGU_VALIDASI'
  return 'TERVALIDASI'
}
