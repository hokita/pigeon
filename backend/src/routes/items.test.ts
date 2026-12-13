import { describe, it, expect, vi, beforeEach } from 'vitest'
import express, { type RequestHandler } from 'express'
import request from 'supertest'

const listItems = vi.fn()
const listTypes = vi.fn()
const getItem = vi.fn()
vi.mock('../items/read.js', async (orig) => ({
  ...(await orig<typeof import('../items/read.js')>()),
  listItems: (...a: unknown[]) => listItems(...a),
  listTypes: (...a: unknown[]) => listTypes(...a),
  getItem: (...a: unknown[]) => getItem(...a),
}))
const markItemRead = vi.fn()
vi.mock('../items/store.js', () => ({
  markItemRead: (...a: unknown[]) => markItemRead(...a),
}))

const trashItem = vi.fn()
vi.mock('../items/trash.js', () => ({
  trashItem: (...a: unknown[]) => trashItem(...a),
}))

import { createItemsRouter, createTypesRouter } from './items.js'
import { encodeCursor } from '../items/read.js'

const allow: RequestHandler = (_req, _res, next) => next()
const reject: RequestHandler = (_req, res) => {
  res.status(401).json({ error: 'Unauthorized' })
}

function app(userAuth = allow) {
  return express()
    .use('/api/items', createItemsRouter({ userAuth }))
    .use('/api/types', createTypesRouter({ userAuth }))
}

const ID = 'i_0123456789abcdef0123'

describe('items router', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    listItems.mockResolvedValue({ items: [], nextCursor: null })
    listTypes.mockResolvedValue([
      { type: 'news', count: 1, lastItemAt: '2026-11-15T00:00:00.000Z' },
    ])
    markItemRead.mockResolvedValue(true)
    trashItem.mockResolvedValue(true)
  })

  it('DELETE /:id moves the item to trash as the owner', async () => {
    const res = await request(app()).delete(`/api/items/${ID}`)
    expect(res.status).toBe(204)
    expect(res.text).toBe('')
    expect(trashItem).toHaveBeenCalledWith(ID, 'owner')
  })

  it('DELETE /:id is 404 for an unknown item', async () => {
    trashItem.mockResolvedValue(false)
    const res = await request(app()).delete(`/api/items/${ID}`)
    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: 'Not found' })
  })

  it('DELETE with a malformed id is 404 without a call', async () => {
    expect((await request(app()).delete('/api/items/bad-id')).status).toBe(404)
    expect(trashItem).not.toHaveBeenCalled()
  })

  it('POST /:id/read marks the item read', async () => {
    const res = await request(app()).post(`/api/items/${ID}/read`)
    expect(res.status).toBe(204)
    expect(markItemRead).toHaveBeenCalledWith(ID)
  })

  it('POST /:id/read is 404 for an unknown item', async () => {
    markItemRead.mockResolvedValue(false)
    const res = await request(app()).post(`/api/items/${ID}/read`)
    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: 'Not found' })
  })

  it('POST /:id/read with an invalid id is 404 without a write', async () => {
    expect((await request(app()).post('/api/items/bad-id/read')).status).toBe(404)
    expect(markItemRead).not.toHaveBeenCalled()
  })

  it('GET /:id/read is not a way to mark an item read', async () => {
    await request(app()).get(`/api/items/${ID}/read`)
    expect(markItemRead).not.toHaveBeenCalled()
  })

  it('GET / passes type, limit and cursor', async () => {
    const cursor = encodeCursor({ createdAt: '2026-11-15T00:00:00.000Z', id: ID })
    const res = await request(app()).get(`/api/items?type=news&limit=5&cursor=${cursor}`)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ items: [], nextCursor: null })
    expect(listItems).toHaveBeenCalledWith({ type: 'news', limit: 5, cursor })
  })

  it('limit defaults to 20', async () => {
    await request(app()).get('/api/items')
    expect(listItems).toHaveBeenCalledWith({ limit: 20 })
  })

  it('GET /?type=video passes type video', async () => {
    await request(app()).get('/api/items?type=video')
    expect(listItems).toHaveBeenCalledWith({ type: 'video', limit: 20 })
  })

  it('GET /?unread=1 passes unread true with the type', async () => {
    await request(app()).get('/api/items?unread=1&type=news')
    expect(listItems).toHaveBeenCalledWith({ type: 'news', unread: true, limit: 20 })
  })

  it('GET /?q= passes folded terms with type and unread', async () => {
    await request(app()).get('/api/items?q=Lumen%207&type=news&unread=1')
    expect(listItems).toHaveBeenCalledWith({
      type: 'news',
      unread: true,
      terms: ['lumen', '7'],
      limit: 20,
    })
  })

  it('GET / without q passes no terms', async () => {
    await request(app()).get('/api/items')
    expect(listItems.mock.calls[0][0]).not.toHaveProperty('terms')
  })

  it.each(['q=', 'q=%20%20', `q=${'x'.repeat(101)}`, 'q=a%20b%20c%20d%20e%20f', 'q=a&q=b'])(
    'GET /?%s is 400 Invalid q',
    async (query) => {
      const res = await request(app()).get(`/api/items?${query}`)
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'Invalid q' })
      expect(listItems).not.toHaveBeenCalled()
    }
  )

  it('a failed search is 500 and the query text is not logged', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    listItems.mockRejectedValue(new Error('boom'))
    const res = await request(app()).get('/api/items?q=SecretWord')
    expect(res.status).toBe(500)
    expect(JSON.stringify(error.mock.calls)).not.toContain('SecretWord')
    expect(JSON.stringify(error.mock.calls).toLowerCase()).not.toContain('secretword')
    error.mockRestore()
  })

  it.each([
    'unread=0',
    'unread=true',
    'unread=',
    'unread=1&unread=1',
    'type=Bad%20Type',
    'limit=0',
    'limit=51',
    'limit=abc',
    'cursor=garbage',
    'type=a&type=b',
  ])('GET /?%s is 400', async (query) => {
    const res = await request(app()).get(`/api/items?${query}`)
    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: expect.any(String) })
    expect(listItems).not.toHaveBeenCalled()
  })

  it('GET /api/types returns listTypes()', async () => {
    const res = await request(app()).get('/api/types')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      types: [{ type: 'news', count: 1, lastItemAt: '2026-11-15T00:00:00.000Z' }],
    })
  })

  it('GET /:id returns the item', async () => {
    getItem.mockResolvedValue({ item: { id: ID }, priceHistories: {} })
    const res = await request(app()).get(`/api/items/${ID}`)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ item: { id: ID }, priceHistories: {} })
    expect(getItem).toHaveBeenCalledWith(ID)
  })

  it('GET /:id is 404 when missing', async () => {
    getItem.mockResolvedValue(null)
    const res = await request(app()).get(`/api/items/${ID}`)
    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: 'Not found' })
  })

  it('GET /:id with an invalid id is 404 without a read', async () => {
    const res = await request(app()).get('/api/items/bad-id')
    expect(res.status).toBe(404)
    expect(getItem).not.toHaveBeenCalled()
  })

  it('requires userAuth', async () => {
    const a = app(reject)
    expect((await request(a).get('/api/items')).status).toBe(401)
    expect((await request(a).get(`/api/items/${ID}`)).status).toBe(401)
    expect((await request(a).get('/api/types')).status).toBe(401)
    expect((await request(a).post(`/api/items/${ID}/read`)).status).toBe(401)
    expect((await request(a).delete(`/api/items/${ID}`)).status).toBe(401)
    expect(markItemRead).not.toHaveBeenCalled()
    expect(trashItem).not.toHaveBeenCalled()
    expect(listItems).not.toHaveBeenCalled()
    expect(getItem).not.toHaveBeenCalled()
    expect(listTypes).not.toHaveBeenCalled()
  })

  it('read failure is 500 Internal error, logging the error but not request headers', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    listItems.mockRejectedValue(new Error('boom'))
    const res = await request(app())
      .get('/api/items')
      .set('Authorization', 'Bearer secret-id-token')
    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Internal error' })
    expect(error).toHaveBeenCalled()
    expect(JSON.stringify(error.mock.calls)).not.toContain('secret-id-token')
    error.mockRestore()
  })
})
