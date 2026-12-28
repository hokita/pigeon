import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { Ellipsis } from 'lucide-react'

type MenuItem = { label: string; onSelect: () => void }

const STEP: Partial<Record<string, number>> = { ArrowDown: 1, ArrowUp: -1 }

export function MoreMenu({ items }: { items: MenuItem[] }) {
  const [open, setOpen] = useState(false)
  const menuId = useId()
  const wrapper = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([])

  useEffect(() => {
    if (!open) return
    itemRefs.current[0]?.focus()
    const closeIfOutside = (e: PointerEvent) => {
      if (e.target instanceof Node && !wrapper.current?.contains(e.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeIfOutside)
    return () => document.removeEventListener('pointerdown', closeIfOutside)
  }, [open])

  function close() {
    setOpen(false)
    trigger.current?.focus()
  }

  function onKeyDown(e: KeyboardEvent, index: number) {
    if (e.key === 'Escape') {
      e.preventDefault()
      close()
      return
    }
    if (e.key === 'Tab') {
      setOpen(false)
      return
    }
    const step = STEP[e.key]
    if (step === undefined) return
    e.preventDefault()
    itemRefs.current[(index + step + items.length) % items.length]?.focus()
  }

  return (
    <div ref={wrapper} className="relative">
      <button
        ref={trigger}
        type="button"
        aria-label="More"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((o) => !o)}
        className="rounded-box p-2 text-muted-foreground"
      >
        <Ellipsis aria-hidden="true" className="size-5" />
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label="More"
          className="absolute right-0 top-full z-10 mt-1 flex min-w-44 flex-col rounded-box border border-border bg-background py-1 shadow-sm"
        >
          {items.map((item, index) => (
            <button
              key={item.label}
              ref={(el) => {
                itemRefs.current[index] = el
              }}
              type="button"
              role="menuitem"
              tabIndex={-1}
              onKeyDown={(e) => onKeyDown(e, index)}
              onClick={() => {
                close()
                item.onSelect()
              }}
              className="px-4 py-2 text-left text-sm hover:bg-muted focus:bg-muted"
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
