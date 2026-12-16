import {
  expiryBadgeClass,
  expiryLabel,
  expiryTextClass,
  getExpiryStatus,
  remainingLabel,
} from '@/lib/document-status'

const base = 'inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ring-1'

export function ExpiryBadge({
  endDate,
  superseded,
  closed,
  validated,
}: {
  endDate?: Date | string | null
  superseded?: boolean
  // true = ditandai selesai (kerja sama tidak diperpanjang), tidak dipantau lagi.
  closed?: boolean
  // false = belum tervalidasi, belum dipantau. undefined = tampilkan status apa adanya.
  validated?: boolean
}) {
  if (superseded) {
    return <span className={`${base} bg-muted text-muted-foreground ring-border`}>Diperpanjang</span>
  }
  if (closed) {
    return <span className={`${base} bg-slate-100 text-slate-600 ring-slate-200`}>Selesai</span>
  }
  if (validated === false) {
    return <span className={`${base} bg-muted text-muted-foreground ring-border`}>Belum dipantau</span>
  }
  const status = getExpiryStatus(endDate)
  // Sisa waktu hanya untuk yang mendesak: segera habis, kritis, dan kedaluwarsa.
  const remaining =
    status === 'KEDALUWARSA' || status === 'KRITIS' || status === 'SEGERA_HABIS'
      ? remainingLabel(endDate)
      : null
  return (
    <>
      <span className={`${base} ${expiryBadgeClass[status]}`}>{expiryLabel[status]}</span>
      {remaining && <p className={`text-xs ${expiryTextClass[status]}`}>{remaining}</p>}
    </>
  )
}
