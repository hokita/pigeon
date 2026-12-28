import { useState, type FormEvent } from 'react'
import { Search, X } from 'lucide-react'
import { feedRoute, MAX_QUERY_LENGTH, type FeedRoute, type Route } from '../router'
import { MAX_QUERY_TERMS, queryTerms } from './text'

export function SearchForm({
  feed,
  navigate,
}: {
  feed: FeedRoute
  navigate: (route: Route) => void
}) {
  const { type, unread, q } = feed
  const [draft, setDraft] = useState(q ?? '')
  const [tooManyWords, setTooManyWords] = useState(false)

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

  return (
    <form role="search" onSubmit={search}>
      <div className="relative">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        />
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
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        )}
      </div>
      {tooManyWords && (
        <p role="alert" className="mt-2 mb-0 text-sm">
          Use at most {MAX_QUERY_TERMS} words.
        </p>
      )}
    </form>
  )
}
