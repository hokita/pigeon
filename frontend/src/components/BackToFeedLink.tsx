import type { MouseEvent } from 'react'
import { ArrowLeft } from 'lucide-react'

export function BackToFeedLink({
  href,
  onClick,
}: {
  href: string
  onClick: (e: MouseEvent) => void
}) {
  return (
    <a
      href={href}
      onClick={onClick}
      className="inline-flex items-center gap-1 text-sm text-muted-foreground no-underline"
    >
      <ArrowLeft aria-hidden="true" className="size-4" />
      Feed
    </a>
  )
}
