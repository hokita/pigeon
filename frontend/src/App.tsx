import { useCallback, useEffect, useReducer, useState } from 'react'
import { onAuthStateChanged, signOut } from 'firebase/auth'
import type { User } from 'firebase/auth'
import { auth } from './firebase'
import { parseRoute, routePath, type Route } from './router'
import { appReducer, initialAppState } from './appState'
import { useWideLayout } from './useWideLayout'
import LoginPage from './pages/LoginPage'
import FeedPage from './pages/FeedPage'
import ItemPage from './pages/ItemPage'
import ReaderLayout from './pages/ReaderLayout'
import TrashPage from './pages/TrashPage'

const routeFromLocation = () => parseRoute(window.location.pathname, window.location.search)

const startState = () => initialAppState(routeFromLocation())

export default function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined)
  const [{ route, lastFeed, seen }, dispatch] = useReducer(appReducer, undefined, startState)
  const wide = useWideLayout()

  useEffect(() => {
    return onAuthStateChanged(auth, setUser)
  }, [])

  useEffect(() => {
    const onPopState = () => dispatch({ kind: 'arrive', route: routeFromLocation() })
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  function navigate(next: Route) {
    window.history.pushState(null, '', routePath(next))
    window.scrollTo?.(0, 0)
    dispatch({ kind: 'arrive', route: next })
  }

  const onRead = useCallback((id: string) => dispatch({ kind: 'read', id }), [])
  const onTrashed = useCallback((id: string) => dispatch({ kind: 'trashed', id }), [])

  const signOutOfApp = () => void signOut(auth)

  if (user === undefined) return null
  if (!user) return <LoginPage />
  if (route.page === 'trash') return <TrashPage navigate={navigate} onSignOut={signOutOfApp} />
  if (wide) {
    return (
      <ReaderLayout
        feed={lastFeed}
        itemId={route.page === 'item' ? route.id : undefined}
        seen={seen}
        navigate={navigate}
        onSignOut={signOutOfApp}
        onRead={onRead}
        onTrashed={onTrashed}
      />
    )
  }
  if (route.page === 'item') {
    return (
      <ItemPage
        key={route.id}
        id={route.id}
        feed={lastFeed}
        navigate={navigate}
        onSignOut={signOutOfApp}
      />
    )
  }
  return (
    <FeedPage
      key={routePath(route)}
      type={route.type}
      unread={route.unread}
      q={route.q}
      navigate={navigate}
      onSignOut={signOutOfApp}
    />
  )
}
