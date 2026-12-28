import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import type { FeedItemSummary } from '../types'

const { listItems, listTypes } = vi.hoisted(() => ({ listItems: vi.fn(), listTypes: vi.fn() }))
vi.mock('../api', () => ({ api: { listItems, listTypes } }))

import FeedPage, { type FeedReader } from './FeedPage'

const cardLinks = async () => within(await screen.findByRole('list')).getAllByRole('link')
import { pullDown } from '../testing/pull'

const item = (id: string, over: Partial<FeedItemSummary> = {}): FeedItemSummary => ({
  id,
  type: 'news',
  title: `Title ${id}`,
  summary: `Summary ${id}`,
  createdAt: '2026-11-15T00:00:00.000Z',
  publishedAt: null,
  unread: false,
  products: [],
  ...over,
})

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

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined
  let reject: (reason: Error) => void = () => undefined
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function settle(promise: Promise<unknown>) {
  await act(async () => {
    await promise.catch(() => undefined)
  })
}

const types = (...names: string[]) =>
  names.map((type) => ({ type, count: 1, lastItemAt: '2026-11-15T00:00:00.000Z' }))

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

describe('FeedPage pull to refresh', () => {
  it('a pull drops an item Muse trashed', async () => {
    listItems
      .mockResolvedValueOnce({ items: [item('i_a'), item('i_b')], nextCursor: null })
      .mockResolvedValueOnce({ items: [item('i_b')], nextCursor: null })
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    await screen.findByText('Title i_a')
    pullDown(200)
    await waitFor(() => expect(screen.queryByText('Title i_a')).toBeNull())
    expect(screen.getByText('Title i_b')).toBeInTheDocument()
  })

  it('a pull shows an item Muse re-saved as unread', async () => {
    listItems
      .mockResolvedValueOnce({ items: [item('i_a')], nextCursor: null })
      .mockResolvedValueOnce({ items: [item('i_a', { unread: true })], nextCursor: null })
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    await screen.findByText('Title i_a')
    expect(screen.queryByTestId('unread-dot')).toBeNull()
    pullDown(200)
    expect(await screen.findByTestId('unread-dot')).toBeInTheDocument()
  })

  it('refetches the first page with the same type and resets Load more', async () => {
    listItems
      .mockResolvedValueOnce({ items: [item('i_a')], nextCursor: 'c2' })
      .mockResolvedValueOnce({ items: [item('i_b')], nextCursor: 'c3' })
      .mockResolvedValueOnce({ items: [item('i_new'), item('i_a')], nextCursor: 'c9' })
      .mockResolvedValueOnce({ items: [], nextCursor: null })
    render(<FeedPage type="news" navigate={navigate} onSignOut={onSignOut} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }))
    await screen.findByText('Title i_b')
    pullDown(200)
    await screen.findByText('Title i_new')
    expect(listItems).toHaveBeenNthCalledWith(3, { type: 'news' })
    expect(screen.queryByText('Title i_b')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }))
    await waitFor(() => expect(listItems).toHaveBeenLastCalledWith({ type: 'news', cursor: 'c9' }))
  })

  it('keeps the current items on screen while refreshing', async () => {
    const d = deferred<{ items: FeedItemSummary[]; nextCursor: string | null }>()
    listItems
      .mockResolvedValueOnce({ items: [item('i_a')], nextCursor: null })
      .mockReturnValueOnce(d.promise)
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    await screen.findByText('Title i_a')
    pullDown(200)
    expect(screen.getByText('Title i_a')).toBeInTheDocument()
    expect(screen.queryByText('Loading…')).toBeNull()
    expect(screen.getByRole('status', { name: 'Refreshing' })).toBeInTheDocument()
    d.resolve({ items: [item('i_new')], nextCursor: null })
    await screen.findByText('Title i_new')
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull())
  })

  it('a failed refresh keeps the items and offers Retry', async () => {
    listItems
      .mockResolvedValueOnce({ items: [item('i_a')], nextCursor: null })
      .mockRejectedValueOnce(new Error('x'))
      .mockResolvedValueOnce({ items: [item('i_new')], nextCursor: null })
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    await screen.findByText('Title i_a')
    pullDown(200)
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't refresh the feed.")
    expect(screen.getByText('Title i_a')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await screen.findByText('Title i_new')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('a pull also refetches the type list so a new type chip appears', async () => {
    listTypes.mockReset()
    listTypes.mockResolvedValueOnce(types('news')).mockResolvedValueOnce(types('news', 'research'))
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    await screen.findByRole('button', { name: 'News' })
    expect(screen.queryByRole('button', { name: 'Research' })).toBeNull()
    pullDown(200)
    await screen.findByRole('button', { name: 'Research' })
    expect(listTypes).toHaveBeenCalledTimes(2)
  })

  it('a failed type list refetch keeps the current chips and shows no error', async () => {
    listTypes.mockReset()
    listTypes.mockResolvedValueOnce(types('news')).mockRejectedValueOnce(new Error('x'))
    listItems
      .mockResolvedValueOnce({ items: [item('i_a')], nextCursor: null })
      .mockResolvedValueOnce({ items: [item('i_new')], nextCursor: null })
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    await screen.findByRole('button', { name: 'News' })
    pullDown(200)
    await screen.findByText('Title i_new')
    await waitFor(() => expect(listTypes).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull())
    expect(screen.getByRole('button', { name: 'News' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('a pull after a failed first load shows the feed', async () => {
    listItems.mockRejectedValueOnce(new Error('x'))
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    await screen.findByText("Couldn't load the feed.")
    pullDown(200)
    expect(await screen.findByText('Title i_a')).toBeInTheDocument()
  })

  it('Load more is blocked while a refresh is pending', async () => {
    const d = deferred<{ items: FeedItemSummary[]; nextCursor: string | null }>()
    listItems
      .mockResolvedValueOnce({ items: [item('i_a')], nextCursor: 'c2' })
      .mockReturnValueOnce(d.promise)
      .mockResolvedValueOnce({ items: [item('i_next')], nextCursor: null })
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    const more = await screen.findByRole('button', { name: 'Load more' })
    pullDown(200)
    expect(more).toBeDisabled()
    fireEvent.click(more)
    expect(listItems).toHaveBeenCalledTimes(2)
    d.resolve({ items: [item('i_new')], nextCursor: 'c9' })
    await screen.findByText('Title i_new')
    expect(screen.queryByText('Title i_a')).toBeNull()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Load more' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }))
    await screen.findByText('Title i_next')
    expect(listItems).toHaveBeenLastCalledWith({ cursor: 'c9' })
  })

  it('a Load more that fails after a refresh keeps the refreshed feed', async () => {
    let reject: (reason: Error) => void = () => undefined
    const pending = new Promise<never>((_, r) => {
      reject = r
    })
    listItems
      .mockResolvedValueOnce({ items: [item('i_a')], nextCursor: 'c2' })
      .mockReturnValueOnce(pending)
      .mockResolvedValueOnce({ items: [item('i_new')], nextCursor: null })
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }))
    pullDown(200)
    await screen.findByText('Title i_new')
    reject(new Error('x'))
    await settle(pending)
    expect(screen.getByText('Title i_new')).toBeInTheDocument()
    expect(screen.queryByText("Couldn't load the feed.")).toBeNull()
  })

  it('a Load more that finishes after a refresh is dropped', async () => {
    const d = deferred<{ items: FeedItemSummary[]; nextCursor: string | null }>()
    listItems
      .mockResolvedValueOnce({ items: [item('i_a')], nextCursor: 'c2' })
      .mockReturnValueOnce(d.promise)
      .mockResolvedValueOnce({ items: [item('i_new')], nextCursor: null })
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }))
    pullDown(200)
    await screen.findByText('Title i_new')
    d.resolve({ items: [item('i_old2')], nextCursor: 'c3' })
    await settle(d.promise)
    expect(screen.queryByText('Title i_old2')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull()
  })
})

describe('FeedPage pull during the first load or a Retry', () => {
  type Page = { items: FeedItemSummary[]; nextCursor: string | null }

  it('a late first-load failure does not replace the refreshed feed', async () => {
    const first = deferred<Page>()
    listItems
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce({ items: [item('i_new')], nextCursor: null })
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    pullDown(200)
    await screen.findByText('Title i_new')
    first.reject(new Error('x'))
    await settle(first.promise)
    expect(screen.getByText('Title i_new')).toBeInTheDocument()
    expect(screen.queryByText("Couldn't load the feed.")).toBeNull()
  })

  it('a late first-load success does not restore stale items', async () => {
    const first = deferred<Page>()
    listItems
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce({ items: [item('i_new')], nextCursor: null })
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    pullDown(200)
    await screen.findByText('Title i_new')
    first.resolve({ items: [item('i_old')], nextCursor: null })
    await settle(first.promise)
    expect(screen.getByText('Title i_new')).toBeInTheDocument()
    expect(screen.queryByText('Title i_old')).toBeNull()
  })

  it('a late Retry failure does not replace the refreshed feed', async () => {
    const retried = deferred<Page>()
    listItems
      .mockRejectedValueOnce(new Error('x'))
      .mockReturnValueOnce(retried.promise)
      .mockResolvedValueOnce({ items: [item('i_new')], nextCursor: null })
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }))
    pullDown(200)
    await screen.findByText('Title i_new')
    retried.reject(new Error('x'))
    await settle(retried.promise)
    expect(screen.getByText('Title i_new')).toBeInTheDocument()
    expect(screen.queryByText("Couldn't load the feed.")).toBeNull()
  })

  it('a failed pull during the first load shows the load error instead of loading forever', async () => {
    const first = deferred<Page>()
    listItems.mockReturnValueOnce(first.promise).mockRejectedValueOnce(new Error('x'))
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    pullDown(200)
    expect(await screen.findByText("Couldn't load the feed.")).toBeInTheDocument()
    first.resolve({ items: [item('i_old')], nextCursor: null })
    await settle(first.promise)
    expect(screen.queryByText('Title i_old')).toBeNull()
  })
})

describe('FeedPage pull during the first type list load', () => {
  type Types = ReturnType<typeof types>

  it('a late first type-list success does not replace the refreshed chips', async () => {
    const first = deferred<Types>()
    listTypes.mockReturnValueOnce(first.promise).mockResolvedValueOnce(types('news', 'research'))
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    await screen.findByText('Title i_a')
    pullDown(200)
    await screen.findByRole('button', { name: 'Research' })
    first.resolve(types('stale'))
    await settle(first.promise)
    expect(screen.getByRole('button', { name: 'Research' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'stale' })).toBeNull()
  })

  it('a late first type-list failure does not clear the refreshed chips', async () => {
    const first = deferred<Types>()
    listTypes.mockReturnValueOnce(first.promise).mockResolvedValueOnce(types('news', 'research'))
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    await screen.findByText('Title i_a')
    pullDown(200)
    await screen.findByRole('button', { name: 'Research' })
    first.reject(new Error('x'))
    await settle(first.promise)
    expect(screen.getByRole('button', { name: 'Research' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'News' })).toBeInTheDocument()
  })
})

describe('FeedPage flags after a newer request succeeds', () => {
  type Page = { items: FeedItemSummary[]; nextCursor: string | null }

  it('a successful Retry clears a refresh error from a pull that failed during the load error', async () => {
    listItems
      .mockRejectedValueOnce(new Error('x'))
      .mockRejectedValueOnce(new Error('x'))
      .mockResolvedValueOnce({ items: [item('i_a')], nextCursor: null })
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    await screen.findByText("Couldn't load the feed.")
    pullDown(200)
    await waitFor(() => expect(listItems).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await screen.findByText('Title i_a')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('a successful Retry after a failed Load more clears an earlier refresh error', async () => {
    listItems
      .mockResolvedValueOnce({ items: [item('i_a')], nextCursor: 'c2' })
      .mockRejectedValueOnce(new Error('x'))
      .mockRejectedValueOnce(new Error('x'))
      .mockResolvedValueOnce({ items: [item('i_b')], nextCursor: null })
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    await screen.findByText('Title i_a')
    pullDown(200)
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't refresh the feed.")
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }))
    await screen.findByText("Couldn't load the feed.")
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await screen.findByText('Title i_b')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('Load more is usable right after a refresh even while an older Load more is pending', async () => {
    const older = deferred<Page>()
    listItems
      .mockResolvedValueOnce({ items: [item('i_a')], nextCursor: 'c2' })
      .mockReturnValueOnce(older.promise)
      .mockResolvedValueOnce({ items: [item('i_new')], nextCursor: 'c9' })
      .mockResolvedValueOnce({ items: [item('i_next')], nextCursor: null })
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }))
    pullDown(200)
    await screen.findByText('Title i_new')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Load more' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }))
    await screen.findByText('Title i_next')
    expect(listItems).toHaveBeenLastCalledWith({ cursor: 'c9' })
    older.resolve({ items: [item('i_old')], nextCursor: 'c3' })
    await settle(older.promise)
    expect(screen.queryByText('Title i_old')).toBeNull()
  })

  it('an older Load more settling does not re-enable Load more while a newer one is pending', async () => {
    const older = deferred<Page>()
    const newer = deferred<Page>()
    listItems
      .mockResolvedValueOnce({ items: [item('i_a')], nextCursor: 'c2' })
      .mockReturnValueOnce(older.promise)
      .mockResolvedValueOnce({ items: [item('i_new')], nextCursor: 'c9' })
      .mockReturnValueOnce(newer.promise)
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }))
    pullDown(200)
    await screen.findByText('Title i_new')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Load more' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }))
    older.resolve({ items: [item('i_old')], nextCursor: 'c3' })
    await settle(older.promise)
    expect(screen.getByRole('button', { name: 'Load more' })).toBeDisabled()
    newer.resolve({ items: [item('i_next')], nextCursor: null })
    await screen.findByText('Title i_next')
  })

  it('a failed refresh does not leave Load more stuck when an older Load more was pending', async () => {
    const older = deferred<Page>()
    listItems
      .mockResolvedValueOnce({ items: [item('i_a')], nextCursor: 'c2' })
      .mockReturnValueOnce(older.promise)
      .mockRejectedValueOnce(new Error('x'))
      .mockResolvedValueOnce({ items: [item('i_b')], nextCursor: null })
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }))
    pullDown(200)
    await screen.findByRole('alert')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Load more' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }))
    await screen.findByText('Title i_b')
    expect(listItems).toHaveBeenLastCalledWith({ cursor: 'c2' })
  })
})

describe('FeedPage search', () => {
  const box = () => screen.getByRole('searchbox', { name: 'Search items' })
  const submit = (value: string) => {
    fireEvent.change(box(), { target: { value } })
    fireEvent.submit(box().closest('form')!)
  }
  const marks = (el: HTMLElement) => [...el.querySelectorAll('mark')].map((m) => m.textContent)

  it('shows a search field between the heading row and the type filter', async () => {
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    await screen.findByText('Title i_a')
    expect(box()).toHaveAttribute('placeholder', 'Search titles and text')
    expect(box()).toHaveAttribute('type', 'search')
    expect(box()).toHaveAttribute('enterkeyhint', 'search')
    expect(box()).toHaveClass('text-base')
    const nav = screen.getByRole('navigation', { name: 'Filters' })
    expect(box().compareDocumentPosition(nav) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const heading = screen.getByRole('heading', { level: 1 })
    expect(heading.compareDocumentPosition(box()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('submitting navigates with the query and keeps type and unread', async () => {
    render(<FeedPage type="news" unread navigate={navigate} onSignOut={onSignOut} />)
    await screen.findByText('Title i_a')
    fireEvent.change(box(), { target: { value: '  Lumen ' } })
    expect(navigate).not.toHaveBeenCalled()
    expect(listItems).toHaveBeenCalledTimes(1)
    fireEvent.submit(box().closest('form')!)
    expect(navigate).toHaveBeenCalledWith({ page: 'feed', type: 'news', unread: true, q: 'Lumen' })
  })

  it('submitting more than 5 words asks for fewer instead of searching', async () => {
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    await screen.findByText('Title i_a')
    submit('a b c d e f')
    expect(navigate).not.toHaveBeenCalled()
    expect(screen.getByText('Use at most 5 words.')).toBeInTheDocument()
    submit('a b c d e')
    expect(navigate).toHaveBeenCalledWith({ page: 'feed', q: 'a b c d e' })
  })

  it('submitting an empty field drops the query', async () => {
    render(<FeedPage type="news" q="x" navigate={navigate} onSignOut={onSignOut} />)
    await screen.findByText('Title i_a')
    submit('   ')
    expect(navigate).toHaveBeenCalledWith({ page: 'feed', type: 'news' })
  })

  it('searches with q, shows the count and highlights matches', async () => {
    listItems.mockResolvedValue({
      items: [item('i_a', { title: 'Lumen-7 and lumen' }), item('i_b', { summary: 'About Lumen' })],
      nextCursor: null,
    })
    render(<FeedPage q="Lumen" navigate={navigate} onSignOut={onSignOut} />)
    expect(await screen.findByText('2 items match “Lumen”')).toBeInTheDocument()
    expect(listItems).toHaveBeenCalledWith({ q: 'Lumen' })
    expect(box()).toHaveValue('Lumen')
    const [a, b] = await cardLinks()
    expect(marks(a)).toEqual(['Lumen', 'lumen'])
    expect(marks(b)).toEqual(['Lumen'])
  })

  it('shows a snippet with the match highlighted', async () => {
    listItems.mockResolvedValue({
      items: [item('i_a', { snippet: '…the zephyr wind…' })],
      nextCursor: null,
    })
    render(<FeedPage q="zephyr" navigate={navigate} onSignOut={onSignOut} />)
    const [a] = await cardLinks()
    expect(within(a).getByTestId('snippet')).toHaveTextContent('…the zephyr wind…')
    expect(marks(within(a).getByTestId('snippet'))).toEqual(['zephyr'])
  })

  it('names the filters in the count', async () => {
    listItems.mockResolvedValue({ items: [item('i_a', { type: 'price-watch' })], nextCursor: null })
    render(
      <FeedPage q="値下げ" unread type="price-watch" navigate={navigate} onSignOut={onSignOut} />
    )
    expect(
      await screen.findByText('1 unread price watch item matches “値下げ”')
    ).toBeInTheDocument()
  })

  it('Search older items follows the cursor with q', async () => {
    listItems
      .mockResolvedValueOnce({ items: [item('i_a')], nextCursor: 'c1' })
      .mockResolvedValueOnce({ items: [item('i_b')], nextCursor: null })
    render(<FeedPage q="x" navigate={navigate} onSignOut={onSignOut} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Search older items' }))
    expect(await screen.findByText('Title i_b')).toBeInTheDocument()
    expect(listItems).toHaveBeenLastCalledWith({ q: 'x', cursor: 'c1' })
  })

  it('chips and the Unread toggle keep the query', async () => {
    render(<FeedPage q="x" navigate={navigate} onSignOut={onSignOut} />)
    await screen.findByText('Title i_a')
    fireEvent.click(await screen.findByRole('button', { name: 'News' }))
    expect(navigate).toHaveBeenCalledWith({ page: 'feed', type: 'news', q: 'x' })
    fireEvent.click(screen.getByRole('button', { name: 'Unread' }))
    expect(navigate).toHaveBeenCalledWith({ page: 'feed', unread: true, q: 'x' })
  })

  it('the clear button keeps type and unread', async () => {
    render(<FeedPage type="news" unread q="x" navigate={navigate} onSignOut={onSignOut} />)
    await screen.findByText('Title i_a')
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(navigate).toHaveBeenCalledWith({ page: 'feed', type: 'news', unread: true })
  })

  it('has no clear button without a query', async () => {
    render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
    await screen.findByText('Title i_a')
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull()
  })

  it('no results with a filter offers to search all items', async () => {
    listItems.mockResolvedValue({ items: [], nextCursor: null })
    render(<FeedPage q="ラーメン" unread navigate={navigate} onSignOut={onSignOut} />)
    expect(await screen.findByText('No unread items match “ラーメン”.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Search all items' }))
    expect(navigate).toHaveBeenCalledWith({ page: 'feed', q: 'ラーメン' })
    expect(screen.getAllByRole('button', { name: 'Clear search' })).toHaveLength(2)
  })

  it('no results without filters offers only to clear', async () => {
    listItems.mockResolvedValue({ items: [], nextCursor: null })
    render(<FeedPage q="ラーメン" navigate={navigate} onSignOut={onSignOut} />)
    expect(await screen.findByText('No items match “ラーメン”.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Search all items' })).toBeNull()
    expect(screen.queryByText('Nothing yet. Items Muse saves show up here.')).toBeNull()
  })

  it('an empty page with a cursor offers to search older items', async () => {
    listItems.mockResolvedValue({ items: [], nextCursor: 'c1', scanned: 500 })
    render(<FeedPage q="x" navigate={navigate} onSignOut={onSignOut} />)
    expect(await screen.findByText('No matches in the newest items.')).toBeInTheDocument()
    expect(screen.queryByText(/No items match/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Search older items' })).toBeInTheDocument()
  })

  it('a failed search says so and retries', async () => {
    listItems.mockRejectedValueOnce(new Error('x'))
    render(<FeedPage q="x" navigate={navigate} onSignOut={onSignOut} />)
    expect(await screen.findByText("Couldn't search.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('Title i_a')).toBeInTheDocument()
  })

  it('pull to refresh re-runs the search from the top', async () => {
    render(<FeedPage q="x" navigate={navigate} onSignOut={onSignOut} />)
    await screen.findByText('Title i_a')
    pullDown(200)
    await waitFor(() => expect(listItems).toHaveBeenCalledTimes(2))
    expect(listItems).toHaveBeenLastCalledWith({ q: 'x' })
  })
})
