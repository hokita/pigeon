import { createHash } from 'node:crypto'
import { getFirestore, Timestamp, type DocumentData } from 'firebase-admin/firestore'
import { normalizeTitle, type FeedItemInput, type UiResult } from './input.js'
import { parseItemDoc, type Observation } from './docs.js'
import { prepareProducts, prepareTypeCount } from './effects.js'

export type SaveStatus = 'created' | 'updated' | 'unchanged'
export type PriceChange = { amount: number; percent: number }

export function itemIdFor(dedupeKey: string): string {
  return 'i_' + createHash('sha256').update(dedupeKey).digest('hex').slice(0, 20)
}

const round1 = (n: number) => Math.round(n * 10) / 10

type PricedAt = Pick<Observation, 'itemId' | 'price' | 'observedAt'>

function changeFor(obs: Observation[], mine: PricedAt): PriceChange | undefined {
  let previous: PricedAt | undefined
  for (const o of obs) {
    if (o.itemId === mine.itemId || o.observedAt.toMillis() >= mine.observedAt.toMillis()) continue
    if (!previous || o.observedAt.toMillis() > previous.observedAt.toMillis()) previous = o
  }
  if (!previous) return undefined
  const amount = mine.price - previous.price
  return { amount, percent: previous.price === 0 ? 0 : round1((amount / previous.price) * 100) }
}

export async function saveFeedItem(
  input: FeedItemInput,
  ui: UiResult,
  now: Timestamp = Timestamp.now()
): Promise<{ id: string; status: SaveStatus }> {
  const db = getFirestore()
  const id = itemIdFor(input.dedupeKey)
  const itemRef = db.doc(`items/${id}`)

  const status = await db.runTransaction(async (tx): Promise<SaveStatus> => {
    const existingData = (await tx.get(itemRef)).data()
    const existing = existingData ? parseItemDoc(existingData) : undefined
    if (existing && existing.contentHash === input.contentHash) return 'unchanged'

    const oldIds = (existing?.products ?? []).map((p) => p.productId)
    const products = await prepareProducts(tx, id, oldIds, input.products, now)
    const types = await prepareTypeCount(tx, {
      remove: existing?.type,
      add: input.type,
      lastItemAt: now,
    })

    const itemProducts: DocumentData[] = input.products.map((p) => {
      const change = changeFor(products.othersFor(p.productId), {
        itemId: id,
        price: p.price,
        observedAt: Timestamp.fromDate(p.observedAt),
      })
      return {
        productId: p.productId,
        ...(p.productKey && { productKey: p.productKey }),
        name: p.name,
        url: p.url,
        canonicalUrl: p.canonicalUrl,
        price: p.price,
        ...(p.listPrice !== undefined && { listPrice: p.listPrice }),
        ...(p.imageUrl && { imageUrl: p.imageUrl }),
        ...(p.retailer && { retailer: p.retailer }),
        observedAt: Timestamp.fromDate(p.observedAt),
        ...(change && { change }),
      }
    })

    products.commit()
    types.commit()

    const storedUi = ui.status === 'valid' ? ui.ui : null
    tx.set(itemRef, {
      uiJson: storedUi ? JSON.stringify(storedUi) : null,
      type: input.type,
      title: input.title,
      titleKey: normalizeTitle(input.title),
      summary: input.summary,
      content: input.content,
      products: itemProducts,
      uiStatus: ui.status,
      uiSchemaVersion: storedUi ? storedUi.schemaVersion : null,
      dedupeKey: input.dedupeKey,
      contentHash: input.contentHash,
      publishedAt: input.publishedAt ? Timestamp.fromDate(input.publishedAt) : null,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      origin: 'mcp',
      unread: true,
    })
    tx.delete(db.doc(`trash/${id}`))
    return existing ? 'updated' : 'created'
  })
  return { id, status }
}

export async function markItemRead(id: string): Promise<boolean> {
  const db = getFirestore()
  const ref = db.doc(`items/${id}`)
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    if (!snap.exists) return false
    if (snap.get('unread') === true) tx.update(ref, { unread: false })
    return true
  })
}
