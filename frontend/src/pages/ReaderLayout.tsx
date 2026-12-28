import { useMemo } from 'react'
import { TopBar } from '../components/TopBar'
import { SearchForm } from '../search/SearchForm'
import { routePath, type FeedRoute, type Route } from '../router'
import type { SeenInReader } from '../appState'
import FeedPage from './FeedPage'
import ItemPage from './ItemPage'

export default function ReaderLayout({
  feed,
  itemId,
  seen,
  navigate,
  onSignOut,
  onRead,
  onTrashed,
}: {
  feed: FeedRoute
  itemId?: string
  seen: SeenInReader
  navigate: (route: Route) => void
  onSignOut: () => void
  onRead: (id: string) => void
  onTrashed: (id: string) => void
}) {
  const listKey = routePath(feed)
  const itemReader = useMemo(() => ({ onRead, onTrashed }), [onRead, onTrashed])
  return (
    <div className="flex h-dvh flex-col">
      <TopBar onSignOut={onSignOut} fullWidth brandIsHeading={!itemId}>
        <SearchForm key={listKey} feed={feed} navigate={navigate} />
      </TopBar>
      <div className="flex min-h-0 flex-1">
        <section
          aria-label="Items"
          className="w-[448px] shrink-0 overflow-y-auto border-r border-border"
        >
          <FeedPage
            key={listKey}
            type={feed.type}
            unread={feed.unread}
            q={feed.q}
            reader={{ selectedId: itemId, ...seen }}
            navigate={navigate}
            onSignOut={onSignOut}
          />
        </section>
        <main key={itemId ?? 'none'} className="min-w-0 flex-1 overflow-y-auto">
          {itemId ? (
            <ItemPage
              id={itemId}
              feed={feed}
              reader={itemReader}
              navigate={navigate}
              onSignOut={onSignOut}
            />
          ) : (
            <p className="m-0 px-10 py-6 text-muted-foreground">Select an item to read it here.</p>
          )}
        </main>
      </div>
    </div>
  )
}
