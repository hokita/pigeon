import type { MouseEvent } from 'react'
import { formatPrice, formatRowDate, typeLabel } from '../format'
import { Highlight } from '../search/highlight'
import type { Route } from '../router'
import type { FeedItemSummary } from '../types'

export function FeedRow({
  item,
  q = '',
  selected = false,
  navigate,
}: {
  item: FeedItemSummary
  q?: string
  selected?: boolean
  navigate: (route: Route) => void
}) {
  const product = item.products[0]
  const date = item.publishedAt ?? item.createdAt
  const onClick = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
    e.preventDefault()
    navigate({ page: 'item', id: item.id })
  }
  return (
    <li className="border-b border-border">
      <a
        href={`/items/${item.id}`}
        onClick={onClick}
        aria-current={selected ? 'page' : undefined}
        className="flex gap-3 px-4 py-4 no-underline text-inherit hover:bg-muted aria-[current=page]:bg-muted"
      >
        <div className="flex h-5 w-2 shrink-0 items-center">
          {item.unread && (
            <span
              data-testid="unread-dot"
              aria-hidden="true"
              className="size-2 rounded-full bg-primary"
            />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p data-testid="row-meta" className="m-0 text-sm text-muted-foreground">
            {typeLabel(item.type)} · <time dateTime={date}>{formatRowDate(date)}</time>
          </p>
          <h2 className="mt-1 mb-1 text-base font-semibold break-words">
            {item.unread && <span className="sr-only">Unread: </span>}
            <Highlight text={item.title} q={q} />
          </h2>
          <p className="m-0 text-sm text-muted-foreground line-clamp-2 break-words">
            <Highlight text={item.summary} q={q} />
          </p>
          {item.snippet && (
            <p
              data-testid="snippet"
              className="mt-1 mb-0 text-sm text-muted-foreground break-words"
            >
              <Highlight text={item.snippet} q={q} />
            </p>
          )}
          {product && (
            <p className="mt-1 mb-0 text-sm [overflow-wrap:anywhere]">
              {product.name} · {formatPrice(product.price)}
              {product.change && product.change.percent !== 0 && (
                <span
                  className={`ml-2 font-medium ${product.change.percent < 0 ? 'text-green-700 dark:text-green-400' : 'text-red-700 dark:text-red-400'}`}
                >
                  {product.change.percent < 0 ? '−' : '+'}
                  {Math.abs(product.change.percent)}%
                </span>
              )}
            </p>
          )}
        </div>
      </a>
    </li>
  )
}
