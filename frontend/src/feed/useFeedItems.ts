import { useCallback, useState } from 'react'
import { api } from '../api'
import { useLoad } from '../useLoad'

const filterArgs = (type?: string, unread?: boolean, q?: string, cursor?: string) => ({
  ...(type && { type }),
  ...(unread && { unread }),
  ...(q && { q }),
  ...(cursor && { cursor }),
})

export function useFeedItems(type?: string, unread?: boolean, q?: string) {
  const loadItems = useCallback(() => api.listItems(filterArgs(type, unread, q)), [type, unread, q])
  const items = useLoad(loadItems)
  const types = useLoad(api.listTypes)
  const [loadingMore, setLoadingMore] = useState(false)

  async function loadMore() {
    if (items.state.status !== 'ready' || !items.state.data.nextCursor) return
    const cursor = items.state.data.nextCursor
    setLoadingMore(true)
    const outcome = await items.extend(async (data) => {
      const page = await api.listItems(filterArgs(type, unread, q, cursor))
      return { ...page, items: [...data.items, ...page.items] }
    })
    if (outcome !== 'stale') setLoadingMore(false)
  }

  async function refresh() {
    setLoadingMore(false)
    await Promise.all([items.refresh(), types.refresh()])
  }

  return {
    state: items.state,
    refreshFailed: items.refreshFailed,
    retry: items.retry,
    types: types.state.status === 'ready' ? types.state.data : [],
    loadingMore,
    loadMore,
    refresh,
  }
}
