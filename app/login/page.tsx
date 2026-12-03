import Image from 'next/image'
import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/app/actions/auth'
import { LoginForm } from '@/components/login-form'

export default async function LoginPage() {
  if (await getCurrentUser()) redirect('/')
  return (
    <main className="grid min-h-screen place-items-center bg-background px-4 py-10">
      <section className="w-full max-w-sm rounded-2xl border bg-card p-6 shadow-sm sm:p-8">
        <div className="flex items-center gap-3">
          <Image
            src="/Logo_ITK_White_BG.jpg"
            alt="Logo Institut Teknologi Kalimantan"
            width={44}
            height={44}
            priority
            className="size-11 shrink-0 object-contain"
          />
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
