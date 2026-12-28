export type FeedRoute = { page: 'feed'; type?: string; unread?: true; q?: string }

export type Route = FeedRoute | { page: 'item'; id: string } | { page: 'trash' }

import { MAX_QUERY_TERMS, queryTerms } from './search/text'

const TYPE_PATTERN = /^[a-z][a-z0-9-]{0,31}$/
export const MAX_QUERY_LENGTH = 100
const ITEM_PATH = /^\/items\/(i_[0-9a-f]{20})$/

export function parseRoute(pathname: string, search: string): Route {
  const item = ITEM_PATH.exec(pathname)
  if (item) return { page: 'item', id: item[1] }
  if (pathname === '/trash') return { page: 'trash' }
  const params = new URLSearchParams(search)
  const type = params.get('type')
  const q = params.get('q')?.trim()
  return {
    page: 'feed',
    ...(type && TYPE_PATTERN.test(type) && { type }),
    ...(params.get('unread') === '1' && { unread: true }),
    ...(q && q.length <= MAX_QUERY_LENGTH && queryTerms(q).length <= MAX_QUERY_TERMS && { q }),
  }
}

export const feedRoute = (type?: string, unread?: boolean, q?: string): FeedRoute => ({
  page: 'feed',
  ...(type && { type }),
  ...(unread && { unread: true }),
  ...(q && { q }),
})

export function routePath(route: Route): string {
  if (route.page === 'item') return `/items/${route.id}`
  if (route.page === 'trash') return '/trash'
  const params = new URLSearchParams()
  if (route.type) params.set('type', route.type)
  if (route.unread) params.set('unread', '1')
  if (route.q) params.set('q', route.q)
  const query = params.toString()
  return query ? `/?${query}` : '/'
}
