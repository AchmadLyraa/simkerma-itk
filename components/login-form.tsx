'use client'

import { useActionState, useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { signIn } from '@/app/actions/auth'
import { Button } from '@/components/ui/button'
import { inputClass, labelClass } from '@/components/ui/field-styles'

type LoginState = { error: string } | null

export function LoginForm() {
  const [state, formAction, pending] = useActionState<LoginState, FormData>(signIn, null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  return (
    <form
      action={formAction}
      className="mt-6 grid gap-4"
    >
      {state?.error && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          {state.error}
        </p>
      )}
      <label className="grid gap-1.5">
        <span className={labelClass}>Email</span>
        <input
          name="email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={inputClass}
        />
      </label>
      <label className="grid gap-1.5">
        <span className={labelClass}>Kata sandi</span>
        <div className="relative">
          <input
            name="password"
            type={showPassword ? 'text' : 'password'}
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={`${inputClass} pr-11`}
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
            className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted-foreground hover:text-foreground"
          >
            {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>
      </label>
      <Button
        type="submit"
        size="lg"
        loading={pending}
        className="mt-2 w-full"
      >
        {pending ? 'Memeriksa...' : 'Masuk'}
      </Button>
    </form>
  )
}
