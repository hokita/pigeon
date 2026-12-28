import { render, screen, fireEvent, act } from '@testing-library/react'
import { useEffect } from 'react'
import { beforeEach, describe, it, expect, vi } from 'vitest'
import type { Route } from './router'
import type { FeedReader } from './pages/FeedPage'
import type { ItemReader } from './pages/ItemPage'
import { setWide } from './testing/media'

const { mockOnAuthStateChanged, mockSignOut, feedMounts } = vi.hoisted(() => ({
  mockOnAuthStateChanged: vi.fn(),
  mockSignOut: vi.fn().mockResolvedValue(undefined),
  feedMounts: vi.fn(),
}))

const ids = (set: ReadonlySet<string>) => [...set].join(',') || 'none'

vi.mock('firebase/auth', () => ({
  onAuthStateChanged: mockOnAuthStateChanged,
  signOut: mockSignOut,
}))
vi.mock('./firebase', () => ({ auth: {} }))
vi.mock('./pages/LoginPage', () => ({ default: () => <div>login page</div> }))
vi.mock('./pages/FeedPage', () => ({
  default: function FeedPageStub({
    type,
    unread,
    q,
    reader,
    navigate,
    onSignOut,
  }: {
    type?: string
    unread?: boolean
    q?: string
    reader?: FeedReader
    navigate: (r: Route) => void
    onSignOut: () => void
  }) {
    useEffect(() => {
      feedMounts()
    }, [])
    return (
      <div>
        {!reader && <button onClick={onSignOut}>Sign out</button>}
        feed page {type ?? 'all'}
        {unread && ' unread'}
        {q && ` q=${q}`}
        {reader &&
          ` selected=${reader.selectedId ?? 'none'} read=${ids(reader.readIds)} trashed=${ids(reader.trashedIds)}`}
        <button onClick={() => navigate({ page: 'item', id: 'i_0123456789abcdef0123' })}>
          open
        </button>
        <button onClick={() => navigate({ page: 'item', id: 'i_aaaaaaaaaaaaaaaaaaaa' })}>
          open other
        </button>
      </div>
    )
  },
}))
vi.mock('./pages/ItemPage', () => ({
  default: ({
    id,
    feed,
    reader,
    navigate,
    onSignOut,
  }: {
    id: string
    feed: Route
    reader?: ItemReader
    navigate: (r: Route) => void
    onSignOut: () => void
  }) => (
    <div>
      {!reader && <button onClick={onSignOut}>Sign out</button>}
      item page {id}
      <button onClick={() => navigate(feed)}>back</button>
      {reader && (
        <>
          <button onClick={() => reader.onRead(id)}>read it</button>
          <button
            onClick={() => {
              reader.onTrashed(id)
              navigate(feed)
            }}
          >
            trash it
          </button>
        </>
      )}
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

describe('App from 1024px wide', () => {
  const ITEM = 'i_0123456789abcdef0123'
  const OTHER = 'i_aaaaaaaaaaaaaaaaaaaa'

  beforeEach(() => {
    window.history.replaceState(null, '', '/')
    feedMounts.mockClear()
    setWide(true)
    signedIn()
  })

  it('shows the list beside the open item, with that item selected', () => {
    window.history.replaceState(null, '', `/items/${ITEM}`)
    render(<App />)
    expect(screen.getByText(`item page ${ITEM}`)).toBeInTheDocument()
    expect(screen.getByText(new RegExp(`feed page all selected=${ITEM}`))).toBeInTheDocument()
    expect(screen.getByRole('main')).toHaveTextContent(`item page ${ITEM}`)
  })

  it('shows the list and an empty reader on the feed route', () => {
    render(<App />)
    expect(screen.getByText(/feed page all selected=none/)).toBeInTheDocument()
    expect(screen.getByRole('main')).toHaveTextContent('Select an item to read it here.')
  })

  it('puts search and the one Sign out in a top bar over both panes', () => {
    window.history.replaceState(null, '', `/items/${ITEM}`)
    mockSignOut.mockClear()
    render(<App />)
    const bar = screen.getByRole('banner')
    expect(bar).not.toContainElement(screen.getByRole('main'))
    expect(bar).toContainElement(screen.getByRole('searchbox', { name: 'Search items' }))
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(mockSignOut).toHaveBeenCalledTimes(1)
  })

  it('makes the brand the heading only while no item is open', () => {
    render(<App />)
    expect(screen.getByRole('heading', { level: 1, name: 'pigeon' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'open' }))
    expect(screen.queryByRole('heading', { level: 1, name: 'pigeon' })).toBeNull()
    expect(screen.getByRole('banner')).toHaveTextContent('pigeon')
  })

  it('the search box starts from the filters the list was opened with', () => {
    window.history.replaceState(null, '', '/?type=news&q=lumen')
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'open' }))
    expect(screen.getByRole('searchbox', { name: 'Search items' })).toHaveValue('lumen')
    expect(screen.getByText(/feed page news q=lumen/)).toBeInTheDocument()
  })

  it('opening other items keeps the same list mounted', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'open' }))
    fireEvent.click(screen.getByRole('button', { name: 'open other' }))
    expect(window.location.pathname).toBe(`/items/${OTHER}`)
    expect(screen.getByText(`item page ${OTHER}`)).toBeInTheDocument()
    expect(feedMounts).toHaveBeenCalledTimes(1)
  })

  it('an item read in the reader loses its dot in the list', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'open' }))
    fireEvent.click(screen.getByRole('button', { name: 'read it' }))
    expect(screen.getByText(new RegExp(`read=${ITEM} trashed=none`))).toBeInTheDocument()
  })

  it('an item trashed in the reader leaves the list and the reader', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'open' }))
    fireEvent.click(screen.getByRole('button', { name: 'trash it' }))
    expect(window.location.pathname).toBe('/')
    expect(
      screen.getByText(new RegExp(`selected=none read=none trashed=${ITEM}`))
    ).toBeInTheDocument()
    expect(screen.getByRole('main')).toHaveTextContent('Select an item to read it here.')
    expect(feedMounts).toHaveBeenCalledTimes(1)
  })

  it('forgets trashed items once the list changes, so a restored item shows again', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'open' }))
    fireEvent.click(screen.getByRole('button', { name: 'trash it' }))
    act(() => {
      window.history.pushState(null, '', '/trash')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(screen.getByText('trash page')).toBeInTheDocument()
    act(() => {
      window.history.pushState(null, '', '/')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(screen.getByText(/selected=none read=none trashed=none/)).toBeInTheDocument()
  })

  it('keeps the open item when the window crosses 1024px either way', () => {
    window.history.replaceState(null, '', `/items/${ITEM}`)
    render(<App />)
    act(() => setWide(false))
    expect(screen.getByText(`item page ${ITEM}`)).toBeInTheDocument()
    expect(screen.queryByText(/feed page/)).toBeNull()
    act(() => setWide(true))
    expect(screen.getByText(`item page ${ITEM}`)).toBeInTheDocument()
    expect(screen.getByText(new RegExp(`selected=${ITEM}`))).toBeInTheDocument()
  })
})
