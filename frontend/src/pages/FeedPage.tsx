import { useEffect, useRef, useState, type FormEvent } from 'react'
import { typeLabel } from '../format'
import { SignOutButton } from '../components/SignOutButton'
import { api } from '../api'
import { FeedCard } from '../components/FeedCard'
import { PullIndicator } from '../pullToRefresh/PullIndicator'
import { usePullToRefresh } from '../pullToRefresh/usePullToRefresh'
import { MAX_QUERY_LENGTH, type FeedRoute, type Route } from '../router'
import { MAX_QUERY_TERMS, queryTerms } from '../search/text'
import type { FeedItemSummary, ItemType } from '../types'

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

const feedRoute = (type?: string, unread?: boolean, q?: string): FeedRoute => ({
  page: 'feed',
  ...(type && { type }),
  ...(unread && { unread: true }),
  ...(q && { q }),
})

const scopeWords = (type?: string, unread?: boolean) =>
  [unread ? 'unread' : '', type ? typeLabel(type).toLowerCase() : '']
    .filter(Boolean)
    .map((w) => `${w} `)
    .join('')

const BUTTON_CLASS = 'rounded-box border border-border px-4 py-2'

const CHIP_CLASS =
  'shrink-0 rounded-full border border-border px-3 py-1 text-sm aria-pressed:bg-primary aria-pressed:text-background'

export default function FeedPage({
  type,
  unread,
  q,
  navigate,
  onSignOut,
}: {
  type?: string
  unread?: boolean
  q?: string
  navigate: (route: Route) => void
  onSignOut: () => void
}) {
  const [draft, setDraft] = useState(q ?? '')
  const [tooManyWords, setTooManyWords] = useState(false)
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

  const pull = usePullToRefresh(refresh)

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

  function search(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (queryTerms(draft).length > MAX_QUERY_TERMS) {
      setTooManyWords(true)
      return
    }
    const input = e.currentTarget.elements.namedItem('q')
    if (input instanceof HTMLInputElement) input.blur()
    navigate(feedRoute(type, unread, draft.trim()))
  }

  const scope = scopeWords(type, unread)
  const ready = state.status === 'ready' ? state : null
  const count = ready?.items.length ?? 0

  return (
    <main className="max-w-3xl mx-auto px-4 py-6">
      <PullIndicator distance={pull.distance} refreshing={pull.refreshing} />
      <div className="flex items-center justify-between gap-2 mb-3">
        <h1 className="text-2xl font-bold m-0">pigeon</h1>
        <SignOutButton onSignOut={onSignOut} />
      </div>
      <form role="search" onSubmit={search} className="relative mb-3">
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          name="q"
          type="search"
          enterKeyHint="search"
          aria-label="Search items"
          placeholder="Search titles and text"
          maxLength={MAX_QUERY_LENGTH}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value)
            setTooManyWords(false)
          }}
          className="w-full rounded-full border border-border bg-background py-2 pl-9 pr-10 text-base [&::-webkit-search-cancel-button]:hidden"
        />
        {q && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => navigate(feedRoute(type, unread))}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full px-2 text-lg leading-none text-muted-foreground"
          >
            ×
          </button>
        )}
      </form>
      {tooManyWords && (
        <p role="alert" className="mt-0 mb-3 text-sm">
          Use at most {MAX_QUERY_TERMS} words.
        </p>
      )}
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
          <button
            type="button"
            onClick={retry}
            className="rounded-box border border-border px-4 py-2"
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
            className="rounded-box border border-border px-4 py-2"
          >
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
      {state.status === 'ready' && state.items.length > 0 && (
        <ul className="list-none p-0 m-0 flex flex-col gap-3">
          {state.items.map((item) => (
            <FeedCard key={item.id} item={item} q={q} navigate={navigate} />
          ))}
        </ul>
      )}
      {state.status === 'ready' && state.nextCursor && (
        <button
          type="button"
          onClick={loadMore}
          disabled={loadingMore || pull.refreshing}
          className="mt-4 w-full rounded-box border border-border px-4 py-2"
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
    </main>
  )
}
