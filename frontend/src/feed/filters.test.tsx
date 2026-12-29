import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const { listItems, listTypes } = vi.hoisted(() => ({ listItems: vi.fn(), listTypes: vi.fn() }))
vi.mock('../api', () => ({ api: { listItems, listTypes } }))

import FeedPage from '../pages/FeedPage'
import { pullDown } from '../testing/pull'
import { item } from '../testing/feedItems'

const navigate = vi.fn()
const onSignOut = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  listTypes.mockResolvedValue([
    { type: 'price-watch', count: 2, lastItemAt: '2026-11-15T00:00:00.000Z' },
    { type: 'news', count: 5, lastItemAt: '2026-11-14T00:00:00.000Z' },
  ])
  listItems.mockResolvedValue({ items: [item('i_a'), item('i_b')], nextCursor: null })
})

describe('FeedPage unread filter', () => {
  const unreadButton = () => screen.findByRole('button', { name: 'Unread' })

  it('is off by default and loads everything', async () => {
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    expect(await unreadButton()).toHaveAttribute('aria-pressed', 'false')
    expect(listItems).toHaveBeenCalledWith({})
  })

  it('turning it on navigates to the unread feed', async () => {
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    fireEvent.click(await unreadButton())
    expect(navigate).toHaveBeenCalledWith({ page: 'feed', unread: true })
  })

  it('turning it on keeps the type', async () => {
    render(<FeedPage type="news" navigate={navigate} onSignOut={onSignOut} />)
    fireEvent.click(await unreadButton())
    expect(navigate).toHaveBeenCalledWith({ page: 'feed', type: 'news', unread: true })
  })

  it('when on, it is pressed and loads unread items only', async () => {
    render(<FeedPage unread navigate={navigate} onSignOut={onSignOut} />)
    expect(await unreadButton()).toHaveAttribute('aria-pressed', 'true')
    expect(listItems).toHaveBeenCalledWith({ unread: true })
  })

  it('turning it off keeps the type', async () => {
    render(<FeedPage type="news" unread navigate={navigate} onSignOut={onSignOut} />)
    fireEvent.click(await unreadButton())
    expect(navigate).toHaveBeenCalledWith({ page: 'feed', type: 'news' })
  })

  it('turning it off without a type goes to the whole feed', async () => {
    render(<FeedPage unread navigate={navigate} onSignOut={onSignOut} />)
    fireEvent.click(await unreadButton())
    expect(navigate).toHaveBeenCalledWith({ page: 'feed' })
  })

  it('type chips keep it on', async () => {
    render(<FeedPage unread navigate={navigate} onSignOut={onSignOut} />)
    fireEvent.click(await screen.findByRole('button', { name: 'News' }))
    expect(navigate).toHaveBeenCalledWith({ page: 'feed', type: 'news', unread: true })
    fireEvent.click(screen.getByRole('button', { name: 'All' }))
    expect(navigate).toHaveBeenLastCalledWith({ page: 'feed', unread: true })
  })

  it('Load more keeps unread', async () => {
    listItems
      .mockResolvedValueOnce({ items: [item('i_a', { unread: true })], nextCursor: 'c2' })
      .mockResolvedValueOnce({ items: [item('i_b', { unread: true })], nextCursor: null })
    render(<FeedPage unread navigate={navigate} onSignOut={onSignOut} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }))
    await screen.findByText('Title i_b')
    expect(listItems).toHaveBeenLastCalledWith({ unread: true, cursor: 'c2' })
  })

  it('a pull refetches with the type and unread', async () => {
    render(<FeedPage type="news" unread navigate={navigate} onSignOut={onSignOut} />)
    await screen.findByText('Title i_a')
    pullDown(200)
    await waitFor(() => expect(listItems).toHaveBeenCalledTimes(2))
    expect(listItems).toHaveBeenLastCalledWith({ type: 'news', unread: true })
  })

  it('shows its own empty text', async () => {
    listItems.mockResolvedValue({ items: [], nextCursor: null })
    render(<FeedPage unread navigate={navigate} onSignOut={onSignOut} />)
    expect(await screen.findByText('No unread items.')).toBeInTheDocument()
    expect(screen.queryByText('Nothing yet. Items Muse saves show up here.')).toBeNull()
  })
})
