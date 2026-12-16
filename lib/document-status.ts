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
  KEDALUWARSA: 'bg-red-900 text-white ring-red-950',
  KRITIS: 'bg-red-50 text-red-700 ring-red-200',
  SEGERA_HABIS: 'bg-amber-50 text-amber-700 ring-amber-200',
  AKTIF: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  TANPA_TANGGAL: 'bg-slate-100 text-slate-600 ring-slate-200',
}

// Warna teks tanggal berakhir: makin mendesak makin mencolok.
export const expiryTextClass: Record<ExpiryStatus, string> = {
  KEDALUWARSA: 'font-semibold text-red-900',
  KRITIS: 'font-semibold text-red-600',
  SEGERA_HABIS: 'font-medium text-amber-700',
  AKTIF: 'text-muted-foreground',
  TANPA_TANGGAL: 'text-muted-foreground',
}

const DAY_MS = 24 * 60 * 60 * 1000

// Sisa waktu dalam kata: "20 hari lagi", "4 bulan lagi", "lewat 31 hari". null jika tanpa tanggal.
export function remainingLabel(
  endDate: Date | string | null | undefined,
  now: Date = new Date(),
): string | null {
  if (!endDate) return null
  const diff = new Date(endDate).getTime() - now.getTime()
  if (Number.isNaN(diff)) return null
  if (diff >= 0) {
    const days = Math.ceil(diff / DAY_MS)
    if (days <= 0) return 'berakhir hari ini'
    if (days < 60) return `${days} hari lagi`
    if (days < 365) return `${Math.floor(days / 30)} bulan lagi`
    return `${Math.floor(days / 365)} tahun lagi`
  }
  const ago = Math.floor(-diff / DAY_MS)
  if (ago < 1) return 'berakhir hari ini'
  if (ago < 60) return `lewat ${ago} hari`
  if (ago < 365) return `lewat ${Math.floor(ago / 30)} bulan`
  return `lewat ${Math.floor(ago / 365)} tahun`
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
