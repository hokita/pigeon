import { describe, it, expect } from 'vitest'
import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore'
import { decodeCursor, encodeCursor, getItem, listItems, listTypes, SEARCH_BUDGET } from './read.js'
import { markItemRead, saveFeedItem } from './store.js'
import { parseFeedItemInput } from './input.js'
import { loadFixture } from '../testing/fixtures.js'
import { trashItem } from './trash.js'

let clock = Date.parse('2026-11-20T00:00:00Z')
const nextSaveTime = () => Timestamp.fromMillis((clock += 1000))

async function save(raw: unknown) {
  const res = parseFeedItemInput(raw, new Date('2026-11-20T00:00:00Z'))
  if (!res.ok) throw new Error(res.error)
  return saveFeedItem(res.value, res.ui, nextSaveTime())
}

function priceItem(day: number, price: number) {
  const raw = loadFixture('sample-price-drop')
  const d = String(day).padStart(2, '0')
  raw.dedupeKey = `price-watch:wh:2026-11-${d}`
  raw.products = [{ ...raw.products[0], price, observedAt: `2026-11-${d}T09:00:00+09:00` }]
  raw.ui.root.children.splice(3, 1)
  return raw
}

describe('listItems', () => {
  it('lists newest first', async () => {
    const a = await save(loadFixture('sample-news'))
    const b = await save(loadFixture('sample-research'))
    const c = await save(loadFixture('sample-price-drop'))
    const { items, nextCursor } = await listItems({ limit: 20 })
    expect(items.map((i) => i.id)).toEqual([c.id, b.id, a.id])
    expect(nextCursor).toBeNull()
    expect(items[2]).toEqual({
      id: a.id,
      type: 'news',
      title: loadFixture('sample-news').title,
      summary: loadFixture('sample-news').summary,
      createdAt: expect.stringMatching(/^2\d{3}-/),
      publishedAt: '2026-11-14T15:00:00.000Z',
      unread: true,
      products: [],
    })
  })

  it('filters by type', async () => {
    await save(loadFixture('sample-news'))
    const r = await save(loadFixture('sample-research'))
    const { items } = await listItems({ type: 'research', limit: 20 })
    expect(items.map((i) => i.id)).toEqual([r.id])
  })

  it('paginates with a cursor', async () => {
    await save(loadFixture('sample-news'))
    await save(loadFixture('sample-research'))
    await save(loadFixture('sample-price-drop'))
    const first = await listItems({ limit: 2 })
    expect(first.items).toHaveLength(2)
    expect(first.nextCursor).not.toBeNull()
    const second = await listItems({ limit: 2, cursor: first.nextCursor! })
    expect(second.items).toHaveLength(1)
    expect(second.nextCursor).toBeNull()
    expect(new Set([...first.items, ...second.items].map((i) => i.id)).size).toBe(3)
  })

  it('listItems returns the stored change without reading observations', async () => {
    await save(priceItem(1, 39600))
    const second = await save(priceItem(2, 32800))
    const db = getFirestore()
    for (const p of (await db.collection('products').get()).docs) {
      for (const o of (await p.ref.collection('observations').get()).docs) await o.ref.delete()
    }
    const { items } = await listItems({ limit: 20 })
    const item = items.find((i) => i.id === second.id)!
    expect(item.products).toEqual([
      {
        name: 'WH-2000 Wireless Headphones',
        price: 32800,
        change: { amount: -6800, percent: -17.2 },
      },
    ])
  })
})

describe('cursor', () => {
  it('round-trips', () => {
    const c = { createdAt: '2026-11-15T00:00:00.000Z', id: 'i_0123456789abcdef0123' }
    expect(decodeCursor(encodeCursor(c))).toEqual(c)
  })

  it('decodeCursor rejects garbage', () => {
    expect(decodeCursor('garbage')).toBeNull()
    expect(decodeCursor(Buffer.from('{"createdAt":"x","id":"y"}').toString('base64url'))).toBeNull()
  })
})

describe('listTypes', () => {
  it('listTypes is most recent first', async () => {
    await save(loadFixture('sample-news'))
    await save(loadFixture('sample-research'))
    expect(await listTypes()).toEqual([
      { type: 'research', count: 1, lastItemAt: expect.any(String) },
      { type: 'news', count: 1, lastItemAt: expect.any(String) },
    ])
  })
})

describe('getItem', () => {
  it('getItem returns null for an unknown id', async () => {
    expect(await getItem('i_00000000000000000000')).toBeNull()
  })

  it('returns the detail with the parsed ui', async () => {
    const { id } = await save(loadFixture('sample-news'))
    const res = (await getItem(id))!
    expect(res.item).toMatchObject({
      id,
      type: 'news',
      uiStatus: 'valid',
      content: { sources: expect.any(Array) },
    })
    expect(res.item.ui!.root.$type).toBe('Col')
    expect(res.priceHistories).toEqual({})
  })

  it("getItem returns price history oldest first, only this item's products", async () => {
    const other = loadFixture('sample-research')
    other.products = [
      {
        name: 'Other',
        url: 'https://other.example.com/x',
        price: 1,
        observedAt: '2026-11-01T00:00:00Z',
      },
    ]
    await save(other)
    await save(priceItem(1, 39600))
    const { id } = await save(priceItem(2, 32800))
    const res = (await getItem(id))!
    const pid = res.item.products[0].productId
    expect(Object.keys(res.priceHistories)).toEqual([pid])
    expect(res.priceHistories[pid]).toEqual([
      { observedAt: '2026-11-01T00:00:00.000Z', price: 39600 },
      { observedAt: '2026-11-02T00:00:00.000Z', price: 32800 },
    ])
    expect(res.item.products[0]).toMatchObject({
      price: 32800,
      observedAt: '2026-11-02T00:00:00.000Z',
    })
  })

  it('an old item shows history as of its own observation', async () => {
    await save(priceItem(1, 40000))
    const day2 = await save(priceItem(2, 35000))
    const day3 = await save(priceItem(3, 30000))
    const h = async (id: string) => Object.values((await getItem(id))!.priceHistories)[0]
    expect(await h(day2.id)).toHaveLength(2)
    expect(await h(day3.id)).toHaveLength(3)
  })
})

describe('unread', () => {
  it('listItems and getItem report a new item as unread', async () => {
    const { id } = await save(loadFixture('sample-news'))
    expect((await listItems({ limit: 20 })).items[0]).toMatchObject({ id, unread: true })
    expect((await getItem(id))!.item.unread).toBe(true)
  })

  it('a read item reports unread false', async () => {
    const { id } = await save(loadFixture('sample-news'))
    await markItemRead(id)
    expect((await listItems({ limit: 20 })).items[0].unread).toBe(false)
    expect((await getItem(id))!.item.unread).toBe(false)
  })

  it('an item saved before the field existed reports unread false', async () => {
    const { id } = await save(loadFixture('sample-news'))
    await getFirestore().doc(`items/${id}`).update({ unread: FieldValue.delete() })
    expect((await listItems({ limit: 20 })).items[0].unread).toBe(false)
    expect((await getItem(id))!.item.unread).toBe(false)
  })
})

describe('listItems unread filter', () => {
  it('unread: true lists only unread items, newest first', async () => {
    const news = await save(loadFixture('sample-news'))
    const research = await save(loadFixture('sample-research'))
    const price = await save(loadFixture('sample-price-drop'))
    await markItemRead(price.id)
    const { items } = await listItems({ unread: true, limit: 20 })
    expect(items.map((i) => i.id)).toEqual([research.id, news.id])
  })

  it('unread: true finds unread items behind read ones and pages through them', async () => {
    const a = await save(loadFixture('sample-news'))
    const b = await save(loadFixture('sample-research'))
    const c = await save(loadFixture('sample-price-drop'))
    await markItemRead(c.id)
    const first = await listItems({ unread: true, limit: 1 })
    expect(first.items.map((i) => i.id)).toEqual([b.id])
    expect(first.nextCursor).not.toBeNull()
    const second = await listItems({ unread: true, limit: 1, cursor: first.nextCursor! })
    expect(second.items.map((i) => i.id)).toEqual([a.id])
    expect(second.nextCursor).toBeNull()
  })

  it('unread and type combine', async () => {
    await save(loadFixture('sample-news'))
    const readResearch = await save(loadFixture('sample-research'))
    await markItemRead(readResearch.id)
    const again = loadFixture('sample-research')
    again.dedupeKey = `${again.dedupeKey}-again`
    again.title = `${again.title} again`
    const unreadResearch = await save(again)
    const { items } = await listItems({ type: 'research', unread: true, limit: 20 })
    expect(items.map((i) => i.id)).toEqual([unreadResearch.id])
  })

  it('a doc without the unread field is not listed as unread', async () => {
    const { id } = await save(loadFixture('sample-news'))
    await getFirestore().doc(`items/${id}`).update({ unread: FieldValue.delete() })
    expect((await listItems({ unread: true, limit: 20 })).items).toEqual([])
  })
})

function note(
  key: string,
  over: { type?: string; title?: string; summary?: string; markdown?: string }
) {
  const raw = loadFixture('sample-news')
  raw.dedupeKey = `${over.type ?? 'news'}:${key}`
  raw.type = over.type ?? 'news'
  raw.title = over.title ?? `Note ${key}`
  raw.summary = over.summary ?? `Summary of ${key}.`
  raw.content = { markdown: over.markdown ?? `Body of ${key}.`, sources: [] }
  raw.ui.root.children = [{ _type: 'Text', value: `Tree text of ${key}` }]
  return raw
}

describe('listItems with terms', () => {
  it('finds items by title, Markdown and ui text, newest first', async () => {
    const a = await save(note('alpha', { markdown: 'The zephyr keyword lives here.' }))
    const b = await save(note('beta', { title: 'Zephyr in the title' }))
    await save(note('gamma', {}))
    const byWord = await listItems({ terms: ['zephyr'], limit: 20 })
    expect(byWord.items.map((i) => i.id)).toEqual([b.id, a.id])
    const byTree = await listItems({ terms: ['tree text of gamma'], limit: 20 })
    expect(byTree.items).toHaveLength(1)
    expect(byTree.nextCursor).toBeNull()
  })

  it('adds a snippet only when the match is outside title and summary', async () => {
    await save(note('alpha', { markdown: 'Intro. The zephyr keyword lives here.' }))
    await save(note('beta', { title: 'Zephyr in the title' }))
    const { items } = await listItems({ terms: ['zephyr'], limit: 20 })
    expect(items[0].snippet).toBeUndefined()
    expect(items[1].snippet).toContain('zephyr keyword')
  })

  it('needs every term', async () => {
    await save(note('alpha', { markdown: 'zephyr only' }))
    const both = await save(note('beta', { markdown: 'zephyr and 値下げ' }))
    const { items } = await listItems({ terms: ['zephyr', '値下げ'], limit: 20 })
    expect(items.map((i) => i.id)).toEqual([both.id])
  })

  it('combines terms with type and unread', async () => {
    const readNews = await save(note('alpha', { markdown: 'zephyr' }))
    const unreadNews = await save(note('beta', { markdown: 'zephyr' }))
    await save(note('gamma', { type: 'research', markdown: 'zephyr' }))
    await markItemRead(readNews.id)
    const { items } = await listItems({ terms: ['zephyr'], type: 'news', unread: true, limit: 20 })
    expect(items.map((i) => i.id)).toEqual([unreadNews.id])
  })

  it('pages through matches with limit', async () => {
    const a = await save(note('alpha', { markdown: 'zephyr' }))
    const b = await save(note('beta', { markdown: 'zephyr' }))
    const c = await save(note('gamma', { markdown: 'zephyr' }))
    const first = await listItems({ terms: ['zephyr'], limit: 2 })
    expect(first.items.map((i) => i.id)).toEqual([c.id, b.id])
    expect(first.nextCursor).not.toBeNull()
    const second = await listItems({ terms: ['zephyr'], limit: 2, cursor: first.nextCursor! })
    expect(second.items.map((i) => i.id)).toEqual([a.id])
    expect(second.nextCursor).toBeNull()
  })

  it('stops at the scan budget and returns a cursor to continue', async () => {
    const match = await save(note('alpha', { markdown: 'zephyr' }))
    const db = getFirestore()
    const batch = db.batch()
    const base = Date.now() + 60_000
    for (let i = 0; i < SEARCH_BUDGET; i++) {
      const id = `i_${String(i).padStart(20, '0')}`
      batch.set(db.doc(`items/${id}`), {
        type: 'news',
        title: `Filler ${i}`,
        summary: 'Nothing to see.',
        content: { markdown: 'Filler.', sources: [] },
        products: [],
        uiJson: null,
        createdAt: Timestamp.fromMillis(base + i),
        publishedAt: null,
        unread: true,
      })
    }
    await batch.commit()
    const first = await listItems({ terms: ['zephyr'], limit: 20 })
    expect(first.items).toEqual([])
    expect(first.scanned).toBe(SEARCH_BUDGET)
    expect(first.nextCursor).not.toBeNull()
    const second = await listItems({ terms: ['zephyr'], limit: 20, cursor: first.nextCursor! })
    expect(second.items.map((i) => i.id)).toEqual([match.id])
    expect(second.nextCursor).toBeNull()
  })

  it('does not search trashed items', async () => {
    const { id } = await save(note('alpha', { markdown: 'zephyr' }))
    await trashItem(id, 'owner')
    expect((await listItems({ terms: ['zephyr'], limit: 20 })).items).toEqual([])
  })
})
