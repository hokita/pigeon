import { useCallback, useState, type MouseEvent } from 'react'
import { BackToFeedLink } from '../components/BackToFeedLink'
import { MoreMenu } from '../components/MoreMenu'
import { LoadError } from '../components/LoadError'
import { api } from '../api'
import ItemRenderer from '../components/ItemRenderer'
import { PullIndicator } from '../pullToRefresh/PullIndicator'
import { usePullToRefresh } from '../pullToRefresh/usePullToRefresh'
import { routePath, type FeedRoute, type Route } from '../router'
import { useLoad } from '../useLoad'
import { ItemHeader } from '../item/ItemHeader'
import { Sources } from '../item/Sources'
import { TrashAction } from '../item/TrashAction'
import { useItemSideEffects } from '../item/useItemSideEffects'

export type ItemReader = {
  onRead: (id: string) => void
  onTrashed: (id: string) => void
}

export default function ItemPage({
  id,
  feed = { page: 'feed' },
  reader,
  navigate,
  onSignOut,
}: {
  id: string
  feed?: FeedRoute
  reader?: ItemReader
  navigate: (route: Route) => void
  onSignOut: () => void
}) {
  const item = useLoad(useCallback(() => api.getItem(id), [id]))
  const [askingTrash, setAskingTrash] = useState(false)
  const pull = usePullToRefresh(
    async () => {
      await item.refresh()
    },
    { enabled: !reader }
  )
  const data = item.state.status === 'ready' ? item.state.data : null
  useItemSideEffects(id, data, reader?.onRead)

  async function moveToTrash() {
    await api.deleteItem(id)
    reader?.onTrashed(id)
    navigate(feed)
  }

  const content = (
    <>
      {data && item.refreshFailed && (
        <LoadError message="Couldn't refresh this item." onRetry={pull.refresh} className="mt-4" />
      )}
      {item.state.status === 'loading' && <p className="text-muted-foreground">Loading…</p>}
      {item.state.status === 'ready' && !data && <p>This item doesn&apos;t exist.</p>}
      {item.state.status === 'error' && (
        <LoadError message="Couldn't load this item." onRetry={item.retry} />
      )}
      {data && (
        <>
          <TrashAction
            inReader={reader !== undefined}
            asking={askingTrash}
            onAsk={() => setAskingTrash(true)}
            onConfirm={moveToTrash}
            onCancel={() => setAskingTrash(false)}
          />
          <ItemHeader item={data.item} />
          <article className="max-w-3xl mx-auto">
            <ItemRenderer response={data} />
          </article>
          <Sources sources={data.item.content.sources} />
        </>
      )}
    </>
  )

  if (reader) return <div className="max-w-3xl px-10 py-6">{content}</div>

  const back = (e: MouseEvent) => {
    e.preventDefault()
    navigate(feed)
  }
  const menuItems = [
    ...(data ? [{ label: 'Move to Trash', onSelect: () => setAskingTrash(true) }] : []),
    { label: 'Sign out', onSelect: onSignOut },
  ]

  return (
    <>
      <header className="max-w-3xl mx-auto px-4 pt-4 flex items-center justify-between gap-2">
        <BackToFeedLink href={routePath(feed)} onClick={back} />
        <MoreMenu items={menuItems} />
      </header>
      <main className="max-w-3xl mx-auto px-4 pb-6">
        <PullIndicator distance={pull.distance} refreshing={pull.refreshing} />
        {content}
      </main>
    </>
  )
}
