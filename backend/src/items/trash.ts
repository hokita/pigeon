import {
  getFirestore,
  Timestamp,
  type DocumentData,
  type DocumentSnapshot,
} from 'firebase-admin/firestore'
import { prepareProducts, prepareTypeCount, productInputFromStored } from './effects.js'
import { normalizeTitle, tokyoDay } from './input.js'
import { itemIdFor } from './store.js'

export type TrashedBy = 'owner' | 'muse'

export type TrashItem = {
  id: string
  type: string
  title: string
  trashedAt: string
  trashedBy: TrashedBy
}

const storedProductIds = (d: DocumentData): string[] =>
  (d.products ?? []).map((p: { productId: string }) => p.productId)

export async function trashItem(id: string, by: TrashedBy, now = new Date()): Promise<boolean> {
  const db = getFirestore()
  const itemRef = db.doc(`items/${id}`)
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(itemRef)
    const item = snap.data()
    if (!item) return false
    const at = Timestamp.fromDate(now)
    const products = await prepareProducts(tx, id, storedProductIds(item), [], at)
    const types = await prepareTypeCount(tx, { remove: item.type })
    products.commit()
    types.commit()
    tx.delete(itemRef)
    tx.set(db.doc(`trash/${id}`), { ...item, trashedAt: at, trashedBy: by })
    return true
  })
}

export async function restoreItem(id: string): Promise<boolean> {
  const db = getFirestore()
  const itemRef = db.doc(`items/${id}`)
  const trashRef = db.doc(`trash/${id}`)
  return db.runTransaction(async (tx) => {
    const [trashSnap, itemSnap] = await Promise.all([tx.get(trashRef), tx.get(itemRef)])
    const trashed = trashSnap.data()
    if (!trashed || itemSnap.exists) return false
    const item: DocumentData = { ...trashed }
    delete item.trashedAt
    delete item.trashedBy
    const products = await prepareProducts(
      tx,
      id,
      [],
      (item.products ?? []).map(productInputFromStored),
      Timestamp.now()
    )
    const types = await prepareTypeCount(tx, {
      add: item.type,
      lastItemAt: item.updatedAt as Timestamp,
    })
    products.commit()
    types.commit()
    tx.set(itemRef, item)
    tx.delete(trashRef)
    return true
  })
}

export async function listTrash(): Promise<TrashItem[]> {
  const snap = await getFirestore().collection('trash').orderBy('trashedAt', 'desc').get()
  return snap.docs.map((d) => ({
    id: d.id,
    type: d.get('type'),
    title: d.get('title'),
    trashedAt: (d.get('trashedAt') as Timestamp).toDate().toISOString(),
    trashedBy: d.get('trashedBy'),
  }))
}

export type DeleteTarget = { dedupeKey: string } | { title: string; type?: string; day?: string }

export type DeleteMatch = {
  id: string
  title: string
  type: string
  day: string
  dedupeKey: string
}

const DAY_SUFFIX = /^\d{4}-\d{2}-\d{2}$/

function matchOf(d: DocumentSnapshot): DeleteMatch {
  const when = (d.get('publishedAt') ?? d.get('createdAt')) as Timestamp
  return {
    id: d.id,
    title: d.get('title'),
    type: d.get('type'),
    day: tokyoDay(when.toDate()),
    dedupeKey: d.get('dedupeKey'),
  }
}

export async function findDeleteMatches(target: DeleteTarget): Promise<DeleteMatch[]> {
  const db = getFirestore()
  const items = db.collection('items')
  if ('dedupeKey' in target) {
    const snap = await items.doc(itemIdFor(target.dedupeKey)).get()
    return snap.exists ? [matchOf(snap)] : []
  }
  const types = target.type
    ? [target.type]
    : (await db.collection('types').get()).docs.map((d) => d.id)
  const normalized = normalizeTitle(target.title)
  const byKey = await Promise.all(
    types.map(async (type) => {
      const prefix = `${type}:${normalized}:`
      const snap = await items
        .where('dedupeKey', '>=', prefix)
        .where('dedupeKey', '<', `${prefix}\uf8ff`)
        .get()
      return snap.docs.filter(
        (d) =>
          DAY_SUFFIX.test(String(d.get('dedupeKey')).slice(prefix.length)) &&
          normalizeTitle(String(d.get('title'))) === normalized
      )
    })
  )
  const [byTitle, byTitleKey] = await Promise.all([
    items.where('title', '==', target.title.trim()).get(),
    items.where('titleKey', '==', normalized).get(),
  ])
  const found = new Map<string, DeleteMatch>()
  for (const d of [...byKey.flat(), ...byTitle.docs, ...byTitleKey.docs])
    found.set(d.id, matchOf(d))
  return [...found.values()].filter(
    (m) => (!target.type || m.type === target.type) && (!target.day || m.day === target.day)
  )
}
