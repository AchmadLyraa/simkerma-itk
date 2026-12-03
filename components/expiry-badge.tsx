import { expiryBadgeClass, expiryLabel, getExpiryStatus } from '@/lib/document-status'

const base = 'inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ring-1'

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
    return <span className={`${base} bg-muted text-muted-foreground ring-border`}>Diperpanjang</span>
  }
  if (validated === false) {
    return <span className={`${base} bg-muted text-muted-foreground ring-border`}>Belum dipantau</span>
  }
  const status = getExpiryStatus(endDate)
  return <span className={`${base} ${expiryBadgeClass[status]}`}>{expiryLabel[status]}</span>
}
