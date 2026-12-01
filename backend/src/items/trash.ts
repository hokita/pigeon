import { getFirestore, Timestamp, type DocumentData } from 'firebase-admin/firestore'
import { prepareProducts, prepareTypeCount, productInputFromStored } from './effects.js'

export type TrashedBy = 'owner' | 'muse'

export type TrashItem = {
  id: string
  type: string
  title: string
  trashedAt: string
  trashedBy: TrashedBy
}

const TRASH_LIST_LIMIT = 100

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
  const snap = await getFirestore()
    .collection('trash')
    .orderBy('trashedAt', 'desc')
    .limit(TRASH_LIST_LIMIT)
    .get()
  return snap.docs.map((d) => ({
    id: d.id,
    type: d.get('type'),
    title: d.get('title'),
    trashedAt: (d.get('trashedAt') as Timestamp).toDate().toISOString(),
    trashedBy: d.get('trashedBy'),
  }))
}
