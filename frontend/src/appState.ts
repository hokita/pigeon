import { routePath, type FeedRoute, type Route } from './router'

export type SeenInReader = { readIds: ReadonlySet<string>; trashedIds: ReadonlySet<string> }

export type AppState = { route: Route; lastFeed: FeedRoute; seen: SeenInReader }

export type AppAction =
  { kind: 'arrive'; route: Route } | { kind: 'read'; id: string } | { kind: 'trashed'; id: string }

const NOTHING_SEEN: SeenInReader = { readIds: new Set(), trashedIds: new Set() }

const withId = (ids: ReadonlySet<string>, id: string) => new Set([...ids, id])

function arrive(current: AppState, route: Route): AppState {
  const lastFeed = route.page === 'feed' ? route : current.lastFeed
  const sameList = route.page !== 'trash' && routePath(lastFeed) === routePath(current.lastFeed)
  return { route, lastFeed, seen: sameList ? current.seen : NOTHING_SEEN }
}

export function appReducer(current: AppState, action: AppAction): AppState {
  switch (action.kind) {
    case 'arrive':
      return arrive(current, action.route)
    case 'read':
      if (current.seen.readIds.has(action.id)) return current
      return {
        ...current,
        seen: { ...current.seen, readIds: withId(current.seen.readIds, action.id) },
      }
    case 'trashed':
      return {
        ...current,
        seen: { ...current.seen, trashedIds: withId(current.seen.trashedIds, action.id) },
      }
  }
}

export function initialAppState(route: Route): AppState {
  const feed: FeedRoute = { page: 'feed' }
  return arrive({ route: feed, lastFeed: feed, seen: NOTHING_SEEN }, route)
}
