import { typeLabel } from '../format'
import { feedRoute, type Route } from '../router'
import type { ItemType } from '../types'

const CHIP_CLASS =
  'shrink-0 rounded-full border border-border px-3 py-1 text-sm aria-pressed:bg-primary aria-pressed:text-background'

export function FilterChips({
  types,
  type,
  unread,
  q,
  navigate,
}: {
  types: ItemType[]
  type?: string
  unread?: boolean
  q?: string
  navigate: (route: Route) => void
}) {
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

  return (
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
  )
}
