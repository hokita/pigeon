import { render, screen, fireEvent, act } from '@testing-library/react'
import { beforeEach, describe, it, expect, vi } from 'vitest'
import type { Route } from './router'

const { mockOnAuthStateChanged, mockSignOut } = vi.hoisted(() => ({
  mockOnAuthStateChanged: vi.fn(),
  mockSignOut: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('firebase/auth', () => ({
  onAuthStateChanged: mockOnAuthStateChanged,
  signOut: mockSignOut,
}))
vi.mock('./firebase', () => ({ auth: {} }))
vi.mock('./pages/LoginPage', () => ({ default: () => <div>login page</div> }))
vi.mock('./pages/FeedPage', () => ({
  default: ({
    type,
    unread,
    q,
    navigate,
    onSignOut,
  }: {
    type?: string
    unread?: boolean
    q?: string
    navigate: (r: Route) => void
    onSignOut: () => void
  }) => (
    <div>
      <button onClick={onSignOut}>Sign out</button>
      feed page {type ?? 'all'}
      {unread && ' unread'}
      {q && ` q=${q}`}
      <button onClick={() => navigate({ page: 'item', id: 'i_0123456789abcdef0123' })}>open</button>
    </div>
  ),
}))
vi.mock('./pages/ItemPage', () => ({
  default: ({
    id,
    feed,
    navigate,
    onSignOut,
  }: {
    id: string
    feed: Route
    navigate: (r: Route) => void
    onSignOut: () => void
  }) => (
    <div>
      <button onClick={onSignOut}>Sign out</button>
      item page {id}
      <button onClick={() => navigate(feed)}>back</button>
    </div>
  ),
}))

vi.mock('./pages/TrashPage', () => ({
  default: ({ onSignOut }: { onSignOut: () => void }) => (
    <div>
      <button onClick={onSignOut}>Sign out</button>
      trash page
    </div>
  ),
}))

import App from './App'

function signedIn() {
  mockOnAuthStateChanged.mockImplementation((_auth, callback) => {
    callback({ uid: 'u1' })
    return () => {}
  })
}

describe('App', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/')
  })

  it('renders nothing while auth state is unknown', () => {
    mockOnAuthStateChanged.mockImplementation(() => () => {})
    const { container } = render(<App />)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows LoginPage when signed out', () => {
    mockOnAuthStateChanged.mockImplementation((_auth, callback) => {
      callback(null)
      return () => {}
    })
    render(<App />)
    expect(screen.getByText('login page')).toBeInTheDocument()
  })

  it('shows the feed when signed in', () => {
    window.history.replaceState(null, '', '/?type=news')
    signedIn()
    render(<App />)
    expect(screen.getByText('feed page news')).toBeInTheDocument()
  })

  it('passes unread from the URL to the feed', () => {
    window.history.replaceState(null, '', '/?type=news&unread=1')
    signedIn()
    render(<App />)
    expect(screen.getByText('feed page news unread')).toBeInTheDocument()
  })

  it('navigates to an item and follows back', () => {
    signedIn()
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'open' }))
    expect(window.location.pathname).toBe('/items/i_0123456789abcdef0123')
    expect(screen.getByText('item page i_0123456789abcdef0123')).toBeInTheDocument()
    act(() => {
      window.history.replaceState(null, '', '/')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(screen.getByText('feed page all')).toBeInTheDocument()
  })

  it('back from an item returns to the filtered feed it was opened from', () => {
    window.history.replaceState(null, '', '/?type=news&unread=1')
    signedIn()
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'open' }))
    fireEvent.click(screen.getByRole('button', { name: 'back' }))
    expect(window.location.search).toBe('?type=news&unread=1')
    expect(screen.getByText('feed page news unread')).toBeInTheDocument()
  })

  it('back from an item returns to the search it was opened from', () => {
    window.history.replaceState(null, '', '/?type=news&q=lumen')
    signedIn()
    render(<App />)
    expect(screen.getByText('feed page news q=lumen')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'open' }))
    fireEvent.click(screen.getByRole('button', { name: 'back' }))
    expect(window.location.search).toBe('?type=news&q=lumen')
    expect(screen.getByText('feed page news q=lumen')).toBeInTheDocument()
  })

  it('back from an item opened directly goes to the whole feed', () => {
    window.history.replaceState(null, '', '/items/i_0123456789abcdef0123')
    signedIn()
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'back' }))
    expect(window.location.pathname + window.location.search).toBe('/')
  })

  it('a feed reached with browser back is the one the next item returns to', () => {
    signedIn()
    render(<App />)
    act(() => {
      window.history.replaceState(null, '', '/?unread=1')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    fireEvent.click(screen.getByRole('button', { name: 'open' }))
    fireEvent.click(screen.getByRole('button', { name: 'back' }))
    expect(window.location.search).toBe('?unread=1')
  })

  it('shows the trash at /trash', () => {
    window.history.replaceState(null, '', '/trash')
    signedIn()
    render(<App />)
    expect(screen.getByText('trash page')).toBeInTheDocument()
  })

  it.each(['/', '/items/i_0123456789abcdef0123', '/trash'])(
    'signed in, the page at %s gets the one Sign out button, which signs out',
    (path) => {
      window.history.replaceState(null, '', path)
      mockSignOut.mockClear()
      signedIn()
      render(<App />)
      fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
      expect(mockSignOut).toHaveBeenCalledTimes(1)
    }
  )

  it('signed out, there is no Sign out button', () => {
    mockOnAuthStateChanged.mockImplementation((_auth, callback) => {
      callback(null)
      return () => {}
    })
    render(<App />)
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull()
  })
})
