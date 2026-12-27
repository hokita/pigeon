import { useEffect, useState, type MouseEvent } from 'react'
import { SignOutButton } from '../components/SignOutButton'
import { api } from '../api'
import { TypeBadge } from '../components/FeedCard'
import { formatDate } from '../format'
import type { Route } from '../router'
import type { TrashItem } from '../types'

type State = { status: 'loading' } | { status: 'error' } | { status: 'ready'; items: TrashItem[] }

function TrashRow({ item, onRestored }: { item: TrashItem; onRestored: () => void }) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function restore() {
    setBusy(true)
    setFailed(false)
    try {
      await api.restoreItem(item.id)
      onRestored()
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }

  return (
    <li className="rounded-box border border-border p-4">
      <p className="m-0 font-semibold break-words">{item.title}</p>
      <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground mt-1 mb-3">
        <TypeBadge type={item.type} />
        <span>Deleted by {item.trashedBy === 'muse' ? 'Muse' : 'you'}</span>
        <span aria-hidden="true">·</span>
        <time dateTime={item.trashedAt}>{formatDate(item.trashedAt)}</time>
      </p>
      <button
        type="button"
        onClick={() => void restore()}
        disabled={busy}
        className="rounded-box border border-border px-4 py-2"
      >
        Restore
      </button>
      {failed && (
        <p role="alert" className="mt-2 mb-0 text-sm">
          Couldn&apos;t restore this item.
        </p>
      )}
    </li>
  )
}

export default function TrashPage({
  navigate,
  onSignOut,
}: {
  navigate: (route: Route) => void
  onSignOut: () => void
}) {
  const [state, setState] = useState<State>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    document.title = 'Trash · pigeon'
  }, [])

  useEffect(() => {
    let current = true
    api.listTrash().then(
      (items) => current && setState({ status: 'ready', items }),
      () => current && setState({ status: 'error' })
    )
    return () => {
      current = false
    }
  }, [attempt])

  const back = (e: MouseEvent) => {
    e.preventDefault()
    navigate({ page: 'feed' })
  }

  const removeRow = (id: string) =>
    setState((s) =>
      s.status === 'ready' ? { status: 'ready', items: s.items.filter((i) => i.id !== id) } : s
    )

  return (
    <main className="max-w-3xl mx-auto px-4 py-6">
      <div className="flex items-center justify-between gap-2">
        <a href="/" onClick={back} className="text-sm text-muted-foreground no-underline">
          ← Feed
        </a>
        <SignOutButton onSignOut={onSignOut} />
      </div>
      <h1 className="text-2xl font-bold mt-4 mb-2">Trash</h1>
      <p className="text-sm text-muted-foreground mt-0 mb-4">
        Items stay here until you restore them.
      </p>
      {state.status === 'loading' && <p className="text-muted-foreground">Loading…</p>}
      {state.status === 'error' && (
        <div role="alert">
          <p>Couldn&apos;t load the Trash.</p>
          <button
            type="button"
            onClick={() => {
              setState({ status: 'loading' })
              setAttempt((n) => n + 1)
            }}
            className="rounded-box border border-border px-4 py-2"
          >
            Retry
          </button>
        </div>
      )}
      {state.status === 'ready' && state.items.length === 0 && (
        <p className="text-muted-foreground">Trash is empty.</p>
      )}
      {state.status === 'ready' && state.items.length > 0 && (
        <ul className="list-none p-0 m-0 flex flex-col gap-3">
          {state.items.map((item) => (
            <TrashRow key={item.id} item={item} onRestored={() => removeRow(item.id)} />
          ))}
        </ul>
      )}
    </main>
  )
}
