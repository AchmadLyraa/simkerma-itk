'use client'

import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { inputClass } from '@/components/ui/field-styles'
import { cn } from '@/lib/utils'

export type RemoteOption = { label: string; value: string }

type RemoteSelectProps = {
  value: string
  selectedLabel?: string
  search: (query: string) => Promise<RemoteOption[]>
  onChange: (value: string, label: string) => void
  placeholder?: string
  disabled?: boolean
  className?: string
}

// Pilihan dicari ke server saat mengetik (jeda 250 ms), maksimal sesuai yang dikembalikan search.
export function RemoteSelect({
  value,
  selectedLabel,
  search,
  onChange,
  placeholder = 'Ketik untuk mencari',
  disabled,
  className,
}: RemoteSelectProps) {
  const [query, setQuery] = useState('')
  const [options, setOptions] = useState<RemoteOption[]>([])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const requestId = useRef(0)

  useEffect(() => {
    if (!open || value) return
    const id = ++requestId.current
    setLoading(true)
    const timer = setTimeout(() => {
      search(query)
        .then((rows) => {
          if (id !== requestId.current) return
          setOptions(rows)
          setFailed(false)
        })
        .catch(() => {
          if (id !== requestId.current) return
          setOptions([])
          setFailed(true)
        })
        .finally(() => {
          if (id === requestId.current) setLoading(false)
        })
    }, 250)
    return () => clearTimeout(timer)
  }, [query, open, value])

  if (value) {
    return (
      <div className={cn(inputClass, 'flex items-center justify-between gap-2', className)}>
        <span className="truncate">{selectedLabel || 'Dipilih'}</span>
        {!disabled && (
          <button
            type="button"
            aria-label="Hapus pilihan"
            className="shrink-0 text-muted-foreground hover:text-foreground"
            onClick={() => {
              onChange('', '')
              setQuery('')
            }}
          >
            <X size={16} />
          </button>
        )}
      </div>
    )
  }

  return (
    <div className="grid gap-1">
      <input
        value={query}
        disabled={disabled}
        placeholder={placeholder}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => {
          setQuery(e.target.value)
          setOpen(true)
        }}
        className={cn(inputClass, className)}
      />
      {open && (
        <div className="max-h-48 overflow-y-auto rounded-lg border bg-card text-sm shadow-sm">
          {loading && <p className="px-3 py-2 text-muted-foreground">Mencari...</p>}
          {!loading && failed && (
            <p className="px-3 py-2 text-destructive">Gagal memuat pilihan.</p>
          )}
          {!loading && !failed && options.length === 0 && (
            <p className="px-3 py-2 text-muted-foreground">Tidak ada hasil.</p>
          )}
          {!loading &&
            options.map((option) => (
              <button
                key={option.value}
                type="button"
                className="block w-full px-3 py-2 text-left hover:bg-muted"
                onClick={() => {
                  onChange(option.value, option.label)
                  setOpen(false)
                  setQuery('')
                }}
              >
                {option.label}
              </button>
            ))}
        </div>
      )}
    </div>
  )
}
