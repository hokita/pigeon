import { formatRowDate, typeLabel } from '../format'
import type { FeedItemDetail } from '../types'

export function ItemHeader({ item }: { item: FeedItemDetail }) {
  const date = item.publishedAt ?? item.createdAt
  return (
    <>
      <h1 className="text-2xl font-bold mt-4 mb-2 break-words">{item.title}</h1>
      <p data-testid="item-meta" className="text-sm text-muted-foreground mt-0 mb-6">
        {`Written by Muse · ${typeLabel(item.type)} · `}
        <time dateTime={date}>{formatRowDate(date)}</time>
      </p>
    </>
  )
}
