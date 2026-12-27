import { typeLabel } from '../format'

export function TypeBadge({ type }: { type: string }) {
  return (
    <span className="inline-block rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">
      {typeLabel(type)}
    </span>
  )
}
