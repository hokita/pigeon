import { TopBar } from '../components/TopBar'
import { FeedRow } from '../components/FeedRow'
import { PullIndicator } from '../pullToRefresh/PullIndicator'
import { usePullToRefresh } from '../pullToRefresh/usePullToRefresh'
import { feedRoute, type Route } from '../router'
import { SearchForm } from '../search/SearchForm'
import type { FeedItemSummary } from '../types'
import { BUTTON_CLASS } from '../components/buttonClass'
import { useFeedItems } from '../feed/useFeedItems'
import { FilterChips } from '../feed/FilterChips'
import { FeedStatus } from '../feed/FeedStatus'
import { MatchStatus } from '../feed/MatchStatus'
import { TrashLink } from '../feed/TrashLink'

export type FeedReader = {
  selectedId?: string
  readIds: ReadonlySet<string>
  trashedIds: ReadonlySet<string>
}

const asSeenInReader = (items: FeedItemSummary[], reader?: FeedReader) =>
  reader
    ? items
        .filter((item) => !reader.trashedIds.has(item.id))
        .map((item) => (reader.readIds.has(item.id) ? { ...item, unread: false } : item))
    : items

export default function FeedPage({
  type,
  unread,
  q,
  reader,
  navigate,
  onSignOut,
}: {
  type?: string
  unread?: boolean
  q?: string
  reader?: FeedReader
  navigate: (route: Route) => void
  onSignOut: () => void
}) {
  const feed = useFeedItems(type, unread, q)
  const pull = usePullToRefresh(feed.refresh, { enabled: !reader })
  const ready = feed.state.status === 'ready' ? feed.state.data : null
  const items = asSeenInReader(ready?.items ?? [], reader)

  const content = (
    <>
      <PullIndicator distance={pull.distance} refreshing={pull.refreshing} />
      <FilterChips types={feed.types} type={type} unread={unread} q={q} navigate={navigate} />
      <FeedStatus
        state={feed.state}
        refreshFailed={feed.refreshFailed}
        q={q}
        onRetry={feed.retry}
        onRefreshRetry={pull.refresh}
      />
      {ready && (
        <MatchStatus
          count={items.length}
          hasMore={ready.nextCursor !== null}
          type={type}
          unread={unread}
          q={q}
          navigate={navigate}
        />
      )}
      {items.length > 0 && (
        <ul className="list-none p-0 m-0 -mx-4 border-t border-border">
          {items.map((item) => (
            <FeedRow
              key={item.id}
              item={item}
              q={q}
              selected={item.id === reader?.selectedId}
              navigate={navigate}
            />
          ))}
        </ul>
      )}
      {ready?.nextCursor && (
        <button
          type="button"
          onClick={feed.loadMore}
          disabled={feed.loadingMore || pull.refreshing}
          className={`mt-4 w-full ${BUTTON_CLASS}`}
        >
          {q ? 'Search older items' : 'Load more'}
        </button>
      )}
      <TrashLink navigate={navigate} />
    </>
  )

  if (reader) return <div className="px-4 py-4">{content}</div>

  return (
    <>
      <TopBar onSignOut={onSignOut}>
        <SearchForm feed={feedRoute(type, unread, q)} navigate={navigate} />
      </TopBar>
      <main className="max-w-3xl mx-auto px-4 py-4">{content}</main>
    </>
  )
}
