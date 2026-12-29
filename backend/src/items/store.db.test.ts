import { describe, it, expect } from 'vitest'
import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore'
import { z } from 'zod'
import { itemIdFor, markItemRead, saveFeedItem } from './store.js'
import { trashItem } from './trash.js'
import { parseFeedItemInput } from './input.js'
import { loadFixture } from '../testing/fixtures.js'

const db = () => getFirestore()
const NOW = new Date('2026-11-15T03:00:00Z')

function parse(raw: unknown, now = NOW) {
  const res = parseFeedItemInput(raw, now)
  if (!res.ok) throw new Error(res.error)
  return res
}

async function save(raw: unknown, savedAt?: Timestamp) {
  const { value, ui } = parse(raw)
  return saveFeedItem(value, ui, savedAt)
}

const LATER = Timestamp.fromMillis(Date.now() + 60_000)

function priceItem(day: number, price: number, product: Record<string, unknown> = {}) {
  const raw = loadFixture('sample-price-drop')
  raw.dedupeKey = `price-watch:wh:2026-11-${String(day).padStart(2, '0')}`
  raw.products = [
    {
      ...raw.products[0],
      price,
      observedAt: `2026-11-${String(day).padStart(2, '0')}T09:00:00+09:00`,
      ...product,
    },
  ]
  raw.ui.root.children = raw.ui.root.children.filter(
    (c: { _type: string; product?: string }) =>
      c._type !== 'PriceHistory' || c.product === 'sku:wh-2000'
  )
  return raw
}

const pidOf = (raw: unknown) => parse(raw).value.products[0].productId
const timestamp = z.instanceof(Timestamp)
const storedItem = z.looseObject({
  type: z.string(),
  summary: z.string(),
  unread: z.boolean().optional(),
  createdAt: timestamp,
  updatedAt: timestamp,
  publishedAt: timestamp.nullable(),
  uiJson: z.string().nullable(),
  content: z.object({
    markdown: z.string(),
    sources: z.array(z.looseObject({ title: z.string() })),
  }),
  products: z.array(
    z.looseObject({
      productId: z.string(),
      change: z.object({ amount: z.number(), percent: z.number() }).optional(),
    })
  ),
})
const storedUi = z.looseObject({ root: z.looseObject({ $type: z.string() }) })

const item = async (id: string) => {
  const doc = storedItem.parse((await db().doc(`items/${id}`).get()).data())
  return { ...doc, ui: doc.uiJson === null ? null : storedUi.parse(JSON.parse(doc.uiJson)) }
}
const product = async (pid: string) => (await db().doc(`products/${pid}`).get()).data()
const observations = async (pid: string) =>
  (await db().collection(`products/${pid}/observations`).get()).docs

describe('saveFeedItem', () => {
  it('creates an item with ui', async () => {
    const res = await save(loadFixture('sample-news'))
    expect(res).toEqual({ id: itemIdFor('news:daily-ai:2026-11-15'), status: 'created' })
    expect(res.id).toMatch(/^i_[0-9a-f]{20}$/)
    const doc = await item(res.id)
    expect(doc).toMatchObject({
      type: 'news',
      uiStatus: 'valid',
      uiSchemaVersion: 1,
      origin: 'mcp',
      products: [],
    })
    expect(doc.ui?.root.$type).toBe('Col')
    expect(doc.createdAt.isEqual(doc.updatedAt)).toBe(true)
    expect(doc.publishedAt).toBeInstanceOf(Timestamp)
  })

  it('saveFeedItem twice with the same input is unchanged and writes one observation', async () => {
    const raw = loadFixture('sample-price-drop')
    expect((await save(raw)).status).toBe('created')
    expect((await save(raw)).status).toBe('unchanged')
    expect(await observations(pidOf(raw))).toHaveLength(1)
    expect((await db().collection('items').get()).size).toBe(1)
  })

  it('a changed summary with the same dedupeKey updates and keeps createdAt', async () => {
    const first = await save(loadFixture('sample-news'))
    const before = await item(first.id)
    const res = await save({ ...loadFixture('sample-news'), summary: 'Updated summary' }, LATER)
    expect(res.status).toBe('updated')
    const after = await item(first.id)
    expect(after.summary).toBe('Updated summary')
    expect(after.createdAt.isEqual(before.createdAt)).toBe(true)
    expect(after.updatedAt.toMillis()).toBeGreaterThan(before.updatedAt.toMillis())
  })

  it('invalid ui stores the item with ui null and uiStatus invalid', async () => {
    const res = await save(loadFixture('sample-invalid-ui'))
    expect(await item(res.id)).toMatchObject({
      ui: null,
      uiStatus: 'invalid',
      uiSchemaVersion: null,
    })
  })

  it('re-save replaces the item fully', async () => {
    const raw = loadFixture('sample-news')
    raw.content.sources = raw.content.sources.slice(0, 2)
    const { id } = await save(raw)
    const next = loadFixture('sample-news')
    next.title = 'New title'
    next.content.sources = next.content.sources.slice(0, 1)
    await save({ ...next, ui: { schemaVersion: 1, root: { _type: 'Button' } } })
    const doc = await item(id)
    expect(doc).toMatchObject({
      title: 'New title',
      ui: null,
      uiStatus: 'invalid',
      uiSchemaVersion: null,
    })
    expect(doc.content.sources).toHaveLength(1)
    await save({ ...next, ui: undefined, summary: 'again' })
    expect(await item(id)).toMatchObject({ ui: null, uiStatus: 'missing' })
  })

  it('re-save drops observations of removed products', async () => {
    const raw = loadFixture('sample-price-drop')
    const [a, b] = parse(raw).value.products.map((p) => p.productId)
    const { id } = await save(raw)
    raw.products = [{ ...raw.products[0], price: 31000 }]
    raw.ui.root.children = raw.ui.root.children.filter(
      (c: { product?: string }) => c.product !== raw.products[1]?.url
    )
    raw.ui.root.children.splice(3, 1)
    await save(raw)
    expect((await db().doc(`products/${b}/observations/${id}`).get()).exists).toBe(false)
    expect(await product(b)).toBeUndefined()
    const obs = await observations(a)
    expect(obs).toHaveLength(1)
    expect(obs[0].data().price).toBe(31000)
    expect((await product(a))!.lastPrice).toBe(31000)
  })

  it('re-save recomputes product fields', async () => {
    const day1 = priceItem(1, 39600)
    const day2 = priceItem(2, 32800)
    await save(day1)
    const { id } = await save(day2)
    const pid = pidOf(day1)
    expect((await product(pid))!.lastPrice).toBe(32800)
    const without = {
      ...day2,
      products: [],
      ui: { schemaVersion: 1, root: { _type: 'Text', value: 'gone' } },
    }
    await save(without)
    const p = (await product(pid))!
    expect(p.lastPrice).toBe(39600)
    expect(p.lastObservedAt.toDate()).toEqual(new Date('2026-11-01T00:00:00Z'))
    expect(p.firstObservedAt.toDate()).toEqual(new Date('2026-11-01T00:00:00Z'))
    expect((await item(id)).products).toEqual([])
  })

  it('change is stored at save time', async () => {
    const first = await save(priceItem(1, 39600))
    const second = await save(priceItem(2, 32800))
    expect((await item(second.id)).products[0].change).toEqual({ amount: -6800, percent: -17.2 })
    expect((await item(first.id)).products[0]).not.toHaveProperty('change')
  })

  it("a back-dated insert leaves older items' change alone (known limit)", async () => {
    await save(priceItem(1, 40000))
    const day3 = await save(priceItem(3, 30000))
    const day2 = await save(priceItem(2, 35000))
    expect((await item(day2.id)).products[0].change).toEqual({ amount: -5000, percent: -12.5 })
    expect((await item(day3.id)).products[0].change).toEqual({ amount: -10000, percent: -25 })
  })

  it('two saves of the same product with different tracking params share one product', async () => {
    await save(
      priceItem(1, 39600, {
        productKey: undefined,
        url: 'https://www.shop.example.com/p/wh-2000?utm_source=a',
      })
    )
    const later = priceItem(2, 32800, {
      productKey: undefined,
      url: 'https://shop.example.com/p/wh-2000/?utm_medium=b',
    })
    later.ui.root.children = later.ui.root.children.filter(
      (c: { _type: string }) => c._type !== 'PriceHistory'
    )
    const first = priceItem(1, 0, {
      productKey: undefined,
      url: 'https://www.shop.example.com/p/wh-2000?utm_source=a',
    })
    await save(later)
    const products = await db().collection('products').get()
    expect(products.size).toBe(1)
    expect(await observations(pidOf(first))).toHaveLength(2)
    expect(products.docs[0].data()).toMatchObject({ identity: 'url', lastPrice: 32800 })
  })

  it('productKey groups different URLs', async () => {
    await save(priceItem(1, 39600, { url: 'https://a.example.com/x' }))
    await save(priceItem(2, 32800, { url: 'https://b.example.com/y' }))
    const products = await db().collection('products').get()
    expect(products.size).toBe(1)
    expect(products.docs[0].data()).toMatchObject({ identity: 'key', productKey: 'sku:wh-2000' })
    expect(await observations(products.docs[0].id)).toHaveLength(2)
  })

  it('unstable identity splits history without failing', async () => {
    const strip = (raw: ReturnType<typeof loadFixture>) => {
      raw.ui.root.children = raw.ui.root.children.filter(
        (c: { _type: string }) => c._type !== 'PriceHistory'
      )
      return raw
    }
    expect(
      (
        await save(
          strip(
            priceItem(1, 39600, { productKey: undefined, url: 'https://shop.example.com/p?sid=1' })
          )
        )
      ).status
    ).toBe('created')
    expect(
      (
        await save(
          strip(
            priceItem(2, 32800, { productKey: undefined, url: 'https://shop.example.com/p?sid=2' })
          )
        )
      ).status
    ).toBe('created')
    const products = await db().collection('products').get()
    expect(products.size).toBe(2)
    for (const p of products.docs) expect(await observations(p.id)).toHaveLength(1)
  })

  it('types counts', async () => {
    const news = await save(loadFixture('sample-news'))
    await save(loadFixture('sample-research'))
    const type = async (t: string) => (await db().doc(`types/${t}`).get()).data()
    expect(await type('news')).toMatchObject({ type: 'news', count: 1 })
    expect(await type('research')).toMatchObject({ count: 1 })
    expect((await type('news'))!.lastItemAt).toBeInstanceOf(Timestamp)
    await save(loadFixture('sample-news'))
    expect((await type('news'))!.count).toBe(1)
    await save({ ...loadFixture('sample-news'), type: 'research' })
    expect(await type('news')).toBeUndefined()
    expect((await type('research'))!.count).toBe(2)
    expect((await item(news.id)).type).toBe('research')
  })

  it('re-saving a legacy note item with a new type relabels it', async () => {
    const { value, ui } = parse(loadFixture('sample-news'))
    const legacy = await saveFeedItem({ ...value, type: 'note' }, ui)
    const type = async (t: string) => (await db().doc(`types/${t}`).get()).data()
    expect((await type('note'))!.count).toBe(1)
    const resave = parse({
      ...loadFixture('sample-news'),
      dedupeKey: value.dedupeKey,
      type: 'research',
    })
    const relabelled = await saveFeedItem(resave.value, resave.ui)
    expect(relabelled).toEqual({ id: legacy.id, status: 'updated' })
    expect((await db().doc(`items/${legacy.id}`).get()).get('type')).toBe('research')
    expect(await type('note')).toBeUndefined()
    expect((await type('research'))!.count).toBe(1)
  })

  it('an older observation does not overwrite lastPrice', async () => {
    await save(priceItem(2, 32800))
    await save(priceItem(1, 39600))
    const p = (await product(pidOf(priceItem(1, 1))))!
    expect(p.lastPrice).toBe(32800)
    expect(p.firstObservedAt.toDate()).toEqual(new Date('2026-11-01T00:00:00Z'))
  })

  it('saves an item with no sources and one without a url', async () => {
    const none = loadFixture('sample-news')
    none.dedupeKey = 'note:no-sources'
    none.content.sources = []
    const a = await save(none)
    expect((await item(a.id)).content.sources).toEqual([])

    const noUrl = loadFixture('sample-news')
    noUrl.dedupeKey = 'note:no-url'
    noUrl.content.sources = [{ title: 'Note' }]
    const b = await save(noUrl)
    const [source] = (await item(b.id)).content.sources
    expect(source).toEqual({ title: 'Note' })
    expect(Object.keys(source)).toEqual(['title'])
  })
})

describe('unread', () => {
  it('a new item is unread', async () => {
    const { id } = await save(loadFixture('sample-news'))
    expect((await item(id)).unread).toBe(true)
  })

  it('markItemRead clears it without touching updatedAt', async () => {
    const { id } = await save(loadFixture('sample-news'))
    const before = await item(id)
    expect(await markItemRead(id)).toBe(true)
    const after = await item(id)
    expect(after.unread).toBe(false)
    expect(after.updatedAt.isEqual(before.updatedAt)).toBe(true)
  })

  it('a re-save that replaces the item makes it unread again', async () => {
    const { id } = await save(loadFixture('sample-news'))
    await markItemRead(id)
    const res = await save({ ...loadFixture('sample-news'), summary: 'Updated summary' })
    expect(res.status).toBe('updated')
    expect((await item(id)).unread).toBe(true)
  })

  it('an unchanged re-save keeps the item read', async () => {
    const { id } = await save(loadFixture('sample-news'))
    await markItemRead(id)
    expect((await save(loadFixture('sample-news'))).status).toBe('unchanged')
    expect((await item(id)).unread).toBe(false)
  })

  it('markItemRead on an unknown id is false and creates nothing', async () => {
    expect(await markItemRead('i_0123456789abcdef0123')).toBe(false)
    expect((await db().collection('items').get()).size).toBe(0)
  })

  it('markItemRead on an old item without the field leaves it read', async () => {
    const { id } = await save(loadFixture('sample-news'))
    await db().doc(`items/${id}`).update({ unread: FieldValue.delete() })
    expect(await markItemRead(id)).toBe(true)
    expect((await item(id)).unread).not.toBe(true)
  })
})

describe('saving a trashed item', () => {
  it('brings it back as a new unread item and empties its trash entry', async () => {
    const first = await save(loadFixture('sample-news'))
    await markItemRead(first.id)
    const before = await item(first.id)
    await trashItem(first.id, 'muse', NOW)
    const again = await save({ ...loadFixture('sample-news'), summary: 'Back again' }, LATER)
    expect(again).toEqual({ id: first.id, status: 'created' })
    const after = await item(first.id)
    expect(after.unread).toBe(true)
    expect(after.createdAt.toMillis()).toBeGreaterThan(before.createdAt.toMillis())
    expect((await db().doc(`trash/${first.id}`).get()).exists).toBe(false)
    expect((await db().doc('types/news').get()).get('count')).toBe(1)
  })
})
