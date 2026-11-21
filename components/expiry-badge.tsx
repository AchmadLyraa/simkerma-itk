import { expiryBadgeClass, expiryLabel, getExpiryStatus } from '@/lib/document-status'

export function ExpiryBadge({ endDate }: { endDate?: Date | string | null }) {
  const status = getExpiryStatus(endDate)
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${expiryBadgeClass[status]}`}
    >
      {expiryLabel[status]}
    </span>
  )
}
