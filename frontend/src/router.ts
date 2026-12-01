export type Route =
  { page: 'feed'; type?: string } | { page: 'item'; id: string } | { page: 'trash' }

const TYPE_PATTERN = /^[a-z][a-z0-9-]{0,31}$/
const ITEM_PATH = /^\/items\/(i_[0-9a-f]{20})$/

export function parseRoute(pathname: string, search: string): Route {
  const item = ITEM_PATH.exec(pathname)
  if (item) return { page: 'item', id: item[1] }
  if (pathname === '/trash') return { page: 'trash' }
  const type = new URLSearchParams(search).get('type')
  return type && TYPE_PATTERN.test(type) ? { page: 'feed', type } : { page: 'feed' }
}

export function routePath(route: Route): string {
  if (route.page === 'item') return `/items/${route.id}`
  if (route.page === 'trash') return '/trash'
  return route.type ? `/?type=${encodeURIComponent(route.type)}` : '/'
}
