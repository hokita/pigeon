import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import { Trash2 } from 'lucide-react'
import { BackToFeedLink } from '../components/BackToFeedLink'
import { MoreMenu } from '../components/MoreMenu'
import { TrashConfirm } from '../components/TrashConfirm'
import { api } from '../api'
import ItemRenderer from '../components/ItemRenderer'
import { formatRowDate, typeLabel } from '../format'
import { PullIndicator } from '../pullToRefresh/PullIndicator'
import { usePullToRefresh } from '../pullToRefresh/usePullToRefresh'
import { safeLinkUrl } from '../generative-ui/safeUrl'
import { routePath, type FeedRoute, type Route } from '../router'
import type { FeedSource, ItemResponse } from '../types'
import { BUTTON_CLASS, QUIET_BUTTON_CLASS } from '../components/buttonClass'

type State =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'missing' }
  | { status: 'ready'; data: ItemResponse }

const itemDate = ({ item }: ItemResponse) => item.publishedAt ?? item.createdAt

const show = (data: ItemResponse | null): State =>
  data ? { status: 'ready', data } : { status: 'missing' }

function Sources({ sources }: { sources: FeedSource[] }) {
  if (sources.length === 0) return null
  return (
    <footer className="mt-10 border-t border-border pt-4">
      <h2 className="text-base font-semibold mt-0 mb-2">Sources</h2>
      <ol className="m-0 pl-5 flex flex-col gap-1 text-sm break-words">
        {sources.map((s, i) => {
          const href = safeLinkUrl(s.url)
          return (
            <li key={i}>
              {href ? (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="underline"
                >
                  {s.title}
                </a>
              ) : (
                <span>{s.title}</span>
              )}
              {s.publisher && <span className="text-muted-foreground"> — {s.publisher}</span>}
            </li>
          )
        })}
      </ol>
    </footer>
  )
}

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
  const [state, setState] = useState<State>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [refreshFailed, setRefreshFailed] = useState(false)
  const [askingTrash, setAskingTrash] = useState(false)
  const generation = useRef(0)

  useEffect(() => {
    const current = ++generation.current
    api.getItem(id).then(
      (data) => {
        if (current !== generation.current) return
        setState(show(data))
        setRefreshFailed(false)
      },
      () => current === generation.current && setState({ status: 'error' })
    )
  }, [id, attempt])

  async function refresh() {
    const current = ++generation.current
    try {
      const data = await api.getItem(id)
      if (current !== generation.current) return
      setState(show(data))
      setRefreshFailed(false)
    } catch {
      if (current !== generation.current) return
      setRefreshFailed(true)
      setState((s) => (s.status === 'loading' ? { status: 'error' } : s))
    }
  }

  const pull = usePullToRefresh(refresh, { enabled: !reader })
  const latestReader = useRef(reader)

  useLayoutEffect(() => {
    latestReader.current = reader
  }, [reader])

  useEffect(() => {
    if (state.status === 'ready' && state.data.item.unread) {
      api.markRead(id).catch(() => undefined)
      latestReader.current?.onRead(id)
    }
  }, [state, id])

  useEffect(() => {
    if (state.status === 'ready') document.title = `${state.data.item.title} · pigeon`
  }, [state])

  const back = (e: MouseEvent) => {
    e.preventDefault()
    navigate(feed)
  }

  const content = (
    <>
      {state.status === 'ready' && refreshFailed && (
        <div role="alert" className="mt-4">
          <p>Couldn&apos;t refresh this item.</p>
          <button type="button" onClick={pull.refresh} className={BUTTON_CLASS}>
            Retry
          </button>
        </div>
      )}
      {state.status === 'loading' && <p className="text-muted-foreground">Loading…</p>}
      {state.status === 'missing' && <p>This item doesn&apos;t exist.</p>}
      {state.status === 'error' && (
        <div role="alert">
          <p>Couldn&apos;t load this item.</p>
          <button
            type="button"
            onClick={() => {
              setState({ status: 'loading' })
              setAttempt((n) => n + 1)
            }}
            className={BUTTON_CLASS}
          >
            Retry
          </button>
        </div>
      )}
      {state.status === 'ready' && (
        <>
          {askingTrash && (
            <div className={reader ? undefined : 'mt-4'}>
              <TrashConfirm
                onConfirm={async () => {
                  await api.deleteItem(id)
                  reader?.onTrashed(id)
                  navigate(feed)
                }}
                onCancel={() => setAskingTrash(false)}
              />
            </div>
          )}
          {reader && !askingTrash && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setAskingTrash(true)}
                className={`inline-flex items-center gap-1.5 ${QUIET_BUTTON_CLASS}`}
              >
                <Trash2 aria-hidden="true" className="size-4" />
                Move to Trash
              </button>
            </div>
          )}
          <h1 className="text-2xl font-bold mt-4 mb-2 break-words">{state.data.item.title}</h1>
          <p data-testid="item-meta" className="text-sm text-muted-foreground mt-0 mb-6">
            {`Written by Muse · ${typeLabel(state.data.item.type)} · `}
            <time dateTime={itemDate(state.data)}>{formatRowDate(itemDate(state.data))}</time>
          </p>
          <article className="max-w-3xl mx-auto">
            <ItemRenderer response={state.data} />
          </article>
          <Sources sources={state.data.item.content.sources} />
        </>
      )}
    </>
  )

  if (reader) return <div className="max-w-3xl px-10 py-6">{content}</div>

  const menuItems = [
    ...(state.status === 'ready'
      ? [{ label: 'Move to Trash', onSelect: () => setAskingTrash(true) }]
      : []),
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
