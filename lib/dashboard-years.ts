export type YearRange = { from?: number; to?: number }
export type YearBounds = { gte?: Date; lt?: Date }

const MIN_YEAR = 1900
const MAX_YEAR = 2200
const MAX_SPAN = 60

function parseYear(value: unknown) {
  const year = typeof value === 'number' ? value : Number.parseInt(String(value ?? ''), 10)
  return Number.isInteger(year) && year > MIN_YEAR && year < MAX_YEAR ? year : undefined
}

// Tahun tidak valid diabaikan; jika dari lebih besar dari sampai, keduanya ditukar.
export function normalizeYearRange(from: unknown, to: unknown): YearRange {
  let low = parseYear(from)
  let high = parseYear(to)
  if (low !== undefined && high !== undefined && low > high) [low, high] = [high, low]
  return { from: low, to: high }
}

// Batas tanggal untuk kueri: dari 1 Januari tahun awal sampai sebelum 1 Januari setelah tahun akhir.
export function yearBounds(range: YearRange): YearBounds {
  const bounds: YearBounds = {}
  if (range.from !== undefined) bounds.gte = new Date(range.from, 0, 1)
  if (range.to !== undefined) bounds.lt = new Date(range.to + 1, 0, 1)
  return bounds
}

// Tahun sebuah dokumen: tanggal terbit, cadangannya tanggal mulai berlaku.
export function documentYear(
  issueDate: Date | string | null | undefined,
  startDate: Date | string | null | undefined,
): number | null {
  const source = issueDate ?? startDate
  if (!source) return null
  const year = new Date(source).getFullYear()
  return Number.isNaN(year) ? null : year
}

// Pilihan tahun: dari tahun terkecil sampai terbesar (termasuk tahun berjalan), maksimal 60 tahun.
export function yearOptionsFrom(years: number[], currentYear: number): number[] {
  const high = Math.max(currentYear, ...years)
  const low = Math.max(Math.min(currentYear, ...years), high - MAX_SPAN)
  const options: number[] = []
  for (let year = low; year <= high; year++) options.push(year)
  return options
}

// Deret jumlah per tahun; tahun tanpa data diisi 0.
export function yearSeries(years: number[], options: number[], range: YearRange) {
  const low = range.from ?? options[0]
  const high = range.to ?? options[options.length - 1]
  if (low === undefined || high === undefined) return []
  const counts = new Map<number, number>()
  for (const year of years) counts.set(year, (counts.get(year) ?? 0) + 1)
  const rows: { year: number; count: number }[] = []
  for (let year = low; year <= high && year - low <= MAX_SPAN; year++) {
    rows.push({ year, count: counts.get(year) ?? 0 })
  }
  return rows
}
