import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'

const { getItem, markRead, deleteItem } = vi.hoisted(() => ({
  getItem: vi.fn(),
  markRead: vi.fn(),
  deleteItem: vi.fn(),
}))
vi.mock('../api', () => ({ api: { getItem, markRead, deleteItem } }))

import ItemPage from '../pages/ItemPage'
import { pullDown } from '../testing/pull'
import { ID, response } from '../testing/itemResponse'

const navigate = vi.fn()
const onSignOut = vi.fn()

async function askToTrashFromMenu() {
  fireEvent.click(await screen.findByRole('button', { name: 'More' }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Move to Trash' }))
}

beforeEach(() => {
  vi.clearAllMocks()
  markRead.mockResolvedValue(undefined)
})

describe('ItemPage delete', () => {
  it('asks before deleting and goes to the feed after', async () => {
    getItem.mockResolvedValue(response())
    deleteItem.mockResolvedValue(undefined)
    render(<ItemPage id={ID} navigate={navigate} onSignOut={onSignOut} />)
    await askToTrashFromMenu()
    expect(deleteItem).not.toHaveBeenCalled()
    const confirm = screen.getByRole('group', { name: 'Move to Trash?' })
    expect(confirm).toHaveTextContent('Move to Trash?')
    fireEvent.click(within(confirm).getByRole('button', { name: 'Move to Trash' }))
    expect(deleteItem).toHaveBeenCalledWith(ID)
    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ page: 'feed' }))
  })

  it('after deleting it returns to the filtered feed it came from', async () => {
    getItem.mockResolvedValue(response())
    deleteItem.mockResolvedValue(undefined)
    const feed = { page: 'feed', unread: true } as const
    render(<ItemPage id={ID} feed={feed} navigate={navigate} onSignOut={onSignOut} />)
    await askToTrashFromMenu()
    const confirm = screen.getByRole('group', { name: 'Move to Trash?' })
    fireEvent.click(within(confirm).getByRole('button', { name: 'Move to Trash' }))
    await waitFor(() => expect(navigate).toHaveBeenCalledWith(feed))
  })

  it('Cancel keeps the item', async () => {
    getItem.mockResolvedValue(response())
    render(<ItemPage id={ID} navigate={navigate} onSignOut={onSignOut} />)
    await askToTrashFromMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('group', { name: 'Move to Trash?' })).toBeNull()
    expect(deleteItem).not.toHaveBeenCalled()
    expect(navigate).not.toHaveBeenCalled()
  })

  it('buttons are disabled while the delete is in flight', async () => {
    getItem.mockResolvedValue(response())
    deleteItem.mockReturnValue(new Promise(() => undefined))
    render(<ItemPage id={ID} navigate={navigate} onSignOut={onSignOut} />)
    await askToTrashFromMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Move to Trash' }))
    expect(screen.getByRole('button', { name: 'Move to Trash' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
  })

  it('a failed delete stays on the page with an error', async () => {
    getItem.mockResolvedValue(response())
    deleteItem.mockRejectedValue(new Error('500'))
    render(<ItemPage id={ID} navigate={navigate} onSignOut={onSignOut} />)
    await askToTrashFromMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Move to Trash' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't move this item to Trash.")
    expect(screen.getByRole('button', { name: 'Move to Trash' })).toBeEnabled()
    expect(navigate).not.toHaveBeenCalled()
  })

  it('a missing item offers only Sign out in the menu', async () => {
    getItem.mockResolvedValue(null)
    render(<ItemPage id={ID} navigate={navigate} onSignOut={onSignOut} />)
    await screen.findByText("This item doesn't exist.")
    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    expect(screen.getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['Sign out'])
  })
})

describe('ItemPage beside the feed', () => {
  const onRead = vi.fn()
  const onTrashed = vi.fn()
  const reader = { onRead, onTrashed }

  it('has no back link, no Sign out and no main landmark of its own', async () => {
    getItem.mockResolvedValue(response())
    render(<ItemPage id={ID} reader={reader} navigate={navigate} onSignOut={onSignOut} />)
    await screen.findByRole('heading', { level: 1, name: 'Heat pumps' })
    expect(screen.queryByRole('link', { name: 'Feed' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'More' })).toBeNull()
    expect(screen.queryByRole('main')).toBeNull()
  })

  it('has a Move to Trash button above the title instead of Delete', async () => {
    getItem.mockResolvedValue(response())
    render(<ItemPage id={ID} reader={reader} navigate={navigate} onSignOut={onSignOut} />)
    const heading = await screen.findByRole('heading', { level: 1, name: 'Heat pumps' })
    const button = screen.getByRole('button', { name: 'Move to Trash' })
    expect(button.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
    fireEvent.click(button)
    expect(screen.getByRole('group', { name: 'Move to Trash?' })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Move to Trash' })).toHaveLength(1)
  })

  it('tells the feed when it marks an unread item read', async () => {
    getItem.mockResolvedValue(response({ unread: true }))
    render(<ItemPage id={ID} reader={reader} navigate={navigate} onSignOut={onSignOut} />)
    await waitFor(() => expect(onRead).toHaveBeenCalledWith(ID))
    expect(markRead).toHaveBeenCalledWith(ID)
  })

  it('marks the item read once even when the feed re-renders it with new callbacks', async () => {
    getItem.mockResolvedValue(response({ unread: true }))
    const { rerender } = render(
      <ItemPage id={ID} reader={{ onRead, onTrashed }} navigate={navigate} onSignOut={onSignOut} />
    )
    await waitFor(() => expect(onRead).toHaveBeenCalledTimes(1))
    rerender(
      <ItemPage id={ID} reader={{ onRead, onTrashed }} navigate={navigate} onSignOut={onSignOut} />
    )
    rerender(
      <ItemPage id={ID} reader={{ onRead, onTrashed }} navigate={navigate} onSignOut={onSignOut} />
    )
    expect(markRead).toHaveBeenCalledTimes(1)
    expect(onRead).toHaveBeenCalledTimes(1)
  })

  it('tells the feed after a move to Trash succeeds, then returns to the feed', async () => {
    getItem.mockResolvedValue(response())
    deleteItem.mockResolvedValue(undefined)
    render(<ItemPage id={ID} reader={reader} navigate={navigate} onSignOut={onSignOut} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Move to Trash' }))
    const confirm = screen.getByRole('group', { name: 'Move to Trash?' })
    fireEvent.click(within(confirm).getByRole('button', { name: 'Move to Trash' }))
    await waitFor(() => expect(onTrashed).toHaveBeenCalledWith(ID))
    expect(navigate).toHaveBeenCalledWith({ page: 'feed' })
  })

  it('does not tell the feed when the move to Trash fails', async () => {
    getItem.mockResolvedValue(response())
    deleteItem.mockRejectedValue(new Error('offline'))
    render(<ItemPage id={ID} reader={reader} navigate={navigate} onSignOut={onSignOut} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Move to Trash' }))
    const confirm = screen.getByRole('group', { name: 'Move to Trash?' })
    fireEvent.click(within(confirm).getByRole('button', { name: 'Move to Trash' }))
    await screen.findByText("Couldn't move this item to Trash.")
    expect(onTrashed).not.toHaveBeenCalled()
  })

  it('does not refresh on a pull', async () => {
    getItem.mockResolvedValue(response())
    render(<ItemPage id={ID} reader={reader} navigate={navigate} onSignOut={onSignOut} />)
    await screen.findByRole('heading', { level: 1, name: 'Heat pumps' })
    pullDown(200)
    expect(getItem).toHaveBeenCalledTimes(1)
  })
})
