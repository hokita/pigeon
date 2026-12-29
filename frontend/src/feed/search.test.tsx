import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'

const { listItems, listTypes } = vi.hoisted(() => ({ listItems: vi.fn(), listTypes: vi.fn() }))
vi.mock('../api', () => ({ api: { listItems, listTypes } }))

import FeedPage from '../pages/FeedPage'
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
