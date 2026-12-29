import { typeLabel } from '../format'
import { feedRoute, type Route } from '../router'
import { BUTTON_CLASS } from '../components/buttonClass'

const scopeWords = (type?: string, unread?: boolean) =>
  [unread ? 'unread' : '', type ? typeLabel(type).toLowerCase() : '']
    .filter(Boolean)
    .map((w) => `${w} `)
    .join('')

function NoMatches({
  scope,
  type,
  unread,
  q,
  navigate,
}: {
  scope: string
  type?: string
  unread?: boolean
  q: string
  navigate: (route: Route) => void
}) {
  return (
    <div role="status" className="py-6 text-center">
      <p className="mt-0 mb-3">
        No {scope}items match “{q}”.
      </p>
      <div className="flex justify-center gap-2">
        {scope && (
          <button
            type="button"
            onClick={() => navigate(feedRoute(undefined, undefined, q))}
            className={BUTTON_CLASS}
          >
            Search all items
          </button>
        )}
        <button
          type="button"
          onClick={() => navigate(feedRoute(type, unread))}
          className={BUTTON_CLASS}
        >
          Clear search
        </button>
      </div>
    </div>
  )
}

export function MatchStatus({
  count,
  hasMore,
  type,
  unread,
  q,
  navigate,
}: {
  count: number
  hasMore: boolean
  type?: string
  unread?: boolean
  q?: string
  navigate: (route: Route) => void
}) {
  const scope = scopeWords(type, unread)

  if (!q) {
    if (count > 0) return null
    return (
      <p className="text-muted-foreground">
        {unread ? 'No unread items.' : 'Nothing yet. Items Muse saves show up here.'}
      </p>
    )
  }
  if (count > 0) {
    return (
      <p role="status" className="mt-0 mb-3 text-sm text-muted-foreground">
        {count} {scope}
        {count === 1 ? 'item matches' : 'items match'} “{q}”
      </p>
    )
  }
  if (hasMore) {
    return (
      <p role="status" className="text-muted-foreground">
        No matches in the newest items.
      </p>
    )
  }
  return <NoMatches scope={scope} type={type} unread={unread} q={q} navigate={navigate} />
}
