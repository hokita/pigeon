import type { ItemResponse } from '../types'

export const ID = 'i_0123456789abcdef0123'

export function response(over: Partial<ItemResponse['item']> = {}): ItemResponse {
  return {
    item: {
      id: ID,
      type: 'research',
      title: 'Heat pumps',
      summary: 's',
      createdAt: '2026-11-15T00:00:00.000Z',
      updatedAt: '2026-11-15T00:00:00.000Z',
      publishedAt: '2026-11-14T03:00:00.000Z',
      content: {
        markdown: 'Saved write-up',
        sources: [
          { title: 'Energy guide', url: 'https://energy.example.org/a', publisher: 'Energy Guide' },
          { title: 'Field test', url: 'https://homelab.example.com/b' },
        ],
      },
      ui: {
        schemaVersion: 1,
        root: { $type: 'Col', children: [{ $type: 'Header', text: 'Tree header' }] },
      },
      uiStatus: 'valid',
      unread: false,
      products: [],
      ...over,
    },
    priceHistories: {},
  }
}
