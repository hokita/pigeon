import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import { FeedCard } from '../components/FeedCard'
import { PullIndicator } from '../pullToRefresh/PullIndicator'
import { usePullToRefresh } from '../pullToRefresh/usePullToRefresh'
import type { FeedRoute, Route } from '../router'
import type { FeedItemSummary, ItemType } from '../types'

type State =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; items: FeedItemSummary[]; nextCursor: string | null }

const filterArgs = (type?: string, unread?: boolean, cursor?: string) => ({
  ...(type && { type }),
  ...(unread && { unread }),
  ...(cursor && { cursor }),
})

const feedRoute = (type?: string, unread?: boolean): FeedRoute => ({
  page: 'feed',
  ...(type && { type }),
  ...(unread && { unread: true }),
})

const CHIP_CLASS =
  'shrink-0 rounded-full border border-border px-3 py-1 text-sm aria-pressed:bg-primary aria-pressed:text-background'

export default function FeedPage({
  type,
  unread,
  navigate,
}: {
  type?: string
  unread?: boolean
  navigate: (route: Route) => void
}) {
  const [state, setState] = useState<State>({ status: 'loading' })
  const [types, setTypes] = useState<ItemType[]>([])
  const [loadingMore, setLoadingMore] = useState(false)
  const [refreshFailed, setRefreshFailed] = useState(false)
  const generation = useRef(0)
  const typesGeneration = useRef(0)

  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const current = ++generation.current
    api.listItems(filterArgs(type, unread)).then(
      (page) => {
        if (current !== generation.current) return
        setState({ status: 'ready', ...page })
        setRefreshFailed(false)
      },
      () => current === generation.current && setState({ status: 'error' })
    )
  }, [type, unread, attempt])

  function retry() {
    setState({ status: 'loading' })
    setAttempt((n) => n + 1)
  }

  useEffect(() => {
    const current = ++typesGeneration.current
    api.listTypes().then(
      (next) => current === typesGeneration.current && setTypes(next),
      () => current === typesGeneration.current && setTypes([])
    )
  }, [])

  async function refreshItems() {
    const current = ++generation.current
    setLoadingMore(false)
    try {
      const page = await api.listItems(filterArgs(type, unread))
      if (current !== generation.current) return
      setState({ status: 'ready', ...page })
      setRefreshFailed(false)
    } catch {
      if (current !== generation.current) return
      setRefreshFailed(true)
      setState((s) => (s.status === 'loading' ? { status: 'error' } : s))
    }
  }

  function refreshTypes() {
    const current = ++typesGeneration.current
    return api.listTypes().then(
      (next) => current === typesGeneration.current && setTypes(next),
      () => undefined
    )
  }

  async function refresh() {
    await Promise.all([refreshItems(), refreshTypes()])
  }

  const pull = usePullToRefresh(refresh)

  async function loadMore() {
    if (state.status !== 'ready' || !state.nextCursor) return
    setLoadingMore(true)
    const current = generation.current
    try {
      const page = await api.listItems(filterArgs(type, unread, state.nextCursor))
      if (current !== generation.current) return
      setState({
        status: 'ready',
        items: [...state.items, ...page.items],
        nextCursor: page.nextCursor,
      })
    } catch {
      if (current === generation.current) setState({ status: 'error' })
    } finally {
      if (current === generation.current) setLoadingMore(false)
    }
  }

  const filters = types.map((t) => t.type)
  if (type && !filters.includes(type)) filters.push(type)

  const chip = (label: string, value: string | undefined) => (
    <button
      key={label}
      type="button"
      aria-pressed={type === value}
      onClick={() => navigate(feedRoute(value, unread))}
      className={CHIP_CLASS}
    >
      {label}
    </button>
  )

  return (
    <main className="max-w-3xl mx-auto px-4 py-6">
      <PullIndicator distance={pull.distance} refreshing={pull.refreshing} />
      <div className="flex items-center justify-between gap-2 mb-4">
        <h1 className="text-2xl font-bold m-0">pigeon</h1>
        <button
          type="button"
          aria-pressed={unread === true}
          onClick={() => navigate(feedRoute(type, !unread))}
          className={CHIP_CLASS}
        >
          Unread
        </button>
      </div>
      <nav aria-label="Filter by type" className="flex gap-2 overflow-x-auto pb-2 mb-4">
        {chip('All', undefined)}
        {filters.map((t) => chip(t, t))}
      </nav>
      {state.status === 'loading' && <p className="text-muted-foreground">Loading…</p>}
      {state.status === 'error' && (
        <div role="alert">
          <p>Couldn&apos;t load the feed.</p>
          <button
            type="button"
            onClick={retry}
            className="rounded-md border border-border px-4 py-2"
          >
            Retry
          </button>
        </div>
      )}
      {state.status === 'ready' && refreshFailed && (
        <div role="alert" className="mb-4">
          <p>Couldn&apos;t refresh the feed.</p>
          <button
            type="button"
            onClick={pull.refresh}
            className="rounded-md border border-border px-4 py-2"
          >
            Retry
          </button>
        </div>
      )}
      {state.status === 'ready' && state.items.length === 0 && (
        <p className="text-muted-foreground">
          {unread ? 'No unread items.' : 'Nothing yet. Items Muse saves show up here.'}
        </p>
      )}
      {state.status === 'ready' && state.items.length > 0 && (
        <ul className="list-none p-0 m-0 flex flex-col gap-3">
          {state.items.map((item) => (
            <FeedCard key={item.id} item={item} navigate={navigate} />
          ))}
        </ul>
      )}
      {state.status === 'ready' && state.nextCursor && (
        <button
          type="button"
          onClick={loadMore}
          disabled={loadingMore || pull.refreshing}
          className="mt-4 w-full rounded-md border border-border px-4 py-2"
        >
          Load more
        </button>
      )}
      <footer className="mt-8 text-center">
        <a
          href="/trash"
          onClick={(e) => {
            e.preventDefault()
            navigate({ page: 'trash' })
          }}
          className="text-sm text-muted-foreground"
        >
          Trash
        </a>
      </footer>
    </main>
  )
}
