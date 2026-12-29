import { FieldPath, getFirestore, Timestamp, type Query } from 'firebase-admin/firestore'
import type { StoredUi } from '../ui/validate.js'
import {
  parseItemDoc,
  parseObservation,
  parseStoredUi,
  parseTypeDoc,
  parseItemSummaryDoc,
  type ItemSummaryDoc,
} from './docs.js'
import type { PriceChange } from './store.js'
import { scanForMatches, type ScannedDoc } from './search.js'

export { SEARCH_BUDGET } from './search.js'

const MAX_HISTORY = 365

export type PricePoint = { observedAt: string; price: number }

type FeedProductSummary = { name: string; price: number; change?: PriceChange }

export type FeedItemSummary = {
  id: string
  type: string
  title: string
  summary: string
  createdAt: string
  publishedAt: string | null
  unread: boolean
  products: FeedProductSummary[]
  snippet?: string
}

type FeedProduct = {
  productId: string
  productKey?: string
  name: string
  url: string
  canonicalUrl: string
  price: number
  listPrice?: number
  imageUrl?: string
  retailer?: string
  observedAt: string
  change?: PriceChange
}

type FeedSource = { title: string; url?: string; publisher?: string; publishedAt?: string }

export type FeedItemDetail = Omit<FeedItemSummary, 'products'> & {
  updatedAt: string
  content: { markdown: string; sources: FeedSource[] }
  ui: StoredUi | null
  uiStatus: 'valid' | 'invalid' | 'missing'
  products: FeedProduct[]
}

export type Cursor = { createdAt: string; id: string }

const iso = (t: Timestamp) => t.toDate().toISOString()

export function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url')
}

export function decodeCursor(value: string): Cursor | null {
  try {
    const c = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'))
    if (typeof c?.id !== 'string' || !/^i_[0-9a-f]{20}$/.test(c.id)) return null
    if (typeof c.createdAt !== 'string' || Number.isNaN(Date.parse(c.createdAt))) return null
    return { createdAt: c.createdAt, id: c.id }
  } catch {
    return null
  }
}

function summaryOf(id: string, d: ItemSummaryDoc): FeedItemSummary {
  return {
    id,
    type: d.type,
    title: d.title,
    summary: d.summary,
    createdAt: iso(d.createdAt),
    publishedAt: d.publishedAt ? iso(d.publishedAt) : null,
    unread: d.unread,
    products: d.products.map((p) => ({
      name: p.name,
      price: p.price,
      ...(p.change && { change: p.change }),
    })),
  }
}

export async function listItems(opts: {
  type?: string
  unread?: boolean
  terms?: string[]
  limit: number
  cursor?: string
}): Promise<{ items: FeedItemSummary[]; nextCursor: string | null; scanned?: number }> {
  let query = getFirestore()
    .collection('items')
    .orderBy('createdAt', 'desc')
    .orderBy(FieldPath.documentId(), 'desc')
  if (opts.type) query = query.where('type', '==', opts.type)
  if (opts.unread) query = query.where('unread', '==', true)
  const cursor = opts.cursor ? decodeCursor(opts.cursor) : null
  if (cursor) query = query.startAfter(Timestamp.fromDate(new Date(cursor.createdAt)), cursor.id)
  if (opts.terms) return searchItems(query, opts.terms, opts.limit)
  const snap = await query.limit(opts.limit + 1).get()
  const docs = snap.docs.slice(0, opts.limit)
  const items = docs.map((d) => summaryOf(d.id, parseItemSummaryDoc(d.data())))
  const last = items[items.length - 1]
  const nextCursor =
    snap.docs.length > opts.limit && last
      ? encodeCursor({ createdAt: last.createdAt, id: last.id })
      : null
  return { items, nextCursor }
}

async function searchItems(
  query: Query,
  terms: string[],
  limit: number
): Promise<{ items: FeedItemSummary[]; nextCursor: string | null; scanned: number }> {
  const fetchBatch = async (after: ScannedDoc | null, size: number) => {
    const page = after ? query.startAfter(after.data.createdAt, after.id) : query
    const snap = await page.limit(size).get()
    return snap.docs.map((d) => ({ id: d.id, data: d.data() }))
  }
  const res = await scanForMatches(fetchBatch, terms, limit)
  const items = res.matches.map(({ doc, snippet }) => ({
    ...summaryOf(doc.id, parseItemSummaryDoc(doc.data)),
    ...(snippet !== undefined && { snippet }),
  }))
  const last = res.lastScanned
  const nextCursor =
    res.more && last ? encodeCursor({ createdAt: iso(last.data.createdAt), id: last.id }) : null
  return { items, nextCursor, scanned: res.scanned }
}

export async function listTypes(): Promise<{ type: string; count: number; lastItemAt: string }[]> {
  const snap = await getFirestore().collection('types').orderBy('lastItemAt', 'desc').get()
  return snap.docs.map((snapDoc) => {
    const d = parseTypeDoc(snapDoc.data())
    return { type: d.type, count: d.count, lastItemAt: iso(d.lastItemAt) }
  })
}

export async function getItem(
  id: string
): Promise<{ item: FeedItemDetail; priceHistories: Record<string, PricePoint[]> } | null> {
  const db = getFirestore()
  const snap = await db.doc(`items/${id}`).get()
  const data = snap.data()
  if (!data) return null
  const d = parseItemDoc(data)
  const products: FeedProduct[] = d.products.map((p) => ({ ...p, observedAt: iso(p.observedAt) }))
  const item: FeedItemDetail = {
    ...summaryOf(id, d),
    updatedAt: iso(d.updatedAt),
    content: d.content,
    ui: d.uiJson ? parseStoredUi(d.uiJson) : null,
    uiStatus: d.uiStatus,
    products,
  }
  const histories = await Promise.all(
    d.products.map(async (p) => {
      const obs = await db
        .collection(`products/${p.productId}/observations`)
        .where('observedAt', '<=', p.observedAt)
        .orderBy('observedAt', 'desc')
        .limit(MAX_HISTORY)
        .get()
      const points = obs.docs
        .map((o) => parseObservation(o.data()))
        .map((o) => ({ observedAt: iso(o.observedAt), price: o.price }))
        .reverse()
      return [p.productId, points] as const
    })
  )
  return { item, priceHistories: Object.fromEntries(histories) }
}
