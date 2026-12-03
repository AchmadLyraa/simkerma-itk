'use client'

import { useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { inputClass } from '@/components/ui/field-styles'
import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS, totalPages } from '@/lib/pagination'
import { cn } from '@/lib/utils'

// State halaman untuk page client: ganti ukuran selalu kembali ke halaman 1.
export function usePagination() {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  return {
    page,
    pageSize,
    setPage,
    changePageSize: (size: number) => {
      setPageSize(size)
      setPage(1)
    },
  }
}

type PaginationProps = {
  page: number
  pageSize: number
  total: number
  onPageChange: (page: number) => void
  onPageSizeChange: (pageSize: number) => void
}

export function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
}: PaginationProps) {
  const pages = totalPages(total, pageSize)
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1
  const to = Math.min(page * pageSize, total)

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
        <span>
          Halaman {page} dari {pages}
        </span>
        <span>
          {from}–{to} dari {total} data
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-muted-foreground">
          <span>Per halaman</span>
          <select
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className={cn(inputClass, 'h-9 w-auto')}
          >
            {PAGE_SIZE_OPTIONS.map((size) => (
              <option
                key={size}
                value={size}
              >
                {size}
              </option>
            ))}
          </select>
        </label>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Sebelumnya
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={page >= pages}
          onClick={() => onPageChange(page + 1)}
        >
          Berikutnya
        </Button>
      </div>
    </div>
  )
}

// Untuk server component: halaman dan ukuran disimpan di URL (?page=&pageSize=).
// Hanya membawa dua parameter itu; pakai hanya di halaman tanpa filter URL lain.
export function UrlPagination({
  page,
  pageSize,
  total,
}: {
  page: number
  pageSize: number
  total: number
}) {
  const router = useRouter()
  const pathname = usePathname()
  const go = (nextPage: number, nextSize: number) =>
    router.push(`${pathname}?page=${nextPage}&pageSize=${nextSize}`)

  return (
    <Pagination
      page={page}
      pageSize={pageSize}
      total={total}
      onPageChange={(p) => go(p, pageSize)}
      onPageSizeChange={(s) => go(1, s)}
    />
  )
}
