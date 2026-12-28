type ChangeListener = (event: { matches: boolean }) => void

const listeners = new Set<ChangeListener>()
let wide = false

export function setWide(next: boolean) {
  wide = next
  listeners.forEach((listener) => listener({ matches: next }))
}

export function installMatchMedia() {
  wide = false
  listeners.clear()
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (media: string) => ({
      media,
      get matches() {
        return wide
      },
      addEventListener: (_type: 'change', listener: ChangeListener) => listeners.add(listener),
      removeEventListener: (_type: 'change', listener: ChangeListener) =>
        listeners.delete(listener),
    }),
  })
}
