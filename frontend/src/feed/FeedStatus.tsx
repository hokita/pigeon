import { LoadError } from '../components/LoadError'
import type { LoadState } from '../useLoad'

export function FeedStatus<T>({
  state,
  refreshFailed,
  q,
  onRetry,
  onRefreshRetry,
}: {
  state: LoadState<T>
  refreshFailed: boolean
  q?: string
  onRetry: () => void
  onRefreshRetry: () => void
}) {
  return (
    <>
      {state.status === 'loading' && <p className="text-muted-foreground">Loading…</p>}
      {state.status === 'error' && (
        <LoadError message={q ? "Couldn't search." : "Couldn't load the feed."} onRetry={onRetry} />
      )}
      {state.status === 'ready' && refreshFailed && (
        <LoadError message="Couldn't refresh the feed." onRetry={onRefreshRetry} className="mb-4" />
      )}
    </>
  )
}
