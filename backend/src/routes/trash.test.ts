import { describe, it, expect, vi, beforeEach } from 'vitest'
import express, { type RequestHandler } from 'express'
import request from 'supertest'

const listTrash = vi.fn()
const restoreItem = vi.fn()
vi.mock('../items/trash.js', () => ({
  listTrash: (...a: unknown[]) => listTrash(...a),
  restoreItem: (...a: unknown[]) => restoreItem(...a),
}))

import { createTrashRouter } from './trash.js'

const allow: RequestHandler = (_req, _res, next) => next()
const reject: RequestHandler = (_req, res) => {
  res.status(401).json({ error: 'Unauthorized' })
}
const app = (userAuth = allow) => express().use('/api/trash', createTrashRouter({ userAuth }))
const ID = 'i_0123456789abcdef0123'
const TRASHED = {
  id: ID,
  type: 'news',
  title: 'T',
  trashedAt: '2026-11-20T03:00:00.000Z',
  trashedBy: 'muse',
}

describe('trash router', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    listTrash.mockResolvedValue([TRASHED])
    restoreItem.mockResolvedValue(true)
  })

  it('GET / lists the trash', async () => {
    const res = await request(app()).get('/api/trash')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ items: [TRASHED] })
  })

  it('POST /:id/restore restores the item', async () => {
    const res = await request(app()).post(`/api/trash/${ID}/restore`)
    expect(res.status).toBe(204)
    expect(restoreItem).toHaveBeenCalledWith(ID)
  })

  it('POST /:id/restore is 404 when the item is not in the trash', async () => {
    restoreItem.mockResolvedValue(false)
    const res = await request(app()).post(`/api/trash/${ID}/restore`)
    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: 'Not found' })
  })

  it('POST with a malformed id is 404 without a call', async () => {
    expect((await request(app()).post('/api/trash/bad-id/restore')).status).toBe(404)
    expect(restoreItem).not.toHaveBeenCalled()
  })

  it('GET /:id/restore does not restore', async () => {
    await request(app()).get(`/api/trash/${ID}/restore`)
    expect(restoreItem).not.toHaveBeenCalled()
  })

  it('a failure is 500 Internal error', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    listTrash.mockRejectedValue(new Error('boom'))
    const res = await request(app()).get('/api/trash')
    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Internal error' })
    error.mockRestore()
  })

  it('requires userAuth', async () => {
    const a = app(reject)
    expect((await request(a).get('/api/trash')).status).toBe(401)
    expect((await request(a).post(`/api/trash/${ID}/restore`)).status).toBe(401)
    expect(listTrash).not.toHaveBeenCalled()
    expect(restoreItem).not.toHaveBeenCalled()
  })
})
