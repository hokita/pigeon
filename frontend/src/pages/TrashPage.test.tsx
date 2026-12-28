import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import type { TrashItem } from '../types'

const { listTrash, restoreItem } = vi.hoisted(() => ({
  listTrash: vi.fn(),
  restoreItem: vi.fn(),
}))
vi.mock('../api', () => ({ api: { listTrash, restoreItem } }))

import TrashPage from './TrashPage'

const navigate = vi.fn()
const onSignOut = vi.fn()

const t = (id: string, over: Partial<TrashItem> = {}): TrashItem => ({
  id,
  type: 'news',
  title: `Title ${id}`,
  trashedAt: '2026-11-20T03:00:00.000Z',
  trashedBy: 'owner',
  ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
})

describe('TrashPage', () => {
  it('puts Sign out in the row with the link back to the feed', async () => {
    listTrash.mockResolvedValue([])
    render(<TrashPage navigate={navigate} onSignOut={onSignOut} />)
    const row = screen.getByRole('link', { name: 'Feed' }).parentElement!
    fireEvent.click(within(row).getByRole('button', { name: 'Sign out' }))
    expect(onSignOut).toHaveBeenCalledTimes(1)
    await screen.findByText('Items stay here until you restore them.')
  })

  it('lists trashed items with who deleted them and when', async () => {
    listTrash.mockResolvedValue([t('i_a', { trashedBy: 'muse' }), t('i_b')])
    render(<TrashPage navigate={navigate} onSignOut={onSignOut} />)
    expect(screen.getByRole('heading', { level: 1, name: 'Trash' })).toBeInTheDocument()
    const [a, b] = await screen.findAllByRole('listitem')
    expect(a).toHaveTextContent('Title i_a')
    expect(a).toHaveTextContent('News · Deleted by Muse · 2026/11/20 12:00')
    expect(a.querySelector('time')).toHaveAttribute('datetime', '2026-11-20T03:00:00.000Z')
    expect(b).toHaveTextContent('Deleted by you')
    expect(within(a).queryByRole('link')).toBeNull()
    expect(document.title).toBe('Trash · pigeon')
  })

  it('says items stay until restored', async () => {
    listTrash.mockResolvedValue([])
    render(<TrashPage navigate={navigate} onSignOut={onSignOut} />)
    expect(screen.getByText('Items stay here until you restore them.')).toBeInTheDocument()
  })

  it('Restore removes the row', async () => {
    listTrash.mockResolvedValue([t('i_a'), t('i_b')])
    restoreItem.mockResolvedValue(undefined)
    render(<TrashPage navigate={navigate} onSignOut={onSignOut} />)
    const [a] = await screen.findAllByRole('listitem')
    fireEvent.click(within(a).getByRole('button', { name: 'Restore' }))
    expect(within(a).getByRole('button', { name: 'Restore' })).toBeDisabled()
    expect(restoreItem).toHaveBeenCalledWith('i_a')
    await waitFor(() => expect(screen.queryByText('Title i_a')).toBeNull())
    expect(screen.getByText('Title i_b')).toBeInTheDocument()
  })

  it('a failed restore keeps the row and says so', async () => {
    listTrash.mockResolvedValue([t('i_a')])
    restoreItem.mockRejectedValue(new Error('404'))
    render(<TrashPage navigate={navigate} onSignOut={onSignOut} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Restore' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't restore this item.")
    expect(screen.getByText('Title i_a')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Restore' })).toBeEnabled()
  })

  it('shows an empty state', async () => {
    listTrash.mockResolvedValue([])
    render(<TrashPage navigate={navigate} onSignOut={onSignOut} />)
    expect(await screen.findByText('Trash is empty.')).toBeInTheDocument()
  })

  it('a failed load offers Retry', async () => {
    listTrash.mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce([])
    render(<TrashPage navigate={navigate} onSignOut={onSignOut} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('Trash is empty.')).toBeInTheDocument()
  })

  it('the Feed link goes back to the feed', async () => {
    listTrash.mockResolvedValue([])
    render(<TrashPage navigate={navigate} onSignOut={onSignOut} />)
    fireEvent.click(screen.getByRole('link', { name: 'Feed' }))
    expect(navigate).toHaveBeenCalledWith({ page: 'feed' })
  })
})
