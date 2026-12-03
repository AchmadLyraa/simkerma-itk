import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/app/actions/auth'
import { Sidebar } from '@/components/sidebar'

export default async function AuthenticatedLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  return (
    <div className="min-h-screen bg-background">
      <Sidebar
        user={{
          name: user.name,
          email: user.email,
          role: user.role,
          unitName: user.unitName,
        }}
      />
      <div className="min-w-0 pt-14 lg:pl-[248px] lg:pt-0">{children}</div>
    </div>
  )
}
