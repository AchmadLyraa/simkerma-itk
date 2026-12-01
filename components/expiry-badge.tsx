import { expiryBadgeClass, expiryLabel, getExpiryStatus } from '@/lib/document-status'

export function ExpiryBadge({
  endDate,
  superseded,
  validated,
}: {
  endDate?: Date | string | null
  superseded?: boolean
  // false = belum tervalidasi, belum dipantau. undefined = tampilkan status apa adanya.
  validated?: boolean
}) {
  if (superseded) {
    return (
      <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-500 ring-1 ring-slate-200">
        Diperpanjang
      </span>
    )
  }
  if (validated === false) {
    return (
      <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-500 ring-1 ring-slate-200">
        Belum dipantau
      </span>
    )
  }
  const status = getExpiryStatus(endDate)
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${expiryBadgeClass[status]}`}
    >
      {expiryLabel[status]}
    </span>
  )
}
