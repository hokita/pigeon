import { useEffect, useLayoutEffect, useRef } from 'react'
import { api } from '../api'
import type { ItemResponse } from '../types'

export function useItemSideEffects(
  id: string,
  data: ItemResponse | null,
  onRead: ((id: string) => void) | undefined
) {
  const latestOnRead = useRef(onRead)

  useLayoutEffect(() => {
    latestOnRead.current = onRead
  }, [onRead])

  useEffect(() => {
    if (data?.item.unread) {
      api.markRead(id).catch(() => undefined)
      latestOnRead.current?.(id)
    }
  }, [data, id])

  useEffect(() => {
    if (data) document.title = `${data.item.title} · pigeon`
  }, [data])
}
