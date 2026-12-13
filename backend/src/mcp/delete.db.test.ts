import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest'
import express from 'express'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { getFirestore } from 'firebase-admin/firestore'
import { createRateLimiter } from '../middleware/rateLimit.js'
import { createMcpRequestHandler } from './server.js'
import { parseFeedItemInput } from '../items/input.js'
import { saveFeedItem } from '../items/store.js'
import { loadFixture } from '../testing/fixtures.js'

let server: Server
let url: URL
const clients: Client[] = []

beforeAll(async () => {
  const app = express()
    .use(express.json({ limit: '512kb' }))
    .all(
      '/mcp',
      createMcpRequestHandler({
        limiter: createRateLimiter({ limit: 1000, windowMs: 3_600_000 }),
        frontendUrl: 'http://localhost:5190',
      })
    )
  server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  url = new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`)
})

afterAll(() => new Promise((resolve) => server.close(resolve)))

afterEach(async () => {
  await Promise.all(clients.splice(0).map((c) => c.close()))
})

async function call(name: string, args: Record<string, unknown>) {
  const client = new Client({ name: 'test', version: '0' })
  await client.connect(new StreamableHTTPClientTransport(url))
  clients.push(client)
  const res = await client.callTool({ name, arguments: args })
  const [first] = res.content as { type: string; text: string }[]
  return { isError: res.isError, body: first.text }
}

describe('delete_feed_item round trip', () => {
  it('an old item with a refused type can still be deleted by title and type', async () => {
    const parsed = parseFeedItemInput(loadFixture('sample-news'), new Date())
    if (!parsed.ok) throw new Error(parsed.error)
    const { id } = await saveFeedItem(
      { ...parsed.value, type: 'note', dedupeKey: 'note:old:2026-12-01' },
      parsed.ui
    )
    const res = await call('delete_feed_item', { title: parsed.value.title, type: 'note' })
    expect(res.isError).toBeFalsy()
    expect(JSON.parse(res.body)).toMatchObject({ status: 'trashed', id, type: 'note' })
    expect((await getFirestore().doc('types/note').get()).exists).toBe(false)
  })

  it('a default key from an ambiguous answer deletes that one item', async () => {
    const raw = { ...loadFixture('sample-news'), title: 'Wärmepumpen  im Winter' }
    delete (raw as { dedupeKey?: string }).dedupeKey
    const first = await call('save_feed_item', raw)
    const second = await call('save_feed_item', {
      ...raw,
      publishedAt: '2026-11-16T09:00:00+09:00',
    })
    const keptId = JSON.parse(second.body).id

    const ambiguous = JSON.parse((await call('delete_feed_item', { title: raw.title })).body)
    expect(ambiguous.status).toBe('ambiguous')
    const key = ambiguous.matches.find((m: { day: string }) => m.day === '2026-11-15').dedupeKey
    expect(key).toBe('news:wärmepumpen im winter:2026-11-15')

    const res = await call('delete_feed_item', { dedupeKey: key })
    expect(res.isError).toBeFalsy()
    expect(JSON.parse(res.body)).toMatchObject({ status: 'trashed', id: JSON.parse(first.body).id })
    expect((await getFirestore().doc(`items/${keptId}`).get()).exists).toBe(true)
  })
})
