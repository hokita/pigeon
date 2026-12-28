import { useSyncExternalStore } from 'react'

export const WIDE_LAYOUT_QUERY = '(min-width: 1024px)'

function subscribe(onChange: () => void) {
  const query = window.matchMedia(WIDE_LAYOUT_QUERY)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

const isWide = () => window.matchMedia(WIDE_LAYOUT_QUERY).matches

export const useWideLayout = () => useSyncExternalStore(subscribe, isWide)
