import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'

const { listItems, listTypes } = vi.hoisted(() => ({ listItems: vi.fn(), listTypes: vi.fn() }))
vi.mock('../api', () => ({ api: { listItems, listTypes } }))

import FeedPage, { type FeedReader } from '../pages/FeedPage'
import { pullDown } from '../testing/pull'
import { cardLinks, item } from '../testing/feedItems'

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

describe('FeedPage', () => {
  it('puts the brand, the search box and Sign out in one top bar, above the filters', async () => {
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    const bar = screen.getByRole('banner')
    expect(within(bar).getByRole('heading', { level: 1, name: 'pigeon' })).toBeInTheDocument()
    expect(within(bar).getByRole('searchbox', { name: 'Search items' })).toBeInTheDocument()
    fireEvent.click(within(bar).getByRole('button', { name: 'Sign out' }))
    expect(onSignOut).toHaveBeenCalledTimes(1)
    expect(within(bar).queryByRole('navigation', { name: 'Filters' })).toBeNull()
    await cardLinks()
  })

  it('puts the Unread toggle in the filter row with the type chips', async () => {
    listItems.mockResolvedValue({ items: [item('a')], nextCursor: null })
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    const filters = screen.getByRole('navigation', { name: 'Filters' })
    expect(within(filters).getByRole('button', { name: 'All' })).toBeInTheDocument()
    expect(within(filters).getByRole('button', { name: 'Unread' })).toBeInTheDocument()
    await cardLinks()
  })

  it('an unread row shows a dot and says Unread to screen readers; a read row does not', async () => {
    listItems.mockResolvedValue({
      items: [item('i_a', { unread: true }), item('i_b')],
      nextCursor: null,
    })
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    const [unread, read] = await cardLinks()
    expect(within(unread).getByTestId('unread-dot')).toBeInTheDocument()
    expect(unread).toHaveAccessibleName(/Unread:\s*Title i_a/)
    expect(within(read).queryByTestId('unread-dot')).toBeNull()
    expect(read).not.toHaveAccessibleName(/Unread/)
  })

  it('read and unread titles have the same weight; the dot alone marks unread', async () => {
    listItems.mockResolvedValue({
      items: [item('i_a', { unread: true }), item('i_b')],
      nextCursor: null,
    })
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    const [unread, read] = await cardLinks()
    expect(within(unread).getByRole('heading')).toHaveClass('font-semibold')
    expect(within(read).getByRole('heading')).toHaveClass('font-semibold')
  })

  it('a row shows the type label and the short date in one meta line', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-28T00:00:00Z'))
    listItems.mockResolvedValue({
      items: [
        item('i_a', { publishedAt: '2026-11-15T00:00:00.000Z' }),
        item('i_b', { type: 'price-watch', createdAt: '2025-03-01T00:00:00.000Z' }),
      ],
      nextCursor: null,
    })
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    const [news, price] = await cardLinks()
    vi.useRealTimers()
    expect(within(news).getByTestId('row-meta')).toHaveTextContent('News · Nov 15')
    expect(within(price).getByTestId('row-meta')).toHaveTextContent('Price watch · Mar 1, 2025')
  })

  it('after returning from an item the refetched feed shows it read', async () => {
    listItems
      .mockResolvedValueOnce({ items: [item('i_a', { unread: true })], nextCursor: null })
      .mockResolvedValueOnce({ items: [item('i_a')], nextCursor: null })
    const { unmount } = render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    await screen.findByTestId('unread-dot')
    unmount()
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    await screen.findByText('Title i_a')
    expect(screen.queryByTestId('unread-dot')).toBeNull()
  })

  it('renders items newest first as given', async () => {
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    const links = await cardLinks()
    expect(links.map((l) => l.textContent)).toEqual([
      expect.stringContaining('Title i_a'),
      expect.stringContaining('Title i_b'),
    ])
    expect(links[0]).toHaveAttribute('href', '/items/i_a')
  })

  it('clicking a card navigates', async () => {
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    fireEvent.click((await cardLinks())[0])
    expect(navigate).toHaveBeenCalledWith({ page: 'item', id: 'i_a' })
  })

  it('the filter shows one button per type from listTypes', async () => {
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    await screen.findByRole('button', { name: 'Price watch' })
    const names = within(screen.getByRole('navigation', { name: 'Filters' }))
      .getAllByRole('button')
      .map((b) => b.textContent)
    expect(names.slice(0, 4)).toEqual(['Unread', 'All', 'Price watch', 'News'])
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('clicking price-watch calls listItems with that type and sets aria-pressed', async () => {
    const { rerender } = render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Price watch' }))
    expect(navigate).toHaveBeenCalledWith({ page: 'feed', type: 'price-watch' })
    rerender(<FeedPage type="price-watch" navigate={navigate} onSignOut={onSignOut} />)
    await waitFor(() => expect(listItems).toHaveBeenLastCalledWith({ type: 'price-watch' }))
    expect(screen.getByRole('button', { name: 'Price watch' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
  })

  it('a URL type missing from listTypes still filters', async () => {
    render(<FeedPage type="reading-list" navigate={navigate} onSignOut={onSignOut} />)
    await waitFor(() => expect(listItems).toHaveBeenCalledWith({ type: 'reading-list' }))
    expect(await screen.findByRole('button', { name: 'Reading list' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
  })

  it('Load more appends the next page', async () => {
    listItems
      .mockResolvedValueOnce({ items: [item('i_a')], nextCursor: 'c2' })
      .mockResolvedValueOnce({ items: [item('i_b')], nextCursor: null })
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }))
    await screen.findByText('Title i_b')
    expect(listItems).toHaveBeenLastCalledWith({ cursor: 'c2' })
    expect(screen.getByText('Title i_a')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull()
  })

  it('shows the price change when an item has products', async () => {
    listItems.mockResolvedValue({
      items: [
        item('i_p', {
          type: 'price-watch',
          products: [{ name: 'WH-2000', price: 32800, change: { amount: -6800, percent: -17.2 } }],
        }),
      ],
      nextCursor: null,
    })
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    expect(await screen.findByText(/WH-2000 · .*32,800/)).toBeInTheDocument()
    expect(screen.getByText('−17.2%')).toBeInTheDocument()
  })

  it('items without products show no price', async () => {
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    await screen.findByText('Title i_a')
    expect(screen.queryByText(/￥|¥/)).toBeNull()
  })

  it('empty state', async () => {
    listItems.mockResolvedValue({ items: [], nextCursor: null })
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    expect(
      await screen.findByText('Nothing yet. Items Muse saves show up here.')
    ).toBeInTheDocument()
  })

  it('error state with retry', async () => {
    listItems.mockRejectedValueOnce(new Error('x'))
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    expect(await screen.findByText("Couldn't load the feed.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('Title i_a')).toBeInTheDocument()
  })
})

describe('FeedPage beside the reader', () => {
  const reader = (over: Partial<FeedReader> = {}): FeedReader => ({
    readIds: new Set(),
    trashedIds: new Set(),
    ...over,
  })

  it('renders no top bar and no main landmark of its own', async () => {
    render(<FeedPage reader={reader()} navigate={navigate} onSignOut={onSignOut} />)
    await cardLinks()
    expect(screen.queryByRole('banner')).toBeNull()
    expect(screen.queryByRole('main')).toBeNull()
    expect(screen.getByRole('navigation', { name: 'Filters' })).toBeInTheDocument()
  })

  it('marks the open item as the current page', async () => {
    render(
      <FeedPage reader={reader({ selectedId: 'i_b' })} navigate={navigate} onSignOut={onSignOut} />
    )
    const [a, b] = await cardLinks()
    expect(b).toHaveAttribute('aria-current', 'page')
    expect(a).not.toHaveAttribute('aria-current')
  })

  it('drops the dot of an item read in the reader and the row of one trashed there', async () => {
    listItems.mockResolvedValue({
      items: [item('i_a', { unread: true }), item('i_b', { unread: true }), item('i_c')],
      nextCursor: null,
    })
    render(
      <FeedPage
        reader={reader({ readIds: new Set(['i_a']), trashedIds: new Set(['i_c']) })}
        navigate={navigate}
        onSignOut={onSignOut}
      />
    )
    const [a, b, ...rest] = await cardLinks()
    expect(rest).toHaveLength(0)
    expect(within(a).queryByTestId('unread-dot')).toBeNull()
    expect(a).not.toHaveAccessibleName(/Unread/)
    expect(within(b).getByTestId('unread-dot')).toBeInTheDocument()
  })

  it('does not refresh on a pull, because the panes scroll inside the window', async () => {
    render(<FeedPage reader={reader()} navigate={navigate} onSignOut={onSignOut} />)
    await cardLinks()
    pullDown(200)
    expect(listItems).toHaveBeenCalledTimes(1)
  })
})

describe('FeedPage Trash link', () => {
  it('opens the trash', async () => {
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    await screen.findByText('Title i_a')
    const link = screen.getByRole('link', { name: 'Trash' })
    expect(link).toHaveAttribute('href', '/trash')
    fireEvent.click(link)
    expect(navigate).toHaveBeenCalledWith({ page: 'trash' })
  })

  it('is there when the feed is empty or failed', async () => {
    listItems.mockRejectedValueOnce(new Error('x'))
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    await screen.findByRole('alert')
    expect(screen.getByRole('link', { name: 'Trash' })).toBeInTheDocument()
  })
})
