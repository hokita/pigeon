import { useEffect, useRef, useState } from 'react'
import { typeLabel } from '../format'
import { TopBar } from '../components/TopBar'
import { api } from '../api'
import { FeedRow } from '../components/FeedRow'
import { PullIndicator } from '../pullToRefresh/PullIndicator'
import { usePullToRefresh } from '../pullToRefresh/usePullToRefresh'
import { feedRoute, type Route } from '../router'
import { SearchForm } from '../search/SearchForm'
import type { FeedItemSummary, ItemType } from '../types'
import { BUTTON_CLASS } from '../components/buttonClass'

type State =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; items: FeedItemSummary[]; nextCursor: string | null }

const filterArgs = (type?: string, unread?: boolean, q?: string, cursor?: string) => ({
  ...(type && { type }),
  ...(unread && { unread }),
  ...(q && { q }),
  ...(cursor && { cursor }),
})

const scopeWords = (type?: string, unread?: boolean) =>
  [unread ? 'unread' : '', type ? typeLabel(type).toLowerCase() : '']
    .filter(Boolean)
    .map((w) => `${w} `)
    .join('')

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

const CHIP_CLASS =
  'shrink-0 rounded-full border border-border px-3 py-1 text-sm aria-pressed:bg-primary aria-pressed:text-background'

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
  const [state, setState] = useState<State>({ status: 'loading' })
  const [types, setTypes] = useState<ItemType[]>([])
  const [loadingMore, setLoadingMore] = useState(false)
  const [refreshFailed, setRefreshFailed] = useState(false)
  const generation = useRef(0)
  const typesGeneration = useRef(0)

  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const current = ++generation.current
    api.listItems(filterArgs(type, unread, q)).then(
      (page) => {
        if (current !== generation.current) return
        setState({ status: 'ready', ...page })
        setRefreshFailed(false)
      },
      () => current === generation.current && setState({ status: 'error' })
    )
  }, [type, unread, q, attempt])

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
      const page = await api.listItems(filterArgs(type, unread, q))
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

  const pull = usePullToRefresh(refresh, { enabled: !reader })

  async function loadMore() {
    if (state.status !== 'ready' || !state.nextCursor) return
    setLoadingMore(true)
    const current = generation.current
    try {
      const page = await api.listItems(filterArgs(type, unread, q, state.nextCursor))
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
      onClick={() => navigate(feedRoute(value, unread, q))}
      className={CHIP_CLASS}
    >
      {label}
    </button>
  )

  const scope = scopeWords(type, unread)
  const ready = state.status === 'ready' ? state : null
  const items = asSeenInReader(ready?.items ?? [], reader)
  const count = items.length

  const content = (
    <>
      <PullIndicator distance={pull.distance} refreshing={pull.refreshing} />
      <nav aria-label="Filters" className="flex gap-2 overflow-x-auto pb-2 mb-3">
        <button
          type="button"
          aria-pressed={unread === true}
          onClick={() => navigate(feedRoute(type, !unread, q))}
          className={`mr-2 ${CHIP_CLASS}`}
        >
          Unread
        </button>
        {chip('All', undefined)}
        {filters.map((t) => chip(typeLabel(t), t))}
      </nav>
      {state.status === 'loading' && <p className="text-muted-foreground">Loading…</p>}
      {state.status === 'error' && (
        <div role="alert">
          <p>{q ? "Couldn't search." : "Couldn't load the feed."}</p>
          <button type="button" onClick={retry} className={BUTTON_CLASS}>
            Retry
          </button>
        </div>
      )}
      {state.status === 'ready' && refreshFailed && (
        <div role="alert" className="mb-4">
          <p>Couldn&apos;t refresh the feed.</p>
          <button type="button" onClick={pull.refresh} className={BUTTON_CLASS}>
            Retry
          </button>
        </div>
      )}
      {q && ready && count > 0 && (
        <p role="status" className="mt-0 mb-3 text-sm text-muted-foreground">
          {count} {scope}
          {count === 1 ? 'item matches' : 'items match'} “{q}”
        </p>
      )}
      {q && ready && count === 0 && ready.nextCursor && (
        <p role="status" className="text-muted-foreground">
          No matches in the newest items.
        </p>
      )}
      {q && ready && count === 0 && !ready.nextCursor && (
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
      )}
      {!q && ready && count === 0 && (
        <p className="text-muted-foreground">
          {unread ? 'No unread items.' : 'Nothing yet. Items Muse saves show up here.'}
        </p>
      )}
      {count > 0 && (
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
      {state.status === 'ready' && state.nextCursor && (
        <button
          type="button"
          onClick={loadMore}
          disabled={loadingMore || pull.refreshing}
          className={`mt-4 w-full ${BUTTON_CLASS}`}
        >
          {q ? 'Search older items' : 'Load more'}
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
