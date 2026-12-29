import { describe, it, expect } from 'vitest'
import { feedPageSchema, itemResponseSchema, trashListSchema, typesSchema } from './apiSchemas'

const summary = {
  id: 'i_0123456789abcdef0123',
  type: 'price-watch',
  title: 'Headphones dropped',
  summary: 'Down 10%.',
  createdAt: '2026-11-15T00:00:00.000Z',
  publishedAt: null,
  unread: true,
  products: [{ name: 'WH-2000', price: 29800, change: { amount: -3200, percent: -9.7 } }],
}

const detail = {
  item: {
    ...summary,
    updatedAt: '2026-11-15T00:00:00.000Z',
    content: {
      markdown: 'Write-up',
      sources: [{ title: 'Shop', url: 'https://shop.example.com/a', publisher: 'Shop' }],
    },
    ui: { schemaVersion: 1, root: { _type: 'Col', children: [] } },
    uiStatus: 'valid',
    products: [
      {
        productId: 'p_1',
        productKey: 'sku:wh-2000',
        name: 'WH-2000',
        url: 'https://shop.example.com/a',
        canonicalUrl: 'https://shop.example.com/a',
        price: 29800,
        observedAt: '2026-11-15T00:00:00.000Z',
        change: { amount: -3200, percent: -9.7 },
      },
    ],
  },
  priceHistories: { p_1: [{ observedAt: '2026-11-15T00:00:00.000Z', price: 29800 }] },
}

describe('API response schemas', () => {
  it('accepts each response the backend sends', () => {
    expect(feedPageSchema.parse({ items: [summary], nextCursor: 'c2', scanned: 3 })).toEqual({
      items: [summary],
      nextCursor: 'c2',
      scanned: 3,
    })
    expect(typesSchema.parse({ types: [{ type: 'news', count: 1, lastItemAt: 'x' }] })).toEqual({
      types: [{ type: 'news', count: 1, lastItemAt: 'x' }],
    })
    expect(itemResponseSchema.parse(detail)).toEqual(detail)
    const trashed = { id: 'i_1', type: 'news', title: 't', trashedAt: 'x', trashedBy: 'muse' }
    expect(trashListSchema.parse({ items: [trashed] })).toEqual({ items: [trashed] })
  })

  it('accepts an item without a layout', () => {
    const noLayout = { ...detail, item: { ...detail.item, ui: null, uiStatus: 'missing' } }
    expect(itemResponseSchema.parse(noLayout)).toEqual(noLayout)
  })

  it('rejects an item without an id', () => {
    const withoutId = { ...summary, id: undefined }
    expect(feedPageSchema.safeParse({ items: [withoutId], nextCursor: null }).success).toBe(false)
  })
})
