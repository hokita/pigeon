import { safeLinkUrl } from '../generative-ui/safeUrl'
import type { FeedSource } from '../types'

export function Sources({ sources }: { sources: FeedSource[] }) {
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
