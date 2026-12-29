import { screen, within } from '@testing-library/react'
import type { FeedItemSummary } from '../types'

export const cardLinks = async () => within(await screen.findByRole('list')).getAllByRole('link')

export const item = (id: string, over: Partial<FeedItemSummary> = {}): FeedItemSummary => ({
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

export const types = (...names: string[]) =>
  names.map((type) => ({ type, count: 1, lastItemAt: '2026-11-15T00:00:00.000Z' }))
