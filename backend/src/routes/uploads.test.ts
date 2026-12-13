import { describe, it, expect, vi, beforeEach } from 'vitest'
import express from 'express'
import request from 'supertest'

const consumeUploadToken = vi.fn()
const saveImage = vi.fn()
vi.mock('../images/uploads.js', async (orig) => ({
  ...(await orig<typeof import('../images/uploads.js')>()),
  consumeUploadToken: (...a: unknown[]) => consumeUploadToken(...a),
}))
vi.mock('../images/store.js', () => ({
  saveImage: (...a: unknown[]) => saveImage(...a),
}))

import { createUploadsRouter } from './uploads.js'
import { MAX_IMAGE_BYTES } from '../images/check.js'
import { createHash } from 'node:crypto'

const BASE = 'https://pigeon.example.com'
const app = () => express().use('/uploads', createUploadsRouter({ imageBaseUrl: BASE }))
const TOKEN = 'tok_' + 'x'.repeat(39)
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([4, 0, 0, 0]), Buffer.from('WEBP')])
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')
const TOO_LARGE = { error: 'Image too large: the limit is 800 KB (800000 bytes)' }

const put = (body: Buffer, type = 'image/webp') =>
  request(app()).put(`/uploads/${TOKEN}`).set('Content-Type', type).send(body)

describe('uploads router', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    consumeUploadToken.mockResolvedValue('image/webp')
    saveImage.mockResolvedValue('created')
  })

  it('stores the image and returns its URL', async () => {
    const res = await put(WEBP)
    const sha256 = createHash('sha256').update(WEBP).digest('hex')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      url: `${BASE}/images/${sha256}.webp`,
      sha256,
      contentType: 'image/webp',
      bytes: WEBP.length,
      status: 'created',
    })
    expect(consumeUploadToken).toHaveBeenCalledWith(TOKEN)
    expect(saveImage).toHaveBeenCalledOnce()
  })

  it('answers 404 for an invalid, used or expired link', async () => {
    consumeUploadToken.mockResolvedValue(null)
    const res = await put(WEBP)
    expect(res.status).toBe(404)
    expect(res.body).toEqual({
      error: 'Upload link is invalid, used or expired; call create_image_upload again',
    })
    expect(saveImage).not.toHaveBeenCalled()
  })

  it('rejects SVG with 415 and spends the link', async () => {
    const res = await put(SVG, 'image/svg+xml')
    expect(res.status).toBe(415)
    expect(res.body).toEqual({ error: 'Unsupported image type: send PNG, JPEG or WebP' })
    expect(consumeUploadToken).toHaveBeenCalledOnce()
    expect(saveImage).not.toHaveBeenCalled()
  })

  it('rejects bytes that do not match the link type with 415', async () => {
    const res = await put(PNG, 'image/png')
    expect(res.status).toBe(415)
    expect(res.body).toEqual({ error: 'Image type does not match contentType (got image/png)' })
    expect(consumeUploadToken).toHaveBeenCalledOnce()
  })

  it('rejects an empty body with 400', async () => {
    const res = await request(app()).put(`/uploads/${TOKEN}`)
    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'Image is empty' })
    expect(consumeUploadToken).toHaveBeenCalledOnce()
  })

  it('rejects a body one byte over the limit with 413 and the limit in the message', async () => {
    const res = await put(Buffer.concat([WEBP, Buffer.alloc(MAX_IMAGE_BYTES + 1 - WEBP.length)]))
    expect(res.status).toBe(413)
    expect(res.body).toEqual(TOO_LARGE)
    expect(consumeUploadToken).toHaveBeenCalledOnce()
    expect(saveImage).not.toHaveBeenCalled()
  })

  it('answers a 1.4 MB body with the same 413 JSON and spends the link', async () => {
    const res = await put(Buffer.concat([WEBP, Buffer.alloc(1_400_000 - WEBP.length)]))
    expect(res.status).toBe(413)
    expect(res.body).toEqual(TOO_LARGE)
    expect(consumeUploadToken).toHaveBeenCalledWith(TOKEN)
    expect(saveImage).not.toHaveBeenCalled()
  })

  it('answers 500 without details when saving fails, and never logs the token', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined)
    saveImage.mockRejectedValue(new Error('boom'))
    const res = await put(WEBP)
    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Internal error' })
    const logged = JSON.stringify([...error.mock.calls, ...log.mock.calls])
    expect(logged).not.toContain(TOKEN)
  })
})
