'use client'

import { KeyboardEvent, useEffect, useRef, useState } from 'react'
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
  // Batas jumlah hasil dari server. Pada jumlah ini muncul petunjuk untuk mengetik lebih spesifik.
  limit?: number
}

// Pilihan dicari ke server saat mengetik (jeda 250 ms), maksimal sesuai yang dikembalikan search.
// Enter memilih hasil yang tersorot dan tidak mengirim form.
export function RemoteSelect({
  value,
  selectedLabel,
  search,
  onChange,
  placeholder = 'Ketik untuk mencari',
  disabled,
  className,
  limit = 20,
}: RemoteSelectProps) {
  const [query, setQuery] = useState('')
  const [options, setOptions] = useState<RemoteOption[]>([])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const [active, setActive] = useState(0)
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
          setActive(0)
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

  function pick(option: RemoteOption) {
    onChange(option.value, option.label)
    setOpen(false)
    setQuery('')
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      setOpen(false)
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (options.length === 0) return
      event.preventDefault()
      setOpen(true)
      setActive((index) =>
        event.key === 'ArrowDown'
          ? Math.min(index + 1, options.length - 1)
          : Math.max(index - 1, 0),
      )
      return
    }
    if (event.key === 'Enter') {
      // Enter di dalam form tidak boleh mengirim form sebelum pilihan dibuat.
      event.preventDefault()
      const option = options[active]
      if (open && !loading && !failed && option) pick(option)
    }
  }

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
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        onChange={(e) => {
          setQuery(e.target.value)
          setOpen(true)
        }}
        className={cn(inputClass, className)}
      />
      {open && (
        <div
          // Menekan opsi tidak boleh memindahkan fokus dari kotak, supaya daftar tidak tertutup
          // sebelum klik selesai.
          onMouseDown={(e) => e.preventDefault()}
          className="max-h-48 overflow-y-auto rounded-lg border bg-card text-sm shadow-sm"
        >
          {loading && <p className="px-3 py-2 text-muted-foreground">Mencari...</p>}
          {!loading && failed && (
            <p className="px-3 py-2 text-destructive">Gagal memuat pilihan.</p>
          )}
          {!loading && !failed && options.length === 0 && (
            <p className="px-3 py-2 text-muted-foreground">Tidak ada hasil.</p>
          )}
          {!loading &&
            options.map((option, index) => (
              <button
                key={option.value}
                type="button"
                className={cn(
                  'block w-full px-3 py-2 text-left hover:bg-muted',
                  index === active && 'bg-muted',
                )}
                onMouseEnter={() => setActive(index)}
                onClick={() => pick(option)}
              >
                {option.label}
              </button>
            ))}
          {!loading && !failed && options.length >= limit && (
            <p className="border-t px-3 py-2 text-xs text-muted-foreground">
              Menampilkan {options.length} hasil pertama. Ketik nama untuk mempersempit.
            </p>
          )}
        </div>
      )}
    </div>
  )
}
