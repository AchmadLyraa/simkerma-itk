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
        className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${validationBadgeClass[key]}`}
      >
        {validationLabel[key]}
      </span>
      {by && status !== 'MENUNGGU_VALIDASI' && (
        <p className="mt-1 text-xs text-slate-500">
          oleh {by}
          {at ? `, ${new Date(at).toLocaleDateString('id-ID')}` : ''}
        </p>
      )}
      {note && (
        <p
          className={`mt-1 max-w-xs text-xs ${status === 'DITOLAK' ? 'text-red-600' : 'text-slate-500'}`}
        >
          {note}
        </p>
      )}
    </div>
  )
}
