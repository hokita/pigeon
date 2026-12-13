import type { ReactNode } from 'react'
import { highlightRanges } from './text'

export function Highlight({ text, q }: { text: string; q: string }) {
  const ranges = highlightRanges(text, q)
  const out: ReactNode[] = []
  let at = 0
  for (const [start, end] of ranges) {
    if (start > at) out.push(text.slice(at, start))
    out.push(
      <mark key={start} className="rounded-sm bg-yellow-200 px-0.5 text-inherit dark:bg-yellow-700">
        {text.slice(start, end)}
      </mark>
    )
    at = end
  }
  if (at < text.length) out.push(text.slice(at))
  return <>{out}</>
}
