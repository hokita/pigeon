import { describe, it, expect, vi, beforeEach } from 'vitest'
import express from 'express'
import request from 'supertest'

const readImage = vi.fn()
vi.mock('../images/store.js', () => ({
  readImage: (...a: unknown[]) => readImage(...a),
}))

import { createImagesRouter } from './images.js'

const app = () => express().use('/images', createImagesRouter())
const HASH = 'b'.repeat(64)
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([4, 0, 0, 0]), Buffer.from('WEBP')])

describe('images router', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    readImage.mockResolvedValue({ data: WEBP, contentType: 'image/webp' })
  })

  it('serves a stored image with immutable caching and locked-down headers', async () => {
    const res = await request(app()).get(`/images/${HASH}.webp`).buffer(true)
    expect(res.status).toBe(200)
    expect(readImage).toHaveBeenCalledWith(HASH)
    expect(Buffer.compare(res.body as Buffer, WEBP)).toBe(0)
    expect(res.headers['content-type']).toBe('image/webp')
    expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable')
    expect(res.headers['etag']).toBe(`"${HASH}"`)
    expect(res.headers['x-content-type-options']).toBe('nosniff')
    expect(res.headers['content-security-policy']).toBe("default-src 'none'; sandbox")
    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin')
  })

  it('answers 404 when the extension does not match the stored type', async () => {
    const res = await request(app()).get(`/images/${HASH}.png`)
    expect(res.status).toBe(404)
    expect(res.headers['cache-control']).toBe('public, max-age=60')
  })

  it.each([`${'B'.repeat(64)}.webp`, 'x.webp', `${HASH}.svg`, `${HASH}.webp.png`])(
    'answers 404 for %s without reading Firestore',
    async (file) => {
      const res = await request(app()).get(`/images/${file}`)
      expect(res.status).toBe(404)
      expect(res.headers['cache-control']).toBe('public, max-age=60')
      expect(readImage).not.toHaveBeenCalled()
    }
  )

  it('answers 404 for an unknown image', async () => {
    readImage.mockResolvedValue(null)
    const res = await request(app()).get(`/images/${HASH}.webp`)
    expect(res.status).toBe(404)
  })

  it('answers 500 without details when Firestore fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    readImage.mockRejectedValue(new Error('boom'))
    const res = await request(app()).get(`/images/${HASH}.webp`)
    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Internal error' })
  })
})
