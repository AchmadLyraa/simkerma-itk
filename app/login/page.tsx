import { redirect } from 'next/navigation'
import { Building2 } from 'lucide-react'
import { getCurrentUser } from '@/app/actions/auth'
import { LoginForm } from '@/components/login-form'

export default async function LoginPage() {
  if (await getCurrentUser()) redirect('/')
  return (
    <main className="grid min-h-screen place-items-center bg-background px-4 py-10">
      <section className="w-full max-w-sm rounded-2xl border bg-card p-6 shadow-sm sm:p-8">
        <div className="flex items-center gap-3">
          <div className="grid size-10 place-items-center rounded-xl bg-primary text-primary-foreground">
            <Building2 size={20} />
          </div>
          <div>
            <p className="text-sm font-semibold tracking-wide text-foreground">SIMKERMA</p>
            <p className="text-xs text-muted-foreground">Institut Teknologi Kalimantan</p>
          </div>
        </div>
        <h1 className="mt-6 text-xl font-semibold text-foreground">Masuk</h1>
        <p className="mt-1 text-sm text-muted-foreground">Arsip dokumen kerja sama ITK.</p>
        <LoginForm />
      </section>
    </main>
  )
}
