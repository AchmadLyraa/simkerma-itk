import {
  validationBadgeClass,
  validationLabel,
  type ValidationStatus,
} from '@/lib/document-status'

export function ValidationBadge({
  status,
  note,
  by,
  at,
}: {
  status: string
  note?: string | null
  by?: string | null
  at?: Date | string | null
}) {
  const key = status as ValidationStatus
  return (
    <div>
      <span
        className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ring-1 ${validationBadgeClass[key]}`}
      >
        {validationLabel[key]}
      </span>
      {by && status !== 'MENUNGGU_VALIDASI' && (
        <p className="mt-1 text-xs text-muted-foreground">
          oleh {by}
          {at ? `, ${new Date(at).toLocaleDateString('id-ID')}` : ''}
        </p>
      )}
      {note && (
        <p
          className={`mt-1 max-w-xs text-xs ${status === 'DITOLAK' ? 'text-destructive' : 'text-muted-foreground'}`}
        >
          {note}
        </p>
      )}
    </div>
  )
}
