import { ExternalLink } from 'lucide-react'
import { buttonVariants } from '@/components/ui/button'

export function DocumentLink({ id }: { id: string }) {
  return (
    <a
      href={`/api/documents/${id}`}
      target="_blank"
      rel="noopener noreferrer"
      className={buttonVariants({ variant: 'outline', size: 'sm' })}
    >
      <ExternalLink />
      Buka
    </a>
  )
}
