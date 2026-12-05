'use client'

import Link from 'next/link'
import { FormEvent, ReactNode, useState } from 'react'
import { ArrowLeft, Inbox, Plus, X } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { RemoteSelect, type RemoteOption } from '@/components/remote-select'
import { Button } from '@/components/ui/button'
import { inputClass, labelClass } from '@/components/ui/field-styles'
import { errorMessage } from '@/lib/error-message'
import { cn } from '@/lib/utils'

type Option = string | { label: string; value: string; disabled?: boolean }

export type FormField = {
  name: string
  label: string
  type?: string
  options?: Option[]
  required?: boolean
  disabled?: boolean
  helpText?: string
  multiple?: boolean
  // Untuk pilihan ganda: tampilkan kotak "Centang semua".
  selectAll?: boolean
  // Pilihan dicari ke server saat mengetik (menggantikan `options`).
  remote?: { search: (query: string) => Promise<RemoteOption[]> }
  // Opsi dinamis yang bergantung pada isian lain di form (menggantikan `options`).
  getOptions?: (data: Record<string, string>) => Option[]
  // Field hanya tampil jika kondisi ini benar.
  showIf?: (data: Record<string, string>) => boolean
}

type SubmitHandler = (
  data: Record<string, string>,
  files: Record<string, File>,
) => Promise<unknown> | unknown

type ModulePageProps = {
  title: string
  description: string
  actionLabel?: string
  onSubmit?: SubmitHandler
  fields?: FormField[]
  error?: string | null
  headerActions?: ReactNode
  backHref?: string
  backLabel?: string
  children?: ReactNode
}

const optionValue = (option: Option) => (typeof option === 'string' ? option : option.value)
const toItem = (option: Option) =>
  typeof option === 'string'
    ? { label: option, value: option, disabled: false }
    : { disabled: false, ...option }

export function ModulePage({
  title,
  description,
  actionLabel = 'Tambah data',
  onSubmit,
  fields = [],
  error,
  headerActions,
  backHref,
  backLabel,
  children,
}: ModulePageProps) {
  const [open, setOpen] = useState(false)
  return (
    <main className="min-w-0 p-4 text-foreground sm:p-6 lg:p-8">
      <div className="mx-auto max-w-7xl">
        {backHref && (
          <Link
            href={backHref}
            className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft size={16} />
            {backLabel ?? 'Kembali'}
          </Link>
        )}
        <PageHeader
          title={title}
          description={description}
          actions={
            (headerActions || onSubmit) && (
              <>
                {headerActions}
                {onSubmit && (
                  <Button onClick={() => setOpen(true)}>
                    <Plus />
                    {actionLabel}
                  </Button>
                )}
              </>
            )
          }
        />
        {error && (
          <p className="mb-4 rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
        {children}
        {open && onSubmit && (
          <ActionModal
            title={actionLabel}
            fields={fields}
            onSubmit={onSubmit}
            onClose={() => setOpen(false)}
          />
        )}
      </div>
    </main>
  )
}

export function DataTable({ columns, rows }: { columns: string[]; rows: Record<string, ReactNode>[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
      <table className="w-full text-left text-sm">
        <thead className="border-b bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          <tr>
            {columns.map((column) => (
              <th
                key={column}
                className="whitespace-nowrap px-4 py-3"
              >
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((row, index) => (
            <tr
              key={index}
              className="transition-colors hover:bg-muted/40"
            >
              {columns.map((column) => (
                <td
                  key={column}
                  className="px-4 py-3 align-middle"
                >
                  {row[column]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function EmptyState({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed bg-card px-6 py-12 text-center">
      <Inbox
        size={28}
        className="text-muted-foreground"
      />
      <p className="text-sm text-muted-foreground">{text}</p>
    </div>
  )
}

export function ActionModal({
  title,
  fields = [],
  onSubmit,
  onClose,
  submitLabel = 'Simpan',
  initialValues,
  description,
  destructive = false,
}: {
  title: string
  fields?: FormField[]
  onSubmit: SubmitHandler
  onClose: () => void
  submitLabel?: string
  initialValues?: Record<string, string>
  description?: string
  destructive?: boolean
}) {
  // Rapikan isian dinamis: kosongkan nilai yang tidak lagi valid,
  // dan isi otomatis jika hanya ada satu pilihan yang tersedia.
  function normalize(values: Record<string, string>) {
    const next = { ...values }
    for (const field of fields) {
      if (!field.getOptions) continue
      const options = field.getOptions(next)
      const values_ = options.map(optionValue)
      if (field.multiple) {
        // Pilihan ganda: buang nilai yang tidak lagi tersedia, tanpa isi otomatis.
        next[field.name] = (next[field.name] ?? '')
          .split(',')
          .filter((v) => v && values_.includes(v))
          .join(',')
        continue
      }
      if (next[field.name] && !values_.includes(next[field.name])) next[field.name] = ''
      const selectable = values_.filter((v) => v !== '')
      if (!next[field.name] && selectable.length === 1) next[field.name] = selectable[0]
    }
    return next
  }

  const [data, setData] = useState<Record<string, string>>(() => normalize(initialValues ?? {}))
  const [files, setFiles] = useState<Record<string, File>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [labels, setLabels] = useState<Record<string, string>>({})

  const set = (name: string, value: string) => setData((prev) => normalize({ ...prev, [name]: value }))

  async function submit(event: FormEvent) {
    event.preventDefault()
    setFormError(null)
    const missing = fields.find(
      (f) => f.remote && f.required && (!f.showIf || f.showIf(data)) && !data[f.name],
    )
    if (missing) {
      setFormError(`${missing.label} wajib dipilih`)
      return
    }
    setBusy(true)
    try {
      const err = errorMessage(await onSubmit(data, files))
      if (err) {
        setFormError(err)
        return
      }
      onClose()
    } catch (e) {
      setFormError(errorMessage(e) ?? 'Terjadi kesalahan. Coba lagi.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-slate-950/40 p-4">
      <form
        onSubmit={submit}
        className="flex max-h-[90vh] w-full max-w-xl flex-col rounded-2xl bg-card text-foreground shadow-xl"
      >
        <div className="flex items-center justify-between gap-3 border-b px-5 py-4 sm:px-6">
          <h2 className="text-lg font-semibold">{title}</h2>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onClose}
            aria-label="Tutup"
          >
            <X />
          </Button>
        </div>

        <div className="grid gap-4 overflow-y-auto px-5 py-5 sm:px-6">
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
          {fields
            .filter((field) => !field.showIf || field.showIf(data))
            .map((field) => {
              const options = field.getOptions ? field.getOptions(data) : field.options

              if (field.remote) {
                return (
                  <div
                    key={field.name}
                    className="grid gap-1.5"
                  >
                    <span className={labelClass}>
                      {field.label}
                      {field.required && <span className="ml-0.5 text-destructive">*</span>}
                    </span>
                    <RemoteSelect
                      value={data[field.name] ?? ''}
                      selectedLabel={labels[field.name]}
                      search={field.remote.search}
                      disabled={field.disabled}
                      onChange={(value, label) => {
                        set(field.name, value)
                        setLabels((prev) => ({ ...prev, [field.name]: label }))
                      }}
                    />
                    {field.helpText && (
                      <span className="text-xs text-muted-foreground">{field.helpText}</span>
                    )}
                  </div>
                )
              }

              if (options && field.multiple) {
                const selected = (data[field.name] ?? '').split(',').filter(Boolean)
                return (
                  <fieldset
                    key={field.name}
                    className="grid gap-2 rounded-lg border border-input p-3"
                  >
                    <legend className={cn('px-1', labelClass)}>{field.label}</legend>
                    {options.length === 0 && (
                      <span className="text-xs text-muted-foreground">Belum ada pilihan tersedia.</span>
                    )}
                    {field.selectAll && options.length > 0 && (
                      <label className="flex items-center gap-2 border-b pb-2 text-sm font-medium">
                        <input
                          type="checkbox"
                          className="size-4 accent-primary"
                          checked={options.every((o) => selected.includes(optionValue(o)))}
                          onChange={(e) =>
                            set(
                              field.name,
                              e.target.checked ? options.map(optionValue).join(',') : '',
                            )
                          }
                        />
                        Centang semua
                      </label>
                    )}
                    {options.map((option) => {
                      const item = toItem(option)
                      return (
                        <label
                          key={item.value}
                          className="flex items-center gap-2 text-sm"
                        >
                          <input
                            type="checkbox"
                            className="size-4 accent-primary"
                            checked={selected.includes(item.value)}
                            onChange={(e) =>
                              set(
                                field.name,
                                (e.target.checked
                                  ? [...selected, item.value]
                                  : selected.filter((v) => v !== item.value)
                                ).join(','),
                              )
                            }
                          />
                          {item.label}
                        </label>
                      )
                    })}
                  </fieldset>
                )
              }

              return (
                <label
                  key={field.name}
                  className="grid gap-1.5"
                >
                  <span className={labelClass}>
                    {field.label}
                    {field.required && <span className="ml-0.5 text-destructive">*</span>}
                  </span>
                  {options ? (
                    <select
                      disabled={field.disabled}
                      required={field.required}
                      value={data[field.name] ?? ''}
                      onChange={(e) => set(field.name, e.target.value)}
                      className={inputClass}
                    >
                      <option value="">— Pilih —</option>
                      {options.map((option) => {
                        const item = toItem(option)
                        if (item.value === '') return null
                        return (
                          <option
                            key={item.value}
                            value={item.value}
                            disabled={item.disabled}
                          >
                            {item.label}
                          </option>
                        )
                      })}
                    </select>
                  ) : field.type === 'textarea' ? (
                    <textarea
                      disabled={field.disabled}
                      required={field.required}
                      value={data[field.name] ?? ''}
                      onChange={(e) => set(field.name, e.target.value)}
                      className={cn(inputClass, 'h-auto min-h-24 py-2')}
                    />
                  ) : field.type === 'file' ? (
                    <input
                      type="file"
                      accept=".pdf,.doc,.docx,.png,.jpg,.jpeg"
                      onChange={(e) => {
                        const file = e.target.files?.[0]
                        setFiles((prev) => {
                          const next = { ...prev }
                          if (file) next[field.name] = file
                          else delete next[field.name]
                          return next
                        })
                      }}
                      className={cn(
                        inputClass,
                        'cursor-pointer py-1.5 file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-1 file:text-sm file:font-medium',
                      )}
                    />
                  ) : (
                    <input
                      disabled={field.disabled}
                      required={field.required}
                      type={field.type ?? 'text'}
                      value={data[field.name] ?? ''}
                      onChange={(e) => set(field.name, e.target.value)}
                      className={inputClass}
                    />
                  )}
                  {field.helpText && <span className="text-xs text-muted-foreground">{field.helpText}</span>}
                </label>
              )
            })}
          {formError && (
            <p className="rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {formError}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 rounded-b-2xl border-t bg-muted/30 px-5 py-4 sm:px-6">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
          >
            Batal
          </Button>
          <Button
            type="submit"
            variant={destructive ? 'destructive' : 'default'}
            loading={busy}
          >
            {busy ? 'Menyimpan...' : submitLabel}
          </Button>
        </div>
      </form>
    </div>
  )
}
