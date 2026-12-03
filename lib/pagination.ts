export const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const
export const DEFAULT_PAGE_SIZE = 25

export type PaginationInput = {
  page?: number | string
  pageSize?: number | string
}

export function totalPages(total: number, pageSize: number) {
  return Math.max(1, Math.ceil(total / pageSize))
}

// Ukuran halaman hanya boleh 10/25/50/100 (selain itu jadi 25).
// Halaman di luar jangkauan dipotong ke halaman terakhir.
export function resolvePage(input: PaginationInput, total: number) {
  const rawSize = Number(input.pageSize)
  const pageSize = (PAGE_SIZE_OPTIONS as readonly number[]).includes(rawSize)
    ? rawSize
    : DEFAULT_PAGE_SIZE
  const rawPage = Number.parseInt(String(input.page ?? ''), 10)
  const requested = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1
  const page = Math.min(requested, totalPages(total, pageSize))
  return {
    page,
    pageSize,
    skip: (page - 1) * pageSize,
    take: pageSize,
  }
}
