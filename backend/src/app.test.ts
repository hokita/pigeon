import { describe, it, expect, vi, beforeEach } from 'vitest'
import request from 'supertest'

vi.mock('./items/store.js', async (orig) => ({
  ...(await orig<typeof import('./items/store.js')>()),
  saveFeedItem: vi.fn(),
}))
vi.mock('./items/read.js', async (orig) => ({
  ...(await orig<typeof import('./items/read.js')>()),
  listItems: vi.fn(),
  listTypes: vi.fn(),
  getItem: vi.fn(),
}))
vi.mock('./items/trash.js', () => ({
  trashItem: vi.fn(),
  restoreItem: vi.fn(),
  listTrash: vi.fn(),
  findDeleteMatches: vi.fn(),
}))
vi.mock('./images/store.js', () => ({
  readImage: vi.fn(),
  saveImage: vi.fn(),
}))
vi.mock('./images/uploads.js', async (orig) => ({
  ...(await orig<typeof import('./images/uploads.js')>()),
  consumeUploadToken: vi.fn(),
  createUploadToken: vi.fn(),
}))
vi.mock('firebase-admin/auth', () => ({
  getAuth: () => ({ verifyIdToken: vi.fn().mockRejectedValue(new Error('no')) }),
}))

import { createApp } from './app.js'
import { listItems, listTypes } from './items/read.js'
import { listTrash, restoreItem, trashItem } from './items/trash.js'
import { readImage, saveImage } from './images/store.js'
import { consumeUploadToken } from './images/uploads.js'

const TOKEN = 't'.repeat(64)
const app = () => createApp({ mcpToken: TOKEN, frontendUrl: 'http://localhost:5190' })
const initialize = {
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 't', version: '0' },
  },
}

describe('app', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  it('GET /health returns ok', async () => {
    const res = await request(app()).get('/health')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ ok: true })
  })

  it('/mcp without a token is 401', async () => {
    const res = await request(app()).post('/mcp').send(initialize)
    expect(res.status).toBe(401)
    expect(res.body).toEqual({ error: 'Invalid token' })
  })

  it('/mcp delete_feed_item without a token is 401 and deletes nothing', async () => {
    const res = await request(app())
      .post('/mcp')
      .set('Accept', 'application/json, text/event-stream')
      .send({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'delete_feed_item', arguments: { title: 'X' } },
      })
    expect(res.status).toBe(401)
    expect(trashItem).not.toHaveBeenCalled()
  })

  it('/mcp with a wrong token is 401', async () => {
    const res = await request(app())
      .post('/mcp')
      .set('Authorization', `Bearer ${'x'.repeat(64)}`)
      .send(initialize)
    expect(res.status).toBe(401)
  })

  it('/mcp with MCP token unset is 401 even with a token-shaped header', async () => {
    const res = await request(createApp({ frontendUrl: 'http://localhost:5190' }))
      .post('/mcp')
      .set('Authorization', `Bearer ${TOKEN}`)
      .send(initialize)
    expect(res.status).toBe(401)
  })

  it('/mcp rejects a big unauthenticated body without parsing it', async () => {
    const res = await request(app())
      .post('/mcp')
      .set('Content-Type', 'application/json')
      .send('{' + 'x'.repeat(600_000))
    expect(res.status).toBe(401)
  })

  it('/mcp body over 512 KB is 413', async () => {
    const res = await request(app())
      .post('/mcp')
      .set('Authorization', `Bearer ${TOKEN}`)
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ ...initialize, pad: 'x'.repeat(530_000) }))
    expect(res.status).toBe(413)
  })

  it('/mcp with the token reaches the SDK', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await request(app())
      .post('/mcp')
      .set('Authorization', `Bearer ${TOKEN}`)
      .set('Accept', 'application/json')
      .send(initialize)
    expect(res.status).toBe(406)
    errSpy.mockRestore()
  })

  it('GET /images serves an image without any sign-in', async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    vi.mocked(readImage).mockResolvedValue({ data: png, contentType: 'image/png' })
    const res = await request(app()).get(`/images/${'c'.repeat(64)}.png`)
    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toBe('image/png')
  })

  it('PUT /uploads needs no MCP token and stores under IMAGE_BASE_URL', async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0])
    vi.mocked(consumeUploadToken).mockResolvedValue('image/png')
    vi.mocked(saveImage).mockResolvedValue('created')
    const res = await request(
      createApp({
        mcpToken: TOKEN,
        frontendUrl: 'http://localhost:5190',
        imageBaseUrl: 'https://images.example.com',
      })
    )
      .put('/uploads/abc')
      .set('Content-Type', 'image/png')
      .send(png)
    expect(res.status).toBe(200)
    expect(res.body.url).toMatch(/^https:\/\/images\.example\.com\/images\/[0-9a-f]{64}\.png$/)
  })

  it('PUT /uploads with an unknown link is 404, not 401', async () => {
    vi.mocked(consumeUploadToken).mockResolvedValue(null)
    const res = await request(app()).put('/uploads/abc').send(Buffer.from('x'))
    expect(res.status).toBe(404)
  })

  it('image URLs default to FRONTEND_URL', async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0])
    vi.mocked(consumeUploadToken).mockResolvedValue('image/png')
    vi.mocked(saveImage).mockResolvedValue('created')
    const res = await request(app()).put('/uploads/abc').set('Content-Type', 'image/png').send(png)
    expect(res.body.url).toMatch(/^http:\/\/localhost:5190\/images\//)
  })

  it('/api/items without sign-in is 401', async () => {
    expect((await request(app()).get('/api/items')).status).toBe(401)
    expect((await request(app()).get('/api/types')).status).toBe(401)
    expect(listItems).not.toHaveBeenCalled()
    expect(listTypes).not.toHaveBeenCalled()
  })

  it('delete, trash list and restore need sign-in', async () => {
    const id = 'i_0123456789abcdef0123'
    expect((await request(app()).delete(`/api/items/${id}`)).status).toBe(401)
    expect((await request(app()).get('/api/trash')).status).toBe(401)
    expect((await request(app()).post(`/api/trash/${id}/restore`)).status).toBe(401)
    expect(
      (await request(app()).get('/api/trash').set('Authorization', `Bearer ${TOKEN}`)).status
    ).toBe(401)
    expect(trashItem).not.toHaveBeenCalled()
    expect(listTrash).not.toHaveBeenCalled()
    expect(restoreItem).not.toHaveBeenCalled()
  })

  it('/api/items rejects the MCP token', async () => {
    const res = await request(app()).get('/api/items').set('Authorization', `Bearer ${TOKEN}`)
    expect(res.status).toBe(401)
  })

  it('CORS allows only FRONTEND_URL', async () => {
    const evil = await request(app()).get('/health').set('Origin', 'http://evil.example')
    expect(evil.headers['access-control-allow-origin']).not.toBe('http://evil.example')
    const good = await request(app()).get('/health').set('Origin', 'http://localhost:5190')
    expect(good.headers['access-control-allow-origin']).toBe('http://localhost:5190')
  })

  it('CORS preflight allows POST to mark an item read', async () => {
    const res = await request(app())
      .options('/api/items/i_0123456789abcdef0123/read')
      .set('Origin', 'http://localhost:5190')
      .set('Access-Control-Request-Method', 'POST')
    expect(res.status).toBe(204)
    expect(res.headers['access-control-allow-methods']).toContain('POST')
  })

  it('CORS preflight allows DELETE on an item', async () => {
    const res = await request(app())
      .options('/api/items/i_0123456789abcdef0123')
      .set('Origin', 'http://localhost:5190')
      .set('Access-Control-Request-Method', 'DELETE')
    expect(res.status).toBe(204)
    expect(res.headers['access-control-allow-methods']).toContain('DELETE')
  })
})
