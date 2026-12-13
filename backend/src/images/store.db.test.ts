import { describe, it, expect } from 'vitest'
import { getFirestore } from 'firebase-admin/firestore'
import { checkImage } from './check.js'
import { readImage, saveImage } from './store.js'

const WEBP = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([4, 0, 0, 0]),
  Buffer.from('WEBP'),
  Buffer.from('VP8 '),
])

function checked() {
  const result = checkImage(WEBP, 'image/webp')
  if (!result.ok) throw new Error(result.error.message)
  return result.image
}

describe('saveImage', () => {
  it('creates the image once and reports unchanged afterwards', async () => {
    const image = checked()
    expect(await saveImage(image, new Date('2026-12-13T00:00:00Z'))).toBe('created')
    expect(await saveImage(image, new Date('2026-12-14T00:00:00Z'))).toBe('unchanged')
    const doc = await getFirestore().collection('images').doc(image.sha256).get()
    expect(doc.get('createdAt').toDate().toISOString()).toBe('2026-12-13T00:00:00.000Z')
    expect(doc.get('contentType')).toBe('image/webp')
    expect(doc.get('bytes')).toBe(WEBP.length)
  })
})

describe('readImage', () => {
  it('returns the stored bytes and type', async () => {
    const image = checked()
    await saveImage(image)
    const stored = await readImage(image.sha256)
    expect(stored?.contentType).toBe('image/webp')
    expect(stored?.data.equals(WEBP)).toBe(true)
  })

  it('returns null for an unknown hash', async () => {
    expect(await readImage('f'.repeat(64))).toBeNull()
  })
})
