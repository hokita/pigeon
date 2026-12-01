import { describe, it, expect } from 'vitest'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'
import { markItemRead, saveFeedItem } from './store.js'
import { parseFeedItemInput } from './input.js'
import { findDeleteMatches, listTrash, restoreItem, trashItem } from './trash.js'
import { loadFixture } from '../testing/fixtures.js'

const db = () => getFirestore()
const NOW = new Date('2026-11-15T03:00:00Z')
const DAY = 86_400_000

function parse(raw: unknown) {
  const res = parseFeedItemInput(raw, NOW)
  if (!res.ok) throw new Error(res.error)
  return res
}

async function save(raw: unknown) {
  const { value, ui } = parse(raw)
  return saveFeedItem(value, ui)
}

function priceItem(day: number, price: number) {
  const raw = loadFixture('sample-price-drop')
  const dd = String(day).padStart(2, '0')
  raw.dedupeKey = `price-watch:wh:2026-11-${dd}`
  raw.products = [{ ...raw.products[0], price, observedAt: `2026-11-${dd}T09:00:00+09:00` }]
  raw.ui.root.children = raw.ui.root.children.filter(
    (c: { _type: string; product?: string }) =>
      c._type !== 'PriceHistory' || c.product === 'sku:wh-2000'
  )
  return raw
}

function withoutKey(raw: Record<string, unknown>) {
  const copy = { ...raw }
  delete copy.dedupeKey
  return copy
}

const pidOf = (raw: unknown) => parse(raw).value.products[0].productId
const doc = async (path: string) => db().doc(path).get()

describe('trashItem and restoreItem', () => {
  it('trashItem moves the item to trash with who and when', async () => {
    const { id } = await save(loadFixture('sample-news'))
    expect(await trashItem(id, 'muse', NOW)).toBe(true)
    expect((await doc(`items/${id}`)).exists).toBe(false)
    const t = (await doc(`trash/${id}`)).data()!
    expect(t).toMatchObject({ title: loadFixture('sample-news').title, trashedBy: 'muse' })
    expect(t.trashedAt.toDate()).toEqual(NOW)
  })

  it('trashItem on an unknown id is false and writes nothing', async () => {
    expect(await trashItem('i_0123456789abcdef0123', 'owner', NOW)).toBe(false)
    expect((await db().collection('trash').get()).size).toBe(0)
  })

  it('trashing the only item of a type removes the type; restore brings it back', async () => {
    const { id } = await save(loadFixture('sample-news'))
    await trashItem(id, 'owner', NOW)
    expect((await doc('types/news')).exists).toBe(false)
    expect(await restoreItem(id)).toBe(true)
    expect((await doc('types/news')).get('count')).toBe(1)
  })

  it('trashing one of two items of a type decrements the count', async () => {
    const a = await save(loadFixture('sample-news'))
    await save({ ...loadFixture('sample-news'), dedupeKey: 'news:other:2026-11-15' })
    await trashItem(a.id, 'owner', NOW)
    expect((await doc('types/news')).get('count')).toBe(1)
  })

  it('trash removes only this item’s observation; restore writes it back', async () => {
    const older = await save(priceItem(10, 39600))
    const newer = await save(priceItem(14, 32800))
    const pid = pidOf(priceItem(14, 32800))
    await trashItem(newer.id, 'owner', NOW)
    const obs = await db().collection(`products/${pid}/observations`).get()
    expect(obs.docs.map((d) => d.id)).toEqual([older.id])
    expect((await doc(`products/${pid}`)).get('lastPrice')).toBe(39600)
    await restoreItem(newer.id)
    expect((await db().collection(`products/${pid}/observations`).get()).size).toBe(2)
    expect((await doc(`products/${pid}`)).get('lastPrice')).toBe(32800)
  })

  it('trashing the only item that observed a product deletes the product', async () => {
    const { id } = await save(priceItem(14, 32800))
    const pid = pidOf(priceItem(14, 32800))
    await trashItem(id, 'owner', NOW)
    expect((await doc(`products/${pid}`)).exists).toBe(false)
    expect((await db().collection(`products/${pid}/observations`).get()).size).toBe(0)
  })

  it('restore keeps createdAt, updatedAt and unread as they were', async () => {
    const { id } = await save(loadFixture('sample-news'))
    await markItemRead(id)
    const before = (await doc(`items/${id}`)).data()!
    await trashItem(id, 'owner', NOW)
    await restoreItem(id)
    const after = (await doc(`items/${id}`)).data()!
    expect(after).toEqual(before)
    expect((await doc(`trash/${id}`)).exists).toBe(false)
  })

  it('a restored unread item is still unread', async () => {
    const { id } = await save(loadFixture('sample-news'))
    await trashItem(id, 'owner', NOW)
    await restoreItem(id)
    expect((await doc(`items/${id}`)).get('unread')).toBe(true)
  })

  it('restoreItem on an unknown id is false', async () => {
    expect(await restoreItem('i_0123456789abcdef0123')).toBe(false)
  })

  it('marking a trashed item read changes nothing', async () => {
    const { id } = await save(loadFixture('sample-news'))
    await trashItem(id, 'owner', NOW)
    expect(await markItemRead(id)).toBe(false)
    expect((await doc(`items/${id}`)).exists).toBe(false)
    expect((await doc(`trash/${id}`)).get('unread')).toBe(true)
  })
})

describe('listTrash', () => {
  it('lists newest first with who and when', async () => {
    const a = await save(loadFixture('sample-news'))
    const b = await save(loadFixture('sample-research'))
    await trashItem(a.id, 'owner', new Date(NOW.getTime() - DAY))
    await trashItem(b.id, 'muse', NOW)
    expect(await listTrash()).toEqual([
      {
        id: b.id,
        type: 'research',
        title: loadFixture('sample-research').title,
        trashedBy: 'muse',
        trashedAt: NOW.toISOString(),
      },
      expect.objectContaining({ id: a.id, trashedBy: 'owner' }),
    ])
  })

  it('an item trashed long ago is still listed and can be restored', async () => {
    const { id } = await save(loadFixture('sample-news'))
    await trashItem(id, 'owner', new Date(NOW.getTime() - 400 * DAY))
    expect((await listTrash()).map((t) => t.id)).toEqual([id])
    expect(await restoreItem(id)).toBe(true)
  })

  it('lists every trashed item, not just the newest 100', async () => {
    const news = loadFixture('sample-news')
    for (let i = 0; i < 101; i++) {
      const { id } = await save({ ...news, dedupeKey: `news:bulk-${i}` })
      await trashItem(id, 'owner', new Date(NOW.getTime() + i * 1000))
    }
    expect(await listTrash()).toHaveLength(101)
  })

  it('a restored item leaves the list', async () => {
    const { id } = await save(loadFixture('sample-news'))
    await trashItem(id, 'owner', NOW)
    await restoreItem(id)
    expect(await listTrash()).toEqual([])
  })
})

describe('findDeleteMatches', () => {
  it('a renamed item is not matched by its old title', async () => {
    const raw = withoutKey(loadFixture('sample-news'))
    const { id } = await save({ ...raw, title: 'Old-title' })
    const key = (await doc(`items/${id}`)).get('dedupeKey')
    await save({ ...raw, title: 'New title', dedupeKey: key })
    expect(await findDeleteMatches({ title: 'Old-title' })).toEqual([])
    expect((await findDeleteMatches({ title: 'New title' })).map((m) => m.id)).toEqual([id])
  })

  it('an explicit dedupeKey shaped like a default key does not match another title', async () => {
    await save({ ...loadFixture('sample-news'), title: 'Weekly roundup' })
    expect(await findDeleteMatches({ title: 'daily-ai' })).toEqual([])
  })

  it('an item saved before titleKey existed still matches ignoring case', async () => {
    const raw = withoutKey(loadFixture('sample-news'))
    const { id } = await save(raw)
    await db().doc(`items/${id}`).update({ titleKey: FieldValue.delete() })
    const loose = String(raw.title).toUpperCase()
    expect((await findDeleteMatches({ title: loose })).map((m) => m.id)).toEqual([id])
  })

  it('matches by title on any day, ignoring case and spacing', async () => {
    const { id } = await save(withoutKey(loadFixture('sample-news')))
    const title = loadFixture('sample-news').title
    const got = await findDeleteMatches({ title: `  ${title.toUpperCase().replace(/ /g, '  ')} ` })
    expect(got).toEqual([expect.objectContaining({ id, title, type: 'news', day: '2026-11-15' })])
  })

  it('without a day the same title on two days is two matches; day narrows it', async () => {
    const raw = withoutKey(loadFixture('sample-news'))
    const first = await save(raw)
    await save({ ...raw, publishedAt: '2026-11-16T09:00:00+09:00' })
    expect(await findDeleteMatches({ title: raw.title as string })).toHaveLength(2)
    expect(
      (await findDeleteMatches({ title: raw.title as string, day: '2026-11-15' })).map((m) => m.id)
    ).toEqual([first.id])
  })

  it('a title that only starts the same does not match', async () => {
    const raw = withoutKey(loadFixture('sample-news'))
    await save({ ...raw, title: `${raw.title}: part 2` })
    expect(await findDeleteMatches({ title: raw.title as string })).toEqual([])
  })

  it('matches an item saved with an explicit dedupeKey by its exact title and day', async () => {
    const raw = { ...loadFixture('sample-news'), dedupeKey: 'news:custom-key' }
    const { id } = await save(raw)
    expect(await findDeleteMatches({ title: raw.title })).toEqual([
      expect.objectContaining({ id, day: '2026-11-15', dedupeKey: 'news:custom-key' }),
    ])
    expect(await findDeleteMatches({ title: raw.title, day: '2026-11-16' })).toEqual([])
  })

  it('matches an item saved with an explicit dedupeKey ignoring case and spacing', async () => {
    const raw = { ...loadFixture('sample-news'), dedupeKey: 'news:custom-key' }
    const { id } = await save(raw)
    const loose = `  ${raw.title.toLowerCase().replace(/ /g, '  ')} `
    expect((await findDeleteMatches({ title: loose })).map((m) => m.id)).toEqual([id])
  })

  it('matches by dedupeKey', async () => {
    const { id } = await save({ ...loadFixture('sample-news'), dedupeKey: 'news:custom-key' })
    expect(await findDeleteMatches({ dedupeKey: 'news:custom-key' })).toEqual([
      expect.objectContaining({ id, dedupeKey: 'news:custom-key' }),
    ])
    expect(await findDeleteMatches({ dedupeKey: 'news:other-key' })).toEqual([])
  })

  it('returns every match when the same title exists under two types; type narrows it', async () => {
    const news = loadFixture('sample-news')
    await save(news)
    const research = await save({
      ...loadFixture('sample-research'),
      title: news.title,
      publishedAt: news.publishedAt,
    })
    expect(await findDeleteMatches({ title: news.title })).toHaveLength(2)
    expect(
      (await findDeleteMatches({ title: news.title, type: 'research' })).map((m) => m.id)
    ).toEqual([research.id])
  })

  it('an item found both ways is one match', async () => {
    const raw = withoutKey(loadFixture('sample-news'))
    await save(raw)
    expect(await findDeleteMatches({ title: raw.title as string })).toHaveLength(1)
  })

  it('ignores trashed items', async () => {
    const { id } = await save(loadFixture('sample-news'))
    await trashItem(id, 'owner', NOW)
    expect(await findDeleteMatches({ title: loadFixture('sample-news').title })).toEqual([])
    expect(await findDeleteMatches({ dedupeKey: 'news:daily-ai:2026-11-15' })).toEqual([])
  })
})
