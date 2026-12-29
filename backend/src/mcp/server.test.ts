import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest'
import express from 'express'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'

vi.mock('../items/store.js', async (orig) => ({
  ...(await orig<typeof import('../items/store.js')>()),
  saveFeedItem: vi.fn(),
}))
vi.mock('../items/trash.js', () => ({
  findDeleteMatches: vi.fn(),
  trashItem: vi.fn(),
}))
vi.mock('../images/uploads.js', () => ({
  createUploadToken: vi.fn(),
}))
vi.mock('../items/read.js', async (orig) => ({
  ...(await orig<typeof import('../items/read.js')>()),
  listTypes: vi.fn(),
}))

import { itemIdFor, saveFeedItem } from '../items/store.js'
import { listTypes } from '../items/read.js'
import { findDeleteMatches, trashItem, type DeleteMatch } from '../items/trash.js'
import { createUploadToken } from '../images/uploads.js'
import { createRateLimiter, type RateLimiter } from '../middleware/rateLimit.js'
import { createMcpRequestHandler, MISSING_UI_HINT, SERVER_INSTRUCTIONS } from './server.js'
import { ALLOWED_TYPES } from '../ui/allowedTypes.js'
import { loadFixture } from '../testing/fixtures.js'

let limiter: RateLimiter
let server: Server
let url: URL
const clients: Client[] = []
const FRONTEND = 'http://localhost:5190'

beforeAll(async () => {
  const delegating: RateLimiter = { take: () => limiter.take() }
  const app = express()
    .use(express.json({ limit: '512kb' }))
    .all('/mcp', createMcpRequestHandler({ limiter: delegating, frontendUrl: FRONTEND }))
  server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  url = new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`)
})

afterAll(() => new Promise((resolve) => server.close(resolve)))

beforeEach(() => {
  vi.clearAllMocks()
  limiter = createRateLimiter({ limit: 1000, windowMs: 3_600_000 })
  vi.mocked(saveFeedItem).mockImplementation(async (input) => ({
    id: itemIdFor(input.dedupeKey),
    status: 'created',
  }))
  vi.mocked(listTypes).mockResolvedValue([
    { type: 'news', count: 3, lastItemAt: '2026-11-15T00:00:00.000Z' },
    { type: 'research', count: 1, lastItemAt: '2026-11-14T00:00:00.000Z' },
  ])
})

afterEach(async () => {
  await Promise.all(clients.splice(0).map((c) => c.close()))
})

async function connect() {
  const client = new Client({ name: 'test', version: '0' })
  await client.connect(new StreamableHTTPClientTransport(url))
  clients.push(client)
  return client
}

function textOf(result: Awaited<ReturnType<Client['callTool']>>): string {
  const [first] = result.content as { type: string; text: string }[]
  return first.text
}

const save = async (args: Record<string, unknown>) =>
  (await connect()).callTool({ name: 'save_feed_item', arguments: args })

const del = async (args: Record<string, unknown>) =>
  (await connect()).callTool({ name: 'delete_feed_item', arguments: args })

const MATCH: DeleteMatch = {
  id: 'i_0123456789abcdef0123',
  title: 'Heat pumps',
  type: 'news',
  day: '2026-11-15',
  dedupeKey: 'news:heat pumps:2026-11-15',
}

describe('pigeon MCP server', () => {
  it('lists save_feed_item and get_ui_guide with annotations', async () => {
    const { tools } = await (await connect()).listTools()
    expect(tools.map((t) => t.name).sort()).toEqual([
      'create_image_upload',
      'delete_feed_item',
      'get_ui_guide',
      'save_feed_item',
    ])
    const byName = Object.fromEntries(tools.map((t) => [t.name, t]))
    expect(byName.save_feed_item.annotations).toMatchObject({
      destructiveHint: false,
      idempotentHint: true,
    })
    expect(byName.get_ui_guide.annotations?.readOnlyHint).toBe(true)
    const type = (
      byName.save_feed_item.inputSchema.properties as Record<
        string,
        { pattern?: string; enum?: unknown }
      >
    ).type
    expect(type.pattern).toBeTruthy()
    expect(type.enum).toBeUndefined()
    expect((type as { description?: string }).description).toMatch(
      /Catch-all types like note, other, misc, memo and general are refused/
    )
    const deleteType = (
      byName.delete_feed_item.inputSchema.properties as Record<
        string,
        { pattern?: string; description?: string }
      >
    ).type
    expect(deleteType.pattern).toBeTruthy()
    expect(deleteType.description).not.toMatch(/refused/)
  })

  it('initialize returns the server instructions', async () => {
    expect((await connect()).getInstructions()).toBe(SERVER_INSTRUCTIONS)
  })

  it('instructions ask for a ui on every save', () => {
    expect(SERVER_INSTRUCTIONS).toMatch(/always include a ui/i)
    expect(SERVER_INSTRUCTIONS).toMatch(/get_ui_guide/)
  })

  it('save_feed_item description asks for a ui layout', async () => {
    const { tools } = await (await connect()).listTools()
    expect(tools.find((t) => t.name === 'save_feed_item')!.description).toMatch(
      /always include a ui/i
    )
  })

  it('ui field description asks for a layout', async () => {
    const { tools } = await (await connect()).listTools()
    const ui = (
      tools.find((t) => t.name === 'save_feed_item')!.inputSchema.properties as Record<
        string,
        { description?: string }
      >
    ).ui
    expect(ui.description).toMatch(/always include/i)
    expect(ui.description).not.toMatch(/Optional/)
  })

  it('save_feed_item without ui saves and returns the hint', async () => {
    const result = await save({ ...loadFixture('sample-news'), ui: undefined })
    expect(result.isError).toBeFalsy()
    const id = itemIdFor('news:daily-ai:2026-11-15')
    expect(JSON.parse(textOf(result))).toEqual({
      id,
      status: 'created',
      uiStatus: 'missing',
      hint: MISSING_UI_HINT,
      url: `${FRONTEND}/items/${id}`,
    })
    expect(MISSING_UI_HINT).toBe(
      'No layout sent; this item shows as plain text. Call get_ui_guide and save again with a ui.'
    )
    expect(saveFeedItem).toHaveBeenCalledTimes(1)
  })

  it('save_feed_item refuses a catch-all type and saves nothing', async () => {
    const result = await save({ ...loadFixture('sample-news'), type: 'note' })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain('type: "note" is too general')
    expect(saveFeedItem).not.toHaveBeenCalled()
  })

  it('delete_feed_item accepts a refused type', async () => {
    vi.mocked(findDeleteMatches).mockResolvedValue([])
    const result = await del({ title: 'Heat pumps', type: 'general' })
    expect(result.isError).toBeFalsy()
    expect(JSON.parse(textOf(result)).status).toBe('no_match')
    expect(findDeleteMatches).toHaveBeenCalledWith({ title: 'Heat pumps', type: 'general' })
  })

  it('instructions keep the visited-URL rule and allow no url', () => {
    expect(SERVER_INSTRUCTIONS).toContain(
      'Use only URLs you actually visited; leave url out when there is none, and never invent one.'
    )
  })

  it('sources and source url descriptions treat no URL as normal', async () => {
    const { tools } = await (await connect()).listTools()
    type Schema = { description?: string; properties?: Record<string, Schema>; items?: Schema }
    const props = tools.find((t) => t.name === 'save_feed_item')!.inputSchema.properties as Record<
      string,
      Schema
    >
    const sources = props.content.properties!.sources
    expect(sources.description).toMatch(/0 to 30/)
    expect(sources.description).toMatch(/your own findings or summaries/)
    expect(sources.description).not.toMatch(/notes/)
    expect(sources.items!.properties!.url.description).toMatch(/Leave it out/)
  })

  it('save_feed_item accepts an item with no sources', async () => {
    const result = await save({
      ...loadFixture('sample-news'),
      content: { markdown: 'A note of my own.', sources: [] },
    })
    expect(result.isError).toBeFalsy()
    expect(JSON.parse(textOf(result)).status).toBe('created')
  })

  it('save_feed_item saves the news fixture', async () => {
    const result = await save(loadFixture('sample-news'))
    expect(result.isError).toBeFalsy()
    const id = itemIdFor('news:daily-ai:2026-11-15')
    expect(JSON.parse(textOf(result))).toEqual({
      id,
      status: 'created',
      uiStatus: 'valid',
      url: `${FRONTEND}/items/${id}`,
    })
    expect(saveFeedItem).toHaveBeenCalledTimes(1)
  })

  it('save_feed_item with an invalid ui saves and reports issues', async () => {
    const result = await save(loadFixture('sample-invalid-ui'))
    expect(result.isError).toBeFalsy()
    const body = JSON.parse(textOf(result))
    expect(body.uiStatus).toBe('invalid')
    expect(body.uiIssues[0].path).toMatch(/^root/)
    expect(body.hint).toBeUndefined()
    expect(vi.mocked(saveFeedItem).mock.calls[0][1].status).toBe('invalid')
  })

  it('save_feed_item with a malformed ui envelope saves the item with uiStatus invalid', async () => {
    const result = await save({
      ...loadFixture('sample-news'),
      ui: { schemaVersion: 2, root: 'x' },
    })
    expect(result.isError).toBeFalsy()
    const body = JSON.parse(textOf(result))
    expect(body.status).toBe('created')
    expect(body.uiStatus).toBe('invalid')
    expect(body.uiIssues.length).toBeGreaterThan(0)
    expect(vi.mocked(saveFeedItem).mock.calls[0][1].status).toBe('invalid')
  })

  it('save_feed_item publishes ui without a schema the SDK would enforce, but still describes it', async () => {
    const { tools } = await (await connect()).listTools()
    const ui = (
      tools.find((t) => t.name === 'save_feed_item')!.inputSchema.properties as Record<
        string,
        { type?: unknown; properties?: unknown; description?: string }
      >
    ).ui
    expect(ui.type).toBeUndefined()
    expect(ui.properties).toBeUndefined()
    expect(ui.description).toMatch(/schemaVersion/)
    expect(ui.description).toMatch(/get_ui_guide/)
  })

  it('save_feed_item with invalid fields is a tool error', async () => {
    const result = await save({ ...loadFixture('sample-news'), type: 'Not A Slug' })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toMatch(/^Input validation error: .*type/s)
    expect(saveFeedItem).not.toHaveBeenCalled()
  })

  it('save_feed_item handler checks are tool errors with Invalid input', async () => {
    const raw = loadFixture('sample-price-drop')
    raw.products[0].observedAt = '2099-01-01T00:00:00Z'
    const result = await save(raw)
    expect(result.isError).toBe(true)
    expect(textOf(result)).toBe('Invalid input: products.0.observedAt: Must not be in the future')
    expect(saveFeedItem).not.toHaveBeenCalled()
  })

  it('get_ui_guide contains every allowed component, the PriceHistory rule, the facts-vs-analysis rule and the existing types', async () => {
    const result = await (await connect()).callTool({ name: 'get_ui_guide', arguments: {} })
    const guide = textOf(result)
    for (const type of ALLOWED_TYPES) expect(guide).toContain(type)
    expect(guide).toContain(
      "Never put past prices in a Chart; use PriceHistory with the product's productKey or url — pigeon draws it from recorded observations."
    )
    expect(guide).toContain(
      'Prices are whole yen (JPY). Send productKey when the page shows a stable product code (SKU, JAN, model number).'
    )
    expect(guide).toContain(
      'Keep what the sources say and your own analysis in separate blocks. Put your analysis in an Alert titled "Muse\'s take".'
    )
    expect(guide).toContain(
      "You don't need Citation nodes: pigeon lists content.sources on the page when there are any."
    )
    expect(guide).not.toMatch(/always lists/)
    expect(guide).toContain('Item types already in use: news, research.')
    expect(guide).toContain(
      'Use only URLs you actually visited; leave url out when there is none, and never invent one.'
    )
    expect(guide).toContain('- Images must be https.')
    expect(guide).toContain(
      "Items don't need sources: your own findings and summaries can have none."
    )
    expect(guide).not.toContain('Use only URLs you actually visited. Images must be https.')
  })

  it('store failure is Internal error', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(saveFeedItem).mockRejectedValue(new Error('firestore down'))
    const result = await save(loadFixture('sample-news'))
    expect(result.isError).toBe(true)
    expect(textOf(result)).toBe('Internal error')
    expect(errSpy).toHaveBeenCalled()
    errSpy.mockRestore()
  })

  it('counts only tool calls against the limit', async () => {
    limiter = createRateLimiter({ limit: 3, windowMs: 3_600_000 })
    for (let i = 0; i < 3; i++) {
      const client = await connect()
      for (let j = 0; j < 5; j++) await client.listTools()
    }
    const client = await connect()
    const call = () => client.callTool({ name: 'get_ui_guide', arguments: {} })
    for (let i = 0; i < 3; i++) expect((await call()).isError).toBeFalsy()
    const limited = await call()
    expect(limited.isError).toBe(true)
    expect(textOf(limited)).toMatch(/^Rate limit reached: try again in \d+ seconds$/)
  })

  describe('delete_feed_item', () => {
    it('is listed as destructive and says to delete only when the owner asks', async () => {
      const { tools } = await (await connect()).listTools()
      const tool = tools.find((t) => t.name === 'delete_feed_item')!
      expect(tool.annotations).toMatchObject({ destructiveHint: true, idempotentHint: false })
      expect(tool.description).toMatch(
        /^Move one item to the Trash\. Only use it when the owner asks you to delete an item\./
      )
      expect(tool.description).toMatch(/any day/)
    })

    it('instructions say to delete only when the owner asks', () => {
      expect(SERVER_INSTRUCTIONS).toContain(
        'Only delete an item with delete_feed_item when the owner asks you to; it goes to the Trash, where the owner can restore it.'
      )
    })

    it('one match is trashed by Muse', async () => {
      vi.mocked(findDeleteMatches).mockResolvedValue([MATCH])
      vi.mocked(trashItem).mockResolvedValue(true)
      const res = await del({ title: MATCH.title })
      expect(res.isError).toBeFalsy()
      expect(JSON.parse(textOf(res))).toEqual({
        status: 'trashed',
        id: MATCH.id,
        title: MATCH.title,
        type: MATCH.type,
        day: MATCH.day,
        note: 'Moved to the Trash; the owner can restore it from there.',
      })
      expect(trashItem).toHaveBeenCalledWith(MATCH.id, 'muse', expect.any(Date))
    })

    it('passes title, type and day through', async () => {
      vi.mocked(findDeleteMatches).mockResolvedValue([])
      await del({ title: 'X', type: 'news', day: '2026-11-20' })
      expect(findDeleteMatches).toHaveBeenCalledWith({
        title: 'X',
        type: 'news',
        day: '2026-11-20',
      })
    })

    it('passes a dedupeKey through on its own', async () => {
      vi.mocked(findDeleteMatches).mockResolvedValue([])
      await del({ dedupeKey: 'news:daily-ai:2026-11-15', title: 'ignored' })
      expect(findDeleteMatches).toHaveBeenCalledWith({ dedupeKey: 'news:daily-ai:2026-11-15' })
    })

    it('accepts a default key with spaces and a non-ASCII title', async () => {
      vi.mocked(findDeleteMatches).mockResolvedValue([])
      const res = await del({ dedupeKey: 'news:wärmepumpen im winter:2026-11-15' })
      expect(res.isError).toBeFalsy()
      expect(findDeleteMatches).toHaveBeenCalledWith({
        dedupeKey: 'news:wärmepumpen im winter:2026-11-15',
      })
    })

    it('accepts the longest default key save can make', async () => {
      vi.mocked(findDeleteMatches).mockResolvedValue([])
      const key = `${'a'.repeat(32)}:${'İ'.repeat(200).toLowerCase()}:2026-11-15`
      expect((await del({ dedupeKey: key })).isError).toBeFalsy()
      expect(findDeleteMatches).toHaveBeenCalledWith({ dedupeKey: key })
    })

    it('an empty or overlong dedupeKey is a tool error', async () => {
      expect((await del({ dedupeKey: '' })).isError).toBe(true)
      expect((await del({ dedupeKey: 'x'.repeat(501) })).isError).toBe(true)
      expect(findDeleteMatches).not.toHaveBeenCalled()
    })

    it('no match deletes nothing and says so', async () => {
      vi.mocked(findDeleteMatches).mockResolvedValue([])
      const res = await del({ title: 'Nope' })
      expect(res.isError).toBeFalsy()
      expect(JSON.parse(textOf(res))).toEqual({
        status: 'no_match',
        message: 'No item matched; nothing was deleted.',
      })
      expect(trashItem).not.toHaveBeenCalled()
    })

    it('an item that vanishes before the trash is no match', async () => {
      vi.mocked(findDeleteMatches).mockResolvedValue([MATCH])
      vi.mocked(trashItem).mockResolvedValue(false)
      expect(JSON.parse(textOf(await del({ title: MATCH.title }))).status).toBe('no_match')
    })

    it('several matches delete nothing and list them without ids', async () => {
      vi.mocked(findDeleteMatches).mockResolvedValue([
        MATCH,
        { ...MATCH, id: 'i_ffffffffffffffffffff', day: '2026-11-16' },
      ])
      const body = JSON.parse(textOf(await del({ title: MATCH.title })))
      expect(body).toEqual({
        status: 'ambiguous',
        message:
          'Several items matched; nothing was deleted. Ask again with type, day or dedupeKey.',
        matches: [
          { title: MATCH.title, type: 'news', day: '2026-11-15', dedupeKey: MATCH.dedupeKey },
          { title: MATCH.title, type: 'news', day: '2026-11-16', dedupeKey: MATCH.dedupeKey },
        ],
      })
      expect(trashItem).not.toHaveBeenCalled()
    })

    it('neither title nor dedupeKey is a tool error', async () => {
      const res = await del({ type: 'news' })
      expect(res.isError).toBe(true)
      expect(textOf(res)).toBe('Give a title or a dedupeKey')
      expect(findDeleteMatches).not.toHaveBeenCalled()
    })

    it('a malformed day is a tool error', async () => {
      expect((await del({ title: 'X', day: '20 Nov' })).isError).toBe(true)
      expect(findDeleteMatches).not.toHaveBeenCalled()
    })

    it('a store failure is Internal error', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      vi.mocked(findDeleteMatches).mockRejectedValue(new Error('firestore down'))
      const res = await del({ title: 'X' })
      expect(res.isError).toBe(true)
      expect(textOf(res)).toBe('Internal error')
      errSpy.mockRestore()
    })

    it('counts against the rate limit', async () => {
      limiter = createRateLimiter({ limit: 1, windowMs: 3_600_000 })
      vi.mocked(findDeleteMatches).mockResolvedValue([])
      expect((await del({ title: 'X' })).isError).toBeFalsy()
      expect(textOf(await del({ title: 'X' }))).toMatch(/^Rate limit reached/)
    })
  })

  describe('create_image_upload', () => {
    const EXPIRES = new Date('2026-12-13T00:10:00.000Z')
    const upload = async (args: Record<string, unknown>) =>
      (await connect()).callTool({ name: 'create_image_upload', arguments: args })

    beforeEach(() => {
      vi.mocked(createUploadToken).mockResolvedValue({ token: 'tok123', expiresAt: EXPIRES })
    })

    it('returns a single-use upload link on the origin the client called', async () => {
      const res = await upload({ contentType: 'image/webp' })
      expect(res.isError).toBeFalsy()
      expect(JSON.parse(textOf(res))).toEqual({
        uploadUrl: `${url.origin}/uploads/tok123`,
        method: 'PUT',
        headers: { 'Content-Type': 'image/webp' },
        maxBytes: 800000,
        expiresAt: EXPIRES.toISOString(),
      })
      expect(createUploadToken).toHaveBeenCalledWith('image/webp', expect.any(Date))
    })

    it('uses the forwarded protocol behind a proxy', async () => {
      const client = new Client({ name: 'test', version: '0' })
      await client.connect(
        new StreamableHTTPClientTransport(url, {
          requestInit: { headers: { 'X-Forwarded-Proto': 'https' } },
        })
      )
      clients.push(client)
      const res = await client.callTool({
        name: 'create_image_upload',
        arguments: { contentType: 'image/png' },
      })
      expect(JSON.parse(textOf(res)).uploadUrl).toBe(`https://${url.host}/uploads/tok123`)
    })

    it('rejects SVG and other types', async () => {
      const res = await upload({ contentType: 'image/svg+xml' })
      expect(res.isError).toBe(true)
      expect(createUploadToken).not.toHaveBeenCalled()
    })

    it('describes the PUT step and the 800 KB limit, and is not destructive', async () => {
      const { tools } = await (await connect()).listTools()
      const tool = tools.find((t) => t.name === 'create_image_upload')
      expect(tool?.description).toContain('PUT')
      expect(tool?.description).toContain('800 KB')
      expect(tool?.annotations).toMatchObject({ destructiveHint: false, idempotentHint: false })
    })

    it('instructions tell clients to upload images and use the returned url', () => {
      expect(SERVER_INSTRUCTIONS).toContain('create_image_upload')
      expect(SERVER_INSTRUCTIONS).toContain("use the returned url as the Image node's src")
    })

    it('a store failure is Internal error', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      vi.mocked(createUploadToken).mockRejectedValue(new Error('down'))
      const res = await upload({ contentType: 'image/png' })
      expect(res.isError).toBe(true)
      expect(textOf(res)).toBe('Internal error')
      errSpy.mockRestore()
    })

    it('counts against the rate limit', async () => {
      limiter = createRateLimiter({ limit: 1, windowMs: 3_600_000 })
      expect((await upload({ contentType: 'image/png' })).isError).toBeFalsy()
      expect(textOf(await upload({ contentType: 'image/png' }))).toMatch(/^Rate limit reached/)
    })
  })

  it('logs requests the SDK rejects, without the request headers', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: 'Bearer secret-value',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    })
    expect(res.status).toBe(406)
    expect(errSpy).toHaveBeenCalledWith('MCP request failed:', expect.any(String))
    expect(JSON.stringify(errSpy.mock.calls)).not.toContain('secret-value')
    errSpy.mockRestore()
  })
})
