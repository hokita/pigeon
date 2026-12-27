import { useEffect, useReducer, useState } from 'react'
import { onAuthStateChanged, signOut } from 'firebase/auth'
import type { User } from 'firebase/auth'
import { auth } from './firebase'
import { parseRoute, routePath, type FeedRoute, type Route } from './router'
import LoginPage from './pages/LoginPage'
import FeedPage from './pages/FeedPage'
import ItemPage from './pages/ItemPage'
import TrashPage from './pages/TrashPage'

const routeFromLocation = () => parseRoute(window.location.pathname, window.location.search)

type RouteState = { route: Route; lastFeed: FeedRoute }

function arrive(current: RouteState, next: Route): RouteState {
  return { route: next, lastFeed: next.page === 'feed' ? next : current.lastFeed }
}

const startLocation = (): RouteState =>
  arrive({ route: { page: 'feed' }, lastFeed: { page: 'feed' } }, routeFromLocation())

export default function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined)
  const [{ route, lastFeed }, show] = useReducer(arrive, undefined, startLocation)

  useEffect(() => {
    return onAuthStateChanged(auth, setUser)
  }, [])

  useEffect(() => {
    const onPopState = () => show(routeFromLocation())
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  function navigate(next: Route) {
    window.history.pushState(null, '', routePath(next))
    window.scrollTo?.(0, 0)
    show(next)
  }

  if (user === undefined) return null
  if (!user) return <LoginPage />
  return (
    <>
      <div className="max-w-3xl mx-auto px-4 pt-3 flex justify-end">
        <button
          type="button"
          onClick={() => void signOut(auth)}
          className="text-sm text-muted-foreground rounded-box border border-border px-3 py-1"
        >
          Sign out
        </button>
      </div>
      {route.page === 'item' && (
        <ItemPage key={route.id} id={route.id} feed={lastFeed} navigate={navigate} />
      )}
      {route.page === 'trash' && <TrashPage navigate={navigate} />}
      {route.page === 'feed' && (
        <FeedPage
          key={routePath(route)}
          type={route.type}
          unread={route.unread}
          q={route.q}
          navigate={navigate}
        />
      )}
    </>
  )
}
