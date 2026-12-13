import { describe, it, expect } from 'vitest'
import { createHash } from 'node:crypto'
import { getFirestore } from 'firebase-admin/firestore'
import { UPLOAD_TTL_MS, consumeUploadToken, createUploadToken, storeImage } from './uploads.js'

const NOW = new Date('2026-12-13T00:00:00Z')
const later = (ms: number) => new Date(NOW.getTime() + ms)
const uploads = () => getFirestore().collection('imageUploads')
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])

describe('upload tokens', () => {
  it('consume once to their content type', async () => {
    const { token, expiresAt } = await createUploadToken('image/webp', NOW)
    expect(expiresAt).toEqual(later(UPLOAD_TTL_MS))
    expect(await consumeUploadToken(token, later(1000))).toBe('image/webp')
    expect(await consumeUploadToken(token, later(2000))).toBeNull()
  })

  it('stop working after they expire', async () => {
    const { token } = await createUploadToken('image/png', NOW)
    expect(await consumeUploadToken(token, later(UPLOAD_TTL_MS + 1))).toBeNull()
  })

  it('store only a hash of the token', async () => {
    const { token } = await createUploadToken('image/png', NOW)
    const ids = (await uploads().get()).docs.map((d) => d.id)
    expect(ids).toEqual([createHash('sha256').update(token).digest('hex')])
    expect(ids).not.toContain(token)
  })

  it('delete expired tokens when a new one is created', async () => {
    const { token: old } = await createUploadToken('image/png', NOW)
    await createUploadToken('image/png', later(UPLOAD_TTL_MS + 1))
    expect((await uploads().get()).size).toBe(1)
    expect(await consumeUploadToken(old, later(1))).toBeNull()
  })

  it('reject an unknown token', async () => {
    expect(await consumeUploadToken('not-a-token', NOW)).toBeNull()
  })
})

describe('storeImage', () => {
  it('stores an image once and returns its URL', async () => {
    const first = await storeImage(PNG, 'image/png', 'https://pigeon.example.com')
    const sha256 = createHash('sha256').update(PNG).digest('hex')
    expect(first).toEqual({
      ok: true,
      result: {
        url: `https://pigeon.example.com/images/${sha256}.png`,
        sha256,
        contentType: 'image/png',
        bytes: PNG.length,
        status: 'created',
      },
    })
    const second = await storeImage(PNG, 'image/png', 'https://pigeon.example.com')
    expect(second.ok && second.result.status).toBe('unchanged')
  })

  it('stores nothing for a rejected image', async () => {
    const res = await storeImage(PNG, 'image/webp', 'https://pigeon.example.com')
    expect(res.ok).toBe(false)
    expect((await getFirestore().collection('images').get()).size).toBe(0)
  })
})
