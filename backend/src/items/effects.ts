import {
  getFirestore,
  Timestamp,
  type DocumentData,
  type Transaction,
} from 'firebase-admin/firestore'
import type { FeedProductInput } from './input.js'

export type Observation = {
  itemId: string
  price: number
  observedAt: Timestamp
  createdAt: Timestamp
  sourceUrl: string
}

function productFields(p: FeedProductInput): DocumentData {
  return {
    identity: p.productKey ? 'key' : 'url',
    ...(p.productKey && { productKey: p.productKey }),
    canonicalUrl: p.canonicalUrl,
    name: p.name,
    ...(p.retailer && { retailer: p.retailer }),
    ...(p.imageUrl && { imageUrl: p.imageUrl }),
  }
}

export function productInputFromStored(p: DocumentData): FeedProductInput {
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
    observedAt: (p.observedAt as Timestamp).toDate(),
  }
}

export async function prepareProducts(
  tx: Transaction,
  itemId: string,
  oldProductIds: string[],
  next: FeedProductInput[],
  now: Timestamp
): Promise<{ othersFor(productId: string): Observation[]; commit(): void }> {
  const db = getFirestore()
  const nextById = new Map(next.map((p) => [p.productId, p]))
  const touched = [...new Set([...oldProductIds, ...nextById.keys()])]
  const productSnaps = await Promise.all(touched.map((pid) => tx.get(db.doc(`products/${pid}`))))
  const obsSnaps = await Promise.all(
    touched.map((pid) => tx.get(db.collection(`products/${pid}/observations`)))
  )
  const others = new Map(
    touched.map((pid, i) => [
      pid,
      obsSnaps[i].docs.map((d) => d.data() as Observation).filter((o) => o.itemId !== itemId),
    ])
  )

  function commit() {
    touched.forEach((pid, i) => {
      const productRef = db.doc(`products/${pid}`)
      const obsRef = db.doc(`products/${pid}/observations/${itemId}`)
      const p = nextById.get(pid)
      if (!p) tx.delete(obsRef)
      const mine: Observation | undefined = p && {
        itemId,
        price: p.price,
        observedAt: Timestamp.fromDate(p.observedAt),
        sourceUrl: p.url,
        createdAt:
          (obsSnaps[i].docs.find((d) => d.id === itemId)?.get('createdAt') as
            Timestamp | undefined) ?? now,
      }
      const theirs = others.get(pid) ?? []
      const all = mine ? [...theirs, mine] : theirs
      if (all.length === 0) {
        tx.delete(productRef)
        return
      }
      const byTime = [...all].sort((a, b) => a.observedAt.toMillis() - b.observedAt.toMillis())
      const last = byTime[byTime.length - 1]
      tx.set(productRef, {
        ...(p ? productFields(p) : productSnaps[i].data()),
        lastPrice: last.price,
        lastObservedAt: last.observedAt,
        firstObservedAt: byTime[0].observedAt,
      })
      if (mine) tx.set(obsRef, mine)
    })
  }

  return { othersFor: (pid) => others.get(pid) ?? [], commit }
}

export async function prepareTypeCount(
  tx: Transaction,
  change: { remove?: string; add?: string; lastItemAt?: Timestamp }
): Promise<{ commit(): void }> {
  const db = getFirestore()
  const typeIds = [...new Set([change.remove, change.add].filter((t): t is string => !!t))]
  const snaps = new Map(
    await Promise.all(typeIds.map(async (t) => [t, await tx.get(db.doc(`types/${t}`))] as const))
  )
  const count = (t: string) => (snaps.get(t)?.get('count') as number | undefined) ?? 0

  function commit() {
    const { remove, add, lastItemAt } = change
    if (remove && remove !== add) {
      const left = count(remove) - 1
      if (left <= 0) tx.delete(db.doc(`types/${remove}`))
      else tx.update(db.doc(`types/${remove}`), { count: left })
    }
    if (!add) return
    const existing = snaps.get(add)?.get('lastItemAt') as Timestamp | undefined
    const latest =
      existing && (!lastItemAt || existing.toMillis() > lastItemAt.toMillis())
        ? existing
        : lastItemAt
    tx.set(db.doc(`types/${add}`), {
      type: add,
      count: count(add) + (remove === add ? 0 : 1),
      lastItemAt: latest ?? Timestamp.now(),
    })
  }

  return { commit }
}
