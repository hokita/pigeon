import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const { listItems, listTypes } = vi.hoisted(() => ({ listItems: vi.fn(), listTypes: vi.fn() }))
vi.mock('../api', () => ({ api: { listItems, listTypes } }))

import FeedPage from '../pages/FeedPage'
import { pullDown } from '../testing/pull'
import { deferred, settle } from '../testing/deferred'
import { item, types } from '../testing/feedItems'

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
